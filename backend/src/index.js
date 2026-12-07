import { nearby, placePhoto, resolvePlace } from './places.js';
const encoder = new TextEncoder();
const PIN_ITERATIONS = 120_000;
const SESSION_SECONDS = 60 * 60 * 24 * 30;
const MAX_BODY_BYTES = 50_000;
const STATE_KEYS = new Set(["checklist", "itinerary-overrides", "checklist-items"]);
export function validChecklistRecords(value) {
  if (!value || typeof value!=='object' || Array.isArray(value) || Object.keys(value).length>200) return false;
  return Object.entries(value).every(([id,item])=>
    /^(?:custom-[a-f0-9-]{36}|(?:tickets|before-trip|packing):[^\n\r]{1,250})$/.test(id) &&
    item && typeof item==='object' && !Array.isArray(item) &&
    Object.entries(item).every(([field,data])=>field==='deleted'?typeof data==='boolean':field==='label'?typeof data==='string'&&data.trim().length>0&&data.length<=200:field==='groupId'?['tickets','before-trip','packing'].includes(data):false) &&
    (!id.startsWith('custom-') || (typeof item.label==='string'&&typeof item.groupId==='string'))
  );
}

export function validItineraryRecords(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length > 240) return false;
  const stopId = /^day-[1-6]:(?:\d{1,2}|custom-[a-f0-9-]{36})$/;
  return Object.entries(value).every(([id, item]) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
    if (/^day-[1-6]:order$/.test(id)) return Object.keys(item).length === 1 && Array.isArray(item.ids) && item.ids.length <= 30 && new Set(item.ids).size === item.ids.length && item.ids.every(stop => typeof stop === 'string' && stopId.test(stop) && stop.startsWith(id.slice(0, 6)));
    if (!stopId.test(id)) return false;
    return Object.entries(item).every(([field, data]) => {
      if (field === 'deleted') return typeof data === 'boolean';
      if (field === 'transportMode') return ['', 'transit', 'walking'].includes(data);
      return ['time', 'name', 'nameJa', 'description', 'tip', 'query'].includes(field) && typeof data === 'string' && data.length <= 500;
    });
  });
}

const bytesToHex = (bytes) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
const hexToBytes = (hex) => new Uint8Array(hex.match(/.{2}/g)?.map((byte) => Number.parseInt(byte, 16)) || []);

export async function derivePinHash(pin, saltHex) {
  const inner = await new Promise((resolve, reject) => {
    pbkdf2(pin, hexToBytes(saltHex), PIN_ITERATIONS, 32, 'sha256', (error, key) => {
      if (error) reject(error); else resolve(bytesToHex(key));
    });
  });
  return digestHex(inner);
}

export function secureEqual(leftHex, rightHex) {
  const left = hexToBytes(leftHex);
  const right = hexToBytes(rightHex);
  if (typeof crypto.subtle.timingSafeEqual === "function") {
    const sameLength = left.byteLength === right.byteLength;
    return sameLength
      ? crypto.subtle.timingSafeEqual(left, right)
      : !crypto.subtle.timingSafeEqual(left, left);
  }
  let difference = left.byteLength ^ right.byteLength;
  const length = Math.max(left.byteLength, right.byteLength);
  for (let index = 0; index < length; index += 1) difference |= (left[index] || 0) ^ (right[index] || 0);
  return difference === 0;
}

const randomHex = (length) => {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
};

const digestHex = async (value) => bytesToHex(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value))));

const corsHeaders = (request, env) => {
  const origin = request.headers.get("Origin");
  return origin && origin === env.APP_ORIGIN
    ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Headers": "Authorization, Content-Type, X-Setup-Key", "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS", Vary: "Origin" }
    : {};
};

const json = (request, env, body, status = 200) => Response.json(body, {
  status,
  headers: { ...corsHeaders(request, env), "Cache-Control": "no-store" }
});

