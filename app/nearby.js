export function distanceMeters(a,b) {
  const rad=n=>n*Math.PI/180;
  const h=Math.sin(rad(b.latitude-a.latitude)/2)**2+Math.cos(rad(a.latitude))*Math.cos(rad(b.latitude))*Math.sin(rad(b.longitude-a.longitude)/2)**2;
  return 6371000*2*Math.atan2(Math.sqrt(h),Math.sqrt(Math.max(0,1-h)));
}
export function locationProblem(location,now=Date.now()) {
  if (!location) return '請先按「即時定位」取得位置';
  if (!Number.isFinite(location.latitude)||!Number.isFinite(location.longitude)||Math.abs(location.latitude)>90||Math.abs(location.longitude)>180) return '定位資料無效，請重新定位';
  if (!Number.isFinite(location.accuracy)||location.accuracy<0||location.accuracy>100) return '定位精度不足，請開啟精確位置或到戶外重新定位';
  if (!Number.isFinite(location.timestamp)||now-location.timestamp>60000||location.timestamp>now+5000) return '位置已過期，請重新按「即時定位」';
  return '';
}
export async function searchNearby(category,center,radius,query='') {
  if (!query) { const problem=locationProblem(center); if(problem) throw Error(problem); }
  const response=await fetch('/api/nearby',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({category,radius,...(query?{query}:{latitude:center.latitude,longitude:center.longitude})}),signal:AbortSignal.timeout(25000)});
  if (!(response.headers.get('Content-Type')||'').includes('application/json')) throw Error('附近搜尋尚未連接後端服務');
  const data=await response.json();
  if (!response.ok) throw Error(data.error||'附近搜尋暫時無法使用');
  return data;
}
export function sortPlaces(places,sort='recommended',openOnly=false,cheapOnly=false) {
  const score=p=>(p.rating||0)*10+Math.min(Math.log10((p.userRatingCount||0)+1),3)*3-p.distance/100+(p.openNow===true?3:0);
  return places.filter(p=>(!openOnly||p.openNow===true)&&(!cheapOnly||['PRICE_LEVEL_FREE','PRICE_LEVEL_INEXPENSIVE'].includes(p.priceLevel))).sort((a,b)=>sort==='distance'?a.distance-b.distance:sort==='rating'?(b.rating||0)-(a.rating||0)||a.distance-b.distance:score(b)-score(a));
}
