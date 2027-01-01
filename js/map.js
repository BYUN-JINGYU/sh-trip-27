/* 오프라인 벡터 지도 엔진
 * 서버나 지도 앱 없이 data/map.json 하나로 그린다. 좌표는 WGS-84라서 폰 GPS 값을 그대로 찍으면 맞는다.
 *   const m = new TripMap(canvas, mapData, { theme, onTap });
 *   m.setMarkers([...]); m.setMe({lat,lng,acc}); m.fit([[lat,lng],...]);
 */
'use strict';
const TripMap = (() => {
  const RAD = Math.PI / 180, EARTH = 6378137, MPP0 = 156543.03392804097;
  const ROADS = ['path', 'r5', 'r4', 'walk', 'lk', 'r3', 'r2', 'r1', 'hw'];
  // 확대 단계별 선 굵기(px)
  const WIDTH = {
    hw: [[0, .8], [9, 1.3], [11, 2], [13, 3.4], [15, 8], [17, 20], [19, 52]],
    r1: [[11.5, 1], [13, 2.4], [15, 7], [17, 18], [19, 50]],
    r2: [[12.5, 1], [14, 2.6], [15, 5], [17, 15], [19, 44]],
    r3: [[13.5, 1.2], [15, 3.6], [17, 12], [19, 36]],
    r4: [[14.5, 1.4], [16, 4.2], [17, 8.5], [19, 28]],
    walk: [[14.5, 1.6], [16, 4.6], [17, 9], [19, 30]],
    lk: [[14, 1.6], [16, 5], [17, 9], [19, 28]],
    r5: [[15.5, 1], [17, 4], [19, 14]],
    path: [[15.5, .9], [17, 1.8], [19, 4]],
    metro: [[10.5, 1.6], [13, 2.8], [15, 4], [17, 6], [19, 9]],
    maglev: [[8, 1.6], [13, 3], [17, 5]],
    hsr: [[0, 1], [13, 2]],
  };
  const LIGHT = {
    land: '#f1eee8', water: '#a5cfd6', green: '#cbe0b8', building: '#e2dbd1', buildingLine: '#d3cabd', plaza: '#ece4d6',
    aero: '#e6e4ea', terminal: '#d3cfdc', road: '#ffffff', casing: '#d2cabc', hw: '#f6cf86', hwCasing: '#d9a94e',
    path: '#c3b49b', walk: '#fdf3e2', hsr: '#8f8a86', text: '#3c3a37', halo: 'rgba(255,255,255,.92)', roadText: '#6d675f',
    stationText: '#23303a', me: '#1769e0', toilet: '#3f6fb5', waterText: '#33717f', greenText: '#416b2d',
  };

  const lerpWidth = (k, z) => {
    const s = WIDTH[k];
    if (z <= s[0][0]) return s[0][1];
    for (let i = 1; i < s.length; i++) if (z <= s[i][0]) {
      const [a, w0] = s[i - 1], [b, w1] = s[i];
      return w0 * Math.pow(w1 / w0, (z - a) / (b - a));
    }
    return s[s.length - 1][1];
  };

  function decode(s, q) {
    const out = [];
    let i = 0, x = 0, y = 0;
    const next = () => {
      let r = 0, sh = 0, b;
      do { b = s.charCodeAt(i++) - 63; r |= (b & 31) << sh; sh += 5; } while (b >= 32);
      return r & 1 ? ~(r >> 1) : r >> 1;
    };
    while (i < s.length) { x += next(); y += next(); out.push(x * q, y * q); }
    return out;
  }

  class TripMap {
    constructor(canvas, data, opts = {}) {
      this.cv = canvas; this.ctx = canvas.getContext('2d');
      this.base = document.createElement('canvas'); this.bctx = this.base.getContext('2d');
      this.data = data; this.opts = opts;
      this.theme = Object.assign({}, LIGHT, opts.theme);
      this.lon0 = data.o[0]; this.lat0 = data.o[1];
      this.k = Math.cos(this.lat0 * RAD); this.my0 = Math.log(Math.tan(Math.PI / 4 + this.lat0 * RAD / 2));
      this.minZ = 8.4; this.maxZ = 19;
      const b = data.b || [30.45, 120.25, 31.5, 122.05], [x0, y1] = this.project(b[0], b[1]), [x1, y0] = this.project(b[2], b[3]);
      this.bounds = [x0, y0, x1, y1];
      this.markers = []; this.routes = []; this.people = []; this.me = null; this.selected = null; this.places = opts.places || [];
      this.showToilets = false; this.labelScale = opts.labelScale || 1;
      this.font = opts.font || '-apple-system, "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif';
      this.cx = 0; this.cy = 0; this.z = 14;
      this.pointers = new Map(); this.baseView = null; this.obstacles = [];
      this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      this._bind();
      this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(canvas);
      // 폰이 그래픽 메모리를 거두면 그림이 지워진다. 돌려받으면 바탕까지 다시 그린다
      for (const c of [this.cv, this.base]) c.addEventListener('contextrestored', () => this.invalidate());
      this.resize();
    }

    // ---- 좌표 변환
    project(lat, lng) {
      return [(lng - this.lon0) * RAD * EARTH * this.k,
        (this.my0 - Math.log(Math.tan(Math.PI / 4 + lat * RAD / 2))) * EARTH * this.k];
    }
    unproject(x, y) {
      const lat = (2 * Math.atan(Math.exp(this.my0 - y / (EARTH * this.k))) - Math.PI / 2) / RAD;
      return [lat, this.lon0 + x / (EARTH * this.k) / RAD];
    }
    scaleAt(z) { return Math.pow(2, z) / (MPP0 * this.k); }
    get s() { return this.scaleAt(this.z); }
    toScreen(x, y) { const s = this.s; return [(x - this.cx) * s + this.w / 2, (y - this.cy) * s + this.h / 2]; }
    toWorld(px, py) { const s = this.s; return [(px - this.w / 2) / s + this.cx, (py - this.h / 2) / s + this.cy]; }

    resize() {
      const r = this.cv.getBoundingClientRect();
      if (!r.width || !r.height) return;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.w = r.width; this.h = r.height;
      this.cv.width = Math.round(r.width * this.dpr); this.cv.height = Math.round(r.height * this.dpr);
      this.baseView = null;
      if (this._pendingFit) { const f = this._pendingFit; this._pendingFit = null; this.fit(...f); }
      this.draw();
    }

    // ---- 바깥에서 부르는 것
    setMarkers(list) { this.markers = list.map(m => { const [x, y] = this.project(m.lat, m.lng); return Object.assign({ x, y }, m); }); this.invalidate(); }
    setRoutes(list) { this.routes = list.map(r => Object.assign({}, r, { w: r.pts.map(p => this.project(p[0], p[1])) })); this.invalidate(); }
    setPeople(list) { this.people = list.map(m => { const [x, y] = this.project(m.lat, m.lng); return Object.assign({ x, y }, m); }); this.draw(); }
    setMe(me) { if (me) { const [x, y] = this.project(me.lat, me.lng); this.me = Object.assign({ x, y }, me); } else this.me = null; this.draw(); }
    setHeading(deg) { if (this.me) { this.me.heading = deg; this.draw(); } }
    setToilets(on) { this.showToilets = on; this.invalidate(); }
    setTheme(t) { this.theme = Object.assign({}, LIGHT, t); this.invalidate(); }
    select(id) { this.selected = id; this.invalidate(); }
    invalidate() { this.baseView = null; this.draw(); }

    moveTo(lat, lng, z, animate = true) {
      const [x, y] = this.project(lat, lng);
      this._go(x, y, z == null ? this.z : z, animate);
    }
    fit(pts, pad = 48, maxZ = 16.5, animate = false) {
      if (!pts.length) return;
      if (!this.w) { this._pendingFit = [pts, pad, maxZ, animate]; return; }
      const p = typeof pad === 'number' ? { t: pad, r: pad, b: pad, l: pad } : pad;
      const w = pts.map(q => this.project(q[0], q[1]));
      const x0 = Math.min(...w.map(q => q[0])), x1 = Math.max(...w.map(q => q[0]));
      const y0 = Math.min(...w.map(q => q[1])), y1 = Math.max(...w.map(q => q[1]));
      const s = Math.min((this.w - p.l - p.r) / Math.max(x1 - x0, 1), (this.h - p.t - p.b) / Math.max(y1 - y0, 1));
      const z = Math.max(this.minZ, Math.min(maxZ, Math.log2(s * MPP0 * this.k)));
      const sc = this.scaleAt(z);
      this._go((x0 + x1) / 2 + (p.r - p.l) / 2 / sc, (y0 + y1) / 2 + (p.b - p.t) / 2 / sc, z, animate);
    }
    zoomBy(d) { this._go(this.cx, this.cy, this.z + d, true); }

    _go(x, y, z, animate) {
      cancelAnimationFrame(this._anim); this._animating = false;
      z = Math.max(this.minZ, Math.min(this.maxZ, z));
      if (!animate || this.reduced || !this.w) { this.cx = x; this.cy = y; this.z = z; this.draw(); return; }
      const f = { x: this.cx, y: this.cy, z: this.z }, t0 = performance.now(), T = 420;
      this._animating = true;
      const step = now => {
        const t = Math.min(1, (now - t0) / T), e = 1 - Math.pow(1 - t, 3);
        this.z = f.z + (z - f.z) * e; this.cx = f.x + (x - f.x) * e; this.cy = f.y + (y - f.y) * e;
        if (t < 1) this._anim = requestAnimationFrame(step); else this._animating = false;
        this.draw();
      };
      this._anim = requestAnimationFrame(step);
    }

    // ---- 손가락 조작
    _bind() {
      const c = this.cv; c.style.touchAction = 'none';
      const pos = e => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
      c.addEventListener('pointerdown', e => {
        cancelAnimationFrame(this._anim); this._animating = false;
        try { c.setPointerCapture(e.pointerId); } catch (_) { /* 합성 이벤트 */ }
        this.pointers.set(e.pointerId, pos(e));
        if (this.pointers.size === 1) { this._tap = { p: pos(e), t: e.timeStamp, moved: false }; this._v = [0, 0]; this._lt = e.timeStamp; }
        else if (this._tap) this._tap.moved = true;
      });
      c.addEventListener('pointermove', e => {
        const prev = this.pointers.get(e.pointerId); if (!prev) return;
        const now = pos(e), s = this.s;
        if (this.pointers.size === 1) {
          if (this._tap && Math.hypot(now[0] - this._tap.p[0], now[1] - this._tap.p[1]) > 9) this._tap.moved = true;
          if (this._tap && this._tap.moved) {
            const dx = now[0] - prev[0], dy = now[1] - prev[1], dt = Math.max(1, e.timeStamp - this._lt);
            this.cx -= dx / s; this.cy -= dy / s;
            this._v = [this._v[0] * .6 + dx / dt * .4, this._v[1] * .6 + dy / dt * .4]; this._lt = e.timeStamp;
            this.pointers.set(e.pointerId, now);
            if (this.opts.onDrag) this.opts.onDrag();
          }
        } else {
          const ids = [...this.pointers.keys()], o = this.pointers.get(ids.find(i => i !== e.pointerId));
          const d0 = Math.hypot(prev[0] - o[0], prev[1] - o[1]), d1 = Math.hypot(now[0] - o[0], now[1] - o[1]);
          const m0 = [(prev[0] + o[0]) / 2, (prev[1] + o[1]) / 2], m1 = [(now[0] + o[0]) / 2, (now[1] + o[1]) / 2];
          const w = this.toWorld(m0[0], m0[1]);
          if (d0 > 1 && d1 > 1) this.z = Math.max(this.minZ, Math.min(this.maxZ, this.z + Math.log2(d1 / d0)));
          const s2 = this.s; this.cx = w[0] - (m1[0] - this.w / 2) / s2; this.cy = w[1] - (m1[1] - this.h / 2) / s2;
          this.pointers.set(e.pointerId, now);
          if (this.opts.onDrag) this.opts.onDrag();
        }
        this.draw();
      });
      const up = e => {
        if (!this.pointers.delete(e.pointerId)) return;
        const tap = this._tap;
        if (e.type === 'pointerup' && tap && !tap.moved && !this.pointers.size) {
          const dbl = this._last && e.timeStamp - this._last.t < 300 && Math.hypot(tap.p[0] - this._last.p[0], tap.p[1] - this._last.p[1]) < 32;
          if (dbl) { this._last = null; this._zoomAt(tap.p, 1); } else { this._last = { p: tap.p, t: e.timeStamp }; this._hit(tap.p); }
        } else if (!this.pointers.size && tap && tap.moved && e.timeStamp - this._lt < 60) this._fling();
        if (!this.pointers.size) { this._tap = null; this.draw(); }
      };
      c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
      c.addEventListener('wheel', e => { e.preventDefault(); this._zoomAt(pos(e), -Math.max(-60, Math.min(60, e.deltaY)) / 110, false); if (this.opts.onDrag) this.opts.onDrag(); }, { passive: false });
    }
    _zoomAt(p, dz, animate = true) {
      const w = this.toWorld(p[0], p[1]), z = Math.max(this.minZ, Math.min(this.maxZ, this.z + dz)), s = this.scaleAt(z);
      this._go(w[0] - (p[0] - this.w / 2) / s, w[1] - (p[1] - this.h / 2) / s, z, animate);
    }
    _fling() {
      if (this.reduced) return;
      let [vx, vy] = this._v, last = performance.now();
      if (Math.hypot(vx, vy) < .12) return;
      this._animating = true;
      const step = now => {
        const dt = Math.min(40, now - last); last = now;
        this.cx -= vx * dt / this.s; this.cy -= vy * dt / this.s;
        const f = Math.pow(.994, dt); vx *= f; vy *= f;
        if (Math.hypot(vx, vy) > .02) this._anim = requestAnimationFrame(step); else this._animating = false;
        this.draw();
      };
      this._anim = requestAnimationFrame(step);
    }
    _hit(p) {
      let best = null, bd = 34;
      const edge = (this.edges || []).find(e => p[0] > e.box[0] - 6 && p[0] < e.box[2] + 6 && p[1] > e.box[1] - 6 && p[1] < e.box[3] + 6);
      if (edge && this.opts.onEdge) { this.opts.onEdge(edge.m); return; }
      for (const m of [...this.markers, ...this.people]) {
        const [x, y] = m.hx == null ? this.toScreen(m.x, m.y) : [m.hx, m.hy], d = Math.hypot(x - p[0], y - p[1]);
        if (d < bd) { bd = d; best = m; }
      }
      if (this.opts.onTap) this.opts.onTap(best, this.unproject(...this.toWorld(p[0], p[1])));
    }

    // ---- 층 준비: 처음 보일 때 한 번만 푼다
    _cells(L) {
      if (L.cells) return L.cells;
      const size = L.z >= 13.5 ? 1200 : L.z >= 11 ? 5000 : Infinity, map = new Map();
      for (const f of L.d) {
        const rings = (L.g ? f : [f]).map(e => decode(e, L.q));
        let x0 = 1e12, y0 = 1e12, x1 = -1e12, y1 = -1e12;
        for (const r of rings) for (let i = 0; i < r.length; i += 2) {
          if (r[i] < x0) x0 = r[i]; if (r[i] > x1) x1 = r[i]; if (r[i + 1] < y0) y0 = r[i + 1]; if (r[i + 1] > y1) y1 = r[i + 1];
        }
        const key = size === Infinity ? 0 : Math.floor((x0 + x1) / 2 / size) + '_' + Math.floor((y0 + y1) / 2 / size);
        let c = map.get(key);
        if (!c) map.set(key, c = { p: new Path2D(), b: [x0, y0, x1, y1] });
        c.b = [Math.min(c.b[0], x0), Math.min(c.b[1], y0), Math.max(c.b[2], x1), Math.max(c.b[3], y1)];
        for (const r of rings) {
          c.p.moveTo(r[0], r[1]);
          for (let i = 2; i < r.length; i += 2) c.p.lineTo(r[i], r[i + 1]);
          if (L.g) c.p.closePath();
        }
      }
      L.d = null;
      return (L.cells = [...map.values()]);
    }

    // ---- 그리기
    draw() { if (!this._raf) this._raf = requestAnimationFrame(() => { this._raf = 0; this._frame(); }); }

    /** 지도 자료가 있는 범위 밖으로 나가지 않게 한다 */
    _clamp() {
      const b = this.bounds;
      this.cx = Math.max(b[0], Math.min(b[2], this.cx)); this.cy = Math.max(b[1], Math.min(b[3], this.cy));
    }

    _frame() {
      if (!this.w) return;
      this._clamp();
      const v = this.baseView, s = this.s, busy = this.pointers.size > 0 || this._animating;
      let ok = false;
      if (v) {
        const r = s / v.s, dx = Math.abs(this.cx - v.cx) * s + this.w / 2, dy = Math.abs(this.cy - v.cy) * s + this.h / 2;
        const cover = dx <= v.hw * r + 1 && dy <= v.hh * r + 1;
        ok = busy ? cover && r > .55 && r < 2.2 : cover && Math.abs(r - 1) < .001;
      }
      if (!ok) this._renderBase();
      const c = this.ctx, b = this.baseView, r = s / b.s;
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.fillStyle = this.theme.land; c.fillRect(0, 0, this.cv.width, this.cv.height);
      const W = this.base.width * r, H = this.base.height * r;
      c.drawImage(this.base, (this.w / 2 + (b.cx - this.cx) * s) * this.dpr - W / 2, (this.h / 2 + (b.cy - this.cy) * s) * this.dpr - H / 2, W, H);
      c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      this._overlay(c);
      if (busy) { clearTimeout(this._settle); this._settle = setTimeout(() => this.draw(), 90); }
    }

    _renderBase() {
      const M = 1.4, w = this.w * M, h = this.h * M, d = this.dpr, s = this.s, z = this.z, c = this.bctx, T = this.theme;
      const pw = Math.round(w * d), ph = Math.round(h * d);
      if (this.base.width !== pw || this.base.height !== ph) { this.base.width = pw; this.base.height = ph; }
      this.baseView = { cx: this.cx, cy: this.cy, s, hw: w / 2, hh: h / 2 };
      c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = T.land; c.fillRect(0, 0, pw, ph);
      const world = () => c.setTransform(d * s, 0, 0, d * s, d * (w / 2 - this.cx * s), d * (h / 2 - this.cy * s));
      const vb = [this.cx - w / 2 / s, this.cy - h / 2 / s, this.cx + w / 2 / s, this.cy + h / 2 / s];
      const vis = L => z >= L.z && z < L.Z;
      const each = (L, fn) => { for (const q of this._cells(L)) if (q.b[0] < vb[2] && q.b[2] > vb[0] && q.b[1] < vb[3] && q.b[3] > vb[1]) fn(q.p); };
      world(); c.lineJoin = 'round'; c.lineCap = 'round';
      const Ls = this.data.layers.filter(vis);
      const fill = { sea: T.water, water: T.water, land: T.land, green: T.green, aero: T.aero, terminal: T.terminal, plaza: T.plaza, building: T.building };
      for (const L of Ls) if (L.g) {
        c.fillStyle = fill[L.k]; each(L, p => c.fill(p, 'nonzero'));
        if (L.k === 'building' && z >= 16.2) { c.strokeStyle = T.buildingLine; c.lineWidth = .8 / s; each(L, p => c.stroke(p)); }
      }
      const roads = ROADS.map(k => Ls.filter(L => L.k === k)).flat();
      if (z >= 13) for (const L of roads) if (L.k !== 'path') {
        c.strokeStyle = L.k === 'hw' ? T.hwCasing : T.casing; c.lineWidth = (lerpWidth(L.k, z) + (z >= 15 ? 2 : 1.4)) / s; each(L, p => c.stroke(p));
      }
      for (const L of roads) {
        if (L.k === 'path') { c.strokeStyle = T.path; c.setLineDash([4 / s, 3.4 / s]); c.lineCap = 'butt'; }
        else c.strokeStyle = L.k === 'hw' ? T.hw : L.k === 'walk' ? T.walk : z < 13 ? T.casing : T.road;
        c.lineWidth = lerpWidth(L.k, z) / s; each(L, p => c.stroke(p));
        c.setLineDash([]); c.lineCap = 'round';
      }
      for (const L of Ls) if (L.k === 'hsr' || L.k === 'maglev' || L.k === 'metro') {
        const wd = lerpWidth(L.k, z);
        c.globalAlpha = L.k === 'metro' ? (z >= 15 ? .55 : .8) : .9;
        c.strokeStyle = L.k === 'hsr' ? T.hsr : L.c; c.lineWidth = wd / s; each(L, p => c.stroke(p));
        if (L.k !== 'metro') { c.strokeStyle = '#fff'; c.lineWidth = wd * .5 / s; c.setLineDash([7 / s, 7 / s]); c.lineCap = 'butt'; each(L, p => c.stroke(p)); c.setLineDash([]); c.lineCap = 'round'; }
        c.globalAlpha = 1;
      }
      for (const R of this.routes) if (R.w.length > 1) {
        const draw = (st, lw, dash) => { c.strokeStyle = st; c.lineWidth = lw / s; c.setLineDash(dash.map(v => v / s)); c.beginPath(); R.w.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.stroke(); };
        draw('rgba(255,255,255,.9)', R.walk ? 8 : R.loop ? 5 : 6.5, []); draw(R.color, R.walk ? 5 : R.loop ? 2.5 : 3.5, R.walk ? [] : R.loop ? [9, 6] : [2, 8]); c.setLineDash([]);
      }
      if (z < 12.5) this._fade(c, vb, T.land);
      // 글자와 기호는 화면 크기 그대로
      c.setTransform(d, 0, 0, d, 0, 0);
      const S = (x, y) => [(x - this.cx) * s + w / 2, (y - this.cy) * s + h / 2];
      const boxes = [], F = this.labelScale;
      const free = (x0, y0, x1, y1) => { if (x1 < 0 || y1 < 0 || x0 > w || y0 > h) return false; for (const b of boxes) if (x0 < b[2] && x1 > b[0] && y0 < b[3] && y1 > b[1]) return false; boxes.push([x0, y0, x1, y1]); return true; };
      for (const m of this.markers) { const [x, y] = S(m.x, m.y); boxes.push([x - 17, y - 17, x + 17, y + 17]); }
      // 바탕은 화면보다 넓게 그리므로 화면에서 정한 이름표 자리를 그만큼 옮겨서 비워 둔다
      const ox = (w - this.w) / 2, oy = (h - this.h) / 2;
      for (const { b } of this._labels(c).values()) boxes.push([b[0] + ox, b[1] + oy, b[2] + ox, b[3] + oy]);
      const text = (t, x, y, size, color, weight = 600, align = 'center') => {
        c.font = `${weight} ${size}px ${this.font}`; c.textAlign = align; c.textBaseline = 'middle'; c.lineJoin = 'round';
        c.strokeStyle = T.halo; c.lineWidth = 3.4; c.strokeText(t, x, y); c.fillStyle = color; c.fillText(t, x, y);
      };
      const width = (t, size, weight = 600) => { c.font = `${weight} ${size}px ${this.font}`; return c.measureText(t).width; };
      for (const p of this.places) if (z >= (p.minz || 0) && z < (p.maxz || 99)) {
        const [x, y] = S(...this.project(p.lat, p.lng)), sz = (p.size || 14) * F, tw = width(p.name, sz, 700);
        if (free(x - tw / 2 - 4, y - sz * .8, x + tw / 2 + 4, y + sz * (p.sub ? 1.7 : .8))) {
          text(p.name, x, y, sz, p.water ? T.waterText : p.green ? T.greenText : T.text, 700); if (p.sub) text(p.sub, x, y + sz * 1.05, sz * .72, p.water ? T.waterText : T.roadText, 500);
        }
      }
      if (z >= 12.2) {
        const line = {}; for (const L of this.data.layers) if (L.k === 'metro' || L.k === 'maglev') line[(L.city || '') + L.ref] = L.c;
        const R0 = z >= 15 ? 6 : z >= 13.5 ? 4.6 : 3.2;
        const list = [];
        for (const st of this.data.stations) {
          const [x, y] = S(st[2], st[3]); if (x < -20 || y < -20 || x > w + 20 || y > h + 20) continue;
          c.beginPath(); c.arc(x, y, R0, 0, 7); c.fillStyle = '#fff'; c.fill(); c.lineWidth = R0 * .5;
          c.strokeStyle = st[4].length > 1 ? '#444' : line[(st[5] || '') + st[4][0]] || '#444'; c.stroke(); list.push([st, x, y]);
        }
        if (z >= 13.1) for (const [st, x, y] of list.sort((a, b) => b[0][4].length - a[0][4].length)) {
          const ko = st[6], sz = 12.5 * F, t1 = ko ? ko : st[0], tw = Math.max(width(t1, sz, 700), ko ? width(st[0], sz * .84, 500) : 0), hh = ko ? sz * 1.9 : sz;
          if (free(x - tw / 2 - 3, y + R0 + 2, x + tw / 2 + 3, y + R0 + 4 + hh)) {
            text(t1, x, y + R0 + 3 + sz * .55, sz, T.stationText, 700); if (ko) text(st[0], x, y + R0 + 3 + sz * 1.5, sz * .84, T.roadText, 500);
          }
        }
      }
      if (z >= 16.2) for (const e of this.data.entrances) {
        const [x, y] = S(e[1], e[2]); if (x < 0 || y < 0 || x > w || y > h) continue;
        const t = e[0] && e[0].length < 4 ? e[0] : '', r = 8 * F;
        if (!free(x - r, y - r, x + r, y + r)) continue;
        c.fillStyle = '#2d4a63'; c.beginPath(); this._rr(c, x - r, y - r, 2 * r, 2 * r, 4); c.fill();
        c.fillStyle = '#fff'; c.font = `700 ${11 * F}px ${this.font}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t || '↓', x, y + .5);
      }
      if (this.showToilets && z >= 14) for (const t of this.data.toilets) {
        const [x, y] = S(t[0], t[1]); if (x < 0 || y < 0 || x > w || y > h) continue;
        const r = (z >= 15.5 ? 10 : 7) * F;
        c.fillStyle = T.toilet; c.beginPath(); this._rr(c, x - r, y - r, 2 * r, 2 * r, 5); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.stroke();
        if (z >= 15.5) { c.fillStyle = '#fff'; c.font = `800 ${10 * F}px ${this.font}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('WC', x, y + .5); }
        boxes.push([x - r, y - r, x + r, y + r]);
      }
      if (z >= 14) for (const l of this.data.labels) {
        if (z < l[4]) continue;
        const [x, y] = S(l[1], l[2]); if (x < 0 || y < 0 || x > w || y > h) continue;
        const sz = 11.5 * F, tw = width(l[0], sz, 500) + 6, a = l[3] * RAD, bw = Math.abs(Math.cos(a)) * tw / 2 + Math.abs(Math.sin(a)) * sz / 2 + 2, bh = Math.abs(Math.sin(a)) * tw / 2 + Math.abs(Math.cos(a)) * sz / 2 + 2;
        if (!free(x - bw, y - bh, x + bw, y + bh)) continue;
        c.save(); c.translate(x, y); c.rotate(a); text(l[0], 0, 0, sz, T.roadText, 500); c.restore();
      }
    }
    /** 지도 자료가 끝나는 가장자리를 서서히 지워, 바다나 길이 직선으로 끊겨 보이지 않게 한다 */
    _fade(c, vb, land) {
      const [x0, y0, x1, y1] = this.bounds, F = 16000;
      const side = (gx0, gy0, gx1, gy1, rx, ry, rw, rh) => {
        if (rw <= 0 || rh <= 0) return;
        const g = c.createLinearGradient(gx0, gy0, gx1, gy1); g.addColorStop(0, land); g.addColorStop(1, land + '00');
        c.fillStyle = g; c.fillRect(rx, ry, rw, rh);
      };
      const W = vb[2] - vb[0], H = vb[3] - vb[1];
      side(x0, 0, x0 + F, 0, vb[0], vb[1], x0 + F - vb[0], H); side(x1, 0, x1 - F, 0, x1 - F, vb[1], vb[2] - x1 + F, H);
      side(0, y0, 0, y0 + F, vb[0], vb[1], W, y0 + F - vb[1]); side(0, y1, 0, y1 - F, vb[0], y1 - F, W, vb[3] - y1 + F);
    }
    _rr(c, x, y, w, h, r) { c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }

    _labelled(m) { return m.id === this.selected || this.z >= (m.minz || 12.4); }
    _byPrio() { return [...this.markers].sort((a, b) => (b.id === this.selected) - (a.id === this.selected) || (b.prio || 0) - (a.prio || 0)); }
    /** 이름표 자리를 정한다. 표시 아래가 먼저이고, 다른 이름표나 번호와 겹치면 둘레의 빈 곳을 찾는다. 다 막히면 아래에 두고, 그 자리에 앞선 이름표가 있으면 번호만 남긴다 */
    _labels(c) {
      const out = new Map(), taken = [], hit = (b, L) => L.some(q => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]);
      const all = this._byPrio().map(m => { const [x, y] = this.toScreen(m.x, m.y); return { m, x, y, dot: [x - 17, y - 17, x + 17, y + 17] }; });
      for (const { m, x, y, dot } of all) {
        if (!this._labelled(m)) continue;
        const on = m.id === this.selected, sz = (on ? 16 : 14) * this.labelScale; c.font = `700 ${sz}px ${this.font}`;
        const tw = c.measureText(m.label).width, h = sz * 1.25, dots = all.filter(o => o.dot !== dot).map(o => o.dot);
        if (this.avoid) { const [l, t, r, d] = this.avoid; dots.push([l + 2, t, r, d - 6]); } // 오른쪽 단추에 가리는 자리도 피한다
        const row = (y0, ty) => [['center', x], ['left', x - 10], ['right', x + 10]].map(([align, tx]) => { const l = tx - (align === 'center' ? tw / 2 : align === 'left' ? 0 : tw); return { align, x: tx, y: ty, b: [l - 5, y0, l + tw + 5, y0 + 4 + h] }; });
        const below = row(y + 17, y + 19 + sz * .6), above = row(y - 21 - h, y - 19 - sz * .6);
        const e = on ? 25 : 21, right = { align: 'left', x: x + e, y, b: [x + 17, y - h / 2 - 2, x + e + 5 + tw, y + h / 2 + 2] }, left = { align: 'right', x: x - e, y, b: [x - e - 5 - tw, y - h / 2 - 2, x - 17, y + h / 2 + 2] };
        const open = [below[0], right, left, below[1], below[2], ...above].filter(p => !hit(p.b, taken) && !hit(p.b, dots));
        // 화면 안에 다 들어오는 자리를 먼저 고른다
        const put = open.find(p => p.b[0] >= 0 && p.b[2] <= this.w) || open[0] || (hit(below[0].b, taken) ? null : below[0]);
        if (put) { taken.push(put.b); out.set(m, put); }
      }
      return out;
    }

    /** 화면 밖의 먼 곳은 가장자리에 화살표와 이름을 붙인다. 누르면 그곳으로 간다 */
    _edges(c, taken) {
      this.edges = [];
      const top = 78, low = this.h - 44, mx = this.w / 2, my = (top + low) / 2, sz = 14 * this.labelScale, av = this.avoid;
      c.font = `700 ${sz}px ${this.font}`; c.textBaseline = 'middle'; c.textAlign = 'left';
      // 같은 지역의 먼 곳이 한쪽에 몰려 있으면 지역 이름 하나로 묶는다
      const groups = [];
      for (const m of this.markers) {
        if (!m.far || (m.sx > -4 && m.sx < this.w + 4 && m.sy > 40 && m.sy < this.h + 4)) continue;
        const d = Math.hypot(m.sx - mx, m.sy - my), g = m.area && groups.find(g => g.m.area === m.area && Math.hypot(m.sx - g.m.sx, m.sy - g.m.sy) < d * .25);
        if (!g) groups.push({ m, label: m.label }); else { g.label = m.area; if ((m.prio || 0) > (g.m.prio || 0)) g.m = m; }
      }
      for (const { m, label } of groups) {
        const dx = m.sx - mx, dy = m.sy - my, w = c.measureText(label).width + 40, h = sz + 18;
        const k = Math.min(dx ? (this.w / 2) / Math.abs(dx) : 1e9, dy ? (low - my) / Math.abs(dy) : 1e9);
        let x = Math.max(8, Math.min(this.w - 8 - w, mx + dx * k - w / 2)), y = Math.max(top, Math.min(low - h, my + dy * k - h / 2));
        if (av && x + w > av[0] - 6 && y < av[3] + 8) y = av[3] + 8;
        for (const e of this.edges) if (x < e.box[2] && x + w > e.box[0] && y < e.box[3] + 6 && y + h > e.box[1] - 6) y = e.box[3] + 6;
        // 지도 위 이름표를 가리면 그 아래로 내린다
        for (const b of taken) if (x < b[2] && x + w > b[0] && y < b[3] && y + h > b[1] - 34 && b[3] + 6 + h < low) y = b[3] + 6;
        const right = dx > 0, a = Math.atan2(dy, dx), ax = right ? x + w - 15 : x + 15;
        c.save(); c.shadowColor = 'rgba(0,0,0,.3)'; c.shadowBlur = 5; c.shadowOffsetY = 1; c.beginPath(); this._rr(c, x, y, w, h, h / 2); c.fillStyle = m.color || '#444'; c.fill(); c.restore();
        c.fillStyle = '#fff'; c.fillText(label, right ? x + 13 : x + 27, y + h / 2 + .5);
        c.save(); c.translate(ax, y + h / 2); c.rotate(a); c.beginPath(); c.moveTo(6, 0); c.lineTo(-4, -5.5); c.lineTo(-4, 5.5); c.closePath(); c.fill(); c.restore();
        this.edges.push({ m, label, box: [x, y, x + w, y + h] });
      }
    }
    _overlay(c) {
      const T = this.theme;
      if (this.me) {
        const [x, y] = this.toScreen(this.me.x, this.me.y), acc = Math.min(this.me.acc || 0, 3000) * this.s;
        if (acc > 14) { c.beginPath(); c.arc(x, y, acc, 0, 7); c.fillStyle = 'rgba(23,105,224,.12)'; c.fill(); c.strokeStyle = 'rgba(23,105,224,.35)'; c.lineWidth = 1; c.stroke(); }
      }
      for (const m of this.markers) [m.sx, m.sy] = this.toScreen(m.x, m.y);
      const show = this._labels(c), boxes = [...show.values()].map(p => p.b);
      for (const m of this._byPrio().reverse()) {
        const x = m.sx, y = m.sy; if (x < -80 || y < -60 || x > this.w + 80 || y > this.h + 60) continue;
        const on = m.id === this.selected, r = on ? 19 : 15;
        c.save(); c.shadowColor = 'rgba(0,0,0,.28)'; c.shadowBlur = 5; c.shadowOffsetY = 2;
        c.beginPath(); if (m.kind === 'hotel') this._rr(c, x - r, y - r, 2 * r, 2 * r, 7); else c.arc(x, y, r, 0, 7);
        c.fillStyle = m.color || '#c0392b'; c.fill(); c.restore();
        c.lineWidth = 2.5; c.strokeStyle = '#fff'; c.stroke();
        c.fillStyle = '#fff'; c.font = `800 ${(m.mark && m.mark.length > 1 ? 11.5 : 15) * (on ? 1.2 : 1)}px ${this.font}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(m.mark || '', x, y + .5);
        const p = show.get(m);
        if (p) {
          c.font = `700 ${(on ? 16 : 14) * this.labelScale}px ${this.font}`; c.textAlign = p.align; c.lineJoin = 'round'; c.strokeStyle = T.halo; c.lineWidth = 4;
          c.strokeText(m.label, p.x, p.y); c.fillStyle = T.text; c.fillText(m.label, p.x, p.y);
        }
      }
      this._edges(c, boxes);
      const R = 21, near = [];
      for (const p of this.people) {
        const [x, y] = this.toScreen(p.x, p.y); Object.assign(p, { px: x, py: y });
        const g = near.find(q => Math.abs(q[0].px - x) < 2 * R + 2 && Math.abs(q[0].py - y) < 2 * R + 2); if (g) g.push(p); else near.push([p]);
      }
      for (const g of near) g.forEach((p, k) => {
        const x = p.hx = g[0].px + (k - (g.length - 1) / 2) * (2 * R + 5), y = p.hy = g[0].py - R - 17, on = p.id === this.selected;
        c.save(); c.shadowColor = 'rgba(0,0,0,.3)'; c.shadowBlur = 5; c.shadowOffsetY = 2; c.fillStyle = p.color || '#7a3b8f';
        const a = Math.atan2(p.py - y, p.px - x), d = .42; c.beginPath(); c.moveTo(p.px, p.py); c.lineTo(x + R * Math.cos(a - d), y + R * Math.sin(a - d)); c.arc(x, y, R, a - d, a + d, true); c.closePath(); c.fill(); c.restore();
        c.lineWidth = on ? 4 : 2.5; c.strokeStyle = '#fff'; c.beginPath(); c.arc(x, y, R, 0, 7); c.stroke(); c.beginPath(); c.arc(p.px, p.py, 4, 0, 7); c.fillStyle = '#fff'; c.fill();
        c.fillStyle = '#fff'; c.font = `800 13.5px ${this.font}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(p.label, x, y + .5);
        if (p.note) { c.font = `700 ${12.5 * this.labelScale}px ${this.font}`; c.lineJoin = 'round'; c.strokeStyle = T.halo; c.lineWidth = 4; c.strokeText(p.note, x, y - R - 9); c.fillStyle = T.text; c.fillText(p.note, x, y - R - 9); }
      });
      if (this.me) {
        const [x, y] = this.toScreen(this.me.x, this.me.y);
        if (this.me.heading != null) {
          c.save(); c.translate(x, y); c.rotate(this.me.heading * RAD); const g = c.createRadialGradient(0, 0, 6, 0, 0, 52); g.addColorStop(0, 'rgba(23,105,224,.6)'); g.addColorStop(1, 'rgba(23,105,224,0)');
          c.fillStyle = g; c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, 52, -Math.PI / 2 - .5, -Math.PI / 2 + .5); c.closePath(); c.fill(); c.restore();
        }
        c.save(); c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = 5; c.beginPath(); c.arc(x, y, 11, 0, 7); c.fillStyle = '#fff'; c.fill(); c.restore();
        // 2분 넘게 새 신호가 없으면 회색으로 바꿔 옛 자리라는 것을 알린다
        c.beginPath(); c.arc(x, y, 8, 0, 7); c.fillStyle = this.me.t && Date.now() - this.me.t > 120000 ? '#7b858a' : T.me; c.fill();
      }
    }
  }
  return TripMap;
})();
if (typeof module !== 'undefined') module.exports = TripMap;
