import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
const origin='https://trip.test';
const handlers={};const stores=new Map();
const absolute=value=>new URL(value.url||String(value),origin+'/').href;
const caches={
  async open(name){
    if(!stores.has(name))stores.set(name,new Map());
    const store=stores.get(name);
    return {async put(key,response){store.set(absolute(key),response.clone());},async match(key){return store.get(absolute(key))?.clone();}};
  },
  async keys(){return [...stores.keys()];},
  async delete(name){return stores.delete(name);},
  async match(key){for(const store of stores.values()){const found=store.get(absolute(key));if(found)return found.clone();}},
};
let mode='online';let claimed=false;
const fetcher=async request=>{
  if(mode==='offline')throw Error('network unavailable');
  const path=new URL(absolute(request)).pathname;
  if(mode==='signed-out'&&path==='/')return new Response('<html>登入</html>',{headers:{'Content-Type':'text/html'}});
  return new Response('cached '+path,{headers:{'X-Routebook-App':'1','Content-Type':path==='/'||path.endsWith('.html')?'text/html':'text/plain'}});
};
const context={URL,Response,Request,AbortSignal,Promise,console,caches,fetch:fetcher,self:{location:{href:origin+'/sw.js',origin,hostname:'trip.test'},addEventListener:(name,handler)=>handlers[name]=handler,skipWaiting(){},clients:{async claim(){claimed=true;},async matchAll(){return [];}}}};
vm.runInNewContext(await readFile(new URL('./sw.js',import.meta.url),'utf8'),context);
const event=async(name,extra={})=>{
 const pending=[];let reply;
 handlers[name]({...extra,waitUntil:promise=>pending.push(promise),respondWith:promise=>reply=promise});
 const result=reply?await reply:undefined;await Promise.all(pending);return result;
};
mode='signed-out';await event('install');
assert.equal(stores.size,0,'登入頁不得存成離線行程');
 await caches.open('tokyo-planner-shell-before-update');
 await event('activate');
 assert.equal(stores.has('tokyo-planner-shell-before-update'),true,'下載失敗仍可更新服務，並保留舊離線資料');
mode='online';await event('install');
await caches.open('routebook-shell-old');await caches.open('unrelated-cache');
await event('activate');
assert.equal(claimed,true);assert.equal(stores.has('unrelated-cache'),true);
assert.equal(stores.has('routebook-shell-old'),false);
assert.equal(stores.has('tokyo-planner-shell-before-update'),false);
let status;
await event('message',{data:{type:'CHECK_OFFLINE'},ports:[{postMessage:value=>status=value}]});
assert.equal(status.ready,true);
mode='offline';
const offline=await event('fetch',{request:new Request(origin+'/')});
assert.equal(offline.status,200);assert.equal(await offline.text(),'cached /');
const missing=await event('fetch',{request:new Request(origin+'/not-downloaded.jpg')});
assert.equal(missing.status,503,'缺少圖片不得回傳 index.html 假冒圖片');
const google=await event('fetch',{request:new Request(origin+'/api/nearby')});
assert.equal(google,undefined,'Google 與其他 API 不走離線快取');
await event('message',{data:{type:'DOWNLOAD_OFFLINE'},ports:[{postMessage:value=>status=value}]});
assert.equal(status.ready,false,'下載失敗應回覆失敗，保留原本快取');
mode='online';await event('message',{data:{type:'DOWNLOAD_OFFLINE'},ports:[{postMessage:value=>status=value}]});
assert.equal(status.ready,true,'使用者重新下載可以修復離線資料');
console.log('✓ 離線下載、登入頁排除、斷線回退、缺少圖片與下載重試通過');
