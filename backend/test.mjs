import assert from "node:assert/strict";
import { derivePinHash, secureEqual, validItineraryRecords } from "./src/index.js";

const salt = "00112233445566778899aabbccddeeff";
const first = await derivePinHash("1234", salt);
const again = await derivePinHash("1234", salt);
const different = await derivePinHash("5678", salt);
const key = await crypto.subtle.importKey('raw', new TextEncoder().encode('1234'), 'PBKDF2', false, ['deriveBits']);
const legacyBits = await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:new Uint8Array(salt.match(/../g).map(hex=>parseInt(hex,16))),iterations:120000},key,256);
const legacyHex = Buffer.from(legacyBits).toString('hex');
const verifier = Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(legacyHex))).toString('hex');
assert.equal(first,verifier,'既有 PIN 的 PBKDF2 結果加驗證層後必須相容');

assert.equal(first, again, "相同 PIN 與 salt 應產生相同雜湊");
assert.equal(first.length, 64, "PIN 雜湊應為 256 位元");
assert.equal(secureEqual(first, again), true, "相同雜湊應驗證成功");
assert.equal(secureEqual(first, different), false, "不同 PIN 不得驗證成功");
assert.equal(secureEqual("aa", "aaaa"), false, "不同長度不得驗證成功");
assert.equal(validItineraryRecords({'day-1:0': {name:'有效',deleted:false,transportMode:'walking'},'day-1:order':{ids:['day-1:0']}}), true);
assert.equal(validItineraryRecords({'day-1:order':{ids:['day-2:0']}}), false, '排序不可引用別天');
assert.equal(validItineraryRecords({'day-1:order':{ids:['day-1:0','day-1:0']}}), false, '排序不可重複');
assert.equal(validItineraryRecords({'day-1:0':{mapsUrl:'javascript:bad'}}), false, '不可寫入任意連結');
assert.equal(validItineraryRecords({'day-1:0':{deleted:'true'}}), false);

console.log("✓ PIN PBKDF2 雜湊與固定時間比較測試通過");
