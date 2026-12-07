export async function deriveProof(pin, salt, iterations = 120000) {
  const bytes = new Uint8Array(salt.match(/.{2}/g).map(hex => Number.parseInt(hex, 16)));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes, iterations }, key, 256);
  return Array.from(new Uint8Array(bits), byte => byte.toString(16).padStart(2, '0')).join('');
}
export async function makeProofs(pin) {
  const response = await fetch('/api/login-options', { cache: 'no-store' });
  if (!response.ok) throw Error('登入服務暫時無法使用');
  const { users } = await response.json();
  return Promise.all(users.map(async user => ({ id: user.id, proof: await deriveProof(pin, user.salt, user.iterations) })));
}
