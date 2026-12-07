export const hotel = { name: '示範集合點：東京站', nameJa: '東京駅', query: 'Tokyo Station' };

// Fictional fixtures. These pairs are public landmarks, in display order.
const walks = [
  ['公園散步', '代代木公園', '代代木八幡宮'],
  ['河岸漫步', '木場公園', '東京都現代美術館'],
  ['書店街區', '神保町站', '小川廣場'],
  ['庭園探索', '新宿御苑', '新宿歷史博物館'],
  ['臨海散步', '台場海濱公園', '潮風公園'],
  ['街區建築', '清澄庭園', '深川江戶資料館'],
];
export const days = walks.map(([title, first, second], index) => ({
  id: `day-${index + 1}`, day: index + 1, date: `04/0${index + 1}`,
  isoDate: `2030-04-0${index + 1}`, weekday: '一二三四五六'[index],
  title, summary: '示範路線，可自由調整時間與停留地點。', tone: 'amber',
  stops: [first, second].map((name, i) => ({
    name, nameJa: '', query: name + ' 東京', time: i ? '14:00' : '10:00',
    kind: 'visit', description: '依現場情況安排參觀。', tip: '',
    transport: i ? { origin: first + ' 東京', destination: name + ' 東京',
      mode: 'walking', label: '步行', detail: first + ' → ' + name, duration: '請查看地圖' } : null,
  })),
}));
export const checklistGroups = [
  {id:'tickets',title:'票券',items:['確認入場方式']},
  {id:'before-trip',title:'出發前',items:['下載離線行程']},
  {id:'packing',title:'行李',items:['充電線','雨具']},
];