const readJson = async (request) => {
  const length = Number(request.headers.get("Content-Length") || 0);
  if (length > MAX_BODY_BYTES) throw new Error("BODY_TOO_LARGE");
  const body = await request.json();
  if (JSON.stringify(body).length > MAX_BODY_BYTES) throw new Error("BODY_TOO_LARGE");
  return body;
};

const authenticate = async (request, env) => {
  const authorization = request.headers.get("Authorization") || "";
  const cookieToken = (request.headers.get('Cookie') || '').match(/(?:^|;\s*)tokyo_session=([a-f0-9]{64})(?:;|$)/)?.[1] || '';
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : cookieToken;
  const tokenHash = await digestHex(token);
  return env.DB.prepare(
    "SELECT users.id, users.display_name FROM sessions JOIN users ON users.id = sessions.user_id WHERE sessions.token_hash = ?1 AND sessions.expires_at > ?2 LIMIT 1"
  ).bind(tokenHash, Math.floor(Date.now() / 1000)).first();
};

async function setup(request, env) {
  const keyMatches = secureEqual(await digestHex(request.headers.get("X-Setup-Key") || ""), await digestHex(env.SETUP_KEY || ""));
  if (!keyMatches || !env.SETUP_KEY) return json(request, env, { error: "未授權" }, 401);

  const count = await env.DB.prepare("SELECT COUNT(*) AS count FROM users").first("count");
  if (Number(count) > 0) return json(request, env, { error: "已完成初始化" }, 409);
  const { users } = await readJson(request);
  if (!Array.isArray(users) || users.length !== 2) return json(request, env, { error: "需要兩位使用者" }, 400);
  if (users[0]?.pin === users[1]?.pin) return json(request, env, { error: "兩位使用者需要不同 PIN" }, 400);

  const statements = [];
  for (const user of users) {
    if (!/^\d{4,8}$/.test(user.pin) || typeof user.name !== "string" || !user.name.trim()) {
      return json(request, env, { error: "PIN 必須是 4–8 位數字，名稱不可空白" }, 400);
    }
    const salt = randomHex(16);
    const hash = await derivePinHash(user.pin, salt);
    statements.push(env.DB.prepare(
      "INSERT INTO users (id, display_name, pin_salt, pin_hash, created_at) VALUES (?1, ?2, ?3, ?4, ?5)"
    ).bind(crypto.randomUUID(), user.name.trim().slice(0, 30), salt, hash, Date.now()));
  }
  await env.DB.batch(statements);
  return json(request, env, { ok: true }, 201);
}

async function login(request, env) {
  const bucket = Math.floor(Date.now() / 600000);
  const throttleKey = await digestHex((request.headers.get('CF-Connecting-IP') || 'local') + ':' + bucket);
  await env.DB.prepare('INSERT INTO login_attempts (key, attempts, expires_at) VALUES (?1, 1, ?2) ON CONFLICT(key) DO UPDATE SET attempts = attempts + 1').bind(throttleKey, Date.now() + 600000).run();
  const attempts = await env.DB.prepare('SELECT attempts FROM login_attempts WHERE key = ?1').bind(throttleKey).first('attempts');
  if (attempts > 10) return json(request, env, { error: '嘗試次數過多，請 10 分鐘後再試' }, 429);
  await env.DB.prepare('DELETE FROM login_attempts WHERE expires_at < ?1').bind(Date.now()).run();
  const { proofs } = await readJson(request);
  if (!Array.isArray(proofs) || proofs.length !== 2 || !proofs.every(item => typeof item.id === 'string' && /^[a-f0-9]{64}$/.test(item.proof))) return json(request, env, { error: '登入格式不正確，請重新整理頁面' }, 400);
  const { results: users } = await env.DB.prepare("SELECT id, display_name, pin_salt, pin_hash FROM users").run();
  let matched = null;
  for (const user of users) {
    const suppliedHash = await digestHex(proofs.find(item => item.id === user.id)?.proof || '');
    if (secureEqual(suppliedHash, user.pin_hash)) matched = user;
  }
  if (!matched) return json(request, env, { error: "PIN 不正確" }, 401);

  const token = randomHex(32);
  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?1, ?2, ?3, ?4)")
    .bind(await digestHex(token), matched.id, now + SESSION_SECONDS, now).run();
  const response = json(request, env, { token, user: { id: matched.id, name: matched.display_name }, expiresAt: now + SESSION_SECONDS });
  response.headers.set('Set-Cookie', `tokyo_session=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${SESSION_SECONDS}`);
  return response;
}

