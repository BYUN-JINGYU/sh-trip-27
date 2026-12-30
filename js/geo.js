/* 위치 계산과 지도 앱 연결
 * 폰 GPS는 WGS-84, 중국 지도 앱(고덕·애플 중국판)은 GCJ-02를 쓴다. 우리 지도는 WGS-84라 GPS를 그대로 찍고,
 * 바깥 지도 앱으로 넘길 때만 변환한다.
 */
'use strict';
const Geo = (() => {
  const A = 6378245, EE = 0.00669342162296594323, PI = Math.PI, RAD = PI / 180;

  const outside = (lat, lng) => lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271;
  function delta(lat, lng) {
    const x = lng - 105, y = lat - 35;
    let a = -100 + 2 * x + 3 * y + .2 * y * y + .1 * x * y + .2 * Math.sqrt(Math.abs(x));
    a += (20 * Math.sin(6 * x * PI) + 20 * Math.sin(2 * x * PI)) * 2 / 3;
    a += (20 * Math.sin(y * PI) + 40 * Math.sin(y / 3 * PI)) * 2 / 3;
    a += (160 * Math.sin(y / 12 * PI) + 320 * Math.sin(y * PI / 30)) * 2 / 3;
    let o = 300 + x + 2 * y + .1 * x * x + .1 * x * y + .1 * Math.sqrt(Math.abs(x));
    o += (20 * Math.sin(6 * x * PI) + 20 * Math.sin(2 * x * PI)) * 2 / 3;
    o += (20 * Math.sin(x * PI) + 40 * Math.sin(x / 3 * PI)) * 2 / 3;
    o += (150 * Math.sin(x / 12 * PI) + 300 * Math.sin(x / 30 * PI)) * 2 / 3;
    const r = lat * RAD, m = 1 - EE * Math.sin(r) ** 2, s = Math.sqrt(m);
    return [a * 180 / (A * (1 - EE) / (m * s) * PI), o * 180 / (A / s * Math.cos(r) * PI)];
  }
  /** WGS-84 → GCJ-02 (중국 지도 앱으로 넘길 때) */
  function toGcj(lat, lng) { if (outside(lat, lng)) return [lat, lng]; const [a, o] = delta(lat, lng); return [lat + a, lng + o]; }
  /** GCJ-02 → WGS-84 (오차 1m 안쪽까지 반복) */
  function toWgs(lat, lng) {
    if (outside(lat, lng)) return [lat, lng];
    let a = lat, o = lng;
    for (let i = 0; i < 5; i++) { const [x, y] = toGcj(a, o); a += lat - x; o += lng - y; }
    return [a, o];
  }

  function distance(a, b) {
    const dy = (b.lat - a.lat) * RAD, dx = (b.lng - a.lng) * RAD;
    const h = Math.sin(dy / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dx / 2) ** 2;
    return 2 * 6371008.8 * Math.asin(Math.sqrt(h));
  }
  function bearing(a, b) {
    const f = a.lat * RAD, g = b.lat * RAD, d = (b.lng - a.lng) * RAD;
    return (Math.atan2(Math.sin(d) * Math.cos(g), Math.cos(f) * Math.sin(g) - Math.sin(f) * Math.cos(g) * Math.cos(d)) / RAD + 360) % 360;
  }
  const DIR = ['북쪽', '북동쪽', '동쪽', '남동쪽', '남쪽', '남서쪽', '서쪽', '북서쪽'];
  const dirName = deg => DIR[Math.round(deg / 45) % 8];
  const distText = m => m < 50 ? '바로 앞' : m < 1000 ? Math.round(m / 10) * 10 + 'm' : (m / 1000).toFixed(m < 10000 ? 1 : 0) + 'km';
  /** 부모님 걸음 기준: 직선거리의 1.3배를 분당 60m로 */
  const walkMin = m => Math.max(1, Math.round(m * 1.3 / 60));

  const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const enc = encodeURIComponent;
  const links = {
    /** 고덕지도: 앱이 있으면 앱이, 없으면 웹이 열린다. 좌표는 직접 GCJ-02로 바꿔 넘긴다 */
    amap(p, mode = 'walk') { const [a, o] = toGcj(p.lat, p.lng); return `https://uri.amap.com/navigation?to=${o.toFixed(6)},${a.toFixed(6)},${enc(p.zh || p.name)}&mode=${mode}&coordinate=gaode&callnative=1`; },
    apple(p, mode = 'w') { const [a, o] = toGcj(p.lat, p.lng); return `https://maps.apple.com/?daddr=${a.toFixed(6)},${o.toFixed(6)}&dirflg=${mode}`; },
    appleName: p => `https://maps.apple.com/?q=${enc([p.zh, p.addr].filter(Boolean).join(' '))}`,
    /** 내 위치를 남에게 보낼 때 쓰는 링크. 문자 한 통(90바이트)에 들어가게 짧게 만든다. 변환은 고덕이 한다 */
    pin: (lat, lng) => `https://uri.amap.com/marker?position=${lng.toFixed(5)},${lat.toFixed(5)}&coordinate=wgs84`,
  };

  // ---- 실시간 위치
  const state = { pos: null, err: null, on: false, gcj: false, listeners: [] };
  let watchId = null, quiet = 0;
  // why: 'pos' 새 위치, 'err' 오류나 지연, 'turn' 나침반만 바뀜, 'start' 찾기 시작
  const emit = why => state.listeners.forEach(f => f(state, why));
  function start() {
    if (watchId != null) return;
    if (!navigator.geolocation) { state.err = 'unsupported'; emit('err'); return; }
    state.on = true; state.err = null; emit('start');
    // 아이폰은 위치 설정이 꺼져 있으면 오류도 없이 계속 기다릴 때가 있다
    quiet = setTimeout(() => { if (!state.err && !(state.pos && Date.now() - state.pos.t < 60000)) { state.err = 'quiet'; emit('err'); } }, 25000);
    watchId = navigator.geolocation.watchPosition(p => {
      let { latitude: lat, longitude: lng } = p.coords;
      if (state.gcj) [lat, lng] = toWgs(lat, lng);
      state.pos = { lat, lng, acc: p.coords.accuracy, t: Date.now(), heading: state.pos && state.pos.heading };
      if (p.coords.heading != null && !isNaN(p.coords.heading) && p.coords.speed > .7) state.pos.heading = p.coords.heading;
      state.err = null; emit('pos');
    }, e => {
      state.err = e.code === 1 ? 'denied' : e.code === 2 ? 'nosignal' : 'timeout';
      if (e.code === 1) { stop(); state.err = 'denied'; }
      emit('err');
    }, { enableHighAccuracy: true, maximumAge: 4000, timeout: 90000 });
  }
  function stop() { clearTimeout(quiet); if (watchId != null) navigator.geolocation.clearWatch(watchId); watchId = null; state.on = false; }

  /** 나침반. 아이폰은 버튼을 누른 순간에만 허락을 물을 수 있다 */
  let compassOn = false;
  async function compass() {
    if (compassOn || typeof DeviceOrientationEvent === 'undefined') return;
    try {
      if (DeviceOrientationEvent.requestPermission && await DeviceOrientationEvent.requestPermission() !== 'granted') return;
    } catch (_) { return; }
    compassOn = true;
    const on = e => {
      const h = e.webkitCompassHeading != null ? e.webkitCompassHeading : e.absolute && e.alpha != null ? 360 - e.alpha : null;
      if (h == null || !state.pos) return;
      const turn = screen.orientation ? screen.orientation.angle : 0, v = (h + turn + 360) % 360;
      if (state.pos.heading == null || Math.abs(((v - state.pos.heading + 540) % 360) - 180) > 4) { state.pos.heading = v; emit('turn'); }
    };
    addEventListener('ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation', on);
  }
  return { toGcj, toWgs, distance, bearing, dirName, distText, walkMin, links, isIOS, state, start, stop, compass, on: f => state.listeners.push(f) };
})();
if (typeof module !== 'undefined') module.exports = Geo;
