import assert from 'node:assert/strict';
const saved = new Map([
  ['tokyo-planner-v1:session', JSON.stringify({ token:'legacy-test-token', user:{ id:'offline-user', name:'旅人' } })],
]);
globalThis.localStorage = { getItem: key => saved.get(key) || null, setItem: (key, value) => saved.set(key, value), removeItem: key => saved.delete(key) };
globalThis.window = { dispatchEvent() {}, addEventListener() {} };
globalThis.document = { hidden: true, addEventListener() {} };
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });
const interval = globalThis.setInterval;
globalThis.setInterval = () => 0;
const { shared, synchronize, resolveSyncConflict, restoreSession } = await import('./sync.js');
globalThis.setInterval = interval;
assert.equal(shared.session.user.id,'offline-user');
assert.equal(saved.has('tokyo-planner-v1:session'),false);
assert.ok(!Object.hasOwn(JSON.parse(saved.get('routebook-v1:session')),'token'));
shared.pending.checklist = { mine: { id: 'op-1', value: true } };
let remote = { theirs: true };
let conflict = true;
globalThis.fetch = async (url, options) => {
  if (url.endsWith('itinerary-overrides')) return Response.json({ value: {}, version: 0 });
  if (options.method !== 'PUT') return Response.json({ value: remote, version: 3 });
  if (conflict) { conflict = false; remote = { ...remote, newer: true }; return Response.json({ error: 'conflict' }, { status: 409 }); }
  remote = JSON.parse(options.body).value;
  return Response.json({ ok: true, version: 4 });
};
await synchronize();
assert.deepEqual(remote, { theirs: true, newer: true, mine: true }, '衝突重試應保留另一支手機新增的項目');
assert.equal(Object.keys(shared.pending.checklist).length, 0);
shared.pending.checklist = { unchecked: { id: 'op-2', value: false } };
globalThis.fetch = async () => { throw Error('offline'); };
await synchronize();
assert.equal(shared.pending.checklist.unchecked.value, false, '失敗時取消勾選操作仍應保存');
shared.pending.checklist = {};
shared.pending['itinerary-overrides'] = { 'day-1:0': { id: 'edit', value: { name: '我的名稱' }, base: { name: '原名稱' } } };
let itinerary = { 'day-1:0': { name: '原名稱', tip: '同行者的新提醒' } };
globalThis.fetch = async (url, options) => {
  if (!url.endsWith('itinerary-overrides')) return Response.json({ value: {}, version: 0 });
  if (options.method !== 'PUT') return Response.json({ value: itinerary, version: 1 });
  itinerary = JSON.parse(options.body).value; return Response.json({ ok: true });
};
await synchronize();
assert.deepEqual(itinerary['day-1:0'], { name: '我的名稱', tip: '同行者的新提醒' }, '同一景點不同欄位必須合併');
shared.pending['itinerary-overrides'] = { 'day-1:0': { id: 'conflict', value: { name: '我的另一名稱' }, base: { name: '原名稱' } } };
await synchronize();
assert.equal(shared.conflicts.length, 1, '同欄位衝突必須等待使用者確認');
assert.equal(itinerary['day-1:0'].name, '我的名稱', '未確認前不可覆寫遠端');
await resolveSyncConflict(false);
assert.equal(shared.conflicts.length, 0);
assert.equal(itinerary['day-1:0'].name, '我的名稱', '選擇同行者版本後保留遠端');
assert.equal(shared.values['itinerary-overrides']['day-1:0'].tip, '同行者的新提醒');
console.log('✓ 同步衝突合併、取消勾選與失敗保留測試通過');