const loginPage = `<!doctype html><html lang="zh-Hant"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#f5f2eb"><link rel="apple-touch-icon" sizes="180x180" href="/icons/app-icon-180.png"><link rel="manifest" href="/manifest.webmanifest"><title>Routebook・登入</title><style>*{box-sizing:border-box}body{margin:0;background:#f5f2eb;color:#18231f;font:17px -apple-system,BlinkMacSystemFont,sans-serif;min-height:100dvh;display:grid;place-items:center;padding:24px}main{width:min(100%,380px)}small{color:#5b665e}h1{font-size:32px}p{line-height:1.6}form{background:white;padding:24px;border-radius:24px;margin-top:28px}label{display:grid;gap:12px}input,button{font:inherit;width:100%;padding:16px;border-radius:12px;margin-top:8px}input{border:1px solid #8d978e}button{border:0;background:#203e31;color:white;min-height:48px;margin-top:20px}#error{color:#9a283a;min-height:28px}</style><main><small>示範行程</small><h1>Routebook</h1><p>輸入你的 PIN，開啟兩人共用行程。</p><form><label>你的 PIN<input type="password" name="pin" inputmode="numeric" pattern="[0-9]{4,8}" minlength="4" maxlength="8" autocomplete="current-password" required></label><button>開啟行程</button><p id="error" role="status"></p></form></main><script>document.querySelector('form').onsubmit=async function(e){e.preventDefault();const button=this.querySelector('button');button.disabled=true;try{const response=await fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({pin:new FormData(this).get('pin')})});const result=await response.json();if(!response.ok)throw Error(result.error);localStorage.setItem('routebook-v1:session',JSON.stringify(result));location.replace('/')}catch(error){document.querySelector('#error').textContent=error.message;button.disabled=false}};</script></html>`;

async function getState(request, env, key) {
  const user = await authenticate(request, env);
  if (!user) return json(request, env, { error: "請重新登入" }, 401);
  const row = await env.DB.prepare("SELECT value_json, version, updated_at, updated_by FROM shared_state WHERE key = ?1 LIMIT 1").bind(key).first();
  return json(request, env, row ? { value: JSON.parse(row.value_json), version: row.version, updatedAt: row.updated_at, updatedBy: row.updated_by } : { value: null, version: 0 });
}

async function putState(request, env, key) {
  const user = await authenticate(request, env);
  if (!user) return json(request, env, { error: "請重新登入" }, 401);
  const { value, version } = await readJson(request);
  if (!Number.isInteger(version) || version < 0) return json(request, env, { error: "版本格式不正確" }, 400);
  if (!value || typeof value !== 'object' || Array.isArray(value)) return json(request, env, { error: '資料格式不正確' }, 400);
  if (key === 'checklist' && !Object.values(value).every(item => typeof item === 'boolean')) return json(request, env, { error: '清單格式不正確' }, 400);
  if (key === 'checklist-items' && !validChecklistRecords(value)) return json(request, env, { error: '清單項目格式不正確' }, 400);
  if (key === 'itinerary-overrides' && !validItineraryRecords(value)) return json(request, env, { error: '行程格式不正確' }, 400);
  const valueJson = JSON.stringify(value);
  const now = Date.now();
  const result = version === 0
    ? await env.DB.prepare(
      "INSERT OR IGNORE INTO shared_state (key, value_json, version, updated_at, updated_by) VALUES (?1, ?2, 1, ?3, ?4)"
    ).bind(key, valueJson, now, user.id).run()
    : await env.DB.prepare(
      "UPDATE shared_state SET value_json = ?1, version = version + 1, updated_at = ?2, updated_by = ?3 WHERE key = ?4 AND version = ?5"
    ).bind(valueJson, now, user.id, key, version).run();
  if (!result.meta.changes) return json(request, env, { error: "資料已由另一支手機更新", code: "VERSION_CONFLICT" }, 409);
  const saved = await env.DB.prepare("SELECT version, updated_at FROM shared_state WHERE key = ?1").bind(key).first();
  return json(request, env, { ok: true, version: saved.version, updatedAt: saved.updated_at });
}

