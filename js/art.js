/* 직접 그린 그림과 아이콘. 사진이나 외부 폰트가 필요 없어 인터넷이 없어도 그대로 보인다. */
'use strict';
const Art = (() => {
  const W = 'fill="#fff"';
  const box = (x, y, w, h, o) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" ${W} opacity="${o}"/>`;
  // 그림은 0~400 폭에 그리고 양옆을 -200~600까지 이어 그린다. 높이에 맞춰 그림 전체가 나오고, 넓은 화면에서는 이어 그린 곳이 옆을 채운다.
  const wrap = (inner, h = 170) => `<svg class="scene" viewBox="0 0 400 ${h}" preserveAspectRatio="xMidYMax meet" aria-hidden="true" focusable="false">${inner}</svg>`;

  /** 와이탄에서 본 푸동 */
  function skyline() {
    const back = [[-196, 100, 24, .1], [-168, 86, 20, .12], [-142, 106, 28, .1], [-108, 94, 22, .13], [-80, 112, 26, .1], [-50, 88, 20, .12], [-26, 102, 22, .1], [404, 96, 22, .12], [430, 108, 28, .1], [462, 86, 20, .13], [486, 100, 26, .1], [516, 92, 22, .12], [542, 110, 26, .1], [572, 88, 26, .12], [0, 104, 26, .1], [22, 92, 20, .12], [44, 110, 24, .1], [124, 98, 22, .12], [148, 84, 18, .14], [168, 100, 26, .1], [196, 78, 20, .13], [330, 88, 22, .13], [354, 100, 20, .1], [376, 82, 26, .12]]
      .map(([x, y, w, o]) => box(x, y, w, 138 - y, o)).join('');
    const pearl = `<g ${W} opacity=".95">
      <rect x="94" y="14" width="2" height="34"/><circle cx="95" cy="46" r="4.5"/><rect x="93.4" y="48" width="3.2" height="14"/>
      <circle cx="95" cy="67" r="10"/><rect x="88.5" y="72" width="2.6" height="38"/><rect x="93.7" y="72" width="2.6" height="38"/><rect x="98.9" y="72" width="2.6" height="38"/>
      <circle cx="95" cy="112" r="14"/><path d="M87 120 76 138h5l10-15zM103 120l11 18h-5l-10-15zM93 124h4v14h-4z"/></g>`;
    const jinmao = `<path ${W} opacity=".55" d="M232 138V84h2v-9h2v-8h2v-7h2l2-14 2 14h2v7h2v8h2v9h2v54z"/>`;
    const swfc = `<path ${W} opacity=".72" fill-rule="evenodd" d="M262 138 265 34h18l3 104zM269 39l1.6 11h6.8L279 39z"/>`;
    const tower = `<path ${W} opacity=".9" d="M296 138c-2-40 1-84 9-124 3-3 9-1 11 3 4 40 7 81 6 121z"/><path d="M310 15c-5 38-6 82-2 123" fill="none" stroke="var(--day)" stroke-width="1.6" opacity=".45"/>`;
    const river = `<path ${W} opacity=".2" d="M-400 138h1200v38H-400z"/>` + [[-170, 148, 64], [-84, 156, 50], [420, 148, 56], [492, 158, 70], [20, 146, 60], [120, 151, 44], [210, 146, 70], [310, 153, 60], [60, 159, 90], [230, 162, 80]]
      .map(([x, y, w]) => `<rect x="${x}" y="${y}" width="${w}" height="1.6" rx=".8" ${W} opacity=".45"/>`).join('');
    const boat = `<path ${W} opacity=".9" d="M168 146h44l-6 8h-32zM178 139h22v6h-22zM184 134h10v4h-10z"/>`;
    return wrap(back + jinmao + swfc + tower + pearl + river + boat);
  }

  /** 우전: 물 위로 기둥을 세운 집들, 돌다리, 백련탑, 노 젓는 배 */
  function watertown() {
    const tier = (y, w) => `<path d="M${352 - w} ${y}q${w * .5}-1 ${w - 3}-6h6q${w * .5} 5 ${w - 3} 6l2-3v5h-${2 * w + 4}v-5z"/><rect x="${352 - w * .6}" y="${y + 2}" width="${w * 1.2}" height="9"/>`;
    const pagoda = `<g ${W} opacity=".4"><rect x="351" y="16" width="2" height="16"/>${[8, 9.5, 11, 12.5, 14, 15.5].map((w, i) => tier(36 + i * 11, w)).join('')}</g>`;
    const house = (x, base, w, h, roof, gable) => {
      const y = base - h;
      let win = '', post = '';
      for (let i = x + 6; i < x + w - 9; i += 11) win += `<rect x="${i}" y="${y + h * .32}" width="7" height="${h * .42}"/>`;
      for (let i = x + 4; i < x + w; i += (w - 10) / 3) post += `<rect x="${i}" y="${base}" width="2.4" height="13"/>`;
      const wall = gable ? `<path ${W} opacity=".95" d="M${x + w - 3} ${base}V${y - roof + 3}h3v-5h5v-5h8v5h5v5h3v${base - y + roof - 3}z"/>` : '';
      return `<rect x="${x}" y="${y}" width="${w}" height="${h}" ${W} opacity=".46"/><path ${W} opacity=".95" d="M${x - 6} ${y + 1}q8-3 12-${roof}h${w - 12}q4 ${roof - 3} 12 ${roof}v2H${x - 6}z"/><g fill="var(--day)" opacity=".62">${win}</g><g ${W} opacity=".7">${post}</g><rect x="${x - 2}" y="${base - 2}" width="${w + 4}" height="3" ${W} opacity=".95"/>${wall}`;
    };
    const far = `<path ${W} opacity=".2" d="M132 138v-14h-4l7-8h34l7 8h-2v-8h-3l7-9h38l7 9h-3v8h3l6-8h30l7 8h-4v14z"/><path ${W} opacity=".2" d="M268 138c16-20 40-34 74-36 24-1 44 8 58 18 22 10 52 16 84 18z"/>` + [-290, 372].map(x => `<path transform="translate(${x})" ${W} opacity=".2" d="M132 138v-14h-4l7-8h34l7 8h-2v-8h-3l7-9h38l7 9h-3v8h3l6-8h30l7 8h-4v14z"/>`).join('');
    const water = `<path ${W} opacity=".2" d="M-400 138h1200v38H-400z"/>` + [[-150, 152, 60], [-64, 161, 44], [416, 150, 50], [486, 160, 64], [14, 158, 60], [104, 163, 44], [196, 152, 34], [214, 160, 80], [330, 156, 54]].map(([x, y, w]) => `<rect x="${x}" y="${y}" width="${w}" height="1.6" rx=".8" ${W} opacity=".45"/>`).join('');
    const bridge = `<path ${W} opacity=".95" fill-rule="evenodd" d="M156 140l10-4 6-5 6-5 7-5 8-4 11-2 11 2 8 4 7 5 6 5 6 5 10 4v5h-30a18 18 0 0 0-36 0h-30z"/><path d="M166 129l12-9 13-8 13-3 13 3 13 8 12 9M178 120v6M191 112v6M204 109v6M217 112v6M230 120v6" fill="none" stroke="#fff" stroke-width="1.8" opacity=".85"/>`;
    const lantern = [[134, 116], [142, 119]].map(([x, y]) => `<path d="M${x} ${y - 7}v4" stroke="#fff" stroke-width="1"/><ellipse cx="${x}" cy="${y}" rx="3.400" ry="3" ${W}/><path d="M${x} ${y + 3}v3" stroke="#fff" stroke-width="1.200"/>`).join('') + '<path d="M130 108q8 5 16 5" fill="none" stroke="#fff" stroke-width="1"/>';
    const boat = `<g ${W} opacity=".95"><path d="M262 146q34 12 70-1l-7 9h-55z"/><path d="M280 146q2-12 16-12t16 12z" opacity=".8"/><circle cx="325" cy="121" r="3.200"/><path d="M321.500 125h7l1.500 11-2 10h-3l-1-8-1.500 8h-2z"/><path d="M322 129l17 27" stroke="#fff" stroke-width="1.800" fill="none"/></g>`;
    return wrap(far + pagoda + house(72, 136, 60, 27, 13) + house(-8, 136, 66, 36, 16, true) + lantern + water + bridge + boat);
  }

  /** 예원의 누각과 구곡교, 목련 가지 */
  function garden() {
    const roof = (cx, y, w, h) => `<path d="M${cx - w} ${y}q2 6 9 6h${2 * w - 18}q7 0 9-6l3 4q-3 8-13 8.500H${cx - w + 10}q-10-.5-13-8.500zM${cx - w + 12} ${y + 5}q${w * .5}-${h * .35} ${w * .62}-${h}h${2 * (w - 12 - w * .62)}q${w * .12} ${h * .65} ${w * .62} ${h}z"/>`;
    const house = `<g ${W} opacity=".92">${roof(250, 66, 40, 22)}<rect x="222" y="80" width="56" height="15" opacity=".55"/>${roof(250, 92, 56, 14)}<rect x="206" y="106" width="88" height="24" opacity=".55"/><rect x="200" y="130" width="100" height="5"/></g>` +
      `<g fill="var(--day)" opacity=".55">${[212, 226, 240, 254, 268, 282].map(x => `<rect x="${x}" y="110" width="7" height="16"/>`).join('')}</g><path ${W} d="M249 34h2v12h-2z" opacity=".9"/>`;
    const water = `<path ${W} opacity=".2" d="M-400 138h1200v38H-400z"/>`;
    const bridge = `<path d="M620 136h-70l-10 9h-44l-10-9H358l-10 9h-34l-9-9h-26M200 136h-24l-12 11h-40l-12-9H78l-12 11H-24l-11-10h-44l-12 10h-60l-11-9h-60" fill="none" stroke="#fff" stroke-width="5" stroke-linejoin="round" opacity=".95"/>` +
      `<path d="M620 126h-69l-10 9h-44l-10-9H360l-10 9h-34l-9-9h-7M200 126h-26l-12 11h-40l-12-9H76l-12 11H-25l-11-10h-43l-12 10h-60l-11-9h-60" fill="none" stroke="#fff" stroke-width="1.6" opacity=".7"/>`;
    const bloom = (x, y, r, a) => `<g transform="translate(${x} ${y}) rotate(${a}) scale(${r})"><path d="M0 0C-9-3-12-13-7-20-1-16 1-8 0 0z"/><path d="M0 0C9-3 12-13 7-20 1-16-1-8 0 0z"/><path d="M0 0C-5-7-5-17 0-23 5-17 5-7 0 0z"/><path d="M0 0c-10 1-16-4-18-11C-10-13-4-8 0 0zM0 0c10 1 16-4 18-11C10-13 4-8 0 0z" opacity=".75"/></g>`;
    const branch = `<path d="M-220 8C-150 22-60 25-4 30 40 34 70 52 104 48s44-20 62-18M-96 21c12 12 26 16 40 16M58 44c10-12 12-20 26-26M120 45c8 10 20 14 30 14" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" opacity=".75"/><g ${W} opacity=".95">${bloom(-128, 17, .8, -20)}${bloom(-54, 38, .75, 70)}${bloom(86, 20, .95, 18)}${bloom(168, 30, 1.05, 40)}${bloom(38, 34, .8, -14)}${bloom(150, 60, .7, 96)}</g>`;
    return wrap(house + water + bridge + branch);
  }

  /** 임시정부 청사와 신톈디: 돌로 문틀을 두른 골목집, 골목 어귀의 아치, 플라타너스, 찻집 탁자 */
  function lane() {
    const back = [[-196, 70, 34, .1], [-150, 92, 26, .12], [-112, 60, 24, .1], [-76, 84, 30, .12], [-34, 74, 26, .1], [404, 66, 26, .12], [440, 88, 30, .1], [480, 56, 24, .12], [514, 80, 30, .1], [556, 70, 26, .12], [60, 26, 26, .12], [96, 40, 22, .1], [284, 20, 28, .12], [322, 36, 22, .1]]
      .map(([x, y, w, o]) => box(x, y, w, 138 - y, o)).join('');
    // 석고문 집 한 채: 어깨를 세운 박공벽, 덧창이 달린 위층 창, 반달 장식을 얹은 돌 문틀과 검은 문
    const house = (x, o) => {
      const c = x + 32, shutter = X => `<rect x="${X}" y="80" width="9" height="15" fill="var(--day)" opacity=".5"/><path d="M${X - 1.500} 80v15M${X + 10.500} 80v15" stroke="#fff" stroke-width="2.400" opacity=".95"/><path d="M${X - 3.500} 97h16" stroke="#fff" stroke-width="1.600" opacity=".95"/>`;
      return `<g ${W}><path opacity="${o}" d="M${x} 138V72h6v-5h7q3-12 19-12t19 12h7v5h6v66z"/><path opacity=".95" d="M${x - 2} 70.500h9v-5h6.500q3-12.500 18.500-12.500t18.500 12.500H${x + 57}v5h9v2.500H${x + 54.500}v-5H${x + 49}q-3-12.500-17-12.500t-17 12.500H${x + 9.500}v5H${x - 2}z"/></g>` +
        `<circle cx="${c}" cy="66" r="3.200" fill="var(--day)" opacity=".5"/>` + shutter(x + 11) + shutter(x + 44) +
        `<g ${W}><path d="M${c - 13} 138v-33h26v33h-6v-27h-14v27z"/><path d="M${c - 15} 104.500q1-10.500 15-10.500t15 10.500z"/></g><path d="M${c - 8.500} 102q1.500-5 8.500-5t8.500 5z" fill="var(--day)" opacity=".5"/>` +
        `<rect x="${c - 7}" y="111" width="14" height="27" fill="var(--day)" opacity=".72"/><path d="M${c} 111v27" stroke="#fff" stroke-width=".8" opacity=".7"/><circle cx="${c - 2.600}" cy="125" r="1.100" ${W}/><circle cx="${c + 2.600}" cy="125" r="1.100" ${W}/>`;
    };
    // 골목 어귀: 아치 안으로 멀어지는 집들이 보인다
    const gate = `<path ${W} opacity=".9" fill-rule="evenodd" d="M172 138V62h56v76h-9v-34a19 19 0 0 0-38 0v34z"/><path ${W} d="M168 58h64v5h-64zM182 58v-7h36v7z"/><rect x="184" y="68" width="32" height="8" rx="1" fill="var(--day)" opacity=".55"/><path d="M181 138v-34a19 19 0 0 1 38 0v34z" fill="var(--day)" opacity=".28"/>` +
      `<g ${W}><path opacity=".58" d="M181 138v-31l11 9v22zM219 138v-31l-11 9v22z"/><path opacity=".34" d="M192 138v-18h2q1-5 6-5t6 5h2v18z"/><path opacity=".95" d="M196.500 138v-10a3.500 3.500 0 0 1 7 0v10z"/></g><path d="M184.500 138v-13l3.500 1.500V138zM215.500 138v-13l-3.500 1.500V138z" fill="var(--day)" opacity=".45"/>` +
      `<path d="M200 85v5" stroke="#fff" stroke-width="1"/><ellipse cx="200" cy="94" rx="4.200" ry="3.700" ${W}/><path d="M200 97.500v3" stroke="#fff" stroke-width="1.200"/>`;
    const tree = (x, y, r, o) => `<g ${W} opacity="${o}"><path d="M${x - 2} 146V${y}h4v${146 - y}z"/><circle cx="${x}" cy="${y - r * .5}" r="${r}"/><circle cx="${x - r * .85}" cy="${y}" r="${r * .7}"/><circle cx="${x + r * .85}" cy="${y}" r="${r * .7}"/></g>`;
    // 찻집 탁자와 양산
    const cafe = x => `<g ${W}><path d="M${x - 19} 122q3-13 19-13t19 13z" opacity=".96"/><path d="M${x - .8} 109h1.600v42h-1.600z"/><rect x="${x - 11}" y="138" width="22" height="2.400" rx="1"/><path d="M${x - 19} 134h2.400v8h8v9h-2v-7h-4.500v7h-2zM${x + 19} 134h-2.400v8h-8v9h2v-7h4.500v7h2z" opacity=".9"/><path d="M${x + 4} 134h5v4h-5z"/></g><path d="M${x - 9} 121q1-9 9-12M${x + 9} 121q-1-9-9-12" fill="none" stroke="var(--day)" stroke-width="1" opacity=".5"/>`;
    const ground = `<path ${W} opacity=".2" d="M-400 138h1200v38H-400z"/>` + [[-170, 148, 60], [-80, 160, 70], [20, 151, 40], [120, 162, 60], [186, 146, 28], [180, 153, 40], [330, 160, 70], [430, 150, 60], [520, 161, 60]].map(([x, y, w]) => `<rect x="${x}" y="${y}" width="${w}" height="1.600" rx=".8" ${W} opacity=".4"/>`).join('');
    return wrap(back + house(-122, .42) + house(-54, .5) + house(26, .5) + house(98, .42) + house(238, .42) + house(310, .5) + house(392, .5) + house(460, .42) + gate + ground + tree(6, 104, 14, .8) + tree(388, 108, 13, .8) + tree(-140, 104, 14, .7) + tree(542, 106, 14, .7) + cafe(94) + cafe(306));
  }

  /** 아침 정원과 집으로 가는 비행기 */
  function fly() {
    const cloud = (x, y, s, o) => `<path transform="translate(${x} ${y}) scale(${s})" ${W} opacity="${o}" d="M8 30a13 13 0 0 1 3-25A21 21 0 0 1 50 2a15 15 0 0 1 24 10 9.500 9.500 0 0 1-2 18z"/>`;
    const plane = `<g transform="translate(232 52) rotate(-14) scale(.8)" ${W}><path d="M-74 2C-70-6-52-9-34-9H44c18 0 32 5 36 10-4 5-18 9-36 9H-40C-58 10-70 8-74 2z"/><path d="M-10 4h26l-38 44h-13zM-8-7h20L-6-34h-10zM-72 1h18l-12-26h-9z" opacity=".85"/></g>`;
    const trail = `<path d="M34 106c50-6 92-16 130-32" fill="none" stroke="#fff" stroke-width="2.4" stroke-dasharray="2 9" stroke-linecap="round" opacity=".8"/>`;
    const tree = (x, y, r, o) => `<g ${W} opacity="${o}"><rect x="${x - 1.500}" y="${y}" width="3" height="${r + 10}"/><circle cx="${x}" cy="${y - r * .3}" r="${r}"/><circle cx="${x - r * .8}" cy="${y + r * .25}" r="${r * .68}"/><circle cx="${x + r * .8}" cy="${y + r * .25}" r="${r * .68}"/></g>`;
    const ground = `<path ${W} opacity=".16" d="M-220 122c80 18 150 22 220 6 60-16 130-14 200-4s140 6 200-8c70-16 150-14 220 2v58H-220z"/><path ${W} opacity=".22" d="M-220 150c70 8 150 6 220-4 70-10 150-8 220 0s130 4 180-4c60-8 140-8 220 4v30H-220z"/><ellipse cx="236" cy="156" rx="86" ry="8" ${W} opacity=".34"/>`;
    return wrap(cloud(-150, 34, .9, .2) + cloud(476, 8, .85, .2) + tree(-138, 120, 16, .5) + tree(-62, 130, 12, .7) + tree(446, 114, 13, .7) + tree(530, 112, 17, .5) + cloud(22, 14, .9, .2) + cloud(312, 26, 1, .24) + trail + plane + ground + tree(40, 118, 15, .62) + tree(78, 128, 11, .85) + tree(352, 112, 17, .62) + tree(316, 128, 10, .85));
  }

  const scenes = { pudong: skyline, wuzhen: watertown, yuyuan: garden, lane, plane: fly };
  const P = {
    today: '<path d="M7 3v18"/><circle cx="7" cy="7" r="3"/><circle cx="7" cy="17" r="3"/><path d="M13.500 7H21M13.500 17H21"/>',
    map: '<path d="M12 21s7-6.200 7-11.500A7 7 0 0 0 5 9.500C5 14.800 12 21 12 21z"/><circle cx="12" cy="9.500" r="2.500"/>',
    story: '<path d="M4 5.500C6.500 4 9.500 4 12 5.800 14.500 4 17.500 4 20 5.500V19c-2.500-1.500-5.500-1.500-8 .3C9.500 17.500 6.500 17.500 4 19zM12 5.800v13.500"/>',
    prep: '<path d="M9.500 6H20M9.500 12H20M9.500 18H20M3.500 6l1.300 1.300L7 5M3.500 12l1.300 1.300L7 11M3.500 18l1.300 1.300L7 17"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.300 9.300A2.800 2.800 0 1 1 12 12.800V14"/><path d="M12 17.200v.1"/>',
    hotel: '<path d="M4 20V5h10v15M14 10h6v10M2.500 20h19M7.500 9h3M7.500 13h3"/>',
    taxi: '<path d="M4 16v-3.500L6 7.500h12l2 5V16zM4 12.500h16M9.500 7.500V5h5v2.500M6 16v2.500M18 16v2.500M7.500 14.200h.1M16.500 14.200h.1"/>',
    call: '<path d="M6 3.500h3l1.500 4.500-2 1.500a12 12 0 0 0 6 6l1.500-2 4.500 1.500v3A2.500 2.500 0 0 1 18 20.500 14.500 14.500 0 0 1 3.500 6 2.500 2.500 0 0 1 6 3.500z"/>',
    send: '<path d="M21 3 10 14M21 3l-7 18-4-7-7-4z"/>',
    speak: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4 4 0 0 1 0 6M18 6.500a7.500 7.500 0 0 1 0 11"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="1.500"/>',
    locate: '<circle cx="12" cy="12" r="6.500"/><circle cx="12" cy="12" r="2"/><path d="M12 2.500v3M12 18.500v3M2.500 12h3M18.500 12h3"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>', close: '<path d="m6 6 12 12M18 6 6 18"/>',
    check: '<path d="m5 12.500 4.500 4.500L19 7.500"/>', next: '<path d="m9 5 7 7-7 7"/>', back: '<path d="m15 5-7 7 7 7"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.200 2.200M16.200 16.200l2.200 2.200M18.400 5.600l-2.200 2.200M7.800 16.200l-2.200 2.200"/>',
    route: '<circle cx="6" cy="18.500" r="2.500"/><circle cx="18" cy="5.500" r="2.500"/><path d="M8.500 18.500H15a3.250 3.250 0 0 0 0-6.500H9a3.250 3.250 0 0 1 0-6.500h6.500"/>',
    chat: '<path d="M4 5h16v11H10l-5 4v-4H4z"/>', sos: '<path d="M12 3.500 21.500 20h-19zM12 10v4.500M12 17.300v.1"/>',
    edit: '<path d="m4 20 1-4.500L15.500 5 19 8.500 8.500 19zM13.500 7 17 10.500"/>', clock: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7v5l3.500 2"/>',
    food: '<path d="M4 11h16a8 8 0 0 1-5 7.400V20H9v-1.600A8 8 0 0 1 4 11zM8 7.500c0-1.500 1.500-1.500 1.500-3M12.500 7.500c0-1.500 1.500-1.500 1.500-3"/>',
    money: '<rect x="3" y="6" width="18" height="12.500" rx="2"/><path d="m9 9 3 3 3-3M12 12v4M9.800 13h4.400"/>',
    people: '<circle cx="9" cy="8.300" r="3.300"/><path d="M2.800 19.500c0-3.600 2.600-5.600 6.200-5.600s6.200 2 6.200 5.600"/><path d="M15.600 5.200a3.300 3.300 0 0 1 0 6.200M17.600 14.300c2.300.8 3.600 2.600 3.600 5.200"/>',
    beam: '<rect x="8" y="3.500" width="8" height="17" rx="2"/><path d="M4.800 8.500a6.500 6.500 0 0 0 0 7M19.200 8.500a6.500 6.500 0 0 1 0 7"/>',
    share: '<path d="M12 15V3.500M8 7l4-3.500L16 7M6 11H4.500v9.500h15V11H18"/>',
  };
  const icon = (n, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${P[n] || ''}</svg>`;
  return { scene: name => scenes[name](), icon };
})();
if (typeof module !== 'undefined') module.exports = Art;
