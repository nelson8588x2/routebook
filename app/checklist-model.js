// Original IDs never change, so existing checked states remain valid after edits.
export function buildChecklist(groups, records = {}) {
  const originalIds = new Set();
  const result = groups.map(group => ({...group,items:group.items.map(label=>{
    const id=`${group.id}:${label}`;originalIds.add(id);
    return {id,label,...records[id],groupId:group.id};
  })}));
  for(const [id,record] of Object.entries(records)) {
    if(originalIds.has(id)||!id.startsWith('custom-')||!record.label)continue;
    const group=result.find(group=>group.id===record.groupId);
    if(group)group.items.push({id,...record});
  }
  return result.map(group=>({...group,removed:group.items.filter(item=>item.deleted),items:group.items.filter(item=>!item.deleted)}));
}
