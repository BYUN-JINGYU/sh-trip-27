/* 가족 위치 함께 보기
 * 세 폰에 같은 가족 암호를 넣으면, 앱을 보고 있는 동안 서로의 위치가 지도에 나온다.
 * 위치는 이 폰에서 가족 암호로 잠근 뒤(AES-GCM) 공용 중계 서버 세 곳(MQTT)을 거쳐 보낸다. 서버에는 잠긴 글과 뜻 없는 이름만 남는다.
 * 서버는 2027-01-01에 중국 본토 열 곳에서 이름이 바르게 나오고 접속이 열리는 곳으로 골랐다. HiveMQ의 본래 이름(broker.hivemq.com)은 중국에서 엉뚱한 주소가 나와, 같은 서버의 다른 이름(mqtt-dashboard.com)을 쓴다.
 * 앞의 두 서버는 사람마다 마지막 글 하나를 남겨 두므로, 나중에 앱을 연 폰도 마지막 위치를 받는다. 세 번째(EMQX)는 남겨 두지 않는다(2027-01-01에 아홉 번 시험).
 * 그래서 앱을 열면 켜져 있는 다른 폰에 한 번 물어보고, 물음을 받은 폰은 마지막 위치를 다시 보낸다.
 */
'use strict';
const Family = (() => {
  const RELAYS = ['wss://mqtt-dashboard.com:8884/mqtt', 'wss://test.mosquitto.org:8081/mqtt', 'wss://broker.emqx.io:8084/mqtt'], ASK = '0';
  const SLOT = { me: '1', mom: '2', dad: '3' }, ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 헷갈리는 I, O, 0, 1은 뺐다
  const E = new TextEncoder(), D = new TextDecoder(), rand = n => crypto.getRandomValues(new Uint8Array(n)), hex = a => [...a].map(x => x.toString(16).padStart(2, '0')).join('');
  const state = { on: false, code: '', peers: {}, sent: 0, keep: false, cell: null }, listeners = []; // keep은 화면을 검게 하고 계속 보내는 중인지, cell은 배터리(0~1)
  const tell = () => listeners.forEach(f => f(state));
  let key = null, room = '', who = '', links = [], mine = null, last = null, run = 0;

  /** 새 암호. 16자라 짐작해서 맞힐 수 없다 */
  const make = () => [...rand(16)].map(x => ABC[x % 32]).join('').replace(/(.{4})(?=.)/g, '$1-');
  /** 카카오톡으로 받은 글을 통째로 붙여 넣어도 암호만 골라낸다 */
  function clean(text) {
    const t = String(text || '').toUpperCase(), m = t.match(/[A-HJ-NP-Z2-9]{4}(?:\s*-\s*[A-HJ-NP-Z2-9]{4}){3}/), s = (m ? m[0] : t).replace(/[\s-]/g, '');
    return /^[A-HJ-NP-Z2-9]{16}$/.test(s) ? s.replace(/(.{4})(?=.)/g, '$1-') : '';
  }

  // ---- MQTT 3.1.1에서 쓰는 만큼만: 접속, 구독, 보내기, 살아 있음 알리기
  const str = s => { const b = E.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
  const pkt = (head, body = []) => { const len = []; let n = body.length; do { const d = n % 128; n >>= 7; len.push(n ? d | 128 : d); } while (n); return new Uint8Array([head, ...len, ...body]); };
  class Link {
    constructor(url) { this.url = url; this.wait = 3000; this.up = false; this.dead = false; this.open(); }
    open() {
      let buf = new Uint8Array(0), ws;
      try { ws = this.ws = new WebSocket(this.url, 'mqtt'); } catch (_) { return; }
      ws.binaryType = 'arraybuffer';
      const late = setTimeout(() => this.drop(ws), 15000);
      ws.onopen = () => ws.send(pkt(0x10, [...str('MQTT'), 4, 2, 0, 60, ...str('s' + hex(rand(8)))]));
      ws.onmessage = e => {
        clearTimeout(this.quiet);
        const add = new Uint8Array(e.data), all = new Uint8Array(buf.length + add.length); all.set(buf); all.set(add, buf.length); buf = all;
        for (;;) {
          let i = 1, n = 0, m = 1, d;
          do { if (i >= buf.length || i > 4) return; d = buf[i++]; n += (d & 127) * m; m *= 128; } while (d & 128);
          if (n > 4096) return ws.close(); // 우리가 보내는 글은 200바이트도 안 된다
          if (buf.length < i + n) return;
          const head = buf[0], body = buf.slice(i, i + n); buf = buf.slice(i + n);
          if (head >> 4 === 2 && body[1] === 0) { this.up = true; this.wait = 3000; clearTimeout(late); this.beat = setInterval(() => { this.send(pkt(0xc0)); clearTimeout(this.quiet); this.quiet = setTimeout(() => this.drop(ws), 12000); }, 40000); this.send(pkt(0x82, [0, 1, ...str(room + '/+'), 0])); if (last) this.send(last); const q = rand(8); asks.add(hex(q)); this.send(pkt(0x30, [...str(room + '/' + ASK), ...q])); tell(); }
          if (head >> 4 === 3) { const k = (body[0] << 8) + body[1]; got(D.decode(body.slice(2, 2 + k)), body.slice(2 + k)); }
        }
      };
      ws.onclose = () => { clearTimeout(late); this.drop(ws); };
    }
    /** 끊겼거나 대답이 없는 연결은 버리고 새로 잇는다. 지하철이나 터널에서 조용히 끊기면 닫혔다는 신호가 오지 않을 때가 있다 */
    drop(ws) {
      if (this.ws !== ws) return;
      this.ws = null; this.up = false; clearInterval(this.beat); clearTimeout(this.quiet); ws.close();
      if (this.dead) return;
      tell(); this.timer = setTimeout(() => this.open(), this.wait); this.wait = Math.min(this.wait * 2, 60000);
    }
    send(p) { if (this.ws && this.ws.readyState === 1) this.ws.send(p); }
    close() { this.dead = true; clearTimeout(this.timer); if (this.ws) this.drop(this.ws); }
  }

  const topic = r => room + '/' + SLOT[r];
  async function seal(obj, keep) {
    const iv = rand(12), t = topic(who), box = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: E.encode(t) }, key, E.encode(JSON.stringify(obj))));
    return pkt(keep ? 0x31 : 0x30, [...str(t), ...iv, ...box]);
  }
  const asks = new Set(); let told = 0, soon = 0; // 내가 낸 물음은 되돌아와도 대답하지 않는다. 물음이 몰리면 4초에 한 번만 대답한다
  async function got(t, data) {
    if (t === room + '/' + ASK) { if (!soon && !asks.has(hex(data))) soon = setTimeout(() => { soon = 0; told = Date.now(); if (last) links.forEach(l => l.send(last)); }, Math.max(150, told + 4000 - Date.now())); return; }
    const r = Object.keys(SLOT).find(k => topic(k) === t), now = run; if (!r || r === who || data.length < 30) return;
    let m; try { m = JSON.parse(D.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: data.slice(0, 12), additionalData: E.encode(t) }, key, data.slice(12)))); } catch (_) { return; }
    if (now !== run || !(m.t > ((state.peers[r] || {}).t || 0)) || m.t > Date.now() + 6e5) return; // 두 서버에서 같은 글이 오면 한 번만 쓴다
    state.peers[r] = m.off ? { t: m.t, off: true } : { lat: +m.a, lng: +m.o, acc: +m.c || 0, t: m.t, keep: !!m.k, cell: +m.b || 0 }; tell();
  }

  /** 앱을 열거나 암호를 넣었을 때. seen은 전에 받아 둔 마지막 위치 */
  async function start(code, role, seen) {
    stop(); const id = ++run; code = clean(code); if (!code || !SLOT[role] || !window.crypto || !crypto.subtle || !window.WebSocket) return false;
    Object.assign(state, { on: true, code, peers: { ...seen } }); delete state.peers[role]; who = role;
    const raw = await crypto.subtle.importKey('raw', E.encode(code), 'PBKDF2', false, ['deriveBits']);
    const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: E.encode('sh27 family'), iterations: 150000 }, raw, 384));
    const k = await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']);
    if (id !== run) return false;
    key = k; room = hex(bits.slice(32)); last = null; state.sent = 0; links = RELAYS.map(u => new Link(u)); tell(); if (mine) offer(mine, true); return true;
  }
  /** 이 폰의 새 위치. 25m 넘게 움직였거나 45초가 지났을 때만 보낸다 */
  let at = null, stamp = 0;
  async function offer(pos, now) {
    mine = pos; if (!state.on || !key || document.hidden) return;
    const gap = Date.now() - state.sent, far = at ? Geo.distance(at, pos) : 1e9;
    if (!now && (gap < 8000 || (far < 25 && gap < 45000))) return;
    const id = run; state.sent = Date.now(); at = pos; stamp = Math.max(pos.t, stamp + 1); // 같은 자리를 다시 보내도(계속 보내기를 켜거나 끌 때) 받는 쪽이 새 글로 알게 한다
    const p = await seal({ a: +pos.lat.toFixed(5), o: +pos.lng.toFixed(5), c: Math.round(pos.acc || 0), t: stamp, ...(state.keep && { k: 1 }), ...(state.cell && { b: Math.round(state.cell * 100) }) }, true);
    if (id === run) { last = p; links.forEach(l => l.send(p)); tell(); }
  }
  /** 화면을 끄면 쉬고 다시 켜면 이어 붙인다 */
  function wake() { if (!state.on || !key) return; links.forEach(l => l.close()); links = RELAYS.map(u => new Link(u)); }
  function rest() { links.forEach(l => l.close()); links = []; }
  /** 끄기. 서버에 남겨 둔 마지막 위치도 지운다 */
  async function quit() {
    if (state.on && key) { const bye = await seal({ off: 1, t: Date.now() }, false); for (const l of links) { l.send(bye); l.send(pkt(0x31, str(topic(who)))); } await new Promise(r => setTimeout(r, 400)); }
    stop(); tell();
  }
  function stop() { run++; rest(); clearTimeout(soon); soon = 0; asks.clear(); key = null; last = null; at = null; Object.assign(state, { on: false, code: '', peers: {}, sent: 0 }); }
  return { state, make, clean, start, offer, wake, rest, quit, up: () => links.some(l => l.up), on: f => listeners.push(f) };
})();
