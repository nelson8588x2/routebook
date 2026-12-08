import { checklistGroups, days, hotel } from "./data/itinerary.js";
import { photoCredits, placeDetails } from "./data/place-details.js";
import { shared, login, logout, synchronize, updateShared, changePin, resolveSyncConflict, restoreSession } from "./sync.js";
import { buildDay, moveStop } from './itinerary-model.js';
import { searchNearby, locationProblem, distanceMeters, sortPlaces } from './nearby.js';
import { buildChecklist } from './checklist-model.js';
import { wayfinding } from './data/wayfinding.js';
import { customsMessages, refundSteps, borderSources } from './data/border-guide.js';
import { guideNodes, guideChildren, isGuideFood, guideForStop, guidePlaceIds, nearbyGuideChoices } from './data/guide-catalog.js';
import { recommendationsFor, recommendationContext } from './data/recommendations.js';

const originalDays = structuredClone(days);
let lastRenderedSharedValues=JSON.stringify(shared.values);
let lastRenderedSession=shared.session;
const detailFor = stop => placeDetails[stop.query] || {intro:stop.description || '這是你們新增的地點，可從地圖確認地址與現場資訊。',highlights:[stop.tip || '出發前確認營業時間與交通。'],picks:['可以點「查看附近」找用餐與休息地點。']};
function applyEdits() {
  days.forEach((day, dayIndex) => {
    Object.assign(day, buildDay(originalDays[dayIndex], shared.values['itinerary-overrides'], hotel.query));
  });
}

const app = document.querySelector("#app");
const state = {
  border: null,
  borderLanguage: 'ja',
  borderLarge: false,
  tab: "trip",
  selectedDay: null,
  selectedStop: null,
  guideNode: null,
  guideTrail: [],
  guideCategories: {},
  nearbyReturn: null,
  managing: false,
  managingChecklist: false,
  notice: '',
  offlineStatus: '正在檢查離線資料…',
  offlineDownloading: false,
  location: null,
  locationStatus: "尚未取得定位",
  locationTracking: false,
  nearbyRadius: 500,
  nearbyCategory: '',
  nearbyResults: null,
  nearbyLoading: false,
  nearbyError: '',
  nearbySort: 'recommended',
  openOnly: false,
  cheapOnly: false,
  nearbyContext: "gps",
  nearbyDay: days[0].id,
  nearbyStop: days[0].stops[0].query
};

