const categories={restaurants:['restaurant'],cafes:['cafe'],'convenience stores':['convenience_store'],drugstores:['drugstore','pharmacy'],shopping:['shopping_mall','department_store'],'tourist attractions':['tourist_attraction','museum'],'public toilets':['public_bathroom']};
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
export async function resolvePlace(request,env,fetcher=fetch) {
  let input;try{input=await request.json();}catch{return json({error:'地點格式不正確'},400);}
  if(typeof input?.query!=='string'||!input.query.trim()||input.query.length>500)return json({error:'請確認地點名稱'},400);
  if(!env.GOOGLE_PLACES_API_KEY)return json({error:'地點查詢暫時無法使用'},503);
  if(!await reserveUsage(env.DB,'resolve',200))return json({error:'本月地點查詢額度已用完，請開啟 Google Maps'},429);
  try {
    const response=await fetcher('https://places.googleapis.com/v1/places:searchText',{method:'POST',headers:{'Content-Type':'application/json','X-Goog-Api-Key':env.GOOGLE_PLACES_API_KEY,'X-Goog-FieldMask':'places.id,places.displayName,places.location,places.formattedAddress,places.photos'},body:JSON.stringify({textQuery:input.query,maxResultCount:1,languageCode:'zh-TW'}),signal:AbortSignal.timeout(10000)});
    if(!response.ok)throw Error();
    const p=(await response.json()).places?.[0];
    if(!p?.location)return json({error:'找不到地點，請確認名稱或地址'},404);
    return json({name:p.displayName?.text||input.query,address:p.formattedAddress||'',...p.location,photo:p.photos?.[0]||null,mapsUrl:`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(input.query)}&query_place_id=${encodeURIComponent(p.id)}`});
  }catch{return json({error:'地點查詢暫時無法使用，請開啟 Google Maps'},502);}
}
export async function placePhoto(request,env,fetcher=fetch) {
  if(!env.GOOGLE_PLACES_API_KEY)return json({error:'Google 尚未啟用'},503);
  const name=new URL(request.url).searchParams.get('name')||'';
  if(name.length>2000||!/^places\/[A-Za-z0-9_-]+\/photos\/[A-Za-z0-9_-]+$/.test(name))return json({error:'照片識別碼不正確'},400);
  if(!await reserveUsage(env.DB,'photos',400))return json({error:'本月照片額度已用完'},429);
  try {
    const url=new URL(`https://places.googleapis.com/v1/${name}/media`);
    url.searchParams.set('maxWidthPx','640');url.searchParams.set('key',env.GOOGLE_PLACES_API_KEY);
    const response=await fetcher(url,{signal:AbortSignal.timeout(10000)});
    const type=response.headers.get('Content-Type')||'';
    if(!response.ok||!type.startsWith('image/'))return json({error:'照片暫時無法取得'},502);
    return new Response(response.body,{headers:{'Content-Type':type,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
  }catch{return json({error:'照片暫時無法取得'},502);}
}
export async function reserveUsage(db,kind,limit,now=new Date()) {
  return !!await db.prepare('INSERT INTO places_usage (key, used) VALUES (?1, 1) ON CONFLICT(key) DO UPDATE SET used = used + 1 WHERE used < ?2 RETURNING used').bind(`${now.toISOString().slice(0,7)}:${kind}`,limit).first();
}
export function distanceMeters(a,b) {
  const rad=n=>n*Math.PI/180;
  const h=Math.sin(rad(b.latitude-a.latitude)/2)**2+Math.cos(rad(a.latitude))*Math.cos(rad(b.latitude))*Math.sin(rad(b.longitude-a.longitude)/2)**2;
  return 6371000*2*Math.atan2(Math.sqrt(h),Math.sqrt(Math.max(0,1-h)));
}
export function normalizePlaces(places,center,radius) {
  return places.filter(p=>p.displayName?.text&&Number.isFinite(p.location?.latitude)&&Number.isFinite(p.location?.longitude)&&!['CLOSED_PERMANENTLY','CLOSED_TEMPORARILY'].includes(p.businessStatus)).map(p=>({id:p.id,name:p.displayName.text,latitude:p.location.latitude,longitude:p.location.longitude,distance:Math.ceil(distanceMeters(center,p.location)),address:p.formattedAddress||'',rating:p.rating??null,userRatingCount:p.userRatingCount||0,openNow:p.currentOpeningHours?.openNow??null,hours:p.currentOpeningHours?.weekdayDescriptions||[],priceLevel:p.priceLevel||'',mapsUrl:`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.displayName.text)}&query_place_id=${encodeURIComponent(p.id)}`,photo:p.photos?.[0] || null,attributions:(p.attributions||[]).map(a=>({provider:a.provider||'',providerUri:a.providerUri||''}))})).filter(p=>p.distance<=radius).sort((a,b)=>a.distance-b.distance);
}
export async function nearby(request,env,fetcher=fetch) {
  if (!env.GOOGLE_PLACES_API_KEY) return json({error:'Google 附近搜尋尚未啟用，需先完成 API 金鑰設定',code:'PLACES_NOT_CONFIGURED'},503);
  let input;try{input=await request.json();}catch{return json({error:'搜尋格式不正確'},400);}
  const {category,radius,latitude,longitude,query}=input||{};
  if (!Object.hasOwn(categories,category)||![300,500,800].includes(radius)||(query?typeof query!=='string'||query.length>500:!Number.isFinite(latitude)||!Number.isFinite(longitude)||Math.abs(latitude)>90||Math.abs(longitude)>180)) return json({error:'請選擇有效的地點、類別與搜尋範圍'},400);
  const google=async(method,body,fields)=>{
    const response=await fetcher(`https://places.googleapis.com/v1/places:${method}`,{method:'POST',headers:{'Content-Type':'application/json','X-Goog-Api-Key':env.GOOGLE_PLACES_API_KEY,'X-Goog-FieldMask':fields},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
    if(!response.ok)throw Error('GOOGLE_UNAVAILABLE');return response.json();
  };
  try {
    let center={latitude,longitude};let centerName='目前位置';
    const coordinates=typeof query==='string'?query.trim().match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/):null;
    if(coordinates){
      center={latitude:Number(coordinates[1]),longitude:Number(coordinates[2])};
      if(Math.abs(center.latitude)>90||Math.abs(center.longitude)>180)return json({error:'景點座標無效'},400);
      centerName='行程指定座標';
    }else if(query){
      if(!await reserveUsage(env.DB,'resolve',200))return json({error:'本月景點定位額度已用完，請改用 Google Maps'},429);
      const resolved=await google('searchText',{textQuery:query,maxResultCount:1,languageCode:'zh-TW'},'places.displayName,places.location');
      if(!resolved.places?.[0]?.location)return json({error:'找不到這個景點，請確認行程中的地點名稱或地址'},404);
      center=resolved.places[0].location;centerName=resolved.places[0].displayName?.text||query;
    }
    if(!await reserveUsage(env.DB,'nearby',900))return json({error:'本月附近搜尋額度已用完，請改用 Google Maps'},429);
    const data=await google('searchNearby',{includedTypes:categories[category],maxResultCount:20,rankPreference:'DISTANCE',languageCode:'zh-TW',locationRestriction:{circle:{center,radius}}},'places.id,places.displayName,places.location,places.formattedAddress,places.businessStatus,places.rating,places.userRatingCount,places.currentOpeningHours,places.priceLevel,places.attributions,places.photos');
    return json({center,centerName,places:normalizePlaces(data.places||[],center,radius)});
  }catch{return json({error:'Google 搜尋暫時無法使用，請稍後重試或開啟 Google Maps'},502);}
}
