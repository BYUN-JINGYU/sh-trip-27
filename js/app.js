/* 여행 앱 화면.
 * 내용은 data/trip.json(일정, 장소, 호텔, 준비물)과 data/guide.json(해설)에 있다. 이 파일은 보여 주기만 한다.
 * 사람마다 바꾼 것(역할, 체크, 시간 변경, 내 서류)은 그 폰의 localStorage에만 남고 어디로도 보내지 않는다.
 */
'use strict';
(async () => {
  const $ = (s, r = document) => r.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const icon = Art.icon, WEB = $('meta[name="app-mode"]').content === 'web';
  const INSTALLED = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const UA = navigator.userAgent, INAPP = /KAKAOTALK|NAVER\(|Instagram|FBAN|FBAV| Line\//i.test(UA), SAMSUNG = /SamsungBrowser/i.test(UA);

  // ---- 저장
  const mem = {};
  const store = {
    get(k, d) { if (k in mem) return mem[k]; try { const v = localStorage.getItem('sh27.' + k); return v == null ? d : (mem[k] = JSON.parse(v)); } catch (_) { return d; } },
    set(k, v) { mem[k] = v; try { localStorage.setItem('sh27.' + k, JSON.stringify(v)); } catch (_) { /* 저장이 막힌 브라우저 */ } },
  };
  let role = store.get('role', WEB ? 'family' : null);
  const me = () => role === 'me';

  // ---- 데이터
  const load = async u => { const r = await fetch(u); if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); };
  let T, G;
  try { [T, G] = await Promise.all([load('data/trip.json'), load('data/guide.json')]); }
  catch (e) {
    $('#v-today').innerHTML = '<div class="sec"><h2>일정을 불러오지 못했습니다</h2><p>인터넷에 연결한 뒤 다시 열어 주세요. 한 번 열리고 나면 다음부터는 인터넷이 없어도 열립니다.</p></div>';
    throw e;
  }
  const guide = Object.fromEntries(G.guides.map(g => [g.id, g]));

  // ---- 시간. 일정의 시각은 현지 시각이고, 폰의 시간대와 상관없이 계산한다
  const q = new URLSearchParams(location.search);
  const skew = q.get('now') ? Date.parse(q.get('now').replace(' ', '+')) - Date.now() || 0 : 0;
  const now = () => Date.now() + skew;
  const OFF = { CN: '+08:00', KR: '+09:00' };
  const stamp = (date, t, tz) => Date.parse(`${date}T${t}:00${OFF[tz || 'CN']}`);
  const at = s => stamp(s.day.date, s.t, s.tz);
  const until = s => { if (!s.end) return at(s); const e = stamp(s.day.date, s.end, s.endtz || s.tz); return e; };
  const cnDate = ms => new Date(ms + 8 * 3600e3).toISOString().slice(0, 10);
  const mins = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  const hhmm = n => { n = (n + 1440) % 1440; return String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0'); };
  function clock(t) {
    if (me()) return t;
    const [h, m] = t.split(':').map(Number);
    return `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}시${m ? ` ${m}분` : ''}`;
  }
  const zone = z => ` <span class="chip gray">${z === 'KR' ? '한국' : '중국'} 시간</span>`;
  const span = s => {
    const t = `<span class="num">${clock(s.t)}`, a = s.tz || 'CN', b = s.endtz || a;
    if (s.end && me() && a !== b) return `${t}</span>${zone(a)} <span class="num">~ ${clock(s.end)}</span>${zone(b)}`;
    return `${t}${s.end && me() ? ` ~ ${clock(s.end)}` : ''}</span>${a === 'KR' ? zone(a) : ''}`;
  };
  const dur = m => m < 60 ? `${m}분` : `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ''}`;
  const dateKo = iso => { const [, m, d] = iso.split('-').map(Number); return `${m}월 ${d}일`; };
  const DOW = '일월화수목금토';
  const dow = iso => DOW[new Date(iso + 'T00:00:00Z').getUTCDay()];

  // ---- 호텔. 예약한 곳을 고르면 일정, 지도, 택시 카드가 함께 바뀐다
  function hotel(slot) {
    const h = T.hotels.find(x => x.id === slot), c = store.get('hotel.' + slot, {});
    const own = c.pick === 'own', hit = h.options.find(o => o.id === c.pick); // 새 버전에서 빠진 호텔을 골라 두었으면 아직 안 고른 것으로 본다
    const base = own ? { name: '직접 입력한 호텔', zh: '', addr: '', tel: '' } : hit || h.options[0];
    return { ...base, ...(c.own || {}), slot, kind: 'hotel', booked: own || !!hit || !!h.booked };
  }
  const place = id => {
    if (!id) return null;
    if (T.places[id]) return { id, ...T.places[id] };
    const h = T.hotels.find(x => x.id === id || hotel(x.id).id === id); // 일정은 h1로, 지도 표시는 고른 호텔의 id로 부른다
    return h ? { id: h.id, ...hotel(h.id) } : null;
  };
  /** 지금 돌아갈 호텔. 날짜로 고르면 호텔을 옮기는 날 0시부터 다음 호텔이 나오므로, 아직 안 끝난 일정 가운데 가장 가까운 호텔을 고른다 */
  const hotelToday = () => { const t = now(), s = T.days.flatMap(stopsOf).find(x => /^h\d$/.test(x.place || '') && until(x) > t); return hotel(s ? s.place : T.hotels[T.hotels.length - 1].id); };

  // ---- 일정과 내가 바꾼 것
  // 고친 내용에 그 일정의 제목(of)을 함께 적는다. 새 버전에서 같은 번호가 다른 일정이 되었으면 엉뚱한 데 붙지 않게 버린다
  const titleOf = id => (T.days.flatMap(d => d.stops).find(s => s.id === id) || {}).title;
  const edits = () => { const e = store.get('edits', { s: {}, add: [] }); return { s: Object.fromEntries(Object.entries(e.s).filter(([id, x]) => !x.of || x.of === titleOf(id))), add: e.add }; };
  const saveEdits = e => { for (const id in e.s) e.s[id].of = titleOf(id); store.set('edits', e); render(); };
  /** 추천이 아닌 호텔을 고르면 이동 수단과 안내 문구를 그 호텔에 맞춘다 */
  function fit(s) {
    for (const h of s.if ? T.hotels : []) { const o = s.if[h.id], id = hotel(h.id).id; if (o && id !== h.options[0].id) s = { ...s, ...(o[id] || o.other || {}) }; }
    return s;
  }
  function stopsOf(day) {
    const e = edits();
    return day.stops.map(s => ({ ...fit(s), ...(e.s[s.id] || {}), day })).filter(s => !s.off) // 고른 호텔에서는 하지 않는 일정
      .concat(e.add.filter(a => a.d === day.id).map(a => ({ ...a, own: true, day })))
      .sort((a, b) => at(a) - at(b));
  }
  const find = id => T.days.flatMap(stopsOf).find(s => s.id === id);
  function status() {
    const all = T.days.flatMap(stopsOf).filter(s => !s.skip && !s.opt), t = now(), first = at(all[0]), last = until(all[all.length - 1]);
    if (t < first - 4 * 3600e3) return { phase: 'before', days: Math.round((Date.parse(T.days[0].date) - Date.parse(new Date(t + 9 * 3600e3).toISOString().slice(0, 10))) / 864e5) };
    if (t > last + 3600e3) return { phase: 'after' };
    const past = all.filter(s => at(s) <= t), cur = past[past.length - 1] || null, next = all.find(s => at(s) > t) || null;
    // 하루의 마지막 일정 뒤에 '여유 있으면' 일정이 있으면 그것이 끝날 때까지 그날에 머문다
    const late = cur && next && next.day !== cur.day ? stopsOf(cur.day).filter(s => s.opt && !s.skip && at(s) > at(cur)).map(until) : [];
    const over = !!cur && t > Math.max(cur.end ? until(cur) : at(cur) + 40 * 6e4, ...late);
    // 하루 일정이 다 끝난 밤에는 다음 날 첫 일정을 보여 준다
    const overnight = !!(next && cur && next.day !== cur.day && over);
    return { phase: 'trip', cur, next, over, overnight, today: overnight ? next.day : (cur || next).day };
  }

  const run = { on: false }; // 화면을 검게 하고 위치를 계속 보내는 중인지
  const ui = { tab: 'today', day: 0, open: null, mapDay: 0, follow: false, folds: {} };
  /** 날이 바뀌면 오늘을 보고 있던 화면도 따라 넘어간다. 다른 날을 골라 보고 있었으면 그대로 둔다 */
  function syncDay() {
    const s = status(), i = s.phase === 'trip' ? T.days.indexOf(s.today) : -1;
    if (i < 0 || i === ui.now) return s;
    if (ui.now == null || ui.day === ui.now) { ui.day = i; ui.open = null; }
    if (ui.now == null || ui.mapDay === ui.now) ui.mapDay = i;
    ui.now = i; return s;
  }

  // ---- 공통 조각
  const btn = (act, ic, label, cls = '', data = '') => `<button class="btn ${cls}" data-act="${act}" ${data}>${ic ? icon(ic) : ''}<span>${label}</span></button>`;
  const link = (href, ic, label, cls = '') => `<a class="btn ${cls}" href="${esc(href)}" target="_blank" rel="noopener">${ic ? icon(ic) : ''}<span>${label}</span></a>`;
  const checkRow = (key, html) => { const on = !!store.get('done', {})[key]; return `<button class="check" role="checkbox" aria-checked="${on}" data-act="check" data-key="${esc(key)}"><span class="box">${icon('check')}</span><span class="lab">${html}</span></button>`; };
  const daysBar = (cur, act, extra = '') => T.days.map((d, i) => `<button class="${d.id}" data-act="${act}" data-i="${i}" aria-pressed="${i === cur}">${me() ? `${i + 1}일 ${d.dow}` : `${i + 1}일째`}</button>`).join('') + extra;
  // 사진: 설명, 촬영자, 이용 조건은 T.photos에 있다. 아직 받지 못한 사진은 자리를 비워 두지 않고 뺀다
  const PIC = T.photos || {}, noPic = new Set(), has = id => !!PIC[id] && !noPic.has(id), guidePics = id => (T.guidePics || {})[id] || { look: [] };
  // decoding="sync": 아이폰은 큰 그림을 나중에 풀어서, 화면을 새로 그릴 때마다 회색 칸이 잠깐 보인다
  const img = (id, cls = '') => `<img class="${cls}" src="${esc(PIC[id].src)}" alt="" width="${PIC[id].w}" height="${PIC[id].h}" loading="lazy" decoding="sync" style="object-position:${esc(PIC[id].pos)}" data-pic="${id}">`;
  const pic = (id, set, cls = '') => has(id) ? `<button class="pic ${cls}" data-act="photo" data-id="${id}" data-set="${set}" aria-label="${esc(PIC[id].t)}, 사진 크게 보기">${img(id)}<span>${esc(PIC[id].t)}</span></button>` : '';
  const pics = (ids, set, cls = '') => { const h = (ids || []).map(i => pic(i, set)).join(''); return h ? `<div class="pics ${cls}">${h}</div>` : ''; };
  // 주문할 메뉴: n은 세 명이 시킬 만큼이고, n이 없으면 더 시킬 것이다. 값은 내 화면에만 보인다
  const dish = (m, set) => `<li class="dish"><div><b>${esc(m.ko)}${m.n ? ` <span class="n">${esc(m.n)}</span>` : ''}</b><span class="zh" lang="zh-Hans">${esc(m.zh)}</span> <span>${esc(m.rd || '')}</span>${m.d ? `<small>${esc(m.d)}</small>` : ''}${me() && m.y ? `<small class="num">${esc(m.y)}</small>` : ''}</div>${pic(m.pic, set, 'thumb')}</li>`;
  function menuHtml(s) {
    if (!s.eat) return '';
    const set = 'day:' + s.day.id, L = s.eat.filter(m => m.n), M = s.eat.filter(m => !m.n), ul = a => `<ul>${a.map(m => dish(m, set)).join('')}</ul>`;
    return `<section class="menu">${L.length ? `<h3>${esc(s.eathead || '셋이서 이렇게 시킵니다')}</h3>${ul(L)}` : ''}${M.length ? `<h3>${L.length ? '더 드시고 싶으면' : '이런 것을 고릅니다'}</h3>${ul(M)}` : ''}${s.eatnote ? `<p class="fine">${esc(s.eatnote)}</p>` : ''}${s.eat.some(m => has(m.pic)) ? '<p class="fine">음식 사진은 대부분 다른 식당에서 찍은 같은 음식입니다. 사진을 누르면 설명이 나옵니다.</p>' : ''}${L.length ? `<div class="btns">${btn('order', 'food', '직원에게 보여주기', '', `data-id="${s.id}"`)}</div>` : ''}</section>`;
  }
  // 길에서 만나는 이야기: 음식, 건물, 조각, 물건, 말의 유래. 중국어 낱말은 누르면 소리로 들려준다
  const tall = id => PIC[id] && PIC[id].h > PIC[id].w * 1.1 ? 'tall' : ''; // 세로 사진은 자르지 않고 길게 보인다
  const tale = (x, set) => `<li class="tale">${pics([x.pic], set, tall(x.pic))}<div class="tk"><span class="chip">${esc(x.k)}</span>${x.zh ? `<button class="hear" data-act="sayzh" data-t="${esc(x.zh)}" aria-label="${esc(x.rd)}, 중국어로 듣기">${icon('speak')}<span class="zh" lang="zh-Hans">${esc(x.zh)}</span> <span>${esc(x.rd)}</span></button>` : ''}</div><h4>${esc(x.t)}</h4><p>${esc(x.p)}</p></li>`;
  const PLAY = on => icon(on ? 'stop' : 'speak') + `<span>${on ? '멈추기' : '소리로 듣기'}</span>`, SRC = '#sheet .story h2, #sheet .story h4, #sheet .story p';
  const talesHtml = s => { const src = `#s-${s.id} .tale h4, #s-${s.id} .tale p`; return s.tales ? `<section class="tales"><div class="th"><h3>알고 보면 재미있는 이야기</h3><button class="btn small line" data-act="play" data-src="${src}">${PLAY(Speech.on && Speech.src === src)}</button></div><ul class="tl">${s.tales.map(x => tale(x, 'day:' + s.day.id)).join('')}</ul><div class="btns keep">${btn('fold', '', '이 일정 접기', 'line', `data-id="${s.id}"`)}</div></section>` : ''; };
  const credit = p => `사진: ${esc(p.by)}, ${esc(p.when)}. ${p.licurl ? `<a href="${esc(p.licurl)}" target="_blank" rel="noopener">${esc(p.lic)}</a>` : esc(p.lic)}`;
  /** 괄호 뒤의 조사를 괄호에 붙여 둔다. 그러지 않으면 '루쉰(鲁迅)도'의 '도' 한 글자가 다음 줄 맨 앞에 떨어진다. 보이지 않는 글자(U+2060)이고 소리로 읽을 때는 뺀다 */
  const tie = root => { const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); while (w.nextNode()) if (/\)[가-힣]/.test(w.currentNode.data)) w.currentNode.data = w.currentNode.data.replace(/\)(?=[가-힣])/g, ')\u2060'); };
  /** 새로 그릴 때 이미 뜬 사진은 그대로 옮겨 쓴다. 1분마다 사진이 깜빡이지 않게 하려는 것이다 */
  function paint(v, html) {
    const old = [...v.querySelectorAll('img[data-pic]')].filter(i => i.naturalWidth);
    v.innerHTML = html; tie(v);
    for (const i of v.querySelectorAll('img[data-pic]')) { const k = old.findIndex(o => o.src === i.src); if (k >= 0) i.replaceWith(old.splice(k, 1)[0]); }
  }
  /** 짧은 안내. 창(모달)은 맨 위 층에 떠서 바깥의 글을 가리므로, 팝오버로 띄워 창보다 위에 보이게 한다 */
  function toast(t) { const el = $('#toast'); if (el.showPopover) { el.popover = 'manual'; if (el.matches(':popover-open')) el.hidePopover(); el.showPopover(); } el.textContent = t; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), 3200); }
  const distTo = p => p && p.lat && Geo.state.pos ? Geo.distance(Geo.state.pos, p) : null;
  function distLine(p) {
    const d = distTo(p); if (d == null || d > 60000) return '';
    const old = Math.floor((Date.now() - Geo.state.pos.t) / 6e4), when = old >= 2 ? ` (${old}분 전 위치 기준)` : '';
    return (d < 50 ? '바로 앞에 있습니다' : `여기서 ${Geo.dirName(Geo.bearing(Geo.state.pos, p))}으로 ${Geo.distText(d)}${d < 3000 ? `, 걸어서 약 ${Geo.walkMin(d)}분` : ''}`) + when;
  }

  /** 지도 위의 점 하나: 일정의 장소나 부모님이 보낸 위치 */
  // 가족 위치: 앱끼리 주고받은 것(FAM)이 있으면 그것을, 없으면 메시지로 받아 붙여 넣은 것을 쓴다
  const FAM = WEB || typeof Family === 'undefined' ? null : Family, names = { mom: '엄마', dad: '아빠', me: '나', family: '가족' }, KIN = { me: ['자녀', '#1d7146'], mom: ['엄마', '#8a3b8f'], dad: ['아빠', '#2f5d9b'] };
  const ago = t => { const n = Math.floor((Date.now() - t) / 6e4); return n < 2 ? '방금' : n < 60 ? n + '분 전' : n < 1440 ? Math.floor(n / 60) + '시간 전' : Math.floor(n / 1440) + '일 전'; };
  const kin = () => { const L = FAM && FAM.state.on ? ['mom', 'dad', 'me'].map(r => [r, FAM.state.peers[r]]).filter(([, p]) => p && !p.off).map(([r, p]) => ({ id: 'f-' + r, label: KIN[r][0], color: KIN[r][1], lat: p.lat, lng: p.lng, note: ago(p.t), more: [p.keep && Date.now() - p.t < 18e4 && '계속 보내는 중', p.cell && p.cell <= 20 && `배터리 ${p.cell}%`].filter(Boolean).join(', '), when: `${ago(p.t) === '방금' ? '방금' : ago(p.t) + '에'} 잡힌 위치입니다.${p.acc > 60 ? ` 오차가 ${Math.round(p.acc / 10) * 10}m쯤 됩니다.` : ''}` })) : [], have = L.map(x => x.label); return [...L, ...store.get('people', []).filter(x => !have.includes(x.label))].map(Geo.view); };
  const noted = p => (p.note || p.when) + (p.more ? ` (${p.more})` : '');
  const kinLine = p => { const m = distTo(p); return [noted(p), distLine(p) || (m == null ? '' : `여기서 ${Geo.distText(m)}`)].filter(Boolean).join(', '); }; // 멀리 떨어져 있어도 거리는 보인다
  // 따로 다닐 때 쓰는 단추. 가족 위치를 켠 폰에만 나온다
  const sharing = () => !!FAM && now() < FAMEND && (FAM.state.on || !!store.get('fam', ''));
  const darkBtn = (cls = '', sub = '<small>주머니에 넣고 다닐 때</small>') => sharing() ? btn('dark', 'beam', '위치 계속 보내기' + sub, cls) : '';
  const spot = id => { const x = kin().find(p => p.id === id); return x ? { name: x.label + ' 위치', zh: '', lat: x.lat, lng: x.lng, about: x.when + (x.more ? ` ${x.more.replace('계속 보내는 중', '계속 보내고 있습니다')}.` : '') } : place(id); };
  // 앱에서는 고덕지도를 안에 띄운다. 미리 보기 웹에서는 아이폰은 지도 앱을 고르게 하고, 안드로이드는 고덕지도로 바로 연다
  const routeBtn = (id, p, cls = '') => !WEB || Geo.isIOS ? btn('route', 'route', '길찾기', cls, `data-place="${id}"`) : link(Geo.links.amap(p, distTo(p) > 2500 ? 'bus' : 'walk'), 'route', '길찾기', cls);

  // ---- 오늘
  function nowCard(st, day) {
    if (st.phase === 'before') {
      const head = n => `<div class="tag"><span>${st.days ? '출발까지' : '오늘 떠납니다'}</span><span class="num">${st.days ? n : ''}</span></div>`;
      // 하루 전부터는 첫 일정도 함께 보여 준다
      const f = T.days.flatMap(stopsOf).find(s => !s.skip && !s.opt), soon = st.days < 2 ? `<p class="nextline">${st.days ? '내일' : '오늘'} 첫 일정은 <b>${span(f)} ${esc(f.title)}</b></p>` : '';
      if (!me()) return `<div class="now">${head(st.days + '일')}<div class="body"><h2>${esc(T.parents.beforeTitle)}</h2><p class="say">${esc(T.parents.before)}</p>${soon}</div></div>`;
      const todo = T.prep.filter(p => !store.get('done', {})['prep:' + p.id]).slice(0, 3);
      return `<div class="now">${head('D-' + st.days)}<div class="body"><h2>먼저 할 준비</h2>${todo.map(p => checkRow('prep:' + p.id, `<b>${esc(p.title)}</b><small>${esc(p.when)}</small>`)).join('') || '<p>준비를 모두 마쳤습니다.</p>'}<div class="btns keep">${btn('tab', 'prep', '준비 목록 전체 보기', '', 'data-tab="prep"')}</div>${soon}</div></div>`;
    }
    if (st.phase === 'after') return `<div class="now"><div class="tag"><span>여행을 마쳤습니다</span></div><div class="body"><h2>${esc(T.parents.afterTitle)}</h2><p class="say">${esc(T.parents.after)}</p></div></div>`;
    if (st.today !== day) return `<div class="note"><b>지금은 ${T.days.indexOf(st.today) + 1}일째입니다</b><div class="btns keep">${btn('day', 'today', '오늘 일정 보기', 'main small', `data-i="${T.days.indexOf(st.today)}"`)}</div></div>`;
    // 버스가 늦어 끝나는 시각이 지났어도, 내릴 곳과 다음 곳에서 모두 멀면 아직 타고 있는 것으로 본다
    const { cur, next } = st, t = now(), onBus = cur && cur.to && next && distTo(place(cur.to)) > 400 && distTo(place(next.place)) > 400;
    const main = cur && !(st.over && next && !onBus) ? cur : next || cur, isNext = main === next, tomorrow = isNext && cnDate(t) < main.day.date;
    const p = place(main.place), g = main.guide && guide[main.guide], left = isNext ? Math.round((at(main) - t) / 6e4) : 0;
    // 버스처럼 탄 곳과 내리는 곳이 다르면 내릴 곳을 적고, 타고 멀어진 뒤에는 거기까지의 거리와 지도를 보여 준다
    const off = !isNext && main.to && place(main.to), riding = off && distTo(p) > 400, d = riding ? (distTo(off) < 80 ? '내릴 곳에 다 왔습니다' : `내릴 곳까지 ${Geo.distText(distTo(off))}`) : distLine(p);
    const todo = me() && main.todo ? main.todo.map(x => checkRow(main.id + ':' + x, esc(x))).join('') : '';
    // 다음 곳까지 걸리는 시간을 빼서 언제 나서야 하는지 알려 준다. 5분 단위로 이르게 잡는다
    const mv = !tomorrow && next && next.day === day && next.move, how = mv ? `${esc(mv.by)} ${dur(mv.min)}` : '';
    const goAt = s => clock(hhmm(Math.floor((mins(s.t) - s.move.min) / 5) * 5)), leave = mv && !/투어/.test(mv.by) ? goAt(next) : '';
    // 호텔 조식이 없으면 대신 갈 식당(or)을 한 줄로 알려 준다
    const alt = main.or && stopsOf(main.day).find(s => s.id === main.or && !s.skip && until(s) > t), ap = alt && place(alt.place);
    // 다음 곳에 차로 가면 그곳 카드를 따로 낸다. 지금 있는 곳의 주소를 기사님께 보여 드리면 제자리로 온다
    const np = !isNext && mv && /택시| 차$/.test(mv.by) ? place(next.place) : null, onTour = !isNext && main.move && /투어/.test(main.move.by);
    const show = (id, q) => btn('taxi', 'taxi', `기사님께 보여주기${q ? `<small>${esc(q.short || q.name)}</small>` : ''}`, '', `data-place="${id}"`);
    return `<div class="now"><div class="tag"><span>${tomorrow ? '내일 첫 일정' : isNext ? '다음 일정' : '지금'}</span><span class="num">${isNext && left < 600 ? `${dur(left)} 뒤` : ''}</span></div><div class="body">
      <p class="when">${span(main)}</p><h2>${esc(main.title)}</h2><p class="say">${esc(main.say)}</p>${isNext && how ? `<p class="when">가는 길: ${how}</p>` : ''}${off ? `<p class="when">내릴 곳: ${esc(off.name)}</p>` : ''}${d ? `<p class="when">${d}</p>` : ''}${todo}
      <div class="btns">${p ? btn('goto', 'map', '지도에서 보기', 'main', `data-place="${riding ? main.to : main.place}"`) + (onTour ? '' : show(off ? main.to : main.place, off || (np && p))) : ''}${main.eat && main.eat.some(m => m.n) ? btn('order', 'food', '주문할 메뉴', '', `data-id="${main.id}"`) : ''}${main.tales ? btn('tales', 'story', me() ? `이야기 ${main.tales.length}개` : '이야기 읽기', '', `data-id="${main.id}"`) : ''}${g && (me() || !main.tales) ? btn('read', 'story', me() ? '해설' : '이야기 읽기', '', `data-id="${g.id}"`) : ''}</div>
      ${ap ? `<p class="nextline">${esc(alt.label)} <b>${esc(alt.title)}</b><br><span class="num">${goAt(alt)}에 나섭니다. ${esc(alt.move.by)} ${dur(alt.move.min)}</span></p><div class="btns">${btn('goto', 'map', `지도에서 보기<small>${esc(ap.name)}</small>`, '', `data-place="${alt.place}"`)}</div>` : ''}
      ${!isNext && next ? `<p class="nextline">다음은 <b>${next.day !== day ? '내일 ' : ''}${clock(next.t)} ${esc(next.title)}</b>${leave ? `<br><span class="num">${leave}에 나섭니다. ${how}</span>` : ''}</p>${np ? `<div class="btns">${show(next.place, np)}</div>` : ''}` : ''}${pics((main.pics || []).slice(0, 1), 'day:' + main.day.id)}</div></div>`;
  }

  function stopHtml(s, nextStop, st) {
    const t = now(), open = ui.open === s.id, p = place(s.place), off = s.to && place(s.to), g = s.guide && guide[s.guide];
    const gone = st.phase === 'trip' && until(s) <= t && st.cur && st.cur.id !== s.id; // 지난 일정은 펼쳤을 때만 사진을 보여 준다
    const cls = ['stop', s.big && 'big', s.opt && 'opt', s.skip && 'skipped', st.phase === 'after' || gone ? 'past' : '', st.phase === 'trip' && st.cur && st.cur.id === s.id && !st.overnight ? 'cur' : ''].filter(Boolean).join(' ');
    let more = '';
    if (open) {
      const row = (k, v) => v ? `<dt>${k}</dt><dd>${v}</dd>` : '';
      const lines = a => a.map(x => `<span class="ln">${x}</span>`).join('');
      const getoff = row('내릴 곳', off ? `${esc(off.name)}<br><span class="zh">${esc(off.zh)}</span>` : '');
      const body = me()
        ? `<dl>${row('장소', p ? `${esc(p.name)}<br><span class="zh">${esc(p.zh)}</span>${p.hours ? `<br>${esc(p.hours)}` : ''}` : '')}${row('이동', s.move ? esc(s.move.note || `${s.move.by} ${dur(s.move.min)}`) : '')}${getoff}${row('이렇게', s.how ? lines(s.how.map(esc)) : '')}</dl>${menuHtml(s)}<dl>${row('비용', esc(s.cost))}${row('예약', esc(s.book))}${row('팁', esc(s.tip))}${row('대안', esc(s.alt))}${row('메모', esc(s.memo))}</dl>${s.todo ? `<div class="todo">${s.todo.map(x => checkRow(s.id + ':' + x, esc(x))).join('')}</div>` : ''}`
        : `<dl>${row('어떤 곳', esc(s.about || (g ? g.hook : '')))}${getoff}${row('알아두세요', esc(s.care))}${row('비가 오면', esc(s.rain))}</dl>${menuHtml(s)}`;
      more = `<div class="more">${body}<div class="btns">${p && p.lat ? btn('goto', 'map', '지도에서 보기', '', `data-place="${s.place}"`) : ''}${me() && p && p.lat ? routeBtn(s.place, p) : ''}${p ? btn('taxi', 'taxi', me() ? '택시 카드' : '기사님께 보여주기', '', `data-place="${s.place}"`) : ''}${g ? btn('read', 'story', me() ? '해설' : s.tales ? '긴 이야기 읽기' : '이야기 읽기', '', `data-id="${g.id}"`) : ''}${me() ? btn('edit', 'edit', '고치기', 'line', `data-id="${s.id}"`) : ''}</div></div>${talesHtml(s)}`;
    }
    // 접혀 있을 때는 안에 무엇이 더 있는지 알려 준다
    const inside = open || s.skip ? [] : [s.eat && s.eat.some(m => m.n) && '주문할 메뉴', (s.pics || []).length > 2 && `사진 ${s.pics.length}장`, s.tales && `이야기 ${s.tales.length}개`].filter(Boolean);
    const mv = nextStop && nextStop.move ? `<span class="mv">${icon('route')}${esc(nextStop.move.by)} ${dur(nextStop.move.min)}</span>` : '';
    return `<li class="${cls}" id="s-${s.id}"><span class="dot"></span><button class="row" data-act="open" data-id="${s.id}" aria-expanded="${open}">
      <span class="time">${span(s)}${s.opt ? `<span class="chip gray">${esc(s.label || '여유 있으면')}</span>` : ''}${s.skip ? '<span class="chip gray">건너뜀</span>' : ''}${s.fixed && me() ? '<span class="chip warn">시간 고정</span>' : ''}</span><span class="title" style="display:block">${esc(s.title)}</span><span class="say" style="display:block">${esc(s.say)}</span>${inside.length ? `<span class="peek">${icon('plus')}${inside.join(', ')}</span>` : ''}</button>${s.skip || (gone && !open) ? '' : open ? pics(s.pics, 'day:' + s.day.id, 'all') : pics((s.pics || []).slice(0, 2), 'day:' + s.day.id)}${more}${mv}</li>`;
  }

  function renderToday() {
    const st = syncDay(), d = T.days[ui.day], list = stopsOf(d), v = $('#v-today');
    // 새로 그려도 누르던 단추에 초점이 남게 한다. 안 그러면 화면 낭독기가 1분마다 맨 위로 돌아간다
    const f = document.activeElement, keep = v.contains(f) && f.dataset.act ? '#v-today ' + Object.entries(f.dataset).map(([k, x]) => `[data-${k}="${CSS.escape(x)}"]`).join('') : '';
    if (keep) queueMicrotask(() => { const e = $(keep); if (e) e.focus({ preventScroll: true }); });
    v.className = 'view ' + d.id;
    const h = hotel(d.hotel), wx = weatherLine(d);
    paint(v, `<header class="dayhead"><p class="date"><span class="bullet num">${ui.day + 1}</span>${dateKo(d.date)} ${d.dow}요일</p><h1>${esc(d.name)}</h1><p class="theme">${esc(d.theme)}</p>${Art.scene(d.scene)}<button class="head-btn" data-act="settings" aria-label="설정">${icon('gear')}</button></header>
      <div class="days" role="group" aria-label="날짜 고르기">${daysBar(ui.day, 'day')}</div>
      ${installNote()}${nowCard(st, d)}${!me() && sharing() ? `<div class="note"><b>따로 다니실 때</b>이 버튼을 누르고 주머니에 넣으세요. 화면은 검게 바뀌고, 가족 폰에 위치가 계속 나옵니다.<div class="btns">${darkBtn('main', '')}</div></div>` : ''}
      <div class="note"><b>${me() ? '날씨와 옷차림' : '오늘 옷차림'}</b>${wx ? wx + '<br>' : ''}${esc(d.wear)}${me() ? `<br>걷는 거리 ${esc(d.walk)}` : ''}</div>
      <ol class="linemap">${list.map((s, i) => stopHtml(s, list[i + 1], st)).join('')}</ol>
      <div class="dayfoot">${d.end ? `<button class="bigcard" data-act="taxi" data-place="${d.hotel}"><b>${icon('hotel')}오늘 주무시는 곳</b><span>${esc(h.name)}${h.booked ? '' : ' (예약 전, 추천 호텔)'}</span></button>` : ''}
      ${me() ? `${d.rain ? `<div class="note" style="margin:1rem 0 0"><b>비가 오면</b>${esc(d.rain)}</div>` : ''}<div class="btns">${btn('add', 'plus', '일정 추가', 'line small')}${btn('delay', 'clock', '남은 일정 30분 미루기', 'line small')}${Object.keys(edits().s).length || edits().add.length ? btn('undo', '', '바꾼 일정 되돌리기', 'line small') : ''}</div><p class="fine">여기서 고친 일정은 이 폰에서만 바뀝니다. 부모님 폰은 그대로이니 따로 알려 주세요.</p>` : ''}</div>`);
  }

  // ---- 날씨: 출발 2주 전부터 예보를 받아 둔다. 도시 좌표만 보낸다
  function weatherLine(d) {
    const w = (store.get('wx', {}) || {})[d.date];
    return w ? `<b style="display:inline">예보</b> 최고 ${Math.round(w.hi)}도, 최저 ${Math.round(w.lo)}도, 비 올 확률 ${w.rain}% <span class="fine">(${w.at} 확인)</span>` : '';
  }
  async function updateWeather() {
    const left = (Date.parse(T.days[T.days.length - 1].date) - now()) / 864e5;
    if (WEB || skew || !navigator.onLine || left > 15 || left < -1 || Date.now() - store.get('wxAt', 0) < 3 * 3600e3) return;
    const out = {};
    for (const c of T.weather) {
      try {
        const j = await load(`https://api.open-meteo.com/v1/forecast?latitude=${c.lat}&longitude=${c.lng}&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Asia%2FShanghai&start_date=${c.from}&end_date=${c.to}`);
        j.daily.time.forEach((t, i) => { if (c.days.includes(t) && j.daily.temperature_2m_max[i] != null) out[t] = { hi: j.daily.temperature_2m_max[i], lo: j.daily.temperature_2m_min[i], rain: j.daily.precipitation_probability_max[i] || 0, at: dateKo(cnDate(now())) }; });
      } catch (_) { /* 예보가 없으면 평년 안내만 보인다 */ }
    }
    if (Object.keys(out).length) { store.set('wx', { ...store.get('wx', {}), ...out }); store.set('wxAt', Date.now()); if (ui.tab === 'today') renderToday(); }
  }

  // ---- 지도
  let map = null, mapLoading = null;
  const LINE = ['#51509f', '#0c6b78', '#a8325f', '#3f7d2b']; // css의 --d1부터 --d4까지와 같은 색
  const PLACES = T.mapLabels || [];
  const DARK_MAP = { land: '#1b2326', water: '#27505a', green: '#2a3d2b', building: '#263136', buildingLine: '#33424a', plaza: '#232c2f', aero: '#252a33', terminal: '#343b4a', road: '#3d4a50', casing: '#151c1f', hw: '#7d6330', hwCasing: '#4d3d1f', path: '#5d6a66', walk: '#4a5055', hsr: '#8a8f92', text: '#e8eeee', halo: 'rgba(16,24,27,.9)', roadText: '#a9b6b9', stationText: '#dfe8ea' };
  const scale = () => (me() ? 1.05 : 1.25) + .12 * store.get('size', 0);
  const isDark = () => { const t = document.documentElement.dataset.theme; return t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches; };
  function loadMap() {
    return mapLoading || (mapLoading = load('data/map.json').then(data => {
      map = new TripMap($('#map'), data, { places: PLACES, labelScale: scale(), theme: isDark() ? DARK_MAP : {}, onTap: m => m ? selectPlace(m.id) : selectPlace(null), onEdge: m => selectPlace(m.id, true), onDrag: () => { if (ui.follow) { ui.follow = false; mapButtons(); } } });
      matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => map.setTheme(isDark() ? DARK_MAP : {}));
      window.__map = map;
    }).catch(e => { mapLoading = null; toast('지도를 불러오지 못했습니다'); throw e; }));
  }
  const hotelLabel = p => { const n = p.short || p.name; return /호텔/.test(n) ? n : '호텔 ' + n; };
  const samePlace = (a, b) => a.lat === b.lat && a.lng === b.lng; // 호텔 칸이 둘이어도 같은 곳이면 표시를 하나만 둔다
  function markersFor(i) {
    const out = new Map(), days = i === 'all' ? T.days : [T.days[i]], drawn = p => [...out.values()].some(m => m.kind === 'hotel' && samePlace(m, p));
    for (const d of days) {
      let n = 0;
      for (const s of stopsOf(d)) for (const id of [s.place, s.to]) { // to는 버스에서 내리는 곳
        const p = place(id); if (!p || !p.lat || s.skip) continue;
        if (p.kind === 'hotel') { if (!drawn(p)) out.set(p.id, { id: p.id, lat: p.lat, lng: p.lng, label: hotelLabel(p), mark: '호텔', kind: 'hotel', color: '#b3261e', prio: 9, minz: 9 }); continue; }
        const o = out.get(id); if (o) { if (s.big) { o.prio = 5; o.minz = 10.5; } continue; } // 여러 번 가는 곳은 큰 일정을 따른다
        out.set(id, { id, lat: p.lat, lng: p.lng, label: p.short || p.name, mark: i === 'all' ? String(T.days.indexOf(d) + 1) : String(++n), color: LINE[T.days.indexOf(d)], prio: s.big ? 5 : s.opt ? 0 : 1, minz: s.big ? 10.5 : 12.4, far: p.far, area: p.area });
      }
      const h = place(d.hotel); if (h && h.lat && !drawn(h)) out.set(h.id, { id: h.id, lat: h.lat, lng: h.lng, label: hotelLabel(h), mark: '호텔', kind: 'hotel', color: '#b3261e', prio: 9, minz: 9, far: d.hotelFar });
    }
    return [...out.values()];
  }
  function routesFor(i) {
    if (i === 'all') return [];
    const d = T.days[i], color = LINE[i], out = [], list = stopsOf(d).filter(s => !s.skip && !s.opt && place(s.place) && place(s.place).lat);
    for (const s of list) if (place(s.place).loop) out.push({ color, loop: true, pts: place(s.place).loop }); // 2층 버스를 타고 가는 길
    for (let k = 1; k < list.length; k++) {
      const a = place(list[k - 1].to || list[k - 1].place), b = place(list[k].place), walk = list[k].move && list[k].move.by === '도보';
      if (a.id === b.id || samePlace(a, b)) continue;
      // 적어 둔 길은 두 끝이 이 두 곳에 닿을 때만 쓴다. 호텔을 바꾸면 앞뒤 장소가 달라지기 때문이다
      const way = list[k].path, near = (p, q) => Math.abs(p.lat - q[0]) < .0015 && Math.abs(p.lng - q[1]) < .0018;
      out.push({ color, walk, pts: way && near(a, way[0]) && near(b, way[way.length - 1]) ? way : [[a.lat, a.lng], [b.lat, b.lng]] });
    }
    return out;
  }
  function refreshMap(refit) {
    if (!map) return;
    ui.drawn = ui.mapDay;
    map.setMarkers(markersFor(ui.mapDay)); map.setRoutes(routesFor(ui.mapDay)); map.setPeople(kin());
    if (Geo.state.pos) map.setMe(Geo.state.pos);
    if (refit) {
      const f = ui.mapDay !== 'all' && T.days[ui.mapDay].focus, near = map.markers.filter(m => f ? f.includes(m.id) : !m.far);
      map.fit((near.length ? near : map.markers).map(m => [m.lat, m.lng]), { t: 90, r: innerWidth - $('#map-btns').getBoundingClientRect().left + 14, b: 60, l: 50 }, 16);
    }
  }
  function mapButtons() {
    $('#map-days').innerHTML = daysBar(ui.mapDay, 'mapday') + `<button data-act="mapday" data-i="all" aria-pressed="${ui.mapDay === 'all'}">전체</button>`;
    $('#map-btns').innerHTML = (WEB ? '' : `<button data-act="locate" aria-pressed="${ui.follow}" aria-label="내 위치 보기">${icon('locate')}내 위치</button>${FAM && FAM.state.on ? `<button data-act="family" aria-label="가족 위치 보기">${icon('people')}가족</button>` : ''}${me() ? `<button data-act="gaode" aria-label="고덕지도로 보기">${icon('route')}고덕</button>` : ''}`)
      + `<button data-act="maphotel" aria-label="호텔 보기">${icon('hotel')}호텔</button><button data-act="toilets" aria-pressed="${!!(map && map.showToilets)}" aria-label="화장실 보기"><b>WC</b>화장실</button>`
      + `<button data-act="zoom" data-d="1" aria-label="크게">${icon('plus')}</button><button data-act="zoom" data-d="-1" aria-label="작게">${icon('minus')}</button>`;
    const note = $('#map-note'); note.hidden = !Geo.state.shift;
    if (Geo.state.shift) note.innerHTML = `<p><b>연습 중입니다.</b> <span>지금 계신 곳이 호텔 앞입니다.</span></p><button data-act="endpractice">끝내기</button>`;
    if (map) { const r = $('#map-btns').getBoundingClientRect(); map.avoid = [r.left, r.top, r.right, r.bottom]; map.draw(); }
  }
  async function renderMap() {
    syncDay(); mapButtons();
    if (map && ui.drawn !== ui.mapDay) refreshMap(true);
    if (!map) { await loadMap(); refreshMap(true); mapButtons(); if (ui.want) { const w = ui.want; ui.want = null; selectPlace(w, true); } }
  }
  function selectPlace(id, move) {
    const c = $('#map-card'), p = spot(id);
    if (map) { const m = p && map.markers.find(m => m.id === p.id || (m.kind === 'hotel' && p.kind === 'hotel' && samePlace(m, p))); map.select(m ? m.id : p && p.id || id); }
    if (!p) { c.hidden = true; return; }
    const g = p.guide && guide[p.guide], d = distLine(p);
    c.hidden = false;
    c.innerHTML = `<button class="x" data-act="uncard" aria-label="닫기">${icon('close')}</button>${pic(p.pic, 'place:' + id, 'thumb')}<h2>${esc(p.name)}</h2>${p.zh ? `<p class="zh">${esc(p.zh)}</p>` : ''}${d ? `<p class="dist" id="card-dist">${d}</p>` : ''}${p.about ? `<p>${esc(p.about)}</p>` : ''}
      <div class="btns keep">${me() ? routeBtn(id, p, 'main small') : ''}${p.zh ? btn('taxi', 'taxi', me() ? '택시 카드' : '기사님께 보여주기', me() ? 'small' : 'main small', `data-place="${id}"`) : ''}${g ? btn('read', 'story', me() ? '해설' : '이야기', 'small', `data-id="${g.id}"`) : ''}</div>`;
    if (move && ui.follow) { ui.follow = false; mapButtons(); } // 다른 곳을 보러 갔으면 내 위치 따라가기를 멈춘다
    if (move && map) map.moveTo(p.lat, p.lng, Math.max(map.z, 15.4));
  }

  // ---- 위치
  let asked = null, warned = 0;
  Geo.state.gcj = store.get('gcj', false);
  Geo.on((s, why) => {
    if (run.on) { if (why === 'pos') FAM.offer(s.real); else if (s.err === 'denied') { darkEnd('denied'); sheet(DENIED()); } return; } // 검은 화면으로 덮은 동안에는 보내기만 한다
    if (why === 'pos' && s.shift && inMap(s.real)) endPractice('상하이에 오셔서 연습을 끝냈습니다');
    if ($('#ck-gps') && why !== 'turn') { gpsRow(); if (why === 'err') { asked = null; return; } } // 폰 점검 화면에서는 그 줄에만 적는다
    const other = dlg.open && !$('#locmsg'); // 택시 카드처럼 다른 창이 떠 있으면 덮지 않고 짧게만 알린다
    if (s.pos && why !== 'err') {
      if (map) { map.setMe(s.pos); if (why === 'pos' && ui.follow && ui.tab === 'map' && !map._animating) map.moveTo(s.pos.lat, s.pos.lng, map.z, true); }
      if (why === 'pos' && FAM) FAM.offer(s.real); // 연습 중에도 가족에게는 실제 위치를 보낸다
      if (why === 'pos' && asked) { const f = asked; asked = null; f(s.real); }
      const el = $('#card-dist'); if (el && map && map.selected) el.textContent = distLine(spot(map.selected)) || '';
      if (ui.tab === 'today' && !ui.placed) { ui.placed = true; renderToday(); }
    } else if (s.err === 'denied') { asked = null; ui.follow = false; if (ui.tab === 'map') mapButtons(); if (other) toast('위치 사용이 꺼져 있습니다. 지도에서 "내 위치"를 누르면 켜는 방법이 나옵니다'); else sheet(DENIED()); }
    else if (s.err === 'quiet' && (asked || ui.follow)) { const m = $('#locmsg'); if (m) m.textContent = '아직 위치를 찾지 못했습니다. 건물 밖이나 하늘이 트인 곳에서 1~2분 기다려 주세요.'; else if (other) toast('아직 위치를 찾지 못했습니다. 하늘이 트인 곳에서 기다려 주세요'); else sheet(QUIET()); }
    else if ((s.err === 'nosignal' || s.err === 'timeout') && (asked || ui.tab === 'map') && Date.now() - warned > 120000) { warned = Date.now(); toast('위치 신호가 약합니다. 건물 밖으로 나가면 잡힙니다'); }
    else if (s.err === 'unsupported') toast('이 브라우저는 위치 기능이 없습니다');
  });
  const inMap = p => p.lat > 29.9 && p.lat < 31.8 && p.lng > 119.7 && p.lng < 122.4;
  const GPSHELP = () => `<ol class="quick" style="margin-top:.8rem">${(Geo.isIOS
    ? ['아이폰 설정을 엽니다', '개인정보 보호 및 보안 > 위치 서비스를 켭니다', '같은 화면의 Safari 웹사이트를 누르고 "앱을 사용하는 동안"과 "정확한 위치"를 켭니다', '설정 > 앱 > Safari > 위치를 "허용"으로 바꿉니다. 여행이 끝나면 "묻기"로 되돌리세요', '이 앱을 완전히 닫았다가 다시 엽니다']
    : ['화면 위에서 아래로 쓸어내려 위치(GPS)를 켭니다', '설정 > 애플리케이션 > Chrome > 권한 > 위치에서 "앱 사용 중에만 허용"과 "정확한 위치 사용"을 켭니다', '위치를 묻는 창에서 막은 적이 있으면, 홈 화면에서 이 앱의 아이콘을 길게 눌러 "사이트 설정"을 열고 위치를 "허용"으로 바꿉니다. "사이트 설정"이 안 보이면 크롬에서 이 앱의 주소를 열고 점 세 개 > 사이트 제어 > 권한에서 바꿉니다', '이 앱으로 돌아와 "내 위치"를 다시 누릅니다']).map(x => `<li>${x}</li>`).join('')}</ol>`;
  const DENIED = () => `<h2>위치 사용이 꺼져 있습니다</h2><p>아래 순서대로 켜 주세요.</p>${GPSHELP()}`;
  const QUIET = () => `<h2>아직 위치를 찾지 못했습니다</h2><p>처음 켰을 때는 몇 분 걸릴 수 있습니다. 건물 밖이나 하늘이 트인 곳에서 1~2분 기다려 주세요. 그래도 안 되면 아래를 확인하세요.</p>${GPSHELP()}`;
  function locate(then) {
    if (WEB) { toast('내 위치는 홈 화면에 추가한 앱에서 볼 수 있습니다'); return; }
    Geo.compass(); asked = then || null;
    const fresh = Geo.state.pos && Date.now() - Geo.state.pos.t < 60000;
    if (fresh && then) { asked = null; then(Geo.state.real); }
    else if (then && !$('#locmsg, #ck-gps')) toast('위치를 찾고 있습니다'); // 위치 보내기 창에는 같은 말이 이미 있다
    if (!fresh) Geo.stop(); // 앱을 열 때 켜 둔 찾기는 25초 안내가 이미 지났으므로 새로 시작한다
    Geo.start();
  }

  // ---- 한국에서 연습하기: 지금 계신 곳을 호텔 앞으로 놓고 지도를 본다. 화면에만 그렇게 그리고, 상하이에 도착하면 저절로 끝난다
  function follow() { const p = Geo.state.pos; ui.follow = true; mapButtons(); map.setMe(p); map.moveTo(p.lat, p.lng, Math.max(map.z, 15.8)); if (p.acc > 900) toast('대략적인 위치만 보입니다. 폰 설정에서 "정확한 위치"를 켜 주세요'); }
  function endPractice(why) { Geo.practice(null); ui.follow = false; mapButtons(); selectPlace(null); refreshMap(true); toast(why); }
  /** 지도 밖에서 '내 위치'나 '가족'을 눌렀을 때. 위치가 잡혔는지 알려 주고, 한국에서도 지도를 시험해 볼 수 있게 한다 */
  function away() {
    const p = Geo.state.real, h = hotelToday(), L = kin(), rough = p && p.acc > 900;
    sheet(`<h2>${!p ? '가족 위치가 들어옵니다' : rough ? '대략적인 위치만 잡힙니다' : '위치가 잘 잡힙니다'}</h2>
      ${p ? `<p>${h.lat ? `상하이 호텔에서 ${Geo.distText(Geo.distance(p, h))} 떨어진 곳에 계십니다. ` : ''}오차는 약 ${Math.round(p.acc)}m입니다.${rough ? ' 폰 설정에서 "정확한 위치"를 켜 주세요.' : ''}</p>` : ''}
      ${L.length ? `<p style="margin-top:.5rem">${p ? '가족 위치도 들어옵니다. ' : ''}${L.map(x => `<b>${esc(x.label)}</b> ${esc(kinLine(x))}`).join(' / ')}</p>` : ''}
      <p style="margin-top:.5rem">이 지도에는 상하이와 우전만 들어 있어서, 여기서는 점이 보이지 않습니다. 지금 계신 곳을 상하이 호텔 앞이라고 치고 미리 걸어 볼 수 있습니다.</p>
      <div class="btns">${btn('practice', 'locate', '상하이인 것처럼 연습하기', 'main')}${btn('phonecheck', 'check', '폰 점검하기')}${p ? link(Geo.links.check(p), 'map', '지금 자리가 맞는지 보기', 'line') : ''}</div>`);
  }

  // ---- 폰 점검: 떠나기 전에 세 폰에서, 중국에서 쓸 것이 다 되는지 한 번에 본다
  const put = (k, s, t, more = '') => { const e = $('#ck-' + k); if (!e) return; e.dataset.s = s; e.innerHTML = `<span class="mk" aria-hidden="true">${s === 'ok' ? icon('check') : s === 'no' ? icon('close') : ''}</span><div><b>${CHECKS[k]}</b><small>${t}</small>${more}</div>`; };
  const CHECKS = { home: '홈 화면 아이콘', save: '인터넷 없이 열기', gps: '내 위치(GPS)', fam: '가족 위치', lock: '화면 켜 두기', gd: '고덕지도' };
  function gpsRow() {
    const s = Geo.state, p = s.real, help = btn('gpshelp', '', '켜는 방법', 'line small');
    if (s.err === 'denied') put('gps', 'no', '위치 사용이 꺼져 있습니다.', help);
    else if (s.err === 'unsupported') put('gps', 'no', '이 브라우저는 위치 기능이 없습니다.');
    else if (p && Date.now() - p.t < 60000) put('gps', p.acc > 900 ? 'no' : 'ok', p.acc > 900 ? `대략적인 위치만 잡힙니다(오차 ${Geo.distText(p.acc)}). "정확한 위치"를 켜 주세요.` : `잡혔습니다. 오차는 약 ${Math.round(p.acc)}m입니다.${p.acc > 100 ? ' 건물 밖에서는 더 정확해집니다.' : ''}`, p.acc > 900 ? help : btn(...(inMap(p) ? ['locate', 'map', '지도에서 보기'] : ['practice', 'locate', '지도에서 연습하기']), 'line small'));
    else if (s.err) put('gps', 'wait', '아직 찾지 못했습니다. 건물 밖이나 하늘이 트인 곳에서 1~2분 기다려 주세요.', help);
    else put('gps', 'wait', '찾고 있습니다. 위치를 묻는 창이 뜨면 허용해 주세요.');
  }
  const famRow = () => FAM.state.on ? put('fam', FAM.up() ? 'ok' : navigator.onLine ? 'wait' : 'off', esc(famLine())) : put('fam', 'off', '꺼져 있습니다. 쓰려면 세 폰에 같은 암호를 넣어야 합니다.', btn('famset', 'people', '켜기', 'line small'));
  /** 화면 켜 두기가 안 되는 폰이면 까닭을 돌려준다. 아이폰 홈 화면 앱은 iOS 18.4부터 된다 */
  const noLock = () => { const v = INSTALLED && Geo.isIOS && UA.match(/OS (\d+)_(\d+)/); return !navigator.wakeLock || (v && +v[1] * 100 + +v[2] < 1804) ? (Geo.isIOS ? '아이폰 소프트웨어를 새 버전으로 올려야 합니다.' : INSTALLED ? '크롬을 새 버전으로 올려야 합니다.' : '홈 화면에 추가한 아이콘으로 열어 보세요. 그래도 안 되면 크롬을 새 버전으로 올려야 합니다.') : ''; };
  async function lockRow() {
    const why = noLock(); let ok = !why; if (ok) try { await (await navigator.wakeLock.request('screen')).release(); } catch (_) { ok = false; }
    put('lock', ok ? 'ok' : 'no', ok ? '됩니다. 위치를 계속 보내는 동안 화면이 저절로 꺼지지 않습니다.' : why || '막혀 있습니다. 폰의 절전 모드를 끄고 다시 점검하세요.', ok && sharing() ? btn('dark', 'beam', '위치 계속 보내기 해 보기', 'line small') : '');
  }
  async function saveRow() { const [s, t] = await offlineState(); put('save', s, t); if (s !== 'ok' && $('#ck-save')) setTimeout(saveRow, 3000); }
  function phoneCheck() {
    sheet(`<h2>폰 점검</h2><p>떠나기 전에 세 폰에서 한 번씩 해 보세요.</p><ul class="chk">${Object.keys(CHECKS).filter(k => k !== 'gd' || me()).map(k => `<li id="ck-${k}"></li>`).join('')}</ul>
      <h3 style="margin-top:1.3rem">중국처럼 인터넷을 끊고 해 보기</h3><ol class="quick" style="margin-top:.5rem"><li>와이파이와 모바일 데이터를 끕니다.</li><li>홈 화면의 아이콘으로 이 앱을 다시 엽니다.</li><li>밖에 나가 지도에서 "내 위치"를 누르고 "상하이인 것처럼 연습하기"를 고릅니다.</li><li>일정과 지도, 사진이 열리고 파란 점이 걷는 대로 움직이면 됩니다.</li></ol>
      <p class="fine">가족 위치${me() ? '와 고덕지도' : ''}만 인터넷이 있어야 합니다. 해 본 뒤에는 와이파이와 데이터를 다시 켜 주세요.</p>`);
    put('home', INSTALLED ? 'ok' : 'no', INSTALLED ? '홈 화면에서 열었습니다.' : '지금은 인터넷 브라우저로 열려 있습니다. 홈 화면에 추가하고, 그 아이콘으로 다시 열어 점검하세요.', INSTALLED ? '' : btn('install', 'plus', '추가하는 방법', 'line small'));
    put('save', 'wait', '확인하고 있습니다.'); saveRow(); famRow(); gpsRow(); lockRow(); locate(gpsRow);
    if (!me()) return;
    if (!navigator.onLine) return put('gd', 'off', '인터넷이 꺼져 있어 확인하지 못했습니다.');
    put('gd', 'wait', '확인하고 있습니다.'); const stop = new AbortController(), late = setTimeout(() => stop.abort(), 12000);
    fetch(Geo.links.embed(hotelToday()), { mode: 'no-cors', cache: 'no-store', referrerPolicy: 'no-referrer', signal: stop.signal }).then(() => put('gd', 'ok', '열립니다.', btn('gaode', 'route', '열어 보기', 'line small')), () => put('gd', 'no', '열리지 않습니다. 인터넷 연결을 확인해 주세요.')).finally(() => clearTimeout(late));
  }

  // ---- 고덕지도: 고덕이 누구나 웹에 넣을 수 있게 내놓은 주소(嵌入地图)를 앱 안에 띄운다. 가입과 키가 필요 없고, 인터넷이 있어야 한다
  const WAYS = [['walk', '걷기'], ['bus', '지하철, 버스'], ['car', '택시']];
  function gaode(id, way) {
    const pos = Geo.state.pos, live = !!pos && inMap(pos), h = hotelToday(), from = live ? { lat: pos.lat, lng: pos.lng, name: '내 위치' } : { ...h, name: '호텔' }; from.tag = from.name;
    const L = [...kin().filter(inMap), ...markersFor(ui.mapDay)].map(x => ({ id: x.id, name: x.label, lat: x.lat, lng: x.lng }));
    const st = status(), want = id || (map && map.selected) || (st.phase === 'trip' && st.next ? st.next.place : ''), p = want && spot(want);
    let to = p && p.lat ? L.find(x => x.id === want || samePlace(x, p)) : null;
    if (!to && p && p.lat) L.unshift(to = { id: want, name: p.short || p.name, lat: p.lat, lng: p.lng });
    to = to || L.find(x => !samePlace(x, h) && Geo.distance(x, from) < 15000) || L[0]; if (!to || !from.lat) return toast('지도에 표시할 곳이 없습니다');
    const d = Geo.distance(from, to), here = d < 30, z = spot(to.id); to.tag = [to.name, z && z.zh].filter(Boolean).join(' '); way = way || (d > 60000 ? 'car' : d > 2500 ? 'bus' : 'walk');
    full(`<div class="gd"><div class="top"><button class="btn line small" data-act="close">${icon('back')}<span>닫기</span></button><h1>고덕지도</h1>${btn('gaode', 'locate', '내 위치 새로', 'line small', `data-place="${esc(to.id)}" data-way="${way}" data-again="1"`)}</div>
      <div class="pick" role="group" aria-label="갈 곳 고르기">${L.map(x => `<button data-act="gaode" data-place="${esc(x.id)}" aria-pressed="${x === to}">${esc(x.name)}</button>`).join('')}</div>
      <p class="fromto">${here ? `${esc(to.name)} 자리입니다` : `${from.name}에서 ${esc(to.name)}까지 직선으로 ${Geo.distText(d)}`}${Geo.state.shift ? ' (연습 중)' : ''}</p>
      ${here ? '' : `<div class="pick" role="group" aria-label="가는 방법 고르기">${WAYS.map(([k, n]) => `<button data-act="gaode" data-place="${esc(to.id)}" data-way="${k}" aria-pressed="${k === way}">${n}</button>`).join('')}</div>`}
      <div class="gdmap">${navigator.onLine ? `<p>고덕지도를 불러오고 있습니다. 오래 안 나오면 인터넷 연결을 확인해 주세요.</p><iframe title="고덕지도" src="${esc(Geo.links.embed(to, way, here ? null : from))}" sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox" referrerpolicy="no-referrer" allowfullscreen></iframe>` : '<p>인터넷이 없어서 고덕지도를 열 수 없습니다. 이 앱의 지도는 인터넷 없이도 됩니다.</p>'}</div>
      <div class="btns keep">${link(Geo.links.amap(to, way, live && !Geo.state.shift ? null : from), 'route', '고덕지도 앱으로', 'main small')}${Geo.isIOS ? btn('maps', '', '애플 지도로', 'small', `data-place="${esc(to.id)}"`) : ''}</div>
      <p class="fine">지도에 나오는 <span class="zh">分钟</span>은 분, <span class="zh">公里</span>는 km, <span class="zh">米</span>는 m입니다. 인터넷이 있어야 하고, 출발지와 갈 곳의 위치가 고덕지도(중국 회사)에 전해집니다.</p></div>`);
    dlg.querySelectorAll('.pick [aria-pressed="true"]').forEach(e => { e.parentNode.scrollLeft = e.offsetLeft - (e.parentNode.clientWidth - e.offsetWidth) / 2; });
  }

  // ---- 해설과 낭독
  const synth = window.speechSynthesis;
  const UNIT = { km: '킬로미터', cm: '센티미터', mm: '밀리미터', m: '미터', kg: '킬로그램', '㎡': '제곱미터', '%': '퍼센트' };
  const Speech = {
    on: false, src: '',
    stop() { this.on = false; if (synth) synth.cancel(); document.querySelectorAll('.reading').forEach(e => e.classList.remove('reading')); document.querySelectorAll('[data-act="play"]').forEach(b => { b.innerHTML = PLAY(false); }); },
    voice(lang) { return synth ? synth.getVoices().filter(v => v.lang.replace('_', '-').startsWith(lang)).sort((a, b) => b.localService - a.localService)[0] : null; },
    one(text, lang, rate = .95) {
      return new Promise(res => {
        const u = new SpeechSynthesisUtterance(text); u.lang = lang; u.rate = rate; const v = this.voice(lang) || this.voice(lang.slice(0, 2)); if (v) u.voice = v;
        u.onend = u.onerror = () => { clearTimeout(this.w); res(); }; this.u = u; this.w = setTimeout(res, 4000 + text.length * 420); synth.speak(u);
      });
    },
    async read(src) {
      if (!synth) { toast('이 폰에서는 소리로 읽기를 쓸 수 없습니다'); return; }
      this.stop(); this.on = true; this.src = src; const id = this.id = {}, list = () => document.querySelectorAll(src);
      document.querySelectorAll('[data-act="play"]').forEach(b => { if ((b.dataset.src || SRC) === src) b.innerHTML = PLAY(true); });
      for (let n = 0, el; (el = list()[n]); n++) { // 1분마다 화면을 새로 그려도, 일정을 접으면 멈추고 아니면 이어 읽는다
        if (!this.on || this.id !== id) return;
        document.querySelectorAll('.reading').forEach(e => e.classList.remove('reading')); el.classList.add('reading');
        el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
        const text = el.textContent.replace(/\u2060/g, '').replace(/\s*\([^)]*[\u4e00-\u9fff][^)]*\)/g, '').replace(/[\u4e00-\u9fff]+/g, '').replace(/·/g, ', ').replace(/(\d)\s?(km|cm|mm|kg|m|㎡|%)(?![a-z])/gi, (_, n, u) => n + UNIT[u.toLowerCase()]);
        for (const part of text.match(/(?:[^.!?]|\.(?=\d))+[.!?]*\s*/g) || [text]) { if (!this.on || this.id !== id) return; if (part.trim()) await this.one(part.trim(), 'ko-KR'); }
      }
      if (this.id === id) this.stop();
    },
  };
  const dayOfGuide = id => { const d = T.days.find(x => stopsOf(x).some(s => s.guide === id)); return d ? d.id : ''; };
  function renderGuide() {
    const days = T.days.map((d, i) => { const L = stopsOf(d).flatMap(s => s.tales || []), c = L.find(x => has(x.pic)); return L.length ? `<li class="${d.id}"><button class="guide-row" data-act="daytales" data-id="${d.id}">${c ? img(c.pic, 'cover') : ''}<span><b>${i + 1}일째 이야기 ${L.length}개</b><span>${esc(d.tales || d.name)}</span></span>${icon('next')}</button></li>` : ''; }).join('');
    const groups = T.guideOrder.map(g => ({ ...g, list: g.ids.map(i => guide[i]).filter(Boolean) })).filter(g => g.list.length);
    $('#v-guide').innerHTML = `<header class="pagehead"><h1>${me() ? '관광지 해설' : '여행 이야기'}</h1><p>${me() ? '현장에서 읽어 드리거나 소리로 틀어 주세요.' : '읽어 드리는 소리로도 들을 수 있습니다.'}</p></header>${days ? `<section class="sec"><h2>길에서 만나는 짧은 이야기</h2><p>음식, 건물, 조각, 물건, 말에 얽힌 이야기를 다니는 차례대로 모았습니다.</p><ul class="list">${days}</ul></section>` : ''}` + groups.map(g => `<section class="sec ${g.day || ''}"><h2>${esc(g.title)}</h2><ul class="list">${g.list.map(x => `<li><button class="guide-row" data-act="read" data-id="${x.id}">${has(guidePics(x.id).top) ? img(guidePics(x.id).top, 'cover') : ''}<span><b>${esc(x.name_ko)}</b><span>${esc(x.hook)}</span></span>${icon('next')}</button></li>`).join('')}</ul></section>`).join('');
  }
  function dayTales(id) {
    const d = T.days.find(x => x.id === id), n = T.days.indexOf(d) + 1;
    full(`<article class="reader ${id}"><div class="top"><button class="btn line small" data-act="close">${icon('back')}<span>닫기</span></button></div>
      <h1>${n}일째, 길에서 만나는 이야기</h1><p class="hook">${esc(d.tales || d.name)}</p>
      <div class="story">${stopsOf(d).filter(s => s.tales && !s.skip).map(s => `<h2>${esc(s.title)}</h2><ul class="tl">${s.tales.map(x => tale(x, 'day:' + id)).join('')}</ul>`).join('')}</div>
      </article><div class="play"><button class="btn main" id="play" data-act="play">${PLAY(false)}</button></div>`);
  }
  function readGuide(id) {
    const g = guide[id], parent = !me(), P = guidePics(id), set = 'guide:' + id;
    full(`<article class="reader ${dayOfGuide(id)}"><div class="top"><button class="btn line small" data-act="close">${icon('back')}<span>닫기</span></button></div>
      <h1>${esc(g.name_ko)}</h1><p class="zh-title zh">${esc(g.name_zh)}</p><p class="hook">${esc(g.hook)}</p>${pics([P.top], set)}
      <ul class="quick">${g.quick.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
      <div class="story">${g.story.map(s => `<h2>${esc(s.h)}</h2>${s.p.map(p => `<p>${esc(p)}</p>`).join('')}`).join('')}</div>
      ${g.look.length ? `<h2>직접 보고 확인할 것</h2><ol class="look">${g.look.map((l, i) => `<li><b>${esc(l.what)}${l.zh ? ` <span class="zh">${esc(l.zh)}</span>` : ''}</b><em>${esc(l.where)}</em>${esc(l.why)}${pics([P.look[i]], set)}</li>`).join('')}</ol>` : ''}
      ${g.photo.length ? `<h2>사진 찍기 좋은 자리</h2><ul class="look">${g.photo.map(l => `<li><b>${esc(l.spot)}</b>${esc(l.tip)}</li>`).join('')}</ul>` : ''}
      ${me() ? `<h2>아버지께</h2><p>${esc(g.dad)}</p><h2>어머니께</h2><p>${esc(g.mom)}</p>` : ''}
      ${g.quiz.length ? `<h2>${parent ? '한번 맞혀 보세요' : '같이 풀어 볼 문제'}</h2>${g.quiz.map(z => `<details class="q"><summary>${esc(z.q)}</summary><p>${esc(z.a)}</p></details>`).join('')}` : ''}
      ${g.words.length ? `<h2>여기서 쓰는 말</h2><ul class="list">${g.words.map(w => `<li><button class="phr" data-act="phrase" data-zh="${esc(w.zh)}" data-ko="${esc(w.ko)}" data-py="${esc(w.pron)}"><b>${esc(w.ko)}</b><span class="zh">${esc(w.zh)}</span> <span>${esc(w.pron)}</span></button></li>`).join('')}</ul>` : ''}
      ${g.tips.length ? `<h2>알아두세요</h2><ul class="quick" style="margin:0">${g.tips.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      </article><div class="play"><button class="btn main" id="play" data-act="play">${PLAY(false)}</button></div>`);
  }

  // ---- 도움
  function renderHelp() {
    const h = hotelToday(), child = store.get('child', ''), P = T.phrases;
    $('#v-help').innerHTML = `<header class="pagehead"><h1>도움</h1><p>${me() ? '택시, 중국어, 비상 연락처' : '막히면 여기를 누르세요.'}</p></header>
      <section class="sec">${me() ? '' : btn('lost', 'sos', '길을 잃었어요', 'alert wide') + '<div style="height:.7rem"></div>'}
        <button class="bigcard" data-act="taxi" data-place="${h.slot}"><b>${icon('taxi')}호텔로 돌아가기</b><span>택시 기사님께 보여 줄 중국어 화면이 뜹니다. ${esc(h.name)}</span></button>
        <div class="btns">${!me() && child ? `<a class="btn" href="tel:${esc(child)}">${icon('call')}<span>자녀에게 전화하기</span></a>` : ''}${WEB ? '' : btn('sendloc', 'send', '내 위치 보내기')}${FAM ? btn('famset', 'people', '가족 위치 함께 보기') : ''}${darkBtn()}${me() ? btn('getloc', 'map', '받은 위치를 지도에 표시') : ''}${!me() && !child ? btn('settings', 'call', '자녀 전화번호 넣기', 'line') : ''}</div></section>
      <section class="sec"><h2>중국어로 보여주기</h2><p>누르면 큰 글씨로 바뀌고, 소리로도 들려줄 수 있습니다.</p><div class="grid2">${P.map((g, i) => btn('phrases', g.icon, esc(g.title), 'small', `data-i="${i}"`)).join('')}</div></section>
      <section class="sec"><h2>비상 연락처</h2><ul class="list">${T.contacts.filter(c => me() || c.main).map(c => `<li><a class="tel" href="tel:${esc(c.num.replace(/[^+\d]/g, ''))}">${icon('call')}<span><b>${esc(c.name)}</b><small>${esc(c.note)}</small></span><span class="num">${esc(c.num)}</span></a></li>`).join('')}</ul></section>
      ${me() ? `<section class="sec"><h2>위안을 원으로</h2><div class="panel"><label class="field" style="margin:0"><span>위안 금액</span><input id="cny" type="number" inputmode="decimal" placeholder="예: 488"></label><p class="when num" id="krw" style="margin-top:.5rem;font-size:1.3rem;font-weight:800">0원</p><p class="fine">1위안 = ${T.budget.rate}원으로 계산합니다.</p></div></section>` : ''}
      ${WEB ? '' : `<section class="sec"><h2>폰 점검</h2><p>인터넷 없이 열리는지, 위치가 잡히는지 한 번에 봅니다.</p><div class="btns">${btn('phonecheck', 'check', '폰 점검하기')}</div></section>`}
      <div style="height:1.4rem"></div>`;
  }
  function taxi(id) {
    const p = place(id); if (!p) return;
    full(`<div class="taxi" lang="zh-Hans"><button class="x" data-act="close" aria-label="닫기">${icon('close')}</button><p class="ask zh">您好，请送我去这里。</p><p class="name zh">${esc(p.zh || p.name)}</p>${p.addr ? `<p class="addr zh">${esc(p.addr)}</p>` : ''}${p.gate ? `<p class="addr zh">${esc(p.gate)}</p>` : ''}${p.tel ? `<p class="telno">电话 ${esc(p.tel)}</p>` : ''}
      <div class="btns keep"><button class="btn" data-act="sayzh" data-t="您好，请送我去${esc(p.zh)}。${esc(p.addr || '')}${p.gate ? '，' + esc(p.gate) : ''}">${icon('speak')}<span lang="ko">중국어로 들려주기</span></button>${p.tel ? `<a class="btn" href="tel:${esc(p.tel.replace(/[^+\d]/g, ''))}">${icon('call')}<span lang="ko">전화 걸기</span></a>` : ''}</div>
      <p class="ko" lang="ko">${esc(p.name)}. 기사님께 이 화면을 보여 주세요. 기사님이 전화를 걸어 길을 물을 수도 있습니다.</p></div>`);
  }
  /** 식당 직원에게 보여주는 주문 카드 */
  function order(id) {
    const s = find(id), L = s.eat.filter(m => m.n), end = s.eatzh || '都不要辣。谢谢！';
    full(`<div class="taxi order" lang="zh-Hans"><button class="x" data-act="close" aria-label="닫기">${icon('close')}</button><p class="ask zh">您好，我们三个人，请给我们：</p>
      <ul>${L.map(m => `<li><b class="zh">${esc(m.zh)}</b><span class="zh">${esc(m.zn || '一份')}</span><small lang="ko">${esc(m.ko)} ${esc(m.n)}</small></li>`).join('')}</ul><p class="addr zh">${esc(end)}</p>
      <div class="btns keep"><button class="btn" data-act="sayzh" data-t="您好，我们三个人，请给我们${L.map(m => esc(m.zh) + esc(m.zn || '一份')).join('，')}。${esc(end)}">${icon('speak')}<span lang="ko">중국어로 들려주기</span></button></div>
      <p class="ko" lang="ko">직원에게 이 화면을 보여 주세요. ${esc(s.eatend || '맨 아래 줄은 맵지 않게 해 달라는 말입니다.')}</p></div>`);
  }
  // 말 카드나 큰 사진을 닫으면 그 밑에 있던 문장 목록이나 읽던 해설로 돌아간다
  let under = null;
  function lift() { const u = $('#sheet [data-over]') && under; under = null; if (u) { full(u.html); dlg.scrollTop = u.top; } return !!u; }
  function phrase(zh, ko, py) {
    Speech.stop(); // 읽던 해설이 중국어 소리에 이어 나오지 않게 멈춘다
    const u = dlg.open && dlg.className === 'full' ? { html: dlg.innerHTML, top: dlg.scrollTop } : null;
    full(`<div class="taxi" data-over><button class="x" data-act="close" aria-label="닫기">${icon('close')}</button><p class="ask" lang="ko">${esc(ko)}</p><p class="name zh" lang="zh-Hans">${esc(zh)}</p><p class="addr" style="color:#333">${esc(py)}</p><div class="btns keep"><button class="btn" data-act="sayzh" data-t="${esc(zh)}">${icon('speak')}<span>중국어로 들려주기</span></button></div></div>`);
    under = u;
  }

  /** 크게 볼 때 앞뒤로 넘기는 사진 묶음: 하루치 일정, 해설 한 편, 지도에서 누른 곳 */
  const album = set => {
    const [k, id] = set.split(':'), P = guidePics(id);
    const all = k === 'day' ? stopsOf(T.days.find(d => d.id === id)).filter(s => !s.skip).flatMap(s => [...(s.pics || []), ...(s.eat || []).map(m => m.pic), ...(s.tales || []).map(x => x.pic)]) : k === 'guide' ? [P.top, ...P.look] : [(place(id) || {}).pic];
    return [...new Set(all)].filter(has);
  };
  function photo(set, id) {
    const all = album(set), n = all.indexOf(id), p = PIC[id], to = d => all[(n + d + all.length) % all.length];
    const step = (d, ic, label) => btn('photo', ic, label, '', `data-set="${set}" data-id="${to(d)}" data-d="${d}"`);
    Speech.stop();
    const u = $('#sheet [data-over]') ? under : dlg.open && dlg.className === 'full' ? { html: dlg.innerHTML, top: dlg.scrollTop } : null;
    full(`<div class="lb" data-over><div class="top">${btn('close', 'back', '닫기', 'small')}${all.length > 1 ? `<span class="num">${n + 1} / ${all.length}</span>` : ''}</div>
      <img src="${esc(p.src)}" alt="${esc(p.t)}" width="${p.w}" height="${p.h}" decoding="sync"><div class="cap"><h2>${esc(p.t)}</h2><p>${esc(p.note)}</p><p class="fine">${credit(p)}. <a href="${esc(p.page)}" target="_blank" rel="noopener">원본 보기</a></p></div>
      ${all.length > 1 ? `<div class="btns keep">${step(-1, 'back', '앞 사진')}${step(1, 'next', '다음 사진')}</div>` : ''}</div>`);
    under = u;
  }

  // ---- 준비 (내 화면)
  const fold = (key, open, head, body, cls = '') => `<details class="fold ${cls}" data-fold="${key}" ${(ui.folds[key] ?? open) ? 'open' : ''}><summary>${head}</summary>${body}</details>`;
  const STAGES = [['2027-02-01', '1월 안에'], ['2027-03-01', '2월에'], ['2027-03-20', '3월 19일까지'], ['2027-03-25', '떠나기 직전, 3월 20~24일'], ['9999', '여행 중']];
  function renderPrep() {
    const done = store.get('done', {}), isLeft = p => !done['prep:' + p.id], left = T.prep.filter(isLeft).length, B = T.budget, today = cnDate(now());
    const won = r => r.krw || r.cny * B.rate, sum = B.rows.filter(r => !r.opt).reduce((n, r) => n + won(r), 0), extra = B.rows.filter(r => r.opt).reduce((n, r) => n + won(r), 0);
    const packLeft = c => c.items.filter(x => !done['pack:' + x]).length;
    const job = p => `<li>${checkRow('prep:' + p.id, `<b>${esc(p.title)}</b><small>${esc(p.when)}</small>`)}<details class="how"><summary>방법 보기</summary><p>${esc(p.how)}</p>${p.go && !WEB ? btn(p.go[0], p.go[1], esc(p.go[2]), 'line small') : ''}${p.msg ? `<p class="msg zh" lang="zh-Hans">${esc(p.msg.zh)}</p>${btn('copymsg', '', '중국어 글 복사하기', 'line small', `data-id="${p.id}"`)}<p class="fine">${esc(p.msg.ko)}</p>` : ''}${p.url ? `<p><a href="${esc(p.url)}" target="_blank" rel="noopener">관련 페이지 열기</a></p>` : ''}</details></li>`;
    // 남은 일이 있는 첫 묶음과, 때가 된 묶음을 펼쳐 둔다
    let first = true, from = '';
    const stages = STAGES.map(([to, name], i) => {
      const key = p => p.date + (p.time || ''), list = T.prep.filter(p => p.date >= from && p.date < to).sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0)), n = list.filter(isLeft).length, due = from && from <= today; from = to;
      if (!list.length) return '';
      const open = n > 0 && (first || due); if (n) first = false;
      return fold('job' + i, open, `${name}<span class="cnt" data-cnt="job">${n ? `남은 일 ${n}개` : '모두 마침'}</span>`, `<ul class="jobs">${list.map(job).join('')}</ul>`, 'panel');
    }).join('');
    const hotelCard = (slot, o) => { const cur = hotel(slot.id), on = cur.id === o.id, one = slot.options.length < 2; return `<li class="panel"><b style="font-size:1.1rem">${esc(o.choice || o.name)}</b> ${on && cur.booked ? `<span class="chip">${one ? '정한 곳' : '예약함'}</span>` : o === slot.options[0] && !one ? '<span class="chip gray">추천</span>' : ''}<br><span class="zh">${esc(o.zh)}</span><p style="margin-top:.35rem">${esc(o.why)}</p><p class="when">${esc(o.price)}</p>${o.caution ? `<p class="fine">주의: ${esc(o.caution)}</p>` : ''}<div class="btns keep">${one && on ? '' : btn('pickhotel', on && cur.booked ? 'check' : '', one ? '이 호텔로 되돌리기' : on && cur.booked ? '예약한 호텔입니다' : '여기로 예약했어요', on && cur.booked ? 'small' : 'line small', `data-slot="${slot.id}" data-id="${o.id}"`)}${o.url ? link(o.url, '', '가격 보기', 'line small') : ''}</div></li>`; };
    const hotels = T.hotels.map(slot => {
      const h = hotel(slot.id), mine = !h.id, one = slot.options.length < 2, cur = slot.options.find(o => o.id === h.id), rest = slot.options.filter(o => o !== cur);
      const own = label => btn('ownhotel', 'edit', label, 'line small', `data-slot="${slot.id}"`);
      const top = mine ? `<li class="panel"><b style="font-size:1.1rem">${esc(h.name)}</b> <span class="chip">직접 넣은 곳</span><br><span class="zh">${esc(h.zh)}</span>${h.addr ? `<p class="zh" style="margin-top:.35rem">${esc(h.addr)}</p>` : ''}${h.lat ? '' : '<p class="fine">지도 위치는 아직 없습니다. 호텔에 도착해 "지금 여기로 저장"을 누르면 잡힙니다.</p>'}<div class="btns keep">${own('고치기')}</div></li>` : hotelCard(slot, cur);
      const others = rest.map(o => hotelCard(slot, o)).join('');
      return `<h3 style="margin:.9rem 0 .4rem">${esc(slot.title)}</h3><ul class="list">${top}${one ? others : ''}</ul>${one ? (mine ? '' : `<div class="btns keep">${own('호텔이 바뀌면 직접 넣기')}</div>`)
        : fold('hotel' + slot.id, false, `다른 호텔 ${rest.length}곳과 견주기`, `<ul class="list">${others}</ul>${mine ? '' : `<div class="btns keep">${own('목록에 없는 호텔 넣기')}</div>`}`)}`;
    }).join('');
    const compare = (T.compare || []).map((c, i) => fold('cmp' + i, false, esc(c.title), `<p>${esc(c.lead)}</p><ul class="list" style="margin-top:.6rem">${c.rows.map(r => `<li class="panel"><b style="font-size:1.1rem">${esc(r.name)}</b> ${r.best ? `<span class="chip">${esc(r.best)}</span>` : ''}<p class="when num">${esc(r.price)}</p><p style="margin-top:.35rem">${esc(r.why)}</p>${r.note ? `<p class="fine">${esc(r.note)}</p>` : ''}${r.url ? `<div class="btns keep">${link(r.url, '', r.link || '판매 페이지 보기', 'line small')}</div>` : ''}</li>`).join('')}</ul>`)).join('');
    $('#v-prep').innerHTML = `<header class="pagehead"><h1>여행 준비</h1><p id="prepleft">남은 일 ${left}개, 준비물 ${T.pack.reduce((n, c) => n + packLeft(c), 0)}개</p></header>
      <section class="sec"><h2>날짜별 할 일</h2>${stages}${WEB ? '' : `<div class="btns keep"><a class="btn small" href="trip.ics">${icon('clock')}<span>폰 달력에 알림으로 넣기</span></a></div>${INSTALLED && Geo.isIOS ? '<p class="fine">달력 화면에서 돌아오는 단추가 안 보이면 앱을 완전히 닫았다가 다시 여세요. 저장한 내용은 그대로 있습니다.</p>' : ''}`}</section>
      <section class="sec"><h2>예산</h2><p>${esc(B.note)}</p><div class="panel"><table class="tbl"><tbody>${B.rows.map(r => `<tr><td>${r.opt ? '<span class="chip gray">선택</span> ' : ''}${esc(r.name)}<small>${esc(r.note)}</small></td><td class="r">${Math.round(won(r) / 1000) / 10}만 원${r.cny ? `<small>${r.cny.toLocaleString()}위안</small>` : ''}</td></tr>`).join('')}</tbody><tfoot><tr><td>세 명 합계${extra ? '<small>선택은 빼고</small>' : ''}</td><td class="r">${Math.round(sum / 10000)}만 원${extra ? `<small>모두 하면 ${Math.round((sum + extra) / 10000)}만 원</small>` : ''}</td></tr></tfoot></table></div></section>
      <section class="sec"><h2>호텔</h2>${T.hotels.some(h => h.options.length > 1) ? '<p>예약한 곳을 고르면 일정, 지도, 택시 카드가 바뀝니다.</p>' : ''}${hotels}</section>
      ${compare ? `<section class="sec"><h2>표를 살 때 견주어 보기</h2>${compare}</section>` : ''}
      <section class="sec"><h2>준비물</h2>${T.pack.map((c, i) => fold('pack' + i, today >= '2027-03-15', `${esc(c.title)}<span class="cnt" data-cnt="pack">${packLeft(c) ? `남은 것 ${packLeft(c)}개` : '모두 챙김'}</span>`, c.items.map(x => checkRow('pack:' + x, esc(x))).join(''), 'panel')).join('')}</section>
      ${WEB ? '<section class="sec"><h2>내 서류</h2><p>예약번호는 이 웹 화면에 넣지 않습니다. 홈 화면에 추가한 앱에 넣으면 그 폰에만 저장됩니다.</p></section>' : `<section class="sec"><h2>내 서류</h2><p>예약번호처럼 남에게 보이면 안 되는 내용입니다. 이 폰에만 저장됩니다.</p><div class="panel">${T.docs.map(d => { const v = store.get('docs', {})[d.id] || ''; return `<label class="field"><span>${esc(d.name)}</span><input data-doc="${d.id}" value="${esc(v)}" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${esc(d.hint || '')}"></label>`; }).join('')}</div></section>`}
      <section class="sec"><h2>자료와 출처</h2><p class="fine">${esc(T.checked)}</p><p class="fine" style="margin-top:.5rem">지도는 <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>의 2026년 12월 28일 자료로 만들었습니다. 가공한 지도 자료의 <button class="textlink" data-act="license">이용 조건과 만든 방법</button>도 함께 적어 두었습니다.</p>${Object.keys(PIC).length ? fold('pics', false, `사진 ${Object.keys(PIC).length}장의 출처`, `<p class="fine">누구나 쓸 수 있게 공개된 사진입니다. 크기를 줄였고, 일부는 가장자리를 잘랐습니다. 줄인 사진도 원본과 같은 조건으로 쓸 수 있습니다.</p><ul class="credits fine">${Object.values(PIC).map(p => `<li><b>${esc(p.t)}</b><br><a href="${esc(p.page)}" target="_blank" rel="noopener">${esc(p.title)}</a><br>${credit(p)}</li>`).join('')}</ul>`) : ''}</section><div style="height:1.4rem"></div>`; tie($('#v-prep'));
  }
  /** 체크하면 남은 개수만 고친다. 화면을 새로 그리면 읽던 자리를 잃는다 */
  function recount() {
    if (ui.tab !== 'prep') return;
    for (const c of document.querySelectorAll('#v-prep .cnt')) { const n = c.closest('details').querySelectorAll('.check[aria-checked="false"]').length, job = c.dataset.cnt === 'job'; c.textContent = n ? `${job ? '남은 일' : '남은 것'} ${n}개` : job ? '모두 마침' : '모두 챙김'; }
    const n = k => document.querySelectorAll(`#v-prep .check[aria-checked="false"][data-key^="${k}:"]`).length; $('#prepleft').textContent = `남은 일 ${n('prep')}개, 준비물 ${n('pack')}개`;
  }

  // ---- 겹쳐 뜨는 화면. 안드로이드의 뒤로 가기로도 닫힌다
  const dlg = $('#sheet');
  const push = s => { try { history.pushState(s, ''); } catch (_) { /* 제한된 환경 */ } };
  const mark = () => !!(history.state && history.state.dlg);
  let backing = false; // 창을 닫으며 앱이 스스로 부른 뒤로 가기가 아직 끝나지 않았다
  function show(html, cls) { dlg.className = cls; dlg.innerHTML = html; tie(dlg); dlg.scrollTop = 0; if (!dlg.open) { dlg.showModal(); if (!mark()) push({ tab: ui.tab, dlg: 1 }); } dlg.focus({ preventScroll: true }); }
  const full = html => show(html, 'full');
  const sheet = html => show(`<button class="x" data-act="close" aria-label="닫기">${icon('close')}</button>${html}`, 'sheet');
  dlg.addEventListener('close', () => {
    Speech.stop();
    if (dlg.open) return; // 닫힘 신호는 조금 늦게 온다. 그사이 다른 창을 열었으면 새 창을 지우지 않는다
    dlg.innerHTML = ''; if (mark() && !backing) { backing = true; history.back(); }
  });
  dlg.addEventListener('click', e => { if (e.target !== dlg || dlg.className !== 'sheet') return; const r = dlg.getBoundingClientRect(); if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) dlg.close(); }); // 창 바깥을 누를 때만 닫는다
  dlg.addEventListener('cancel', e => { if (lift()) e.preventDefault(); });
  // 큰 사진은 손가락으로 밀거나 화살표 글쇠로도 넘긴다. 화면을 벌려 키운 동안과 왼쪽 끝(뒤로 가기 손짓)에서는 넘기지 않는다
  const flip = d => { const b = $(`#sheet .lb [data-d="${d}"]`); if (b) b.click(); };
  let from = null;
  dlg.addEventListener('keydown', e => { if (e.key === 'ArrowRight') flip(1); else if (e.key === 'ArrowLeft') flip(-1); });
  dlg.addEventListener('touchstart', e => { const t = e.touches; from = t.length === 1 && t[0].clientX > 28 && !(window.visualViewport && visualViewport.scale > 1.05) ? [t[0].clientX, t[0].clientY] : null; }, { passive: true });
  dlg.addEventListener('touchend', e => { if (!from) return; const t = e.changedTouches[0], x = t.clientX - from[0], y = t.clientY - from[1]; from = null; if (Math.abs(x) > 50 && Math.abs(x) > 1.6 * Math.abs(y)) flip(x < 0 ? 1 : -1); }, { passive: true });
  document.addEventListener('error', e => {
    const i = e.target; if (i.tagName !== 'IMG') return;
    if (i.dataset.pic) { noPic.add(i.dataset.pic); (i.closest('.pic') || i).remove(); }
    else i.replaceWith(Object.assign(document.createElement('p'), { className: 'gone', textContent: '사진을 아직 받지 못했습니다. 인터넷에 연결하면 보입니다.' }));
  }, true);
  addEventListener('online', () => noPic.clear());
  addEventListener('popstate', e => {
    const t = (e.state && e.state.tab) || 'today', own = backing; backing = false;
    if (own) { if (dlg.open) push({ tab: ui.tab, dlg: 1 }); else if (t !== ui.tab) push({ tab: ui.tab }); return; } // 그사이 연 창이나 옮긴 화면을 지킨다
    if (run.on) { push({ tab: ui.tab }); lit(); return; } // 주머니 속에서 뒤로 가기가 눌려도 그대로 둔다
    if (dlg.open) { if (lift()) push({ tab: ui.tab, dlg: 1 }); else dlg.close(); return; }
    if (t !== ui.tab) go(t, true);
  });

  // ---- 처음 열 때와 설정
  // ---- 가족 위치 함께 보기
  const FAMEND = Date.parse(T.days[T.days.length - 1].date + 'T00:00:00+08:00') + 864e5; // 여행 마지막 날이 지나면 저절로 끈다
  const famLine = () => !FAM.state.on ? '꺼져 있습니다.' : !navigator.onLine ? '인터넷이 없어 마지막으로 받은 위치만 보입니다.' : !FAM.up() ? '연결하고 있습니다. 1분이 넘게 걸리면 와이파이를 끄고 로밍으로 바꿔 보세요.' : `켜져 있습니다. ${kin().filter(p => p.id[0] === 'f').map(p => `${p.label} ${noted(p)}`).join(', ') || '다른 폰에서 아직 위치가 오지 않았습니다.'}`;
  const famText = () => `상하이 여행 앱 가족 암호\n${FAM.state.code}\n앱의 설정에서 '가족 위치 함께 보기'를 눌러 넣으세요.\n${location.origin}${location.pathname}#fam=${FAM.state.code}`;
  const FAMNOTE = `<ul class="quick" style="margin:.8rem 0 0"><li>앱이 화면에 떠 있는 동안만 새 위치를 보냅니다. 화면을 끄면 마지막 위치와 시각이 남습니다.</li><li>따로 다닐 때는 "위치 계속 보내기"를 누르고 주머니에 넣으세요. 화면을 검게 한 채로 계속 보냅니다. 배터리는 더 씁니다.</li><li>인터넷이 있어야 서로 보입니다. 중국에서는 한국 통신사 로밍으로 쓰세요. 호텔 와이파이에서는 안 될 수 있습니다.</li><li>위치는 이 폰에서 암호로 잠근 다음 바깥 중계 서버로 보냅니다. 서버는 내용을 볼 수 없습니다.</li><li>암호를 아는 사람은 위치를 볼 수 있습니다. 가족끼리만 나누세요.</li><li>여행이 끝나면 저절로 꺼집니다.</li></ul>`;
  function famSet(given = '') {
    if (FAM.state.on) return sheet(`<h2>가족 위치 함께 보기</h2><p id="famstate">${esc(famLine())}</p><p class="famcode num">${esc(FAM.state.code)}</p><p class="fine">다른 두 폰에도 이 암호를 넣어 주세요.</p>
      <div class="btns">${navigator.share ? btn('famshare', 'send', '카카오톡 등으로 보내기', 'main') : ''}${btn('famcopy', '', '암호 복사하기', 'line')}${btn('family', 'map', '지도에서 보기', navigator.share ? '' : 'main')}${darkBtn()}${btn('famoff', '', '끄기', 'line')}</div>${FAMNOTE}`);
    sheet(`<h2>가족 위치 함께 보기</h2><p>세 폰에 같은 가족 암호를 넣으면 서로의 위치가 지도에 나옵니다.</p>${given || !me() ? '' : `<div class="btns">${btn('famnew', 'people', '새 암호 만들어 켜기', 'main')}</div>`}
      <label class="field"><span>${me() && !given ? '이미 만든 암호가 있으면' : '받은 가족 암호'}</span><input id="famcode" autocapitalize="characters" autocomplete="off" spellcheck="false" value="${esc(given)}" placeholder="16자"></label><div class="btns">${btn('famon', 'check', '이 암호로 켜기', given || !me() ? 'main' : '')}</div>${FAMNOTE}`);
  }
  async function famStart(code) {
    if (!await FAM.start(code, role, store.get('famseen', {}))) return false;
    store.set('fam', FAM.state.code); if (Geo.state.real) FAM.offer(Geo.state.real, true); mapButtons(); return true;
  }
  if (FAM) FAM.on(s => {
    if (s.on) store.set('famseen', s.peers);
    if (run.on) return darkSay();
    if (map) { map.setPeople(kin()); if (/^f-/.test(map.selected || '')) selectPlace(kin().some(p => p.id === map.selected) ? map.selected : null); }
    const e = $('#famstate'); if (e) e.textContent = famLine(); if ($('#ck-fam')) famRow();
  });
  function pickRole() {
    full(`<div class="reader d1" style="padding-top:calc(var(--safe-t) + 2rem)"><h1>누가 쓰는 폰인가요?</h1><p style="margin-top:.4rem">고른 사람에 맞춰 화면이 바뀝니다. 나중에 설정에서 바꿀 수 있습니다.</p><div class="pick"><button data-act="role" data-r="mom">엄마<small>큰 글씨, 간단한 화면</small></button><button data-act="role" data-r="dad">아빠<small>큰 글씨, 간단한 화면</small></button><button data-act="role" data-r="me">나<small>일정 고치기, 준비 목록, 자세한 해설</small></button></div></div>`);
  }
  function settings() {
    const picks = T.hotels.filter(h => h.options.length > 1 || store.get('hotel.' + h.id, {}).pick === 'own');
    sheet(`<h2>설정</h2>
      <p class="fine">지금은 <b>${names[role] || ''}</b> 화면입니다.</p>
      <div class="btns keep">${['mom', 'dad', 'me'].filter(r => r !== role).map(r => btn('role', '', names[r] + ' 화면으로', 'line small', `data-r="${r}"`)).join('')}</div>
      <h3 style="margin-top:1.2rem">글자 크기</h3><div class="btns keep">${['보통', '크게', '아주 크게'].map((n, i) => btn('size', '', n, store.get('size', 0) === i ? 'main small' : 'line small', `data-n="${i}"`)).join('')}</div>
      ${me() ? '' : `<label class="field"><span>자녀 전화번호</span><input id="child" type="tel" value="${esc(store.get('child', ''))}" placeholder="+82 10 0000 0000"></label><p class="fine">중국에서도 걸리도록 +82로 시작해 넣어 주세요. 이 폰에만 저장됩니다.</p>${!picks.length ? '' : `
      <h3 style="margin-top:1.2rem">예약한 호텔</h3><p class="fine">자녀 폰에서 고른 곳과 같게 맞추어 주세요. 지도와 택시 카드가 이 호텔로 바뀝니다.</p>${picks.map(h => { const c = store.get('hotel.' + h.id, {}); return `<label class="field"><span>${esc(h.title)}</span><select data-hotel="${h.id}">${c.pick ? '' : '<option value="">아직 고르지 않음</option>'}${h.options.map(o => `<option value="${o.id}" ${c.pick === o.id ? 'selected' : ''}>${esc(o.choice || o.name)}</option>`).join('')}${c.pick === 'own' ? `<option value="own" selected>${esc(c.own.name)}</option>` : ''}</select></label>`; }).join('')}`}`}
      ${WEB ? '<p class="fine" style="margin-top:1rem">이 웹 화면에서는 위치를 쓸 수 없습니다. 내 위치와 가족 위치는 홈 화면에 추가한 앱의 지도에서 볼 수 있습니다.</p>' : `<h3 style="margin-top:1.2rem">가족 위치 함께 보기</h3><p class="fine">${esc(famLine())}</p><div class="btns keep">${btn('famset', 'people', FAM.state.on ? '암호 보기, 끄기' : '켜기', 'line small')}</div>
      <h3 style="margin-top:1.2rem">인터넷 없이 쓸 준비</h3><p id="offstate">확인하고 있습니다</p>${INSTALLED ? '' : `<div class="btns keep">${btn('install', 'plus', '홈 화면에 추가하는 방법', 'line small')}</div>`}<p class="fine">일정 버전 ${esc(T.version || '시험판')}. 세 사람 폰의 버전이 같은지 떠나기 전에 확인하세요.</p>
      <h3 style="margin-top:1.2rem">내 위치 맞추기</h3><p class="fine">파란 점이 실제 자리에서 500m쯤 어긋나 있을 때만 누르세요.</p><div class="btns keep">${btn('gcj', 'locate', Geo.state.gcj ? '보정 끄기 (지금 켜짐)' : '위치 보정 켜기', 'line small')}</div>`}`);
    if (!WEB) offlineState().then(([, t]) => { const e = $('#offstate'); if (e) e.innerHTML = t; });
  }
  async function offlineState() {
    if (!('serviceWorker' in navigator) || !window.caches) return ['no', '이 브라우저에서는 저장할 수 없습니다.'];
    const have = new Set((await (await caches.open('sh27')).keys()).map(r => r.url)), miss = a => a.filter(n => !have.has(new URL(n, location.href).href)).length;
    const ok = !miss(['data/trip.json', 'data/guide.json', 'data/map.json', 'js/app.js']), all = Object.values(PIC).map(p => p.src), left = miss(all);
    if (left || !ok) refill();
    if (ok && left) return ['wait', `<b style="color:var(--ok)">일정은 완료.</b> 인터넷이 없어도 일정, 지도, 해설이 모두 열립니다. 사진은 ${all.length}장 가운데 ${left}장이 남았습니다. 와이파이에 연결한 채로 1분쯤 켜 두세요.`];
    return ok ? ['ok', `<b style="color:var(--ok)">완료.</b> 인터넷이 없어도 일정, 지도, 해설, 사진이 모두 열립니다.${INSTALLED ? '' : ' 홈 화면에 추가한 뒤 그 아이콘으로 한 번 더 열어 주세요.'}`] : ['wait', '<b>아직입니다.</b> 와이파이에 연결한 채로 1분쯤 켜 두세요.'];
  }
  let promptEvent = null;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); promptEvent = e; if (ui.tab === 'today') renderToday(); });
  const installNote = () => WEB || INSTALLED || store.get('noinstall') ? '' : `<div class="note"><b>홈 화면에 추가하면 앱처럼 쓸 수 있습니다</b>중국에 가기 전에 해 두세요. 인터넷이 막혀도 열립니다.${Geo.isIOS ? ' 사파리에서 체크한 일과 적은 번호는 홈 화면 앱으로 옮겨지지 않으니, 먼저 추가하고 그 아이콘으로 열어 쓰세요.' : ''}<div class="btns keep">${btn('install', 'plus', '추가하는 방법', 'main small')}${btn('noinstall', '', '나중에', 'line small')}</div></div>`;
  const INSTALL = () => `<h2>홈 화면에 추가하기</h2>${!Geo.isIOS && (INAPP || SAMSUNG) ? `<p>지금 화면은 크롬이 아닙니다. 크롬에서 열어야 제대로 추가됩니다.</p><div class="btns keep"><a class="btn main" href="intent://${location.host}${location.pathname}#Intent;scheme=https;package=com.android.chrome;end">${icon('next')}<span>크롬에서 열기</span></a></div>` : ''}<ol class="quick" style="margin-top:.8rem">${(Geo.isIOS
    ? ['Safari에서 이 주소를 엽니다. 카카오톡 안에서 열렸다면 화면 아래쪽 버튼으로 Safari에서 다시 엽니다', '공유 버튼(네모에서 화살표가 나온 모양)을 누릅니다. 안 보이면 점 세 개 안에 있습니다', '"홈 화면에 추가"를 누르고, "웹 앱으로 열기"가 켜져 있는지 본 뒤 "추가"를 누릅니다', '홈 화면에 생긴 아이콘으로 열고, 와이파이에 연결한 채로 1분쯤 켜 둡니다. 일정, 지도, 사진이 폰에 저장됩니다', '"내 위치"를 눌러 위치 사용을 허용합니다']
    : ['크롬에서 이 주소를 엽니다. 카카오톡 안에서 열렸다면 점 세 개를 누르고 "다른 브라우저로 열기"에서 크롬을 고릅니다. 삼성 인터넷으로는 추가하지 마세요', '크롬 오른쪽 위 점 세 개를 누릅니다', '"홈 화면에 추가"를 누르고 "설치"를 누릅니다', '홈 화면에 생긴 아이콘으로 열고, 와이파이에 연결한 채로 1분쯤 켜 둡니다. 일정, 지도, 사진이 폰에 저장됩니다', '"내 위치"를 눌러 "정확한 위치"와 "앱 사용 중에만 허용"을 고릅니다']).map(x => `<li>${x}</li>`).join('')}</ol>`;

  // ---- 누르면 하는 일
  const acts = {
    tab: d => { if (d.tab === 'today' && ui.tab === 'today' && ui.now != null) ui.day = ui.now; go(d.tab); }, day: d => { ui.day = +d.i; ui.open = null; renderToday(); scrollTo(0, 0); },
    open: d => { ui.open = ui.open === d.id ? null : d.id; renderToday(); }, close: () => { if (!lift()) dlg.close(); },
    check: (d, el) => { const o = { ...store.get('done', {}) }; o[d.key] = !o[d.key]; store.set('done', o); el.setAttribute('aria-checked', !!o[d.key]); recount(); },
    goto: d => { const i = T.days.findIndex(x => stopsOf(x).some(s => s.place === d.place)); ui.mapDay = ui.tab === 'today' ? ui.day : Math.max(i, 0); if (dlg.open) dlg.close(); ui.want = d.place; go('map'); if (map) { ui.want = null; refreshMap(); mapButtons(); selectPlace(d.place, true); } },
    mapday: d => { ui.mapDay = d.i === 'all' ? 'all' : +d.i; ui.follow = false; selectPlace(null); refreshMap(true); mapButtons(); },
    zoom: d => map && map.zoomBy(+d.d), uncard: () => selectPlace(null), toilets: () => { if (!map) return; map.setToilets(!map.showToilets); if (map.showToilets && map.z < 14.6) map.zoomBy(14.8 - map.z); mapButtons(); },
    maphotel: () => { const h = hotelToday(); if (map && h.lat) { refreshMap(); selectPlace(h.slot, true); } },
    locate: () => locate(() => loadMap().then(() => { if (!inMap(Geo.state.pos)) return away(); if (ui.tab !== 'map') acts.tab({ tab: 'map' }); if (dlg.open) dlg.close(); follow(); }, () => {})), // 지도 파일을 다 읽기 전에 눌러도 읽은 뒤에 움직인다
    practice: () => locate(p => { const h = hotelToday(); Geo.practice(p, h.lat ? h : T.hotels[0].options[0]); if (dlg.open) dlg.close(); ui.follow = false; go('map'); renderMap().then(() => { selectPlace(null); refreshMap(); follow(); toast('걸어 보세요. 파란 점이 따라 움직입니다'); }, () => {}); }),
    endpractice: () => endPractice('연습을 끝냈습니다'), phonecheck: () => phoneCheck(), gpshelp: () => sheet(DENIED()),
    gaode: d => d.again ? locate(() => gaode(d.place, d.way)) : gaode(d.place, d.way),
    route: d => WEB ? acts.maps(d) : gaode(d.place),
    maps: d => { const p = spot(d.place), far = distTo(p) > 2500; sheet(`<h2>${esc(p.name)}까지 길찾기</h2><p>${far ? '대중교통' : '걷는'} 길을 엽니다. 도착점이 500m쯤 어긋나 보이면 중국어 이름으로 찾으세요.</p><div class="btns">${link(Geo.links.apple(p, far ? 'r' : 'w'), 'route', '애플 지도', 'main')}${link(Geo.links.amap(p, far ? 'bus' : 'walk'), 'route', '고덕지도')}${p.zh ? link(Geo.links.appleName(p), '', '애플 지도에서 중국어 이름으로 찾기', 'line') : ''}</div>`); },
    taxi: d => taxi(d.place), photo: d => photo(d.set, d.id), read: d => readGuide(d.id), daytales: d => dayTales(d.id), order: d => order(d.id), play: d => { if (Speech.on) return Speech.stop(); if (Geo.isIOS && !ui.muteTip) { ui.muteTip = true; toast('소리가 안 나면 아이폰의 무음 모드를 꺼 주세요'); } Speech.read(d.src || SRC); },
    tales: d => { ui.open = d.id; renderToday(); const e = $(`#s-${d.id} .tales`); if (e) e.scrollIntoView({ block: 'start' }); },
    fold: d => { Speech.stop(); ui.open = null; renderToday(); const e = $('#s-' + d.id); if (e) e.scrollIntoView({ block: 'start' }); },
    sayzh: d => { if (!synth) return toast('이 폰에서는 소리로 읽기를 쓸 수 없습니다'); if (Speech.on) Speech.stop(); synth.cancel(); if (synth.getVoices().length && !Speech.voice('zh')) toast('이 폰에 중국어 음성이 없습니다. 글씨를 보여 주세요'); Speech.one(d.t, 'zh-CN', .85); },
    phrases: d => { const g = T.phrases[+d.i]; full(`<div class="reader d1"><div class="top"><button class="btn line small" data-act="close">${icon('back')}<span>닫기</span></button></div><h1>${esc(g.title)}</h1><ul class="list" style="margin-top:1rem">${g.items.map(x => `<li><button class="phr" data-act="phrase" data-zh="${esc(x[1])}" data-ko="${esc(x[0])}" data-py="${esc(x[2])}"><b>${esc(x[0])}</b><span class="zh">${esc(x[1])}</span></button></li>`).join('')}</ul></div>`); },
    phrase: d => phrase(d.zh, d.ko, d.py), settings, install: () => { if (promptEvent && !INAPP && !SAMSUNG) { promptEvent.prompt(); promptEvent = null; } else sheet(INSTALL()); }, noinstall: () => { store.set('noinstall', true); renderToday(); },
    role: d => { role = d.r; store.set('role', role); if (dlg.open) dlg.close(); applyRole(); if (FAM && FAM.state.on) famStart(FAM.state.code); if (!me() && !store.get('child') && !WEB) toast('설정에서 자녀 전화번호를 넣어 주세요'); },
    size: d => { store.set('size', +d.n); const y = dlg.scrollTop; applyRole(); settings(); dlg.scrollTop = y; },
    gcj: () => { Geo.state.gcj = !Geo.state.gcj; store.set('gcj', Geo.state.gcj); Geo.stop(); Geo.practice(null); Geo.state.pos = Geo.state.real = null; mapButtons(); Geo.start(); dlg.close(); toast(Geo.state.gcj ? '위치 보정을 켰습니다' : '위치 보정을 껐습니다'); },
    lost: () => { const h = hotelToday(), child = store.get('child', ''); sheet(`<h2>괜찮습니다. 그 자리에 계세요</h2><ol class="quick" style="margin-top:.8rem"><li>움직이지 말고 가까운 가게나 지하철역 안내소 앞에 서 계세요</li><li>${child ? `아래 버튼으로 전화하${WEB ? '세요' : '거나 위치를 보내 주세요'}` : `카카오톡으로 전화하${WEB ? '세요' : '거나 아래 버튼으로 위치를 보내 주세요'}`}</li><li>연락이 안 되면 택시를 타고 호텔로 가시면 됩니다</li></ol><div class="btns">${child ? `<a class="btn main" href="tel:${esc(child)}">${icon('call')}<span>자녀에게 전화하기</span></a>` : ''}${WEB ? '' : btn('sendloc', 'send', '내 위치 보내기')}${btn('taxi', 'taxi', '호텔로 가는 택시 카드', '', `data-place="${h.slot}"`)}${btn('phrase', 'chat', '지나가는 분께 도움 청하기', '', `data-zh="我和家人走散了。请帮我给这家酒店打电话：${esc(h.zh)} ${esc(h.tel)}" data-ko="가족과 떨어졌어요. 이 호텔에 전화해 주세요." data-py=""`)}</div>`); },
    sendloc: () => { sheet('<h2>내 위치 보내기</h2><p id="locmsg" style="margin-top:.6rem">위치를 찾고 있습니다. 건물 밖에서 더 잘 잡힙니다.</p><div class="btns" id="locbtn"></div>'); locate(p => {
      const m = $('#locmsg'); if (!m) return; const text = `${names[role] || ''} 여기 ${Geo.links.pin(p.lat, p.lng)}`, child = store.get('child', '');
      m.innerHTML = `찾았습니다. 오차는 약 ${Math.round(p.acc)}m입니다.`; ui.loctext = text;
      $('#locbtn').innerHTML = `${navigator.share ? btn('share', 'send', '카카오톡 등으로 보내기', 'main') : ''}<a class="btn" href="sms:${esc(child)}${Geo.isIOS ? '&' : '?'}body=${encodeURIComponent(text)}">${icon('chat')}<span>문자로 보내기</span></a>${btn('copyloc', '', '글로 복사하기', 'line')}`;
    }); },
    share: () => navigator.share({ text: ui.loctext }).catch(() => {}),
    copyloc: async () => { try { await navigator.clipboard.writeText(ui.loctext); toast('복사했습니다'); } catch (_) { toast('복사하지 못했습니다'); } },
    copymsg: async d => { try { await navigator.clipboard.writeText(T.prep.find(p => p.id === d.id).msg.zh); toast('복사했습니다'); } catch (_) { toast('복사하지 못했습니다. 글을 길게 눌러 복사해 주세요'); } },
    famset: () => famSet(), famnew: async () => { await famStart(FAM.make()); famSet(); again(); locate(); },
    famon: async () => { const code = FAM.clean($('#famcode').value); if (!code) return toast('암호 16자를 그대로 넣어 주세요'); if (!await famStart(code)) return toast('이 브라우저에서는 쓸 수 없습니다'); famSet(); again(); locate(); },
    famoff: async () => { dlg.close(); store.set('fam', ''); store.set('famseen', {}); await FAM.quit(); if (map) map.setPeople(kin()); mapButtons(); again(); toast('가족 위치를 껐습니다'); },
    famshare: () => navigator.share({ text: famText() }).catch(() => {}), famcopy: async () => { try { await navigator.clipboard.writeText(FAM.state.code); toast('복사했습니다'); } catch (_) { toast('복사하지 못했습니다. 암호를 길게 눌러 복사해 주세요'); } },
    kin: d => selectPlace(d.place, true),
    family: async () => { if (dlg.open) dlg.close(); const L = kin(); if (!L.length) return famSet(); const all = [...L, ...(Geo.state.pos ? [Geo.state.pos] : [])], pts = all.filter(inMap).map(p => [p.lat, p.lng]); if (!pts.length) return away(); go('map'); await renderMap(); ui.follow = false; mapButtons(); refreshMap();
      map.fit(pts, { t: 130, r: 90, b: 230, l: 50 }, 17); map.select(null);
      const c = $('#map-card'); c.hidden = false; c.innerHTML = `<button class="x" data-act="uncard" aria-label="닫기">${icon('close')}</button><h2>가족 위치</h2><ul class="kin">${L.map(p => `<li><button data-act="kin" data-place="${p.id}"><b style="background:${p.color}">${esc(p.label)}</b><span>${esc(kinLine(p))}</span>${icon('next')}</button></li>`).join('')}</ul>${sharing() ? `<div class="btns keep">${darkBtn('small')}</div>` : ''}`; },
    getloc: () => sheet(`<h2>받은 위치를 지도에 표시</h2><p>부모님이 보낸 위치 메시지를 복사해 아래에 붙여 넣으세요.</p><label class="field"><span>받은 메시지</span><textarea id="locin" rows="3"></textarea></label><div class="btns">${btn('putloc', 'map', '지도에 표시', 'main')}</div>`),
    putloc: () => { const t = $('#locin').value.replace(/%2C/gi, ','), m = t.match(/(\d{3}\.\d{3,}),\s*(\d{2}\.\d{3,})/); if (!m) return toast('메시지에서 위치를 찾지 못했습니다'); const [lat, lng] = /coordinate=(gaode|autonavi)/.test(t) ? Geo.toWgs(+m[2], +m[1]) : [+m[2], +m[1]], label = /아빠/.test(t) ? '아빠' : '엄마', pp = store.get('people', []).filter(x => x.label !== label); pp.push({ id: 'p-' + label, label, lat, lng, color: label === '아빠' ? '#2f5d9b' : '#8a3b8f', when: `${dateKo(cnDate(now()))} ${new Date(now() + 8 * 3600e3).toISOString().slice(11, 16)}에 받음 (중국 시간)` }); store.set('people', pp); dlg.close(); go('map'); renderMap().then(() => { refreshMap(); selectPlace('p-' + label, true); }); },
    edit: d => { const s = find(d.id); sheet(`<h2>${esc(s.title)}</h2>${s.fixed ? '<p class="chip warn">출발이나 예약이 정해진 시각이라, 여기서 바꿔도 실제 시각은 그대로입니다</p>' : ''}<label class="field"><span>시작 시각</span><input id="e-t" type="time" value="${s.t}"></label><label class="field"><span>메모</span><textarea id="e-m" rows="3">${esc(s.memo || '')}</textarea></label><div class="btns keep">${btn('saveedit', 'check', '저장', 'main', `data-id="${s.id}"`)}${s.own ? btn('del', '', '이 일정 지우기', 'line', `data-id="${s.id}"`) : btn('skip', '', s.skip ? '다시 넣기' : '건너뛰기', 'line', `data-id="${s.id}"`)}</div>`); },
    saveedit: d => { const e = structuredClone(edits()), s = find(d.id), t = $('#e-t').value || s.t, ch = { t, memo: $('#e-m').value.trim() }; if (s.end) ch.end = hhmm(mins(s.end) + mins(t) - mins(s.t)); const a = e.add.find(x => x.id === d.id); if (a) Object.assign(a, ch); else e.s[d.id] = { ...(e.s[d.id] || {}), ...ch }; dlg.close(); saveEdits(e); toast('저장했습니다'); },
    skip: d => { const e = structuredClone(edits()); e.s[d.id] = { ...(e.s[d.id] || {}), skip: !find(d.id).skip }; dlg.close(); saveEdits(e); },
    del: d => { const e = structuredClone(edits()); e.add = e.add.filter(x => x.id !== d.id); dlg.close(); saveEdits(e); },
    add: () => sheet(`<h2>${ui.day + 1}일째에 일정 추가</h2><label class="field"><span>시각</span><input id="a-t" type="time" value="15:00"></label><label class="field"><span>무엇을</span><input id="a-n" placeholder="예: 기념품 가게"></label><label class="field"><span>메모</span><textarea id="a-m" rows="2"></textarea></label><div class="btns keep">${btn('saveadd', 'check', '추가', 'main')}</div>`),
    saveadd: () => { const n = $('#a-n').value.trim(); if (!n) return toast('무엇을 할지 적어 주세요'); const e = structuredClone(edits()); e.add.push({ id: 'own' + Date.now(), d: T.days[ui.day].id, t: $('#a-t').value || '15:00', title: n, say: $('#a-m').value.trim() }); dlg.close(); saveEdits(e); },
    delay: () => { const e = structuredClone(edits()), st = status(), day = T.days[ui.day], from = st.phase === 'trip' && st.today === day ? now() : 0; let n = 0, hit = ''; const list = stopsOf(day); for (const s of list) { if (at(s) <= from || s.skip) continue; if (s.fixed) { hit = s.title; break; } const ch = { t: hhmm(mins(s.t) + 30) }; if (s.end) ch.end = hhmm(mins(s.end) + 30); const a = e.add.find(x => x.id === s.id); if (a) Object.assign(a, ch); else e.s[s.id] = { ...(e.s[s.id] || {}), ...ch }; n++; } if (!n) return toast('미룰 일정이 없습니다'); saveEdits(e); toast(hit ? `${hit} 앞까지 30분 미뤘습니다. 그 시간은 바뀌지 않으니 늦지 않게 확인하세요` : '30분 미뤘습니다'); },
    license: async () => { sheet('<h2>지도 자료 이용 조건</h2><p id="lic" class="fine" style="white-space:pre-wrap;margin-top:.6rem">불러오고 있습니다</p>'); const t = await fetch('data/map-license.txt').then(r => (r.ok ? r.text() : ''), () => ''), e = $('#lic'); if (e) e.textContent = t || '불러오지 못했습니다. 인터넷에 연결한 뒤 다시 눌러 주세요.'; },
    undo: () => { const e = edits(); sheet(`<h2>처음 일정으로 되돌릴까요?</h2><p>나흘 동안 고친 일정 ${Object.keys(e.s).length}개와 추가한 일정 ${e.add.length}개가 메모까지 모두 지워집니다. 다시 살릴 수 없습니다.</p><div class="btns keep">${btn('undoall', '', '모두 되돌리기', 'main')}${btn('close', '', '그대로 두기', 'line')}</div>`); },
    undoall: () => { dlg.close(); saveEdits({ s: {}, add: [] }); toast('처음 일정으로 되돌렸습니다'); },
    pickhotel: d => { store.set('hotel.' + d.slot, { pick: d.id }); renderPrep(); refreshMap(); toast('일정과 지도에 반영했습니다'); },
    ownhotel: d => { const h = hotel(d.slot); sheet(`<h2>호텔 직접 넣기</h2><label class="field"><span>호텔 이름</span><input id="o-n" value="${h.id ? '' : esc(h.name)}"></label><label class="field"><span>중국어 이름</span><input id="o-z" lang="zh-Hans" value="${h.id ? '' : esc(h.zh)}"></label><label class="field"><span>중국어 주소</span><input id="o-a" lang="zh-Hans" value="${h.id ? '' : esc(h.addr)}"></label><label class="field"><span>전화번호</span><input id="o-p" type="tel" value="${h.id ? '' : esc(h.tel)}" placeholder="+86 21 0000 0000"></label><p class="fine">지도 위치는 호텔에 도착한 뒤 "지금 여기로 저장"을 누르면 잡힙니다.</p><div class="btns keep">${btn('saveown', 'check', '저장', 'main', `data-slot="${d.slot}"`)}${btn('hereown', 'locate', '지금 여기로 저장', 'line', `data-slot="${d.slot}"`)}</div>`); },
    saveown: (d, el, e, pos) => { const old = store.get('hotel.' + d.slot, {}), v = i => $(i).value.trim(), was = old.own || {}, own = { ...was, name: v('#o-n'), short: v('#o-n'), zh: v('#o-z'), addr: v('#o-a'), tel: v('#o-p') }; if (own.zh !== was.zh) { delete own.lat; delete own.lng; } if (pos) { own.lat = pos.lat; own.lng = pos.lng; } if (!own.name) return toast('호텔 이름을 넣어 주세요'); if (!own.zh) return toast('중국어 이름도 넣어 주세요. 기사님께 보여 드릴 글씨입니다'); store.set('hotel.' + d.slot, { pick: 'own', own }); dlg.close(); renderPrep(); refreshMap(); toast('저장했습니다'); },
    hereown: d => locate(p => { if ($('#o-n')) acts.saveown(d, null, null, p); }),
  };
  document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b && acts[b.dataset.act]) acts[b.dataset.act](b.dataset, b, e); });
  document.addEventListener('change', e => { const k = e.target.dataset.hotel; if (k && e.target.value && e.target.value !== 'own') { store.set('hotel.' + k, { pick: e.target.value }); render(); refreshMap(); toast('일정과 지도에 반영했습니다'); } });
  document.addEventListener('toggle', e => { const k = e.target.dataset && e.target.dataset.fold; if (k) ui.folds[k] = e.target.open; }, true);
  document.addEventListener('input', e => {
    if (e.target.dataset.doc) store.set('docs', { ...store.get('docs', {}), [e.target.dataset.doc]: e.target.value });
    // 010으로 적어도 중국에서 걸리게 +82로 바꾼다. 중국에서 010은 베이징 지역번호다
    if (e.target.id === 'child') store.set('child', e.target.value.replace(/[^+\d]/g, '').replace(/^(00)?82|^0/, '+82').replace(/^\+820/, '+82'));
    if (e.target.id === 'cny') $('#krw').textContent = Math.round((+e.target.value || 0) * T.budget.rate).toLocaleString() + '원';
  });

  // ---- 화면 바꾸기
  const TABS = () => [['today', 'today', '오늘'], ['map', 'map', '지도'], ['guide', 'story', me() ? '해설' : '이야기'], ...(me() ? [['prep', 'prep', '준비']] : []), ['help', 'help', '도움']];
  const views = { today: renderToday, map: renderMap, guide: renderGuide, prep: renderPrep, help: renderHelp };
  function go(tab, back) {
    if (!back && tab !== ui.tab) push({ tab });
    ui.tab = tab;
    for (const k of Object.keys(views)) $('#v-' + k).hidden = k !== tab;
    $('#tabs').innerHTML = TABS().map(([k, i, l]) => `<button data-act="tab" data-tab="${k}" ${k === tab ? 'aria-current="page"' : ''}>${icon(i)}${l}</button>`).join('');
    views[tab](); if (tab !== 'map') scrollTo(0, 0);
  }
  const render = () => views[ui.tab]();
  const again = () => { if (/today|help/.test(ui.tab)) render(); };
  function applyRole() { Object.assign(document.documentElement.dataset, { role: me() ? 'me' : 'parent', size: store.get('size', 0) }); if (map) { map.labelScale = scale(); map.invalidate(); } go('today', true); }

  let refill = () => {}; // 저장한 파일이 지워졌거나 어긋났으면 다시 채우고, 아직 없는 사진을 받아 달라고 한다
  let newer = () => {}; // 앱으로 돌아올 때 새 일정이 올라왔는지 본다
  try { history.replaceState({ tab: 'today' }, ''); } catch (_) { /* 제한된 환경 */ }
  applyRole();
  if (!role) pickRole();
  if (!WEB && navigator.permissions) navigator.permissions.query({ name: 'geolocation' }).then(p => { if (p.state === 'granted' || (p.state === 'prompt' && FAM.state.on)) Geo.start(); }).catch(() => {});
  if (FAM) {
    const code = store.get('fam', ''), got = FAM.clean((location.hash.match(/^#fam=(.+)/) || [])[1]);
    if (location.hash.startsWith('#fam=')) history.replaceState(history.state, '', location.pathname + location.search); // 암호를 주소창에 남기지 않는다
    if (code && now() < FAMEND) famStart(code);
    else if (code) { store.set('fam', ''); store.set('famseen', {}); FAM.start(code, role, {}).then(() => setTimeout(() => FAM.quit(), 6000)); } // 여행이 끝나면 서버에 남은 마지막 위치까지 지운다
    if (got && got !== code && role) { if (!Geo.isIOS && (INAPP || SAMSUNG)) sheet(`<h2>크롬에서 열어 주세요</h2><p>지금 화면은 크롬이 아니라서 여행 앱과 이어지지 않습니다.</p><p class="famcode num">${got}</p><div class="btns"><a class="btn main" href="intent://${location.host}${location.pathname}#fam=${got}#Intent;scheme=https;package=com.android.chrome;end">${icon('next')}<span>크롬에서 열기</span></a></div><p class="fine">안 열리면 위 암호를 적어 두었다가 여행 앱의 설정에 넣어 주세요.</p>`); else famSet(got); }
    document.addEventListener('visibilitychange', () => { if (document.hidden) FAM.rest(); else FAM.wake(); });
    addEventListener('online', () => { if (!document.hidden) FAM.wake(); }); // 끊겼던 인터넷이 돌아오면 기다리지 않고 바로 잇는다
  }
  /** 1분마다, 그리고 화면을 다시 켰을 때 시각에 맞춰 고친다. 날이 바뀌거나 호텔을 옮기면 지도와 도움도 따라간다 */
  function tick() {
    const y = scrollY, day = ui.mapDay;
    if (ui.tab === 'map') { syncDay(); if (day !== ui.mapDay) renderMap().catch(() => {}); else if (map) map.setPeople(kin()); }
    else if (ui.tab === 'today' && !dlg.open) { renderToday(); scrollTo(0, y); }
    else if (ui.tab === 'help' && !dlg.open && $('#v-help .bigcard').dataset.place !== hotelToday().slot) { renderHelp(); scrollTo(0, y); }
  }
  setInterval(() => { if (!document.hidden && !run.on) tick(); }, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { tick(); if (map) map.invalidate(); if (Geo.state.on) { Geo.stop(); Geo.start(); } updateWeather(); newer(); } });
  updateWeather();

  // ---- 택시 카드와 해설을 띄워 둔 동안에는 화면이 저절로 꺼지지 않게 한다 (아이폰 홈 화면 앱은 iOS 18.4부터)
  let lock = null, turn = Promise.resolve();
  const awake = () => turn = turn.then(async () => { // 한 번에 하나씩 한다. 겹쳐 부르면 붙잡아 둔 것을 잃어버려 화면이 안 꺼진다
    const on = !document.hidden && (run.on || (dlg.open && !!dlg.querySelector('.taxi, #play')));
    try { if (on && (!lock || lock.released)) { lock = await navigator.wakeLock.request('screen'); run.stuck = false; } else if (!on && lock) { const l = lock; lock = null; await l.release(); } } catch (_) { run.stuck = true; /* 안 되는 폰은 그대로 둔다 */ }
  });
  if (navigator.wakeLock) { document.addEventListener('click', awake); dlg.addEventListener('close', awake); document.addEventListener('visibilitychange', awake); }

  // ---- 화면을 검게 하고 위치 계속 보내기
  // 웹앱은 화면에 떠 있는 동안만 위치를 받는다. 그래서 화면이 꺼지지 않게 붙잡아 두고 검은 화면으로 덮어, 주머니에 넣고 다녀도 위치가 가게 한다.
  // 주머니 속에서 눌려 끝나지 않게 끝내기는 꾹 눌러야 하고, 중간에 화면이 꺼진 시간을 재어 두었다가 끝낼 때 알려 준다
  const dark = $('#dark'), bar = $('meta[name="theme-color"]'), held = () => !!lock && !lock.released;
  const wider = () => { const e = document.documentElement; if (e.requestFullscreen && !document.fullscreenElement) e.requestFullscreen({ navigationUI: 'hide' }).catch(() => {}); }; // 안드로이드는 전체 화면이면 가장자리를 스쳐도 앱이 닫히지 않는다
  function darkSay() {
    const e = $('#dkline'), n = FAM.state.sent, c = run.cell; if (!e) return;
    const s = run.stuck ? '폰이 화면을 켜 두지 못하게 막고 있습니다. 절전 모드를 꺼 주세요.' : !navigator.onLine ? '인터넷이 끊겼습니다. 다시 이어지면 저절로 보냅니다.' : !FAM.up() ? '연결하고 있습니다.' : !n || Date.now() - n > 12e4 ? `위치 신호를 찾고 있습니다.${n ? ` ${ago(n)}에 마지막으로 보냈습니다.` : ''}` : '방금 위치를 보냈습니다.';
    const t = s + (c ? ` 배터리 ${Math.round(c.level * 100)}%` : ''); if (e.textContent !== t) e.textContent = t; e.className = run.stuck || !navigator.onLine ? 'warn' : ''; dark.classList.toggle('stuck', run.stuck);
  }
  /** 안내를 잠깐 보여 주고 다시 검게 한다. 화면 켜 두기가 막혔으면 알아볼 수 있게 그대로 둔다 */
  function lit(ms) { if (!run.on) return; dark.classList.remove('off'); clearTimeout(run.dim); if (!run.stuck) run.dim = setTimeout(() => dark.classList.add('off'), ms || 10000); darkSay(); }
  function beat() {
    const p = Geo.state.real, c = run.cell; if (document.hidden) return;
    if (Date.now() - Math.max(run.kick, p ? p.t : 0) > 12e4) { run.kick = Date.now(); Geo.stop(); Geo.start(); } // 폰이 한동안 위치를 안 주면 다시 찾는다
    if (c && !c.charging && c.level <= run.floor) return darkEnd('low'); // 전화할 배터리는 남겨 둔다
    if (!held()) awake().then(lit); darkSay();
  }
  function darkStart() {
    if (!FAM.state.on) return famSet();
    const why = noLock(); if (why) return sheet(`<h2>이 폰에서는 화면을 켜 둘 수 없습니다</h2><p>${why}</p>`);
    Speech.stop(); if (dlg.open) dlg.close(); asked = null; wider();
    Object.assign(run, { on: true, since: Date.now(), kick: Date.now(), off: 0, lost: 0, done: false, stuck: false, tint: bar.content }); bar.content = '#000000'; FAM.state.keep = true;
    dark.className = ''; dark.innerHTML = `<div class="in"><h2>위치를 계속 보냅니다</h2><p id="dkline"></p><ul><li>이대로 주머니나 가방에 넣으세요. 화면은 곧 검게 바뀝니다.</li><li>전원 버튼은 누르지 마세요. 화면이 꺼지면 위치도 멈춥니다.</li><li>다시 쓰려면 화면을 한 번 누르고, 아래 버튼을 꾹 누르세요.</li></ul><button id="dkend"><span>꾹 눌러서 끝내기</span></button></div>`;
    if (!dark.open) dark.showModal(); dark.focus({ preventScroll: true });
    const p = Geo.state.real, fresh = p && Date.now() - p.t < 60000; if (!fresh) Geo.stop(); Geo.start(); if (fresh) FAM.offer(p, true);
    run.beat = setInterval(beat, 15000); run.floor = run.cell && run.cell.level <= .15 ? .05 : .15; awake().then(() => lit(20000)); // 처음에는 읽을 시간을 넉넉히 둔다
  }
  function darkEnd(why) {
    if (!run.on) return; run.on = false; FAM.state.keep = false; clearInterval(run.beat); clearTimeout(run.dim); clearTimeout(run.hold);
    bar.content = run.tint; if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); dark.close(); awake();
    if (Geo.state.real) FAM.offer(Geo.state.real, true); if (map && Geo.state.pos) map.setMe(Geo.state.pos); tick();
    const all = Math.round((Date.now() - run.since) / 6e4), lost = Math.round(run.lost / 6e4);
    if (why === 'low') sheet(`<h2>배터리가 적어서 멈췄습니다</h2><p>전화할 배터리를 남겨 두려고 위치 보내기를 끝냈습니다. 지금 ${Math.round(run.cell.level * 100)}% 남았습니다. 보조 배터리를 꽂고 다시 누르세요.</p><div class="btns">${btn('close', 'check', '알겠습니다', 'main')}</div>`);
    else if (why !== 'denied' && lost) sheet(`<h2>중간에 ${dur(lost)} 동안 멈췄습니다</h2><p>${dur(all)} 가운데 ${dur(lost)} 동안은 화면이 꺼져 있어서 위치를 보내지 못했습니다.</p><p style="margin-top:.5rem">전원 버튼이 눌렸거나 폰이 화면을 끈 것입니다. 자꾸 그러면 ${Geo.isIOS ? '저전력 모드를 끄고 해 보세요.' : '절전 모드를 끄고 해 보세요. 갤럭시는 설정 > 디스플레이 > 오동작 방지 필터도 꺼 보세요.'}</p><div class="btns">${btn('close', 'check', '알겠습니다', 'main')}</div>`);
    else if (why !== 'denied') toast(`${all ? dur(all) + ' 동안 켜 두었습니다. ' : ''}위치 계속 보내기를 끝냈습니다`);
  }
  if (FAM) {
    acts.dark = darkStart;
    if (navigator.getBattery) navigator.getBattery().then(c => { const set = () => { FAM.state.cell = c.level; }; run.cell = c; set(); c.addEventListener('levelchange', set); }).catch(() => {}); // 안드로이드만 알려 준다. 가족 목록에는 20% 아래일 때만 보인다
    dark.addEventListener('cancel', e => { e.preventDefault(); lit(); });
    dark.addEventListener('close', () => { if (!run.on) dark.innerHTML = ''; else if (!dark.open) { dark.showModal(); lit(); } }); // 뒤로 가기를 거듭 누르면 폰이 창을 닫기도 한다. 다시 덮는다
    dark.addEventListener('contextmenu', e => e.preventDefault());
    dark.addEventListener('pointerdown', e => { const seen = !dark.classList.contains('off'); lit(); clearTimeout(run.hold); if (!seen || !e.target.closest('#dkend')) return; dark.classList.add('hold'); run.hold = setTimeout(() => { run.done = true; dark.classList.add('done'); $('#dkend span').textContent = '이제 손을 떼세요'; if (navigator.vibrate) navigator.vibrate(60); }, 1500); });
    for (const k of ['pointerup', 'pointercancel']) addEventListener(k, () => { clearTimeout(run.hold); dark.classList.remove('hold'); if (run.done) { run.done = false; setTimeout(darkEnd, 250); } }); // 손을 뗀 뒤 조금 있다 닫아, 밑에 있던 단추가 눌리지 않게 한다
    dark.addEventListener('click', e => { if (!run.on || dark.classList.contains('done')) return; if (!e.detail && e.target.closest('#dkend')) darkEnd(); else wider(); }); // 글쇠로 누르면 바로 끝낸다
    document.addEventListener('visibilitychange', () => { if (!run.on) return; if (document.hidden) run.off = Date.now(); else { if (run.off) run.lost += Date.now() - run.off; run.off = 0; awake().then(lit); } });
  }

  // ---- 인터넷 없이 열기
  if (!WEB && 'serviceWorker' in navigator && location.protocol !== 'file:') {
    const sw = navigator.serviceWorker, had = !!sw.controller;
    // 기사님께 보여 드리는 화면처럼 다른 창이 떠 있으면 닫힌 뒤에 알린다
    const tell = () => { const top = run.on ? dark : dlg.open ? dlg : null; if (top) top.addEventListener('close', () => setTimeout(tell, 500), { once: true }); else sheet(`<h2>새 일정이 있습니다</h2><p>바뀐 내용을 받아 두었습니다. 눌러서 바꿔 주세요.</p><div class="btns">${btn('reload', 'check', '새 일정으로 바꾸기', 'main')}</div>`); };
    acts.reload = () => location.reload();
    if (had) sw.addEventListener('controllerchange', tell);
    sw.register('sw.js').then(reg => { let last = Date.now(); newer = () => { if (navigator.onLine && Date.now() - last > 18e5) { last = Date.now(); reg.update().catch(() => {}); } }; }).catch(() => {});
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    refill = () => { if (navigator.onLine) sw.ready.then(r => r.active && r.active.postMessage('check')).catch(() => {}); };
    refill();
  }
  const hot = WEB && window.claude && window.claude.hot;
  if (hot) {
    const back = d => { if (d && views[d.tab] && d.tab !== 'today') { ui.day = d.day || 0; go(d.tab, true); } };
    try { hot.snapshot(() => ({ tab: ui.tab, day: ui.day })); if (hot.ready) hot.ready(back); else back(hot.data); } catch (_) { /* 처음 화면 그대로 */ }
  }
  window.__app = { T, status, stopsOf, hotel, place, ui, go };
})();
