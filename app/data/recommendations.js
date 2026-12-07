import { storeHours, openingPeriods, minutes, clock } from './store-hours.js';
export const recommendations = {};
const groups = {};
const queryGroups = new Map();
export function recommendationContext(day,stop){
 if(!day||!stop)return null;
 const date=day.isoDate;
 const times=stop.time.match(/\d{1,2}:\d{2}/g)||[];
 const window=times.map(minutes);let note='';
 if(/入場/.test(stop.time)||stop.kind==='train')return {date,note:'這段是預約入場或搭車時間，請看下一段的用餐推薦。'};
 if(window.length===0)return {date,note:'行程時間不明，請先設定抵達與離開時間。'};
 let [start,end]=window;
 if(/前/.test(stop.time)&&!end)return {date,note:'這段只有截止時間，沒有確定抵達時間；不預先推薦，避免趕車或白跑。'};
 if(stop.kind==='museum'&&end){start=end;end=start+60;note='參觀結束後的休息時段';}
 if(stop.kind==='flight'&&day.id==='day-1'){start+=90;end=start+30;note='入境後暫估；通關延誤請直接搭車';}
 if(!end){
   const index=day.stops.indexOf(stop);const next=day.stops[index+1];const nextTime=next?.time.match(/\d{1,2}:\d{2}/)?.[0];
   end=nextTime?Math.min(start+240,minutes(nextTime)-30):start+120;
 }
 return {date,start,end,note};
}
const walkBuffer={};
export function recommendationsFor(query,context=null){
 const group=groups[queryGroups.get(query)];
 if(!group)return null; // Edited/custom destinations never inherit recommendations by old stop ID.
 const items=[];const buffer=walkBuffer[queryGroups.get(query)]||20;
 if(context&&Number.isFinite(context.start)&&context.end>context.start){
  for(const id of group.ids){
   const item=recommendations[id];if(item.query===query)continue;
   const info=storeHours[id];if(!info)continue;
   const periods=openingPeriods(id,context.date);
   const stay=info.visitMinutes||(item.kind==='food'?45:15);
   const available=periods.map(p=>({from:Math.max(context.start+buffer,p.open),until:Math.min(context.end-stay,p.close-stay,p.lastOrder===null?Infinity:p.lastOrder-10)})).filter(p=>p.until>=p.from);
   if(!available.length)continue;
   const hours=periods.map(p=>`${clock(p.open)}–${clock(p.close)}${p.lastOrder===null?'':`（最後點餐 ${clock(p.lastOrder)}）`}`).join('、');
   const budget=info.budget;
   const budgetText=budget?(budget.lunch&&budget.lunch===budget.dinner?budget.lunch:Object.entries(budget).map(([period,value])=>`${period==='lunch'?'日間':'晚間'} ${value}`).join('／')):null;
   items.push({...item,id,hours,budget:budgetText,visitMinutes:stay,hoursNote:info.note||'',hoursSource:info.source||item.source,available:available.map(p=>p.from===p.until?clock(p.from):`${clock(p.from)}–${clock(p.until)}`).join('、')});
  }
 }
 const label=context&&Number.isFinite(context.start)&&context.end>context.start?`${context.date.slice(5).replace('-','/')} · ${clock(context.start)}–${clock(context.end)}`:'';
 return {...group,items,contextLabel:label,contextNote:context?.note||'',note:group.note};
}