shared.session=null;
let cookieRequests=[];
globalThis.fetch=async(url,options)=>{
 cookieRequests.push({url,authorization:options.headers.Authorization});
 if(url.endsWith('/session'))return Response.json({user:{id:'cookie-user',name:'旅人'}});
 return Response.json({value:{},version:0});
};
await restoreSession();
assert.equal(shared.session.user.id,'cookie-user','主畫面 App 必須能只靠 Cookie 恢復同步');
await synchronize();
assert.ok(cookieRequests.every(r=>!r.authorization),'只有 Cookie 時不可送出 Bearer undefined');
assert.equal(shared.status,'已同步');
shared.session=null;
globalThis.fetch=async()=>Response.json({error:'請登入'},{status:401});
await restoreSession();
assert.equal(shared.session,null,'未登入 Cookie 不可建立假登入狀態');

shared.session={user:{id:'timeout-test'}};
shared.pending.checklist={pending:{id:'timeout-operation',value:true}};
globalThis.fetch=async()=>{throw new DOMException('request timed out','TimeoutError');};
await synchronize();
assert.equal(shared.status,'暫時無法連線・修改已保留');
assert.equal(shared.pending.checklist.pending.value,true,'逾時不可丟失修改');
assert.equal(shared.busy,false,'逾時後必須能重新同步');

shared.pending={};shared.values['checklist-items']={};shared.session={user:{id:'metadata-test'}};
const listItem='custom-11111111-1111-4111-8111-111111111111';
shared.pending['checklist-items']={[listItem]:{id:'list-edit',value:{label:'我的名稱'},base:{label:'原名稱',groupId:'packing',deleted:false}}};
let listRemote={[listItem]:{label:'原名稱',groupId:'packing',deleted:true}};
globalThis.fetch=async(url,options)=>{
 if(!url.endsWith('checklist-items'))return Response.json({value:{},version:0});
 if(options.method!=='PUT')return Response.json({value:listRemote,version:1});
 listRemote=JSON.parse(options.body).value;return Response.json({ok:true});
};
await synchronize();
assert.equal(listRemote[listItem].label,'我的名稱');
assert.equal(listRemote[listItem].deleted,true,'改名與同行者移除可以合併，不可復活項目');
assert.equal(Object.keys(shared.pending['checklist-items']).length,0);

shared.session={expiresAt:12345,user:{id:'traveler-1',name:'旅人一'}};
shared.pending={checklist:{mine:{id:'unsent-check',value:true}}};
shared.values['itinerary-overrides']={'day-1:0':{tip:'保留行程備註'}};
const preservedValues=JSON.stringify(shared.values),preservedPending=JSON.stringify(shared.pending);
globalThis.fetch=async(url,options)=>{
 assert.ok(url.endsWith('/session'));
 assert.equal(options.headers.Authorization,undefined);
 return Response.json({user:{id:'traveler-1',name:'示範旅人甲'}});
};
await restoreSession();
assert.equal(shared.session.user.name,'示範旅人甲','已登入手機能取得新姓名');
assert.equal(shared.session.expiresAt,12345);
assert.equal(JSON.stringify(shared.values),preservedValues,'更新姓名不改動行程或清單');
assert.equal(JSON.stringify(shared.pending),preservedPending,'更新姓名保留離線待同步修改');
const stableSession=shared.session;
await restoreSession();
assert.equal(shared.session,stableSession,'名稱沒有變更時不重建登入狀態，避免收合正在看的內容');
globalThis.fetch=async()=>{throw new TypeError('offline');};
await restoreSession();
assert.equal(shared.session,stableSession,'連線失敗保留帳號');
let finishRefresh;
globalThis.fetch=()=>new Promise(resolve=>{finishRefresh=resolve;});
const refreshing=restoreSession();
shared.session=null;
finishRefresh(Response.json({user:{id:'traveler-1',name:'示範旅人甲'}}));
await refreshing;
assert.equal(shared.session,null,'更新中的舊回應不能復活已登出的帳號');
shared.session={user:{id:'traveler-2',name:'旅人二'}};
globalThis.fetch=async()=>Response.json({error:'請重新登入'},{status:401});
await restoreSession();
assert.equal(shared.session,null,'過期登入交由正常登入流程處理');
assert.equal(JSON.stringify(shared.pending),preservedPending);
console.log('✓ 姓名更新、舊憑證清除、不重畫與登出競態測試通過');