async function handle(request, env) {
  const url = new URL(request.url);
  if (url.pathname === '/privacy' || url.pathname === '/terms') {
    const privacy = url.pathname === '/privacy';
    return new Response(`<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${privacy?'隱私政策':'使用條款'}</title><body style="font:17px/1.8 sans-serif;max-width:680px;margin:40px auto;padding:20px"><h1>${privacy?'隱私政策':'使用條款'}</h1>${privacy?'<p>本 App 僅供兩位旅人共用行程。伺服器保存 PIN 驗證值、登入階段、行程修改及清單。PIN 不以明文儲存。</p><p>定位由你主動開啟，離開附近頁或切換背景會暫停。執行附近搜尋時，座標或景點名稱會經 Cloudflare 傳送給 Google Places。App 不保存 GPS 軌跡或 Google 店家資料；僅統計每月 API 請求次數。Cloudflare 可能依服務政策處理連線資訊。</p><p>行程與待同步修改會保存在裝置，以支援離線；共用手機使用完請登出。</p><p>Google 資料處理請參閱 <a href="https://policies.google.com/privacy">Google 隱私權政策</a>；基礎設施請參閱 <a href="https://www.cloudflare.com/privacypolicy/">Cloudflare 隱私權政策</a>。</p>':'<p>本 App 提供私人旅行規劃與導航連結。行程時間為規劃資訊，實際班次、交通、價格與營業時間可能變動，請以當日業者公告為準。</p><p>Google Maps 功能適用 <a href="https://maps.google.com/help/terms_maps/">Google Maps／Google Earth 附加服務條款</a>。Google 店家資訊僅供查詢使用，請勿擷取或轉售。</p>'}<p>更新日期：2026-11-10</p><a href="/">回到 App</a></body></html>`,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
  }
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(request, env) });
  if (url.pathname === "/api/health" && request.method === "GET") return json(request, env, { ok: true, version: '0.6' });
  if (url.pathname === '/api/session' && request.method === 'GET') {
    const user = await authenticate(request, env);
    return user ? json(request, env, { user: { id: user.id, name: user.display_name } }) : json(request, env, { error: '請重新登入' }, 401);
  }
  if (request.method === 'GET' && ['/manifest.webmanifest','/icons/app-icon.svg','/icons/app-icon-180.png','/icons/app-icon-192.png','/icons/app-icon-512.png'].includes(url.pathname)) return env.ASSETS.fetch(request);
  if (url.pathname === '/api/place-location' && request.method === 'POST') {
    if (!(await authenticate(request, env))) return json(request, env, { error: '請重新登入' }, 401);
    if(Number(request.headers.get('Content-Length')||0)>4000)return json(request,env,{error:'內容過長'},413);
    return resolvePlace(request,env);
  }
  if (url.pathname === '/api/nearby' && request.method === 'POST') {
    if (!(await authenticate(request, env))) return json(request, env, { error: '請重新登入' }, 401);
    if (Number(request.headers.get('Content-Length') || 0) > 4000) return json(request, env, { error: '搜尋內容過長' }, 413);
    return nearby(request, env);
  }
  if (url.pathname === '/api/place-photo' && request.method === 'GET') {
    if (!(await authenticate(request, env))) return json(request, env, { error: '請重新登入' }, 401);
    return placePhoto(request, env);
  }
  if (url.pathname === '/auth.js' && request.method === 'GET') return env.ASSETS.fetch(request);
  if (url.pathname === '/api/login-options' && request.method === 'GET') {
    const { results } = await env.DB.prepare('SELECT id, pin_salt FROM users').run();
    return json(request, env, { users: results.map(user => ({ id: user.id, salt: user.pin_salt, iterations: PIN_ITERATIONS })) });
  }
  if (url.pathname === "/api/setup" && request.method === "POST") return setup(request, env);
  if (url.pathname === "/api/login" && request.method === "POST") return login(request, env);
  if (url.pathname === '/api/pin' && request.method === 'POST') {
    const user = await authenticate(request, env);
    if (!user) return json(request, env, { error: '請重新登入' }, 401);
    const { proof, salt, otherProofs } = await readJson(request);
    if (!/^[a-f0-9]{64}$/.test(proof || '') || !/^[a-f0-9]{32}$/.test(salt || '') || !Array.isArray(otherProofs) || otherProofs.length > 2 || !otherProofs.every(item => /^[a-f0-9]{64}$/.test(item.proof || ''))) return json(request, env, { error: '新 PIN 格式不正確' }, 400);
    const others = await env.DB.prepare('SELECT id, pin_hash FROM users WHERE id != ?1').bind(user.id).run();
    for (const other of others.results) if (secureEqual(await digestHex(otherProofs.find(item => item.id === other.id)?.proof || ''), other.pin_hash)) return json(request, env, { error: '請選擇另一組 PIN' }, 400);
    await env.DB.prepare('UPDATE users SET pin_salt = ?1, pin_hash = ?2 WHERE id = ?3').bind(salt, await digestHex(proof), user.id).run();
    return json(request, env, { ok: true });
  }
  if (url.pathname === '/api/logout' && request.method === 'POST') {
    const cookie = (request.headers.get('Cookie') || '').match(/(?:^|;\s*)tokyo_session=([a-f0-9]{64})(?:;|$)/)?.[1];
    if (cookie) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?1').bind(await digestHex(cookie)).run();
    const response = json(request, env, { ok: true });
    response.headers.set('Set-Cookie', 'tokyo_session=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0');
    return response;
  }
  const stateMatch = url.pathname.match(/^\/api\/state\/([a-z-]+)$/);
  if (stateMatch && STATE_KEYS.has(stateMatch[1])) {
    if (request.method === "GET") return getState(request, env, stateMatch[1]);
    if (request.method === "PUT") return putState(request, env, stateMatch[1]);
  }
  if (url.pathname.startsWith('/api/')) return json(request, env, { error: '找不到 API' }, 404);
  if (!(await authenticate(request, env))) {
    return request.headers.get('Accept')?.includes('text/html') || url.pathname === '/'
      ? new Response(loginPage.replace('<script>', '<script type="module">import { makeProofs } from "/auth.js";').replace('JSON.stringify({pin:new FormData(this).get(\'pin\')})', 'JSON.stringify({proofs:await makeProofs(new FormData(this).get(\'pin\'))})'), { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' } })
      : json(request, env, { error: '請先登入' }, 401);
  }
  if (env.ASSETS) {
    const asset = await env.ASSETS.fetch(request);
    const response = new Response(asset.body, asset);
    response.headers.set('Cache-Control', 'private, no-store');
    response.headers.set('X-Routebook-App', '1');
    // Older installed service workers still recognize this header.
    response.headers.set('X-Tokyo-App', '1');
    response.headers.set('X-Robots-Tag', 'noindex, nofollow');
    return response;
  }
  return json(request, env, { error: '找不到頁面' }, 404);
}

export default {
  async fetch(request, env) {
    try {
      const response = await handle(request, env);
      console.log(JSON.stringify({ message: "request", method: request.method, path: new URL(request.url).pathname, status: response.status }));
      return response;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      console.error(JSON.stringify({ message: "request failed", error: message, path: new URL(request.url).pathname }));
      const status = message === "BODY_TOO_LARGE" ? 413 : 500;
      return json(request, env, { error: status === 413 ? "資料過大" : "伺服器發生錯誤" }, status);
    }
  }
};
import { pbkdf2 } from 'node:crypto';
