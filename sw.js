/* 인터넷이 없어도 열리게 앱 파일을 폰에 저장해 둔다.
 * VERSION과 RESCUE는 발행할 때 자동으로 채운다. VERSION이 바뀌면 폰이 새 파일을 받는다.
 * 저장 칸은 하나만 쓰고 덮어쓴다. 옛 칸을 지우는 도중에 앱이 꺼지면 다시 안 열리는 버그(WebKit 337323)를 피하려는 것이다.
 */
'use strict';
const VERSION = '12월 30일 e144';
const CACHE = 'sh27';
// 저장한 파일이 망가졌고 인터넷도 없을 때 보여 줄 화면. 호텔 중국어 주소와 비상 전화가 들어간다
const RESCUE = "<!DOCTYPE html><html lang=ko><meta charset=utf-8><meta name=viewport content=\"width=device-width\"><title>비상 안내<\/title><style>body{font:19px/1.55 system-ui;margin:24px;color:#11272c;background:#fff}h1{font-size:26px}h2{font-size:20px;margin:26px 0 6px}.z{font-size:27px;font-weight:700}a{color:#0c5561;font-size:22px;font-weight:700}<\/style><h1>저장한 일정을 열지 못했습니다<\/h1><p>인터넷에 연결한 뒤 이 화면을 다시 열어 주세요. 급하면 아래 호텔 주소를 택시 기사님께 보여 주세요.<\/p><div id=h><\/div><h2>비상 전화<\/h2><p><a href='tel:110'>경찰 110<\/a><\/p><p><a href='tel:120'>구급차 120<\/a><\/p><p><a href='tel:+8613816509503'>상하이 총영사관 긴급 전화 +86 138-1650-9503<\/a><\/p><p><a href='tel:+82232100404'>영사안전콜센터 +82 2-3210-0404<\/a><\/p><script>document.getElementById('h').innerHTML=[{\"id\":\"h1\",\"t\":\"시내 호텔 (3월 25일, 26일 2박)\",\"o\":[{\"id\":\"grand\",\"name\":\"그랜드 센트럴 호텔 상하이\",\"zh\":\"上海大酒店\",\"addr\":\"上海市黄浦区九江路505号\",\"tel\":\"+86 21-5353-8888\"}]},{\"id\":\"h2\",\"t\":\"마지막 밤 호텔 (3월 27일 1박)\",\"o\":[{\"id\":\"royalintl\",\"name\":\"로열 인터내셔널 호텔\",\"zh\":\"上海皇廷国际大酒店\",\"addr\":\"上海市浦东新区绣川路998号\",\"tel\":\"+86 21-5050-9500\"},{\"id\":\"grand3\",\"name\":\"그랜드 센트럴 호텔 상하이\",\"zh\":\"上海大酒店\",\"addr\":\"上海市黄浦区九江路505号\",\"tel\":\"+86 21-5353-8888\"},{\"id\":\"royalgarden\",\"name\":\"로열 가든 호텔\",\"zh\":\"上海皇廷花园酒店\",\"addr\":\"上海市浦东新区华夏东路1539号（地铁2号线华夏东路站4号口）\",\"tel\":\"+86 21-5029-9999\"},{\"id\":\"rezen\",\"name\":\"리청 화원 호텔\",\"zh\":\"上海丽呈花园酒店\",\"addr\":\"上海市浦东新区川沙新镇连民村179号53幢\",\"tel\":\"+86 21-2031-3333\"}]}].map(s=>{let c={};try{c=JSON.parse(localStorage.getItem('sh27.hotel.'+s.id))||{}}catch(e){}const e=x=>String(x||'').replace(/[&<>]/g,m=>'&#'+m.charCodeAt()+';'),o=c.pick==='own'?c.own||{}:s.o.find(x=>x.id===c.pick)||s.o[0];return `<h2>${s.t}: ${e(o.name)}<\/h2><p class=z lang=zh-Hans>您好，请送我去这里。<br>${e(o.zh)}<br>${e(o.addr)}<br>${e(o.tel)}<\/p>`}).join('')<\/script><\/html>";
const FILES = ['./', 'manifest.webmanifest', 'css/app.css', 'js/map.js', 'js/art.js', 'js/geo.js', 'js/app.js',
  'data/trip.json', 'data/guide.json', 'data/map.json', 'data/map-license.txt', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'trip.ics'];

// 모두 받아졌을 때만 한꺼번에 바뀐다. 하나라도 실패하면 전에 저장한 것이 그대로 남는다
const fill = () => caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))));
// 지금 저장된 일정의 버전. 저장된 것이 없으면 빈 글
const saved = async () => { try { return (await (await (await caches.open(CACHE)).match('data/trip.json')).json()).version || ''; } catch (_) { return ''; } };
self.addEventListener('install', e => e.waitUntil((async () => {
  // 발행 직후에는 중간 저장소가 옛 일정을 줄 때가 있다. 쓰던 것이 있으면 그대로 두고, 다음에 열 때 다시 받는다
  const t = await (await fetch(new Request('data/trip.json', { cache: 'reload' }))).json();
  if (t.version !== VERSION && await saved()) throw new Error('아직 옛 일정입니다: ' + t.version);
  await fill(); await self.skipWaiting();
})()));
// 앱이 열릴 때마다 부탁받는다. 저장한 파일이 지워졌거나 일정 버전이 어긋나 있으면 다시 채운다
self.addEventListener('message', e => { if (e.data === 'check') e.waitUntil(saved().then(v => v === VERSION ? null : fill())); });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

async function answer(req) {
  const page = req.mode === 'navigate';
  try {
    const c = await caches.open(CACHE), hit = await c.match(req, { ignoreSearch: true }) || (page && await c.match('./'));
    if (hit) return hit;
  } catch (_) { /* 저장소를 열지 못하면 인터넷에서 받는다 */ }
  try { return await fetch(req); }
  catch (e) { if (page && RESCUE) return new Response(RESCUE, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }); throw e; }
}
self.addEventListener('fetch', e => {
  // 날씨 예보처럼 다른 주소로 가는 요청은 건드리지 않는다
  if (e.request.method === 'GET' && new URL(e.request.url).origin === location.origin) e.respondWith(answer(e.request));
});
