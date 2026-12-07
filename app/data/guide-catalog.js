export const guideNodes = {
  park: {id:'park', type:'park', name:'代代木公園', query:'代代木公園 東京', preview:'公園散步', info:'先在地圖確認入口，再安排散步時間。'},
};
export const guides = {
  walk: {title:'公園散步', intro:'示範如何把地點指南綁定到一站。', places:['park'], center:'park'},
};
// Bind a stop to a guide using its stable ID and its current map query.
const bindings = [{dayId:'day-1', stopId:'day-1:0', query:'代代木公園 東京', id:'walk'}];
export const isGuideFood = node => ['food', 'cafe', 'snack'].includes(node.type);
export const guideChildren = id => Object.values(guideNodes).filter(node => node.parentId === id);
export function guideForStop(day, stop) {
  const binding = bindings.find(b => b.dayId === day?.id && b.stopId === stop?.id && b.query === stop.query);
  return binding ? { ...guides[binding.id], id: binding.id } : null;
}
export function guidePlaceIds(guide) {
  const seen = new Set();
  function visit(id) {
    if (seen.has(id)) return;
    seen.add(id);
    const node = guideNodes[id];
    if (node.parentId) visit(node.parentId);
    guideChildren(id).forEach(child => visit(child.id));
  }
  [...(guide.entry ? [guide.entry] : []), ...(guide.shopping || []), ...(guide.food || []), ...(guide.places || [])].forEach(visit);
  return [...seen];
}
export function nearbyGuideChoices(day) {
  const seen = new Set();
  const choices = [];
  for (const stop of day.stops) {
    const guide = guideForStop(day, stop);
    const nodes = guide ? guidePlaceIds(guide).map(id => guideNodes[id]) : [];
    for (const place of [{ query: stop.query, name: nodes.find(n => n.query === stop.query)?.name || stop.name }, ...nodes]) {
      if (seen.has(place.query)) continue;
      seen.add(place.query);
      choices.push({ ...place, label: `${place.name}${place.floor ? `・${place.floor}` : ''}`, group: stop.name, stop });
    }
  }
  return choices;
}
