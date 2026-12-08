const prefix = 'routebook-v1:';
const previousPrefix = 'tokyo-planner-v1:';
const stateKeys = ['checklist','itinerary-overrides','checklist-items'];
const recordKeys = new Set(['itinerary-overrides','checklist-items']);
const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(prefix + key) ?? localStorage.getItem(previousPrefix + key)) ?? fallback; } catch { return fallback; } };
const storedSession = read('session', null);
try {
  // Keep the offline user label and remove any credential saved by older builds.
  if (storedSession?.token) {
    delete storedSession.token;
    localStorage.setItem(prefix + 'session', JSON.stringify(storedSession));
  }
  localStorage.removeItem(previousPrefix + 'session');
} catch {}
export const shared = {
  session: storedSession,
  values: { checklist: {}, 'itinerary-overrides': {}, 'checklist-items': {}, ...read('values', {}) },
  pending: read('pending', {}),
  status: '尚未登入',
  busy: false,
  conflicts: [],
};
const emit = () => window.dispatchEvent(new Event('trip-sync'));
const save = () => {
  for (const key of ['session', 'values', 'pending']) localStorage.setItem(prefix + key, JSON.stringify(shared[key]));
  emit();
};
async function api(path, options = {}) {
  const response = await fetch('/api/' + path, {
    signal: AbortSignal.timeout(15000),
    ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers },
    cache: 'no-store',
  });
  if (!(response.headers.get('Content-Type') || '').includes('application/json')) throw Error('此預覽尚未連接同步服務');
  const result = await response.json();
  if (!response.ok) { const error = Error(result.error || '同步失敗'); error.status = response.status; throw error; }
  return result;
}
export async function login(pin) {
  shared.session = await api('login', { method: 'POST', body: JSON.stringify({ proofs: await makeProofs(pin) }) });
  save();
  await synchronize();
}
export async function restoreSession() {
  if (!navigator.onLine) return;
  const previous = shared.session;
  try {
    const current = await api('session');
    // A late response must not undo a logout or overwrite a newer login.
    if (shared.session !== previous || !current.user) return;
    if (previous?.user?.id === current.user.id && previous.user.name === current.user.name) return;
    shared.session = { ...previous, ...current };
    save();
  } catch (error) {
    if (error.status === 401 && previous && shared.session === previous) {
      shared.session = null;
      shared.status = '登入已到期，請重新登入';
      save();
    }
    // Connection failures retain the last known account and offline edits.
  }
}
export async function changePin(pin) {
  if (!/^\d{6,8}$/.test(pin)) throw Error('新 PIN 請使用 6–8 位數字');
  const salt = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
  return api('pin', { method: 'POST', body: JSON.stringify({ salt, proof: await deriveProof(pin, salt), otherProofs: await makeProofs(pin) }) });
}
export async function logout() {
  try { await api('logout', { method: 'POST' }); } catch { shared.status = '登出需要網路連線，請稍後再試'; emit(); return; }
  shared.session = null;
  shared.status = '尚未登入';
  save();
  for (const key of await caches.keys()) if (key.startsWith('routebook-shell-') || key.startsWith('tokyo-planner-shell-')) await caches.delete(key);
  location.reload();
}
export function updateShared(key, field, value) {
  const previous = shared.pending[key]?.[field];
  const isRecord = recordKeys.has(key);
  const operation = { id: crypto.randomUUID(), value: isRecord ? { ...previous?.value, ...value } : value, base: previous?.base ?? shared.values[key]?.[field] ?? {} };
  shared.values[key] = { ...shared.values[key], [field]: isRecord ? { ...shared.values[key]?.[field], ...value } : value };
  shared.pending[key] = { ...shared.pending[key], [field]: operation };
  shared.status = shared.session ? '等待同步' : '已存於這台裝置';
  save();
  void synchronize();
}
export function resolveSyncConflict(useLocal) {
  for (const conflict of shared.conflicts) {
    const operation = shared.pending[conflict.key]?.[conflict.field];
    if (!operation) continue;
    if (!useLocal) for (const property of conflict.properties) delete operation.value[property];
    operation.base = conflict.remote || {};
    shared.values[conflict.key][conflict.field] = { ...conflict.remote, ...operation.value };
    if (!Object.keys(operation.value).length) delete shared.pending[conflict.key][conflict.field];
  }
  shared.conflicts = [];
  save();
  return synchronize();
}
function mergeOperations(key, remote, operations, detectConflicts = false) {
  const merged = { ...remote };
  for (const [field, operation] of Object.entries(operations)) {
    if (!recordKeys.has(key)) { merged[field] = operation.value; continue; }
    if (detectConflicts && operation.base !== undefined) {
      const properties = Object.keys(operation.value).filter(property => JSON.stringify(remote[field]?.[property]) !== JSON.stringify(operation.base?.[property]) && JSON.stringify(remote[field]?.[property]) !== JSON.stringify(operation.value[property]));
      if (properties.length) shared.conflicts.push({ key, field, properties, remote: remote[field] });
    }
    merged[field] = { ...remote[field], ...operation.value };
  }
  return merged;
}
export async function synchronize() {
  if (shared.busy || !shared.session) return;
  if (!navigator.onLine) { shared.status = '離線・修改已保存'; emit(); return; }
  shared.busy = true;
  shared.conflicts = [];
  shared.status = '同步中…'; emit();
  try {
    for (const key of stateKeys) {
      let completed = false;
      for (let attempt = 0; attempt < 4; attempt++) {
        const remote = await api('state/' + key);
        const snapshot = { ...(shared.pending[key] || {}) };
        const merged = mergeOperations(key, remote.value || {}, snapshot, true);
        if (shared.conflicts.length) throw Error('同行者也修改了相同欄位，請選擇保留哪一版');
        if (Object.keys(snapshot).length) {
          try { await api('state/' + key, { method: 'PUT', body: JSON.stringify({ value: merged, version: remote.version }) }); }
          catch (error) { if (error.status === 409) continue; throw error; }
          for (const [field, operation] of Object.entries(snapshot)) {
            if (shared.pending[key]?.[field]?.id === operation.id) delete shared.pending[key][field];
          }
        }
        shared.values[key] = mergeOperations(key, merged, shared.pending[key] || {});
        completed = true; break;
      }
      if (!completed) throw Error('同行者正在更新，稍後再同步');
    }
    shared.status = Object.values(shared.pending).some(fields => Object.keys(fields).length) ? '等待同步' : '已同步';
  } catch (error) {
    shared.status = error.status === 401 ? '登入已到期，請重新登入' : error instanceof TypeError || ['TimeoutError','AbortError'].includes(error.name) ? '暫時無法連線・修改已保留' : error.message;
    if (error.status === 401) shared.session = null;
  } finally { shared.busy = false; save(); }
}
window.addEventListener('online', () => void restoreSession().then(synchronize));
document.addEventListener('visibilitychange', () => { if (!document.hidden) void restoreSession().then(synchronize); });
setInterval(() => { if (!document.hidden) void restoreSession().then(synchronize); }, 30000);
import { makeProofs, deriveProof } from './auth.js';