const safeUrl = value => { try { const url=new URL(value); return url.protocol==='https:' ? url.href : '#'; } catch { return '#'; } };
const icon = (name) => {
  const icons = {
    back: '<path d="m15 18-6-6 6-6"/><path d="M9 12h10"/>',
    calendar: '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    map: '<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3V6Z"/><path d="M9 3v15M15 6v15"/>',
    check: '<path d="m9 11 3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
    more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
    route: '<circle cx="6" cy="19" r="3"/><circle cx="18" cy="5" r="3"/><path d="M6 16V8a3 3 0 0 1 3-3h6"/>',
    locate: '<circle cx="12" cy="12" r="3"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2"/>',
    home: '<path d="m3 11 9-8 9 8"/><path d="M5 10v10h14V10M9 20v-6h6v6"/>',
    wifi: '<path d="M5 12.55a11 11 0 0 1 14 0M8.5 16a6 6 0 0 1 7 0M12 20h.01"/>',
    chevron: '<path d="m9 18 6-6-6-6"/>'
  };
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${icons[name]}</svg>`;
};

const escapeHtml = (value) => String(value).replace(/[&<>'"]/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;"
}[char]));

const mapsSearchUrl = (query) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
const directionsUrl = ({ origin, destination, mode }) =>
  `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(destination)}&travelmode=${encodeURIComponent(mode)}`;

const placeLink = (stop) => stop.mapsUrl || mapsSearchUrl(stop.query);

function header(title = "Routebook", subtitle = "示範行程") {
  return `<header class="topbar">
    <div>
      <p class="eyebrow">${escapeHtml(subtitle)}</p>
      <h1>${escapeHtml(title)}</h1>
    </div>
    <span class="status-pill">${escapeHtml(shared.session ? shared.status : '本機模式')}</span>
  </header>`;
}

function overview() {
  return `<main class="page page-overview">
    ${header()}
    <section class="hero-card">
      <div>
        <span class="hero-kicker">東京示範行程</span>
        <h2>六天，慢慢走。</h2>
        <p>每天只看最重要的安排，交通與細節需要時再展開。</p>
      </div>
      <div class="hero-mark" aria-hidden="true">旅</div>
    </section>
    <section class="section-heading">
      <div><p>行程總覽</p><h2>選一天查看</h2></div>
      <span>6 DAYS</span>
    </section>
    <div class="day-list">
      ${days.map((day) => `<button class="day-card tone-${day.tone}" data-day="${day.id}">
        <span class="day-number">DAY ${day.day}</span>
        <span class="day-date">${day.date}<small>週${day.weekday}</small></span>
        <span class="day-copy"><strong>${escapeHtml(day.title)}</strong><small>${escapeHtml(day.summary)}</small></span>
        <span class="day-arrow">${icon("chevron")}</span>
      </button>`).join("")}
    </div>
    <aside class="hotel-card">
      <div class="hotel-icon">${icon("home")}</div>
      <div><span>每日集合點</span><strong>${escapeHtml(hotel.name)}</strong><small>${escapeHtml(hotel.nameJa)}</small></div>
      <a href="${mapsSearchUrl(hotel.query)}" target="_blank" rel="noopener noreferrer" aria-label="在 Google Maps 開啟集合點">${icon("map")}</a>
    </aside>
  </main>`;
}

function transportCard(transport) {
  return `<details class="transport-card">
    <summary>
      <span class="transport-icon">${icon("route")}</span>
      <span><small>${escapeHtml(transport.label)} · ${escapeHtml(transport.duration)}</small><strong>${escapeHtml(transport.detail)}</strong></span>
      <span class="expand-word">展開 ▾</span>
    </summary>
    <div class="transport-detail">
      <p>${transport.changed ? '行程已調整，這段交通與所需時間請重新確認。' : 'Google Maps 會依當日班次建議路線，可能與上方預計搭乘的路線不同。'}</p>
      <a class="primary-button" href="${directionsUrl(transport)}" target="_blank" rel="noopener noreferrer">${icon("map")} 開啟這段路線</a>
    </div>
  </details>`;
}

function dayView(day) {
  return `<main class="page day-page tone-${day.tone}">
    <header class="day-header">
      <button class="icon-button" data-back aria-label="返回六天總覽">${icon("back")}</button>
      <div><p>DAY ${day.day} · ${day.date} 週${day.weekday}</p><h1>${escapeHtml(day.title)}</h1></div>
    </header>
    <section class="day-intro">
      <p>${escapeHtml(day.summary)}</p>
      <div class="stat-row"><span>${day.stops.length} 個行程點</span></div>
    </section>
    <details class="skyliner-guide"><summary><strong>今天的地圖</strong><span>選一站看位置，開啟導航</span></summary><div><p class="feature-note">依目前行程順序顯示；地圖需網路。</p><div class="map-stops">${day.stops.map((stop,index)=>`<button class="secondary-button" data-locate-place="${escapeHtml(stop.query)}">${index+1} · ${escapeHtml(stop.name)}</button>`).join('')}</div><div class="location-result" aria-live="polite"></div></div></details>
    ${day.id==='day-1'?'<button class="primary-button border-shortcut" data-border="arrival">出示海關說明</button>':''}
    ${day.id==='day-6'?'<aside class="border-reminder"><strong>離境提醒</strong><p>出發前查看官方指引。</p><button class="primary-button" data-border="refund">離境退稅流程</button></aside>':''}
    ${day.id==='day-1'?railGuideView():''}
    <div class="day-tools"><button class="secondary-button" data-manage>${state.managing ? '完成調整' : '調整行程'}</button>${state.managing ? `<button class="primary-button" data-add-stop="${day.id}">＋ 新增地點</button>` : ''}</div>
    ${state.notice ? `<p class="feature-note" role="status">${escapeHtml(state.notice)}</p>` : ''}
    ${!day.stops.length ? '<p class="feature-note">這天暫無行程。點「調整行程」新增地點，或從下方復原已移除的項目。</p>' : ''}
    <section class="timeline" aria-label="每日行程時間軸">
      ${day.stops.map((stop, index) => {
        const detail = detailFor(stop);
        return `${stop.transport ? transportCard(stop.transport) : ""}
        <article class="stop-card ${stop.kind === "optional" ? "is-optional" : ""}">
          <div class="timeline-dot"><span>${index + 1}</span></div>
          <div class="stop-content">
            <time>${escapeHtml(stop.time)}</time>
            <div class="stop-title-row">
              <div><h2>${escapeHtml(stop.name)}</h2><p class="jp-name">${escapeHtml(stop.nameJa)}</p></div>
              ${stop.kind === "optional" ? '<span class="optional-label">可省略</span>' : ""}
            </div>
            <p class="description">${escapeHtml(stop.description)}</p>
            ${stop.tip ? `<p class="tip"><strong>提醒</strong>${escapeHtml(stop.tip)}</p>` : ""}
            ${detail ? `<button class="place-preview" data-place-detail="${escapeHtml(stop.id)}">
              ${detail.photo ? `<img src="./assets/places/${detail.photo}" alt="" loading="lazy" />` : `<span aria-hidden="true">${icon("map")}</span>`}
              <span><small>地點介紹</small><strong>${detail.photo?'照片與遊覽重點':'介紹與行前提醒'}</strong></span>
              ${icon("chevron")}
            </button>` : ""}
            <div class="stop-actions">
              <a class="map-link" href="${placeLink(stop)}" target="_blank" rel="noopener noreferrer">${icon("map")} 地圖</a>
              <button class="map-link nearby-link" data-nearby-point="${escapeHtml(stop.query)}" data-nearby-day="${day.id}">${icon("locate")} 看附近</button>
            </div>
            ${state.managing ? `<div class="manage-actions" aria-label="調整 ${escapeHtml(stop.name)}">
              <button data-edit-stop="${stop.id}" data-edit-day="${day.id}">編輯</button>
              <button data-move-stop="${stop.id}" data-move-day="${day.id}" data-direction="-1" ${index === 0 ? 'disabled' : ''} aria-label="上移 ${escapeHtml(stop.name)}">上移</button>
              <button data-move-stop="${stop.id}" data-move-day="${day.id}" data-direction="1" ${index === day.stops.length - 1 ? 'disabled' : ''} aria-label="下移 ${escapeHtml(stop.name)}">下移</button>
              <button class="danger" data-remove-stop="${stop.id}" data-remove-day="${day.id}">移除</button>
            </div>` : ''}
          </div>
        </article>`;
      }).join("")}
    </section>
    ${day.removed.length ? `<details class="credits-card"><summary>已移除（${day.removed.length}）</summary><div>${day.removed.map(stop => `<div class="restore-row"><span>${escapeHtml(stop.name)}</span><button data-restore-stop="${stop.id}">復原</button></div>`).join('')}</div></details>` : ''}
    ${day.day < 6 ? `<a class="return-hotel" href="https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(hotel.query)}&travelmode=transit" target="_blank" rel="noopener noreferrer">${icon("home")} 從目前位置返回集合點</a>` : ""}
  </main>`;
}

async function loadPlaceLocation(button) {
  const host=button.closest('details,section');const result=host.querySelector('.location-result');
  host.querySelectorAll('[data-locate-place]').forEach(b=>b.disabled=true);
  result.textContent='正在確認位置…';
  try {
    const response=await fetch('/api/place-location',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({query:button.dataset.locatePlace}),signal:AbortSignal.timeout(15000)});
    const p=await response.json();if(!response.ok)throw Error(p.error||'暫時無法載入');
    if(!Number.isFinite(p.latitude)||!Number.isFinite(p.longitude))throw Error('地點座標無效');
    const coordinate=`${p.latitude},${p.longitude}`;
    result.innerHTML=`<h3>${escapeHtml(p.name)}</h3><p>${escapeHtml(p.address)}</p><iframe title="${escapeHtml(p.name)}的位置" loading="lazy" referrerpolicy="no-referrer" src="https://maps.google.com/maps?q=${encodeURIComponent(coordinate)}&amp;z=16&amp;output=embed"></iframe><a class="primary-button" href="https://www.google.com/maps/dir/?api=1&amp;destination=${encodeURIComponent(coordinate)}&amp;travelmode=walking" target="_blank" rel="noopener noreferrer">步行導航到這裡</a><details><summary>座標與地點確認</summary><p>${escapeHtml(coordinate)}</p><a href="${safeUrl(p.mapsUrl)}" target="_blank" rel="noopener noreferrer">在 Google Maps 確認地點</a><p class="feature-note">Google 地點定位不一定是入口；請配合上方入口指引。</p></details>${p.photo?`<details><summary>現場照片 · 協助認地標</summary><p class="feature-note">Google 店家照片可能包含室內與商品，請核對外觀；不是即時影像。</p><button class="secondary-button" data-wayfinding-photo>載入照片</button><div class="wayfinding-photo"></div></details>`:''}<p class="feature-note">Google Maps</p>`;
    if(p.photo){result.querySelector('[data-wayfinding-photo]').onclick=event=>{event.target.disabled=true;result.querySelector('.wayfinding-photo').innerHTML=`<img alt="${escapeHtml(p.name)}的 Google 地點照片" src="/api/place-photo?name=${encodeURIComponent(p.photo.name)}" loading="lazy"><p>${(p.photo.authorAttributions||[]).map(a=>`<a href="${safeUrl(a.uri)}" target="_blank" rel="noopener noreferrer">${escapeHtml(a.displayName||'照片作者')}</a>`).join('、')}</p>`;};}
  }catch(error){result.textContent=error.message||'請連上網路後重試';}
  finally{host.querySelectorAll('[data-locate-place]').forEach(b=>b.disabled=false);}
}

const guidePhotoCache = new Map();
const viewMemory = new Map();
const guideTypeName = node => ({ mall:'商場',museum:'展館',shop:'店家',food:'餐飲',snack:'外帶小吃',cafe:'甜點・咖啡',park:'公園',view:'觀景' }[node.type] || '地點');
function guidePhotoView(node) {
  const cached = guidePhotoCache.get(node.query);
  const photo = cached?.place?.photo;
  const url = node.photo || (photo ? '/api/place-photo?name='+encodeURIComponent(photo.name) : '');
  if (!url) return cached?.failed ? '<p>照片暫時無法載入，可從下方地圖查看。</p><button class="map-link" data-guide-photo-retry>重試照片</button>' : '<p class="feature-note">正在載入地點照片…</p>';
  const credit = node.photo ? `${escapeHtml(node.photoLabel||'官方介紹照片')} · <a href="${escapeHtml(safeUrl(node.source))}" target="_blank" rel="noopener noreferrer">來源</a>` : `Google Maps · ${(photo.authorAttributions||[]).map(a=>`<a href="${escapeHtml(safeUrl(a.uri))}" target="_blank" rel="noopener noreferrer">${escapeHtml(a.displayName||'照片作者')}</a>`).join('、')}`;
  return `<figure><img src="${escapeHtml(url)}" alt="${escapeHtml(node.name)}照片" loading="lazy"><figcaption>${credit}</figcaption></figure>`;
}
async function loadCurrentGuidePhoto() {
  const node = guideNodes[state.guideNode];
  if (!node || state.tab!=='trip' || state.border) return;
  const day=days.find(d=>d.id===state.selectedDay),stop=day?.stops.find(s=>s.id===state.selectedStop),guide=guideForStop(day,stop);
  if(!guide||!guidePlaceIds(guide).includes(node.id))return;
  if (!node.photo && !guidePhotoCache.has(node.query)) {
    guidePhotoCache.set(node.query, { pending:true });
    try {
      const response=await fetch('/api/place-location',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({query:node.query}),signal:AbortSignal.timeout(15000)});
      const place=await response.json();
      guidePhotoCache.set(node.query,response.ok&&place.photo ? {place} : {failed:true});
    } catch { guidePhotoCache.set(node.query,{failed:true}); }
  }
  const slot=app.querySelector(`[data-guide-photo="${node.id}"]`);
  if (!slot || state.tab!=='trip') return;
  slot.innerHTML=guidePhotoView(node);
  const img=slot.querySelector('img');
  if(img)img.onerror=()=>{slot.innerHTML='<p>照片暫時無法顯示，請從下方地圖查看。</p>';};
}
function guideRow(id) {
  const node=guideNodes[id],parent=guideNodes[node.parentId];
  const location=[parent?.name||node.location,node.floor].filter(Boolean).join('・');
  return `<button class="guide-row" data-guide-node="${id}" data-node-kind="${node.type}">${node.photo?`<img src="${escapeHtml(safeUrl(node.photo))}" alt="" loading="lazy">`:`<span class="guide-row-icon" aria-hidden="true">${icon(node.type==='mall'||node.type==='shop'?'home':'map')}</span>`}<span class="guide-row-text"><span class="guide-row-meta">${escapeHtml(guideTypeName(node))}${location?' · '+escapeHtml(location):''}</span><strong>${escapeHtml(node.name)}</strong><small>${escapeHtml(node.preview||node.pick||'點開看介紹與導航')}</small></span><span class="guide-row-arrow" aria-hidden="true">${icon('chevron')}</span></button>`;
}
function guideNearbyButton(node,day) {
  return `<button class="secondary-button" data-guide-nearby="${escapeHtml(node.query)}" data-nearby-day="${day.id}">找這裡附近</button>`;
}
function guidePersonalNotes(day,stop) {
  const baseline=originalDays.find(d=>d.id===day.id)?.stops[Number(stop.id.split(':')[1])];
  return ['description','tip'].filter(field=>stop[field]&&stop[field]!==baseline?.[field]).map(field=>stop[field]);
}
function guideOverview(day,stop,guide) {
  const category=state.guideCategories[guide.id]||guide.defaultCategory||'shopping';
  const notes=guidePersonalNotes(day,stop);
  const list=ids=>`<div class="guide-list">${ids.map(guideRow).join('')}</div>`;
  const food=guide.food||[],meals=food.filter(id=>guideNodes[id].type==='food'),snacks=food.filter(id=>guideNodes[id].type==='snack'),sweets=food.filter(id=>guideNodes[id].type==='cafe');
  return `<main class="page place-page tone-${day.tone}"><header class="day-header"><button class="icon-button" data-detail-back aria-label="返回 Day ${day.day} 行程">${icon('back')}</button><div><p>DAY ${day.day} · ${escapeHtml(stop.time)}</p><h1>${escapeHtml(guide.title)}</h1></div></header>
  <section class="detail-section guide-route"><h2>這段怎麼走</h2><p>${escapeHtml(guide.route || guide.title)}</p>${guide.alert?`<aside class="guide-personal"><strong>先留意</strong><p>${escapeHtml(guide.alert)}</p></aside>`:''}${notes.length?`<div class="guide-personal"><strong>你的行程備註</strong>${notes.map(n=>`<p>${escapeHtml(n)}</p>`).join('')}</div>`:''}<details class="guide-notes" data-details-key="guide-notes:${guide.id}"><summary>安排提醒</summary><p>${escapeHtml(guide.intro)}</p></details></section>
  ${guide.places?list(guide.places):`<div class="segmented guide-tabs" role="group" aria-label="慢逛內容分類"><button data-guide-category="shopping" aria-pressed="${category==='shopping'}" class="${category==='shopping'?'active':''}">逛街與景點</button><button data-guide-category="food" aria-pressed="${category==='food'}" class="${category==='food'?'active':''}">吃喝</button></div><section class="guide-content" aria-label="${category==='shopping'?'逛街與景點':'吃喝選項'}">${category==='shopping'?list(guide.shopping):`<p class="feature-note">正餐選一家即可，甜點依食量再選；列在這裡不代表每家都要去。</p>${meals.length?'<h2>正餐</h2>'+list(meals):''}${snacks.length?'<h2>外帶小吃</h2>'+list(snacks):''}${sweets.length?'<h2>咖啡與甜點</h2>'+list(sweets):''}`}</section>`}
  <section class="guide-discover"><p>以 ${escapeHtml(guideNodes[guide.center].name)} 為中心，找其他店家。</p>${guideNearbyButton(guideNodes[guide.center],day)}</section></main>`;
}
function guideNodeView(day,guide,node) {
  const parent=guideNodes[node.parentId],children=guideChildren(node.id);
  const entry=guide.entry===node.id&&!state.guideNode;
  const stop=entry?day.stops.find(s=>guideForStop(day,s)?.id===guide.id):null;
  const notes=stop?guidePersonalNotes(day,stop):[];
  const shopping=children.filter(n=>!isGuideFood(n)),food=children.filter(isGuideFood);
  const list=nodes=>`<div class="guide-list">${nodes.map(n=>guideRow(n.id)).join('')}</div>`;
  const links=(items)=>items.map(link=>`<a class="map-link" href="${escapeHtml(safeUrl(link.url))}" target="_blank" rel="noopener noreferrer">${escapeHtml(link.label)}</a>`).join('');
  return `<main class="page place-page guide-place tone-${day.tone}"><header class="day-header"><button class="icon-button" ${entry?'data-detail-back':'data-guide-back'} aria-label="${entry?`返回 Day ${day.day} 行程`:'返回上一頁'}">${icon('back')}</button><div><p>${stop?`DAY ${day.day} · ${escapeHtml(stop.time)}`:`${escapeHtml(guide.title)} · ${escapeHtml(guideTypeName(node))}`}</p><h1>${escapeHtml(node.name)}</h1></div></header>
  ${parent?`<button class="guide-parent" data-guide-node="${parent.id}">${escapeHtml(parent.name)} · ${escapeHtml(node.floor||'館內')} · ${parent.type==='museum'?'看展館資訊':'看商場資訊'}</button>`:node.location?`<p class="guide-location">${escapeHtml(node.location)}</p>`:''}
  ${notes.length?`<aside class="detail-section guide-personal"><strong>你的行程備註</strong>${notes.map(n=>`<p>${escapeHtml(n)}</p>`).join('')}</aside>`:''}
  <div class="guide-photo-slot" data-guide-photo="${node.id}">${guidePhotoView(node)}</div>
  <section class="detail-section"><h2>${isGuideFood(node)?'招牌與選擇':node.type==='museum'?'參觀重點':'逛什麼'}</h2>${node.pick?`<p>${escapeHtml(node.pick)}</p>`:''}${node.highlights?.length?`<ul>${node.highlights.map(text=>`<li>${escapeHtml(text)}</li>`).join('')}</ul>`:''}${node.hours?`<p><strong>營業時間</strong> ${escapeHtml(node.hours)}</p>`:''}${node.budget?`<p><strong>每人預算</strong> ${escapeHtml(node.budget)}</p>`:''}<p>${escapeHtml(node.info||'依現場公告與導航確認位置。')}</p><a class="primary-button" href="${mapsSearchUrl(node.query)}" target="_blank" rel="noopener noreferrer">地圖與導航</a>${node.from?`<a class="secondary-button" href="${escapeHtml(directionsUrl({origin:node.from,destination:node.query,mode:'walking'}))}" target="_blank" rel="noopener noreferrer">從前一地點步行前往</a>`:''}</section>
  ${children.length?`<section class="detail-section guide-members"><h2>館內重點</h2>${shopping.length?'<h3>購物</h3>'+list(shopping):''}${food.length?'<h3>吃喝</h3>'+list(food):''}</section>`:''}
  ${node.products?.length?`<section class="detail-section"><h2>${escapeHtml(node.productsTitle||'這次的購物目標')}</h2>${node.products.map(product=>`<article class="guide-product"><h3>${escapeHtml(product.name)}</h3><img src="${escapeHtml(safeUrl(product.photo))}" alt="${escapeHtml(product.name)}官方照片" loading="lazy"><p class="feature-note">官方商品照片 · <a href="${escapeHtml(safeUrl(product.source))}" target="_blank" rel="noopener noreferrer">來源</a></p><p>${escapeHtml(product.pick)}</p><p>${escapeHtml(product.info)}</p><div class="walk-links"><a class="map-link" href="${escapeHtml(safeUrl(product.source))}" target="_blank" rel="noopener noreferrer">商品資料</a>${links(product.links||[])}</div></article>`).join('')}</section>`:''}
  <section class="detail-section"><div class="walk-links"><a class="map-link" href="${escapeHtml(safeUrl(node.source))}" target="_blank" rel="noopener noreferrer">店家資料與公告</a>${links(node.links||[])}</div></section>
  <section class="guide-discover">${guideNearbyButton(node,day)}</section></main>`;
}
app.addEventListener('toggle',async event=>{
  const card=event.target;if(!card.matches?.('[data-walk-query]')||!card.open||card.dataset.loaded)return;
  card.dataset.loaded='true';const slot=card.querySelector('.walk-photo-slot');
  if(slot.querySelector('img')){slot.querySelector('img').onerror=()=>{slot.innerHTML='<p>照片暫時無法顯示，請點「地圖與照片」查看。</p>';};return;}
  try{
    const response=await fetch('/api/place-location',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({query:card.dataset.walkQuery}),signal:AbortSignal.timeout(15000)});
    const place=await response.json();if(!response.ok||!place.photo)throw Error();
    slot.innerHTML=`<figure><img src="/api/place-photo?name=${encodeURIComponent(place.photo.name)}" alt="${escapeHtml(place.name)}店家照片" loading="lazy"><figcaption>Google Maps · ${(place.photo.authorAttributions||[]).map(a=>`<a href="${safeUrl(a.uri)}" target="_blank" rel="noopener noreferrer">${escapeHtml(a.displayName||'照片作者')}</a>`).join('、')}</figcaption></figure>`;
    slot.querySelector('img').onerror=()=>{slot.innerHTML='<p>照片暫時無法顯示，請點「地圖與照片」查看。</p>';};
  }catch{slot.innerHTML='<p>照片需連線或已達查詢額度，請點「地圖與照片」查看。</p>';}
},true);

function curatedView(query,context) {
  if(context===undefined){const day=days.find(d=>d.id===state.selectedDay);context=recommendationContext(day,day?.stops.find(s=>s.id===state.selectedStop));}
  const group=recommendationsFor(query,context);if(!group)return '';
  const walking=destination=>`https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(query)}&destination=${encodeURIComponent(destination)}&travelmode=walking`;
  return `<details class="curated-section recommendation-list" data-details-key="recommendations:${escapeHtml(query)}"><summary>附近吃喝與店家 · ${group.items.length?`${group.items.length} 個時段合適選項`:'此時段無合適選項'}</summary><div>${group.contextLabel?`<p class="feature-note">${escapeHtml(group.contextLabel)} · 日本時間</p>`:''}${group.contextNote?`<p class="feature-note">${escapeHtml(group.contextNote)}</p>`:''}${group.items.length?`<p class="feature-note">${escapeHtml(group.note)}</p>`:'<p>目前沒有查到能配合這段行程、並留足步行與停留時間的推薦。時間不明時也不列出，避免白跑。</p>'}${group.items.map(place=>`<details class="walk-zone" data-walk-query="${escapeHtml(place.query)}"><summary><strong>${escapeHtml(place.name)}</strong><small>${place.kind==='food'?`食べログ ${place.rating.toFixed(2)} · `:'商品店 · '}${escapeHtml(place.pick)}</small></summary><div><p><strong>建議到店</strong> ${escapeHtml(place.available)}</p><p><strong>當日營業</strong> ${escapeHtml(place.hours)}</p>${place.budget?`<p><strong>每人預算</strong> ${escapeHtml(place.budget)}</p><p class="feature-note">食べログ用餐回報區間，非精確平均或固定套餐價。</p>`:''}${place.hoursNote?`<p class="feature-note">${escapeHtml(place.hoursNote)}</p>`:''}<div class="walk-photo-slot"><p>正在載入店家照片…</p></div><div class="walk-links"><a class="map-link" href="${escapeHtml(walking(place.query))}" target="_blank" rel="noopener noreferrer">從本點步行前往</a><a class="map-link" href="${safeUrl(place.hoursSource)}" target="_blank" rel="noopener noreferrer">營業資料${place.kind==='food'?'與預算來源':''}</a></div></div></details>`).join('')}<p class="feature-note">已按行程時段、例行營業與查得公告篩選，並預留步行、停留及點餐時間；非即時營業狀態，臨休、排隊與售完仍以現場為準。請參照來源。</p></div></details>`;
}
function placeDetailView(day, stop, detail) {
  const guide=guideForStop(day,stop);
  if(guide) {
    const node=guideNodes[state.guideNode];
    return node&&guidePlaceIds(guide).includes(node.id)?guideNodeView(day,guide,node):guide.entry?guideNodeView(day,guide,guideNodes[guide.entry]):guideOverview(day,stop,guide);
  }
  return `<main class="page place-page tone-${day.tone}">
    <header class="day-header place-topbar">
      <button class="icon-button" data-detail-back aria-label="返回 Day ${day.day} 行程">${icon("back")}</button>
      <div><p>DAY ${day.day} · 景點介紹</p><h1>${escapeHtml(stop.name)}</h1></div>
    </header>
    ${detail.photo ? `<figure class="place-hero">
      <img src="./assets/places/${detail.photo}" alt="${escapeHtml(detail.alt)}" />
      <figcaption>${escapeHtml(detail.alt)}</figcaption>
    </figure>` : ""}
    <section class="detail-section"><h2>怎麼找到這裡</h2>${wayfinding[stop.query]?`<p>${escapeHtml(wayfinding[stop.query].text)}</p><a class="map-link" href="${safeUrl(wayfinding[stop.query].source)}" target="_blank" rel="noopener noreferrer">官方入口指引</a>`:'<p>先核對地點名稱與外觀，再開啟導航前往。</p>'}<button class="secondary-button" data-locate-place="${escapeHtml(stop.query)}">看位置與現場照片</button><div class="location-result" aria-live="polite"></div></section>
    <section class="place-summary">
      <p>${escapeHtml(detail.intro)}</p>
      ${detail.source?`<a class="map-link" href="${escapeHtml(detail.source)}" target="_blank" rel="noopener noreferrer">地點資料與公告</a>`:''}
    </section>
    <section class="detail-section">
      <h2>遊覽重點</h2>
      <ul>${detail.highlights.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>
    </section>
    <section class="detail-section warm">
      <h2>順路建議</h2>
      <ul>${detail.picks.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>
    </section>
    <div class="detail-actions">
      <a class="primary-button" href="${placeLink(stop)}" target="_blank" rel="noopener noreferrer">${icon("map")} 開啟地圖</a>
      <button class="secondary-button" data-nearby-point="${escapeHtml(stop.query)}" data-nearby-day="${day.id}">${icon("locate")} 查看附近</button>
    </div>
  </main>`;
}

const categories = [
  ["餐廳", "restaurants"], ["咖啡甜點", "cafes"], ["便利商店", "convenience stores"],
  ["藥妝", "drugstores"], ["購物", "shopping"], ["景點", "tourist attractions"], ["廁所", "public toilets"]
];

function nearbyPage() {
  const selectedDay = days.find((day) => day.id === state.nearbyDay) || days[0];
  const choices=nearbyGuideChoices(selectedDay);
  const selectedChoice=choices.find(place=>place.query===state.nearbyStop)||choices[0];
  const selectedStop=selectedChoice?.stop;
  const point = state.nearbyContext === "gps" && state.location
    ? `${state.location.latitude},${state.location.longitude}`
    : selectedChoice?.query;
  const problem = state.nearbyContext === 'gps' ? locationProblem(state.location) : '';
  return `<main class="page">
    ${header("附近搜尋", "依目前位置或行程景點探索")}
    ${state.nearbyReturn?'<button class="map-link nearby-return" data-nearby-return>返回剛才的行程介紹</button>':''}
    <div class="segmented" role="group" aria-label="附近推薦定位來源">
      <button class="${state.nearbyContext === "gps" ? "active" : ""}" data-nearby-context="gps">目前位置</button>
      <button class="${state.nearbyContext === "day" ? "active" : ""}" data-nearby-context="day">行程景點</button>
    </div>
    ${state.nearbyContext === "gps" ? `<section class="location-card">
      <span class="location-icon">${icon("locate")}</span>
      <div><strong>${escapeHtml(state.locationStatus)}</strong><small>${state.location ? `精確度約 ${Math.round(state.location.accuracy)} 公尺${state.locationTracking ? '・持續更新' : '・最後取得的位置'}` : "按下即時定位後，允許手機提供位置"}</small></div>
      <button data-locate>${state.locationTracking ? '停止' : '即時定位'}</button>
    </section>${state.location ? `<a class="map-link" href="${mapsSearchUrl(`${state.location.latitude},${state.location.longitude}`)}" target="_blank" rel="noopener noreferrer">確認定位位置</a>` : ''}
    <div class="radius-picker" role="group" aria-label="附近搜尋直線範圍">${[300,500,800].map(radius=>`<button data-radius="${radius}" aria-pressed="${state.nearbyRadius === radius}">${radius} 公尺</button>`).join('')}</div>
    <p class="feature-note">搜尋中心：手機 GPS。僅顯示範圍內的直線距離；實際步行可能更遠，請先看步行導航。${problem ? `<br>${escapeHtml(problem)}` : ''}</p>` : `<div class="select-card">
      <label>選擇日期<select data-nearby-day>${days.map((day) => `<option value="${day.id}" ${day.id === state.nearbyDay ? "selected" : ""}>Day ${day.day}｜${day.title}</option>`).join("")}</select></label>
      <label>搜尋中心<select data-nearby-stop>${[...new Set(choices.map(p=>p.group))].map(group=>`<optgroup label="${escapeHtml(group)}">${choices.filter(p=>p.group===group).map(p=>`<option value="${escapeHtml(p.query)}" ${p.query===selectedChoice?.query?'selected':''}>${escapeHtml(p.label)}</option>`).join('')}</optgroup>`).join('')}</select></label><p class="feature-note">以 ${escapeHtml(selectedChoice?.label||'尚未選擇的地點')} 為中心；館內店家會標示樓層。</p>
      <small>也可以在行程中的任一景點直接點「看附近」。</small>
    </div>`}
    <section class="section-heading compact"><div><p>快速搜尋</p><h2>你現在需要什麼？</h2></div></section>
    ${state.nearbyContext !== 'gps' && !point ? '<p class="feature-note">這天沒有景點，請選擇其他日期或使用目前位置。</p>' : `<div class="category-grid">
      ${categories.map(([label, query]) => `<button class="category-search" data-nearby-search="${query}" ${problem || state.nearbyLoading ? 'disabled' : ''}><span>${escapeHtml(label.slice(0,1))}</span><strong>${escapeHtml(label)}</strong><small>查詢 ${state.nearbyRadius} 公尺內</small></button>`).join('')}
    </div>`}
    ${state.nearbyContext === 'day' ? `<div class="radius-picker" role="group" aria-label="景點周邊範圍">${[300,500,800].map(radius=>`<button data-radius="${radius}" aria-pressed="${state.nearbyRadius===radius}">${radius} 公尺</button>`).join('')}</div>` : ''}
    ${state.nearbyContext==='day'?curatedView(selectedChoice?.query,recommendationContext(selectedDay,selectedStop)):''}
    ${nearbyResultsView(problem)}
  </main>`;
}

function nearbyResultsView(problem) {
  if (state.nearbyLoading) return '<p class="feature-note" role="status">正在搜尋附近，請稍候…</p>';
  if (state.nearbyError) return `<p class="feature-note" role="alert">${escapeHtml(state.nearbyError)}。沒有顯示範圍外的店家。</p><a class="secondary-button" href="${mapsSearchUrl(state.nearbyContext === 'day' ? `${state.nearbyCategory || 'restaurants'} near ${state.nearbyStop}` : state.nearbyCategory || 'restaurants')}" target="_blank" rel="noopener noreferrer">改用 Google Maps 搜尋</a><p class="feature-note">備用搜尋不受上方 ${state.nearbyRadius} 公尺範圍限制。搜尋目前位置時，請確認地圖藍點在你身邊。</p>`;
  const results = state.nearbyResults;
  if (!results) return '<p class="feature-note">點選類別後向 Google Maps 查詢附近店家、評分與營業狀態；只在搜尋時傳送位置，不儲存定位紀錄。</p>';
  if (results.context !== state.nearbyContext || (results.context === 'gps' && (problem || distanceMeters(results.center, state.location)>100)) || (results.context === 'day' && results.query !== state.nearbyStop)) return '<p class="feature-note">搜尋位置已變動或過期，請重新點選類別。</p>';
  const label = categories.find(([,query])=>query===results.category)?.[0] || '店家';
  const places=sortPlaces(results.places,state.nearbySort,state.openOnly,state.cheapOnly);
  return `<section class="nearby-results"><h2>${label}・直線 ${results.radius} 公尺內</h2><p>搜尋中心：${escapeHtml(results.centerName)}</p>
    <div class="nearby-filters"><label>排序<select data-nearby-sort>${[['recommended','綜合推薦'],['distance','距離最近'],['rating','評分最高']].map(([value,label])=>`<option value="${value}" ${state.nearbySort===value?'selected':''}>${label}</option>`).join('')}</select></label><label><input type="checkbox" data-open-only ${state.openOnly?'checked':''}> 營業中</label><label><input type="checkbox" data-cheap-only ${state.cheapOnly?'checked':''}> 平價</label></div>
    ${places.length ? places.map(place=>`<article class="nearby-place"><div><h3>${escapeHtml(place.name)}</h3><p>直線約 ${place.distance} 公尺 · ${place.rating===null?'尚無評分':`★ ${place.rating}（${place.userRatingCount} 則）`}</p><p>${place.openNow===true?'營業中':place.openNow===false?'目前休息':'營業狀態未提供'}${place.priceLevel==='PRICE_LEVEL_INEXPENSIVE'?' · 平價':''}</p><details><summary>地址與營業時間</summary><p>${escapeHtml(place.address)}</p>${place.hours.length?place.hours.map(line=>`<p>${escapeHtml(line)}</p>`).join(''):'<p>營業時間未提供，請至 Google Maps 確認。</p>'}</details>${place.attributions.map(a=>`<small><a href="${escapeHtml(safeUrl(a.providerUri))}" target="_blank" rel="noopener noreferrer">${escapeHtml(a.provider)}</a></small>`).join('')}</div><a class="primary-button" href="${directionsUrl({origin:`${results.center.latitude},${results.center.longitude}`,destination:`${place.latitude},${place.longitude}`,mode:'walking'})}" target="_blank" rel="noopener noreferrer">查看步行路線</a><a class="map-link" href="${escapeHtml(place.mapsUrl)}" target="_blank" rel="noopener noreferrer">Google Maps 照片與詳情</a>${place.photo ? `<button class="secondary-button" data-place-photo="${escapeHtml(place.id)}">顯示店家照片</button>` : ''}<div data-photo-slot="${escapeHtml(place.id)}"></div></article>`).join('') : '<p>這個範圍及條件內暫無店家資料。可取消篩選或手動放大範圍，不會自動搜尋遠處店家。</p>'}
    <p class="google-attribution" translate="no">Google Maps</p><p class="feature-note">綜合排序考量評分、評價數、距離及營業狀態。平價篩選僅含 Google 有提供低價資訊的店家。營業資訊可能臨時變動；實際步行可能更遠，請以導航確認。</p></section>`;
}
let nearbyRequestId = 0;
async function loadNearby(category) {
  const problem = state.nearbyContext === 'gps' ? locationProblem(state.location) : '';
  if (problem) { state.nearbyError = problem; render(true); return; }
  const requestId = ++nearbyRequestId;
  const center = { ...state.location };
  const radius = state.nearbyRadius;
  const context = state.nearbyContext;
  const query = context === 'day' ? state.nearbyStop : '';
  state.nearbyError = ''; state.nearbyLoading = true; state.nearbyCategory = category; state.nearbyResults = null;
  render(true);
  try {
    const data = await searchNearby(category, center, radius, query);
    if (requestId === nearbyRequestId) state.nearbyResults = { ...data, radius, category, context, query };
  } catch (error) { if (requestId === nearbyRequestId) state.nearbyError = error.message; }
  finally { if (requestId === nearbyRequestId) { state.nearbyLoading = false; render(true); } }
}

const checklistKey = "routebook-checklist-v1";
const checkedItems = () => {
  let legacy = [];
  try { legacy = JSON.parse(localStorage.getItem(checklistKey) ?? localStorage.getItem('tokyo-planner-checklist-v1') ?? '[]'); } catch {}
  const items = new Set(Array.isArray(legacy) ? legacy : []);
  for (const [id, checked] of Object.entries(shared.values.checklist)) checked ? items.add(id) : items.delete(id);
  return items;
};

function railGuideView() {
  return '<details class="skyliner-guide"><summary>鐵路交通指南</summary><p>出發前確認起訖站、轉乘與末班車。</p><a href="https://www.keisei.co.jp/" target="_blank" rel="noopener noreferrer">京成電鐵官方資訊</a></details>';
}

function checklistPage() {
  const checked = checkedItems();
  const groups = buildChecklist(checklistGroups,shared.values['checklist-items']);
  const activeItems=groups.flatMap(group=>group.items);
  const total = activeItems.length;
  const completed=activeItems.filter(item=>checked.has(item.id)).length;
  return `<main class="page">
    ${header("旅行清單", `${completed} / ${total} 已完成`)}
    ${state.checklistNotice?`<p class="feature-note" role="status">${escapeHtml(state.checklistNotice)}</p>`:""}
    <div class="progress"><span style="width:${total?completed/total*100:0}%"></span></div>
    <div class="day-tools"><button class="secondary-button" data-manage-checklist>${state.managingChecklist?'完成調整':'調整清單'}</button><button class="primary-button" data-add-checklist="packing">＋ 新增項目</button></div>
    ${groups.map((group) => `<section class="check-group"><h2>${escapeHtml(group.title)}</h2>
      ${group.items.length?group.items.map(item=>`<div class="check-item-row"><label class="check-row ${checked.has(item.id)?'checked':''}"><input type="checkbox" data-check-id="${escapeHtml(item.id)}" ${checked.has(item.id)?'checked':''}/><span class="box">${icon('check')}</span><span>${escapeHtml(item.label)}</span></label>${state.managingChecklist?`<div class="check-edit-actions"><button data-edit-checklist="${escapeHtml(item.id)}">編輯</button><button class="danger" data-remove-checklist="${escapeHtml(item.id)}">移除</button></div>`:''}</div>`).join(''):'<p class="feature-note">這個分類還沒有項目。</p>'}
      ${state.managingChecklist?`<button class="map-link" data-add-checklist="${group.id}">＋ 新增${escapeHtml(group.title)}項目</button>`:''}
      ${group.removed.length?`<details class="removed-checklist"><summary>已移除（${group.removed.length}）</summary>${group.removed.map(item=>`<div class="restore-row"><span>${escapeHtml(item.label)}</span><button data-restore-checklist="${escapeHtml(item.id)}">復原</button></div>`).join('')}</details>`:''}
    </section>`).join("")}
    ${railGuideView()}
    <p class="feature-note">${escapeHtml(shared.session ? shared.status : '勾選已存於這台裝置。到「更多」登入，即可與同行者同步。')}</p>
  </main>`;
}


function editChecklistItem(id,groupId='packing') {
  const groups=buildChecklist(checklistGroups,shared.values['checklist-items']);
  const item=id?groups.flatMap(group=>group.items).find(item=>item.id===id):null;
  if(id&&!item)return;
  if(!id&&Object.keys(shared.values['checklist-items']||{}).length>=200) {state.checklistNotice='清單項目已達上限，請編輯或復原現有項目。';render(true);return;}
  state.checklistNotice='';
  const dialog=document.createElement('dialog');dialog.className='edit-dialog';
  dialog.innerHTML=`<form><h2>${id?'編輯清單項目':'新增清單項目'}</h2><label>項目名稱<input name="label" maxlength="200" value="${escapeHtml(item?.label||'')}" required /></label>${id?'':`<label>分類<select name="groupId">${checklistGroups.map(group=>`<option value="${group.id}" ${group.id===groupId?'selected':''}>${escapeHtml(group.title)}</option>`).join('')}</select></label>`}<button class="primary-button" type="submit">儲存</button><button class="secondary-button" type="button" data-cancel>取消</button><p role="status"></p></form>`;
  document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove());
  dialog.querySelector('[data-cancel]').onclick=()=>dialog.close();
  dialog.querySelector('form').onsubmit=event=>{
    event.preventDefault();const data=new FormData(event.target);const label=data.get('label').trim();
    if(!label){dialog.querySelector('[role="status"]').textContent='請填寫項目名稱';return;}
    updateShared('checklist-items',id||'custom-'+crypto.randomUUID(),id?{label}:{label,groupId:data.get('groupId'),deleted:false});
    dialog.close();render(true);
  };dialog.showModal();
}

function morePage() {
  return `<main class="page">
    ${header("更多", "安裝、離線與版本資訊")}
    <section class="account-card"><h2>入出境助手</h2><p>海關出示卡與回程退稅，離線也能閱讀。</p><button class="primary-button" data-border="arrival">入境海關說明</button><button class="secondary-button" data-border="refund">離境退稅流程</button></section>
    <section class="account-card">
      <h2>${shared.session ? escapeHtml(shared.session.user.name) : '與同行者共用'}</h2>
      <p>${escapeHtml(shared.status)}${Object.values(shared.pending).reduce((n,items)=>n+Object.keys(items).length,0) ? ` · ${Object.values(shared.pending).reduce((n,items)=>n+Object.keys(items).length,0)} 筆修改待同步` : ''}</p>
      ${shared.session ? '<button class="primary-button" data-sync>立即同步</button><button class="secondary-button" data-logout>登出</button>' : '<form data-login><label>你的 PIN<input name="pin" type="password" inputmode="numeric" pattern="[0-9]{4,8}" minlength="4" maxlength="8" autocomplete="current-password" required /></label><button class="primary-button" type="submit">登入</button><p data-login-error role="status"></p></form>'}
    </section>
    ${shared.session ? `<details class="credits-card"><summary>更換我的 PIN</summary><form data-change-pin class="account-card"><label>新 PIN（6–8 位數字）<input name="pin" type="password" inputmode="numeric" pattern="[0-9]{6,8}" autocomplete="new-password" required /></label><label>再輸入一次<input name="confirm" type="password" inputmode="numeric" autocomplete="new-password" required /></label><button class="primary-button">儲存新 PIN</button><p role="status"></p></form></details>` : ''}
    <section class="settings-card">
      <span>${icon("wifi")}</span><div><strong>離線行程</strong><p role="status">${escapeHtml(state.offlineStatus)}</p><p>地圖與附近店家需要網路；離線修改會在連線並登入後同步。</p><button class="secondary-button" data-offline-check ${state.offlineDownloading?'disabled':''}>${state.offlineDownloading?'下載中…':'重新下載離線資料'}</button></div>
    </section>
    <section class="settings-card">
      <span>${icon("home")}</span><div><strong>加入 iPhone 主畫面</strong><p>Safari 下方分享 →「加入主畫面」→「新增」。完成後會像 App 一樣獨立開啟。</p></div>
    </section>
    <section class="settings-card">
      <span>${icon("map")}</span><div><strong>導航原則</strong><p>App 保存預計路線；實際發車、月台與壅塞仍以 Google Maps 當日資訊為準。</p></div>
    </section>
    ${photoCredits.length ? `<details class="credits-card">
      <summary><span>照片來源與授權</span><small>Wikimedia Commons · ${photoCredits.length} 張</small></summary>
      <p class="feature-note">照片依原作者授權使用；僅縮小與版面顯示裁切。授權條款請見各來源頁。</p>
      <div>${photoCredits.map(([title, creator, license, url]) => `<a href="${url}" target="_blank" rel="noopener noreferrer"><strong>${escapeHtml(title)}</strong><span>${escapeHtml(creator)} · ${escapeHtml(license)}</span></a>`).join("")}</div>
    </details>` : ''}
    <p class="feature-note"><a href="/privacy" target="_blank" rel="noopener noreferrer">隱私政策</a> · <a href="/terms" target="_blank" rel="noopener noreferrer">使用條款</a></p><section class="version-card"><span>Routebook</span><strong>手機測試版 0.8</strong><small>行程與清單登入後共用 · 地圖需網路</small></section>
  </main>`;
}

function borderView() {
  const arrival=state.border==='arrival';
  return `<main class="page border-page ${state.borderLarge?'border-large':''}"><header class="day-header"><button class="icon-button" data-border-back aria-label="返回原畫面">${icon('back')}</button><h1>${arrival?'入境海關說明':'離境退稅流程'}</h1></header>${arrival?`
    <div class="border-languages" role="group" aria-label="說明語言">${[['ja','日本語'],['en','English'],['zh','中文']].map(([lang,label])=>`<button class="secondary-button" data-border-language="${lang}" aria-pressed="${state.borderLanguage===lang}">${label}</button>`).join('')}</div>
    <button class="secondary-button" data-border-large>${state.borderLarge?'一般大小':'放大出示'}</button>
    <article class="customs-message" lang="${state.borderLanguage==='zh'?'zh-Hant':state.borderLanguage}">${escapeHtml(customsMessages[state.borderLanguage])}</article>
    `:`<p class="border-reminder">依當地海關與商店公告確認辦理方式。</p><ol class="refund-steps">${refundSteps.map(([title,text])=>`<li><h2>${escapeHtml(title)}</h2><p>${escapeHtml(text)}</p></li>`).join('')}</ol>
    <details class="credits-card"><summary>官方資料</summary>${borderSources.map(([name,url])=>`<p><a href="${url}" target="_blank" rel="noopener noreferrer">${escapeHtml(name)}</a></p>`).join('')}</details>`}</main>`;
}

function bottomNav() {
  const items = [["trip", "calendar", "行程"], ["nearby", "map", "附近"], ["checklist", "check", "清單"], ["more", "more", "更多"]];
  return `<nav class="bottom-nav" aria-label="主要功能">${items.map(([id, glyph, label]) => `<button data-tab="${id}" class="${state.tab === id ? "active" : ""}">${icon(glyph)}<span>${label}</span></button>`).join("")}</nav>`;
}

function detailStateKey(el) {
  const own=el.dataset.walkQuery||el.dataset.detailsKey||el.querySelector('summary')?.textContent;
  const parent=el.parentElement.closest('details');
  return JSON.stringify([parent?detailStateKey(parent):null,own]);
}

function viewKey() {
  const day=days.find(d=>d.id===state.selectedDay),guide=guideForStop(day,day?.stops.find(s=>s.id===state.selectedStop));
  const category=state.guideCategories[guide?.id]||guide?.defaultCategory||'shopping';
  if(state.border)return JSON.stringify(['border',state.border]);
  if(state.tab==='nearby')return JSON.stringify(['nearby',state.nearbyContext,state.nearbyDay,state.nearbyStop]);
  return JSON.stringify([state.tab,state.selectedDay,state.selectedStop,state.guideNode,category]);
}
function captureView() {
  return {scroll:window.scrollY,expanded:new Set([...app.querySelectorAll('details[open]')].map(detailStateKey)),photoSlots:new Map([...app.querySelectorAll('details[data-walk-query][data-loaded]')].map(el=>[detailStateKey(el),el.querySelector('.walk-photo-slot')]))};
}
function navigate(update) {
  viewMemory.set(viewKey(),captureView());
  update();
  render();
}
function render(preserveScroll = false) {
  const remembered=preserveScroll?captureView():viewMemory.get(viewKey());
  const expanded=remembered?.expanded||new Set();
  const photoSlots=remembered?.photoSlots||new Map();
  applyEdits();
  lastRenderedSharedValues=JSON.stringify(shared.values);
  lastRenderedSession=shared.session;
  const previousScroll = remembered?.scroll||0;
  let content;
  if (state.tab === "trip") {
    const day = days.find((item) => item.id === state.selectedDay);
    const stop = day?.stops.find((item) => item.id === state.selectedStop);
    content = stop ? placeDetailView(day, stop, detailFor(stop)) : day ? dayView(day) : overview();
  }
  if (state.tab === "nearby") content = nearbyPage();
  if (state.tab === "checklist") content = checklistPage();
  if (state.tab === "more") content = morePage();
  if (state.border) content = borderView();
  const conflictNotice = shared.conflicts.length ? `<aside class="sync-conflict" role="alert"><p>你與同行者修改了相同欄位。其他修改已保留，這部分需要你確認。</p><button data-resolve-conflict="mine">保留我的修改</button><button data-resolve-conflict="theirs">採用同行者版本</button></aside>` : '';
  app.innerHTML = `<div class="app-shell">${conflictNotice}${content}${bottomNav()}</div>`;
  for(const el of app.querySelectorAll('details')) {
    const key=detailStateKey(el);
    const slot=photoSlots.get(key);
    if(slot){el.dataset.loaded='true';el.querySelector('.walk-photo-slot')?.replaceWith(slot);}
    if(expanded.has(key))el.open=true;
  }
  window.scrollTo({ top: previousScroll, behavior: "instant" });
  void loadCurrentGuidePhoto();
}

app.addEventListener("click", (event) => {

  const guideButton=event.target.closest('[data-guide-node]');
  if(guideButton) {
    const day=days.find(d=>d.id===state.selectedDay),stop=day?.stops.find(s=>s.id===state.selectedStop),guide=guideForStop(day,stop);
    if(guide&&guidePlaceIds(guide).includes(guideButton.dataset.guideNode))navigate(()=>{state.guideTrail.push(state.guideNode);state.guideNode=guideButton.dataset.guideNode;});
    return;
  }
  if(event.target.closest('[data-guide-back]')){navigate(()=>{state.guideNode=state.guideTrail.pop()||null;});return;}
  const category=event.target.closest('[data-guide-category]');
  if(category){
    const day=days.find(d=>d.id===state.selectedDay),stop=day?.stops.find(s=>s.id===state.selectedStop),guide=guideForStop(day,stop);
    if(guide&&['shopping','food'].includes(category.dataset.guideCategory))navigate(()=>{state.guideCategories[guide.id]=category.dataset.guideCategory;});
    return;
  }
  if(event.target.closest('[data-guide-photo-retry]')){const node=guideNodes[state.guideNode];if(node){guidePhotoCache.delete(node.query);void loadCurrentGuidePhoto();}return;}
  const guideNearby=event.target.closest('[data-guide-nearby]');
  if(guideNearby){
    navigate(()=>{
      state.nearbyReturn={selectedDay:state.selectedDay,selectedStop:state.selectedStop,guideNode:state.guideNode,guideTrail:[...state.guideTrail]};
      nearbyRequestId++;state.nearbyResults=null;state.nearbyError='';state.nearbyLoading=false;
      state.nearbyDay=guideNearby.dataset.nearbyDay;state.nearbyStop=guideNearby.dataset.guideNearby;state.nearbyContext='day';state.tab='nearby';
    });return;
  }
  if(event.target.closest('[data-nearby-return]')){
    navigate(()=>{Object.assign(state,state.nearbyReturn);state.nearbyReturn=null;state.tab='trip';});return;
  }

  const border=event.target.closest('[data-border]');
  if(border){state.border=border.dataset.border;state.borderLarge=false;render();return;}
  if(event.target.closest('[data-border-back]')){state.border=null;state.borderLarge=false;render();return;}
  const language=event.target.closest('[data-border-language]');
  if(language){state.borderLanguage=language.dataset.borderLanguage;render(true);return;}
  if(event.target.closest('[data-border-large]')){state.borderLarge=!state.borderLarge;render();return;}
  if(event.target.closest('[data-tab]')){state.border=null;state.borderLarge=false;}
  const locate=event.target.closest('[data-locate-place]');
  if(locate){loadPlaceLocation(locate);return;}
  if(event.target.closest('[data-manage-checklist]')){state.managingChecklist=!state.managingChecklist;render(true);return;}
  const addChecklist=event.target.closest('[data-add-checklist]');
  if(addChecklist){editChecklistItem(null,addChecklist.dataset.addChecklist);return;}
  const editChecklist=event.target.closest('[data-edit-checklist]');
  if(editChecklist){editChecklistItem(editChecklist.dataset.editChecklist);return;}
  const removeChecklist=event.target.closest('[data-remove-checklist]');
  if(removeChecklist){updateShared('checklist-items',removeChecklist.dataset.removeChecklist,{deleted:true});render(true);return;}
  const restoreChecklist=event.target.closest('[data-restore-checklist]');
  if(restoreChecklist){updateShared('checklist-items',restoreChecklist.dataset.restoreChecklist,{deleted:false});render(true);return;}
  if(event.target.closest('[data-offline-check]')) { void checkOffline(true); return; }
  const photoButton=event.target.closest('[data-place-photo]');
  if(photoButton) {
    const place=state.nearbyResults?.places.find(p=>p.id===photoButton.dataset.placePhoto);
    if(!place?.photo)return;
    const slot=photoButton.parentElement.querySelector('[data-photo-slot]');
    slot.innerHTML=`<figure class="nearby-photo"><img src="/api/place-photo?name=${encodeURIComponent(place.photo.name)}" alt="${escapeHtml(place.name)}的店家照片" /><figcaption>${(place.photo.authorAttributions||[]).map(a=>`<a href="${escapeHtml(safeUrl(a.uri))}" target="_blank" rel="noopener noreferrer">${escapeHtml(a.displayName||'照片作者')}</a>`).join(' · ')} · <a href="${escapeHtml(safeUrl(place.photo.googleMapsUri||place.mapsUrl))}" target="_blank" rel="noopener noreferrer">Google Maps 原始照片</a></figcaption></figure>`;
    slot.querySelector('img').onerror=()=>{slot.innerHTML='<p role="status">照片暫時無法載入或已達本月額度，請至 Google Maps 查看。</p>';};
    photoButton.remove();return;
  }
  const searchButton = event.target.closest('[data-nearby-search]');
  if (searchButton) { void loadNearby(searchButton.dataset.nearbySearch); return; }
  const radiusButton = event.target.closest('[data-radius]');
  if (radiusButton) { nearbyRequestId++; state.nearbyRadius = Number(radiusButton.dataset.radius); state.nearbyResults = null; state.nearbyError = ''; state.nearbyLoading = false; render(true); return; }
  const conflictButton = event.target.closest('[data-resolve-conflict]');
  if (conflictButton) { resolveSyncConflict(conflictButton.dataset.resolveConflict === 'mine'); return; }
  const editButton = event.target.closest('[data-edit-stop]');
  if (editButton) { openEditor(editButton.dataset.editDay, editButton.dataset.editStop); return; }
  if (event.target.closest('[data-manage]')) { state.managing = !state.managing; state.notice = ''; render(true); return; }
  const addButton = event.target.closest('[data-add-stop]');
  if (addButton) { openEditor(addButton.dataset.addStop); return; }
  const moveButton = event.target.closest('[data-move-stop]');
  if (moveButton) {
    const day = days.find(item => item.id === moveButton.dataset.moveDay);
    updateShared('itinerary-overrides', day.id + ':order', { ids: moveStop(day.stops, moveButton.dataset.moveStop, Number(moveButton.dataset.direction)) });
    state.notice = '順序已調整，請重新確認時間與交通。'; render(true); return;
  }
  const removeButton = event.target.closest('[data-remove-stop]');
  if (removeButton) { removeStop(removeButton.dataset.removeDay, removeButton.dataset.removeStop); return; }
  const restoreButton = event.target.closest('[data-restore-stop]');
  if (restoreButton) {
    const id = restoreButton.dataset.restoreStop;
    updateShared('itinerary-overrides', id, { deleted: false });
    state.notice = '已復原地點，請確認時間與順序。'; render(true); return;
  }
  if (event.target.closest('[data-sync]')) { void synchronize(); return; }
  if (event.target.closest('[data-logout]')) { logout(); return; }
  const dayButton = event.target.closest("[data-day]");
  const tabButton = event.target.closest("[data-tab]");
  const contextButton = event.target.closest("[data-nearby-context]");
  const nearbyPointButton = event.target.closest("[data-nearby-point]");
  const placeDetailButton = event.target.closest("[data-place-detail]");
  if (nearbyPointButton) {
    navigate(()=>{
      state.nearbyReturn=state.selectedDay?{selectedDay:state.selectedDay,selectedStop:state.selectedStop,guideNode:state.guideNode,guideTrail:[...state.guideTrail]}:null;
      nearbyRequestId++; state.nearbyResults=null; state.nearbyError=''; state.nearbyLoading=false;
      state.nearbyDay = nearbyPointButton.dataset.nearbyDay;
      state.nearbyStop = nearbyPointButton.dataset.nearbyPoint;
      state.nearbyContext = "day";
      state.tab = "nearby";
    });
    return;
  }
  if (placeDetailButton) { navigate(()=>{state.selectedStop=placeDetailButton.dataset.placeDetail;state.guideNode=null;state.guideTrail=[];});return; }
  if (event.target.closest("[data-detail-back]")) { navigate(()=>{state.selectedStop=null;state.guideNode=null;state.guideTrail=[];});return; }
  if (dayButton) { navigate(()=>{state.selectedDay=dayButton.dataset.day;state.selectedStop=null;state.guideNode=null;state.guideTrail=[];state.managing=false;state.notice='';});return; }
  if (event.target.closest("[data-back]")) { navigate(()=>{state.selectedDay=null;state.selectedStop=null;state.guideNode=null;state.guideTrail=[];});return; }
  if (tabButton) {
    if (tabButton.dataset.tab !== 'nearby') stopLocation();
    if (tabButton.dataset.tab === "nearby" && state.selectedDay) {
      const viewedDay = days.find((day) => day.id === state.selectedDay);
      state.nearbyDay = viewedDay.id;
      state.nearbyStop = viewedDay.stops.find(stop => stop.id === state.selectedStop)?.query || viewedDay.stops[0]?.query;
      state.nearbyContext = "gps";
    }
    if (tabButton.dataset.tab === 'nearby') state.nearbyContext = 'gps';
    state.guideNode=null;state.guideTrail=[];state.nearbyReturn=null;
    state.tab = tabButton.dataset.tab;
    state.selectedDay = null;
    state.selectedStop = null;
    render();
    return;
  }
  if (contextButton) { nearbyRequestId++; state.nearbyResults=null; state.nearbyError=''; state.nearbyLoading=false; if (contextButton.dataset.nearbyContext !== 'gps') stopLocation(); state.nearbyContext = contextButton.dataset.nearbyContext; render(); return; }
  if (event.target.closest("[data-locate]")) locateUser();
});

app.addEventListener("change", (event) => {
  if(event.target.matches('[data-nearby-sort]')) { state.nearbySort=event.target.value; render(true); return; }
  if(event.target.matches('[data-open-only]')) { state.openOnly=event.target.checked; render(true); return; }
  if(event.target.matches('[data-cheap-only]')) { state.cheapOnly=event.target.checked; render(true); return; }
  if (event.target.matches("[data-nearby-day]")) {
    nearbyRequestId++; state.nearbyResults=null; state.nearbyError=''; state.nearbyLoading=false; state.nearbyDay = event.target.value;
    state.nearbyStop = days.find((day) => day.id === state.nearbyDay).stops[0]?.query;
    render();
  }
  if (event.target.matches("[data-nearby-stop]")) { nearbyRequestId++; state.nearbyResults=null; state.nearbyError=""; state.nearbyLoading=false; state.nearbyStop = event.target.value; render(); }
  if (event.target.matches("[data-check-id]")) {
    const checked = checkedItems();
    event.target.checked ? checked.add(event.target.dataset.checkId) : checked.delete(event.target.dataset.checkId);
    localStorage.setItem(checklistKey, JSON.stringify([...checked]));
    updateShared('checklist', event.target.dataset.checkId, event.target.checked);
    const itemId = event.target.dataset.checkId;
    render(true);
    Array.from(app.querySelectorAll('[data-check-id]')).find(input => input.dataset.checkId === itemId)?.focus({ preventScroll: true });
  }
});

let locationWatch = null;
function stopLocation() {
  if (locationWatch !== null) navigator.geolocation.clearWatch(locationWatch);
  locationWatch = null;
  if (state.locationTracking) state.locationStatus = '定位已暫停';
  state.locationTracking = false;
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden && state.locationTracking) { stopLocation(); render(true); }
});
function locateUser() {
  if (state.locationTracking) { stopLocation(); render(true); return; }
  if (!("geolocation" in navigator)) {
    state.locationStatus = "這個瀏覽器不支援定位";
    render();
    return;
  }
  state.locationStatus = "正在取得位置…";
  state.locationTracking = true;
  render(true);
  locationWatch = navigator.geolocation.watchPosition(
    ({ coords, timestamp }) => {
      const previous = state.location;
      state.location = { latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy, timestamp };
      state.locationStatus = "已取得目前位置";
      const resultsMoved = state.nearbyResults?.context === 'gps' && distanceMeters(state.nearbyResults.center, state.location) > 100;
      const needsRefresh = !previous || Boolean(locationProblem(previous)) !== Boolean(locationProblem(state.location)) || Math.abs(previous.accuracy - coords.accuracy) > 20;
      // Preserve open photos, disclosures and filter controls during small GPS updates.
      if (resultsMoved || (needsRefresh && !app.querySelector('select:focus, input:focus, details[open], [data-photo-slot] img'))) render(true);
    },
    () => {
      stopLocation();
      state.locationStatus = "無法取得位置，請檢查 Safari 定位權限";
      render(true);
    },
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 15000 }
  );
}

function openEditor(dayId, id) {
  const day = days.find(day => day.id === dayId);
  if (!id && day.stops.length + day.removed.length >= 30) { state.notice = '每天最多保留 30 個地點（含已移除），請先編輯現有地點。'; render(true); return; }
  const stop = id ? day.stops.find(stop => stop.id === id) : { name: '', query: '', time: '', nameJa: '', description: '', tip: '', kind: 'visit' };
  const stopId = id || dayId + ':custom-' + crypto.randomUUID();
  const dialog = document.createElement('dialog');
  dialog.className = 'edit-dialog';
  dialog.innerHTML = `<form data-editor><h2>${id ? '編輯行程' : '新增地點'}</h2><p>修改會先存在本機；登入後同步給同行者。</p>
    ${[['name', '名稱'], ['query', '地點名稱或地址（用於導航）'], ['time', '時間，例如 10:00–11:00'], ['nameJa', '日文名稱'], ['description', '行程內容'], ['tip', '提醒']].map(([key, label]) => `<label>${label}<textarea name="${key}" maxlength="500" ${['name', 'query'].includes(key) ? 'required' : ''}>${escapeHtml(stop[key] || '')}</textarea></label>`).join('')}
    <label>前往此地的交通方式<select name="transportMode"><option value="">依原行程／大眾運輸</option><option value="transit">大眾運輸</option><option value="walking">步行</option></select></label>
    <p data-editor-error role="status"></p>
    <button class="primary-button" type="submit">儲存修改</button><button class="secondary-button" type="button" data-close>取消</button></form>`;
  dialog.querySelector('select').value = stop.transportMode || '';
  document.body.append(dialog);
  dialog.querySelector('[data-close]').onclick = () => dialog.close();
  dialog.addEventListener('close', () => dialog.remove());
  dialog.querySelector('form').onsubmit = event => {
    event.preventDefault();
    const value = Object.fromEntries([...new FormData(event.target)].map(([key, value]) => [key, value.trim()]));
    if (!value.name || !value.query) { dialog.querySelector('[data-editor-error]').textContent = '請填寫名稱與導航地點'; return; }
    const nextOrder = [...day.stops.map(stop => stop.id), stopId];
    const patch = id ? Object.fromEntries(Object.entries(value).filter(([field, text]) => text !== (stop[field] || ''))) : value;
    if (Object.keys(patch).length) updateShared('itinerary-overrides', stopId, patch);
    if (!id) updateShared('itinerary-overrides', dayId + ':order', { ids: nextOrder });
    state.notice = '已儲存，請確認時間與交通；新增地點會排在當天最後，可用上移調整。';
    dialog.close(); render(true);
  };
  dialog.showModal();
}
function removeStop(dayId, id) {
  const stop = days.find(day => day.id === dayId).stops.find(stop => stop.id === id);
  const dialog = document.createElement('dialog');
  dialog.className = 'edit-dialog';
  dialog.innerHTML = `<h2>移除這個地點？</h2><p>${escapeHtml(stop.name)}</p><p>會同步給同行者，之後仍可從「已移除」復原。</p><button class="primary-button" data-confirm-remove>移除地點</button><button class="secondary-button" data-cancel-remove>取消</button>`;
  document.body.append(dialog);
  dialog.addEventListener('close', () => dialog.remove());
  dialog.querySelector('[data-cancel-remove]').onclick = () => dialog.close();
  dialog.querySelector('[data-confirm-remove]').onclick = () => {
    updateShared('itinerary-overrides', id, { deleted: true });
    state.notice = '地點已移除，可從下方「已移除」復原。'; dialog.close(); render(true);
  };
  dialog.showModal();
}
app.addEventListener('submit', async event => {
  if (event.target.matches('[data-change-pin]')) {
    event.preventDefault();
    const form = event.target;
    const data = new FormData(form);
    const message = form.querySelector('[role="status"]');
    if (data.get('pin') !== data.get('confirm')) { message.textContent = '兩次輸入不相同'; return; }
    const button = form.querySelector('button'); button.disabled = true;
    try { await changePin(data.get('pin')); form.reset(); message.textContent = 'PIN 已更新'; }
    catch(error) { message.textContent = error.message; }
    finally { button.disabled = false; }
    return;
  }
  if (!event.target.matches('[data-login]')) return;
  event.preventDefault();
  const form = event.target;
  const button = form.querySelector('button'); button.disabled = true;
  try { await login(new FormData(form).get('pin')); render(true); }
  catch (error) { form.querySelector('[data-login-error]').textContent = error.message; button.disabled = false; }
});
window.addEventListener('trip-sync', () => {
  const nextValues=JSON.stringify(shared.values);
  const unchanged=nextValues===lastRenderedSharedValues && shared.session===lastRenderedSession;
  if(unchanged && state.tab!=='more' && !shared.conflicts.length && !app.querySelector('.sync-conflict')) {
    const status=app.querySelector('.status-pill');
    if(status)status.textContent=shared.session?shared.status:'本機模式';
    return;
  }
  if (state.tab === 'nearby' && !shared.conflicts.length && !app.querySelector('.sync-conflict')) {
    const status = app.querySelector('.status-pill');
    if (status) status.textContent = shared.session ? shared.status : '本機模式';
    return;
  }
  if (!document.querySelector('dialog[open]') && !app.querySelector('input:focus, textarea:focus, select:focus') && !app.querySelector('[data-login] button:disabled, [data-change-pin] button:disabled')) render(true);
});
render();
void restoreSession().then(synchronize);

async function checkOffline(download=false) {
  if(state.offlineDownloading)return;
  if(download && !navigator.onLine) { state.offlineStatus='目前離線，請連上網路後重新下載'; render(true); return; }
  if(!('serviceWorker' in navigator)) { state.offlineStatus='此瀏覽器不支援離線，請改用 Safari'; render(true); return; }
  state.offlineDownloading=download;
  if(download) { state.offlineStatus='正在下載行程與照片，請保持網路連線…'; render(true); }
  try {
    const registration=download
      ? await navigator.serviceWorker.register('./sw.js?v=0.7')
      : await navigator.serviceWorker.getRegistration();
    let worker=registration?.installing || registration?.waiting || registration?.active;
    if(!worker)throw Error('離線服務尚未啟動，請重新整理後重試');
    if(worker.state!=='activated')await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{worker.removeEventListener('statechange',changed);reject(Error('離線服務更新逾時，請稍後重試'));},25000);
      const changed=()=>{
        if(worker.state==='activated'||worker.state==='redundant') {
          clearTimeout(timer);worker.removeEventListener('statechange',changed);
          worker.state==='activated'?resolve():reject(Error('離線服務更新未完成，請稍後重試'));
        }
      };
      worker.addEventListener('statechange',changed);changed();
    });
    worker=registration.active || worker;
    const ready=await new Promise((resolve,reject)=>{
      const channel=new MessageChannel();
      const timer=setTimeout(()=>{channel.port1.close();reject(Error('離線服務沒有回應，請重新整理後再試'));},download?25000:5000);
      channel.port1.onmessage=event=>{clearTimeout(timer);channel.port1.close();event.data?.error?reject(Error(event.data.error)):resolve(event.data?.ready===true);};
      worker.postMessage({type:download?'DOWNLOAD_OFFLINE':'CHECK_OFFLINE'},[channel.port2]);
    });
    state.offlineStatus=ready?'已備妥：六天行程、景點照片與清單可離線查看':'離線資料未完整，請保持網路連線並重新開啟 App';
  }catch(error) { state.offlineStatus=error.message || '離線尚未備妥，請連上網路後重新開啟 App'; }
  state.offlineDownloading=false;
  if(state.tab==='more')render(true);
}
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message',event=>{
    if(event.data?.type==='OFFLINE_PREPARE_ERROR') {
      state.offlineStatus='離線下載未完成，舊資料已保留；請連網後按「重新下載離線資料」';
      if(state.tab==='more')render(true);
    }
  });
  navigator.serviceWorker.addEventListener('controllerchange',()=>void checkOffline());
  window.addEventListener('load',async()=>{
    try { await navigator.serviceWorker.register('./sw.js?v=0.7'); await navigator.serviceWorker.ready; await checkOffline(); }
    catch { state.offlineStatus='離線功能未能啟用，請檢查 Safari 網站儲存空間'; if(state.tab==='more')render(true); }
  });
}
