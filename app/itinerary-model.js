// Original stops keep their original index ID so older text edits still apply.
export function buildDay(day, records = {}, hotelQuery = '') {
  const original = day.stops.map((stop, index) => ({ ...stop, id: `${day.id}:${index}` }));
  const additions = Object.entries(records)
    .filter(([id, value]) => id.startsWith(day.id + ':custom-') && value?.name && value?.query)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([id, value]) => ({ time: '', nameJa: '', description: '', tip: '', kind: 'visit', ...value, id }));
  const all = [...original.map(stop => ({ ...stop, ...records[stop.id], id: stop.id })), ...additions];
  const active = new Map(all.filter(stop => !stop.deleted).map(stop => [stop.id, stop]));
  const order = records[day.id + ':order']?.ids || [];
  const ids = [...new Set([...order, ...all.map(stop => stop.id)])];
  const stops = ids.filter(id => active.has(id)).map(id => active.get(id));
  stops.forEach((stop, index) => {
    const baseIndex = original.findIndex(item => item.id === stop.id);
    const previous = stops[index - 1];
    const base = original[baseIndex];
    if (base && base.query !== stop.query) delete stop.mapsUrl;
    const previousBase = original[baseIndex - 1];
    const unchanged = base && stop.query === base.query &&
      (!previous ? baseIndex === 0 : previous.id === previousBase?.id && previous.query === previousBase.query) &&
      (!stop.transportMode || stop.transportMode === base.transport?.mode);
    if (unchanged) { stop.transport = base.transport; return; }
    if (!previous && !hotelQuery) { stop.transport = null; return; }
    const mode = stop.transportMode || 'transit';
    stop.transport = {
      origin: previous?.query || hotelQuery,
      destination: stop.query,
      mode,
      label: mode === 'walking' ? '步行' : '大眾運輸',
      duration: '時間待確認',
      detail: `${previous?.name || '集合點'} → ${stop.name}`,
      changed: true,
    };
  });
  return { ...day, stops, removed: all.filter(stop => stop.deleted) };
}

export function moveStop(stops, id, direction) {
  const ids = stops.map(stop => stop.id);
  const index = ids.indexOf(id);
  const next = index + direction;
  if (index < 0 || next < 0 || next >= ids.length) return ids;
  [ids[index], ids[next]] = [ids[next], ids[index]];
  return ids;
}
