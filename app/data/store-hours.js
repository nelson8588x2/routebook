export const storeHours = {};
export const minutes=value=>{const [h,m]=value.split(':').map(Number);return h*60+m;};
export const clock=value=>`${String(Math.floor(value/60)).padStart(2,'0')}:${String(value%60).padStart(2,'0')}`;
export function openingPeriods(id,date){
 const info=storeHours[id];if(!info||!/^\d{4}-\d{2}-\d{2}$/.test(date))return [];
 const d=new Date(`${date}T00:00:00Z`);if(Number.isNaN(d.getTime())||d.toISOString().slice(0,10)!==date)return [];
 if(info.closedDates?.includes(date))return [];
 const weekday=d.getUTCDay();
 if(info.lastWednesdayClosed&&weekday===3&&new Date(d.getTime()+7*86400000).getUTCMonth()!==d.getUTCMonth())return [];
 return (info.dateOverrides?.[date]||info.overrides?.[weekday]||info.weekly[weekday]||[]).map(([open,close,lastOrder])=>({open:minutes(open),close:minutes(close),lastOrder:lastOrder?minutes(lastOrder):null}));
}
