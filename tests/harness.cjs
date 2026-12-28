// For the tests: serves the app, and plays Lichess, Chess.com and GitHub with made-up games. Nothing real is ever asked.
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { [process.env.BROWSER || 'chromium']: chromium } = require('playwright');   // BROWSER=webkit: the engine of Safari, and of every browser on an iPad
const ROOT = process.env.APP_DIR || path.join(__dirname, '..');   // APP_DIR: test another copy, such as an older one
const types = { js: 'text/javascript', html: 'text/html', css: 'text/css', json: 'application/json', wasm: 'application/wasm', svg: 'image/svg+xml', png: 'image/png', webmanifest: 'application/manifest+json' };
const FAKE = `let C;const ready=import('/li-chess/vendor/chess.js').then(m=>{C=m.Chess});let fen='',mpv=1;let s=7;const rnd=()=>{s=(s*1103515245+12345)&0x7fffffff;return s/0x7fffffff};
onmessage=async(e)=>{await ready;const l=String(e.data);if(l==='uci')postMessage('uciok');else if(l==='isready')postMessage('readyok');else if(l.startsWith('setoption name MultiPV'))mpv=+l.split(' ').pop();else if(l.startsWith('position fen '))fen=l.slice(13);else if(l.startsWith('go')){const d=+l.split(' ')[2];const c=new C(fen);let h=0;for(const ch of fen)h=(h*31+ch.charCodeAt(0))|0;const m=c.moves({verbose:true});let v=(Math.abs(h)%700)-350;for(let k=1;k<=Math.min(mpv,m.length);k++){const x=m[(Math.abs(h)+k-1)%m.length];postMessage('info depth '+d+' seldepth '+d+' multipv '+k+' score cp '+(v-(k-1)*60)+' nodes 1 pv '+x.from+x.to+(x.promotion||''));}
const x=m[Math.abs(h)%m.length];postMessage('bestmove '+(x?x.from+x.to+(x.promotion||''):'(none)'));}};`;
function serve(opts = {}) {
  const st = { hook: null, hits: [] };
  const s = http.createServer((q, r) => {
    const p = decodeURIComponent(q.url.split('?')[0]); st.hits.push(p);
    if (st.hook && st.hook(p, q, r)) return;
    let f = p.replace(/^\/li-chess\//, ''); if (f === '') f = 'index.html';
    if (/stockfish-19-lite-single\.js$/.test(f) && !opts.real) { r.writeHead(200, { 'content-type': 'text/javascript' }); r.end(FAKE); return; }
    const full = path.join(ROOT, f);
    if (!p.startsWith('/li-chess/') || !fs.existsSync(full)) { r.writeHead(404); r.end('no'); return; }
    const b = fs.readFileSync(full), et = '"' + crypto.createHash('md5').update(b).digest('hex') + '"';
    if (q.headers['if-none-match'] === et) { r.writeHead(304); r.end(); return; }
    r.writeHead(200, { 'content-type': types[f.split('.').pop()] || 'text/plain', etag: et, 'cache-control': 'max-age=600' }); r.end(b);
  });
  return new Promise((ok) => s.listen(0, () => ok({ s, st, url: 'http://localhost:' + s.address().port + '/li-chess/' })));
}
let seed = 1; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
let Chess; const load = async () => { Chess = (await import('data:text/javascript;base64,' + fs.readFileSync(path.join(ROOT, 'vendor/chess.js')).toString('base64'))).Chess; };
function moves(n = 30) { for (;;) { const c = new Chess(); while (c.history().length < n && !c.isGameOver()) { const m = c.moves(); c.move(m[Math.floor(rnd() * m.length)]); } if (c.history().length === n) return c.history(); } }
let no = 0;
const iso = (t) => new Date(t);
function cc(user, t, o = {}) {   // chess.com game
  const w = o.color !== 'b', id = 'uuid-' + (++no), ms = moves(o.n || 30), me = { username: user, rating: o.r || 1200, result: o.res || 'win' }, op = { username: o.opp || 'rival' + no, rating: 1210, result: { win: 'resigned', resigned: 'win', agreed: 'agreed' }[o.res || 'win'] };
  return { uuid: id, url: 'https://www.chess.com/game/live/' + no, rules: 'chess', time_class: o.speed || 'rapid', time_control: '600', end_time: Math.floor(t / 1000), white: w ? me : op, black: w ? op : me, eco: 'https://www.chess.com/openings/Italian-Game-Two-Knights', pgn: '[Event "x"]\n\n' + ms.map((m, i) => (i % 2 ? '' : (i / 2 + 1) + '. ') + m + ' {[%clk 0:09:' + String(59 - i % 60).padStart(2, '0') + ']}').join(' ') + ' 1-0' };
}
function li(user, t, o = {}) {
  const w = o.color !== 'b', id = 'g' + String(++no).padStart(7, '0'), me = { user: { name: user, id: user.toLowerCase() }, rating: 1300 }, op = { user: { name: 'foe' + no, id: 'foe' + no }, rating: 1290 };
  return { id, variant: 'standard', speed: o.speed || 'rapid', status: o.status || 'resign', winner: o.winner === undefined ? (w ? 'white' : 'black') : o.winner, createdAt: t - 6e5, lastMoveAt: t, players: { white: w ? me : op, black: w ? op : me }, opening: { name: 'Italian Game: Classical' }, moves: moves(o.n || 30).join(' '), clock: { initial: 600, increment: 0 } };
}
// world: { cc: { user: [games] }, li: { user: [games] }, failMonth: { 'YYYY/MM': status }, token: valid token, gh: Map name -> {sha, b64} , log: [] }
function world() { return { cc: {}, li: {}, failMonth: {}, liStatus: 0, token: 'tok', gh: new Map(), log: [], delay: {}, ghFail: null }; }
async function mock(ctx, w, tag = '') {
  const cors = { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*' };
  await ctx.route(/^https:\/\//, async (route) => {
    const q = route.request(), u = new URL(q.url()); w.log.push({ tag, m: q.method(), u: q.url(), t: Date.now(), auth: q.headers().authorization });
    const d = w.delay[u.hostname]; if (d) await new Promise((ok) => setTimeout(ok, d));
    const js = (o, s = 200, h = {}) => route.fulfill({ status: s, headers: { ...cors, ...h }, contentType: 'application/json', body: typeof o === 'string' ? o : JSON.stringify(o) }).catch(() => {});
    if (u.hostname === 'api.chess.com') {
      const m = /\/pub\/player\/([^/]+)\/games\/(archives|(\d{4})\/(\d\d))$/.exec(u.pathname), g = m && w.cc[m[1]];
      if (!g) return js({}, 404);
      if (w.ccStatus) return js({}, w.ccStatus);
      const mk = (x) => new Date(x.end_time * 1000).toISOString().slice(0, 7).replace('-', '/');
      if (m[2] === 'archives') return js({ archives: [...new Set(g.map(mk).concat(w.months || []))].sort().map((k) => 'https://api.chess.com/pub/player/' + m[1] + '/games/' + k) });
      if (w.failMonth[m[2]]) return js({}, w.failMonth[m[2]]);
      return js({ games: g.filter((x) => mk(x) === m[2]) });
    }
    if (u.hostname === 'lichess.org') {
      let m = /^\/api\/games\/user\/(.+)$/.exec(u.pathname);
      if (w.liStatus) return js({}, w.liStatus);
      if (m) { const g = w.li[m[1].toLowerCase()]; if (!g || q.headers().authorization !== 'Bearer ' + w.token) return js({}, q.headers().authorization && g ? 401 : 404); const s = +u.searchParams.get('since') || 0; return route.fulfill({ status: 200, headers: cors, contentType: 'application/x-ndjson', body: g.filter((x) => x.createdAt >= s).sort((a, b) => b.createdAt - a.createdAt).slice(0, +u.searchParams.get('max') || 1e9).map((x) => JSON.stringify(x)).join('\n') + '\n' }).catch(() => {}); }
      m = /^\/api\/user\/(.+)$/.exec(u.pathname); if (m) return js({}, w.li[m[1].toLowerCase()] ? 200 : 404);
      return js({}, 404);
    }
    if (u.hostname === 'api.github.com') {
      if (w.ghFail) { const f = w.ghFail(q); if (f) return js({}, f.status, f.headers || {}); }
      const name = decodeURIComponent(u.pathname.split('/contents/')[1] || '');
      if (!name) return js([...w.gh].map(([n, f]) => ({ name: n, sha: f.sha })));
      const f = w.gh.get(name);
      if (q.method() === 'GET') return f ? route.fulfill({ status: 200, headers: cors, body: Buffer.from(f.b64, 'base64').toString() }).catch(() => {}) : js({}, 404);
      const b = q.postDataJSON();
      if ((f && b.sha !== f.sha) || (!f && b.sha)) return js({}, 409);
      if (q.method() === 'DELETE') { w.gh.delete(name); return js({}); }
      const sha = 'sha' + (++no); w.gh.set(name, { sha, b64: b.content }); return js({ content: { sha } });
    }
    return route.abort();
  });
}
const ghRead = (w, name) => { const f = w.gh.get(name); return f && JSON.parse(require('zlib').gunzipSync(Buffer.from(Buffer.from(f.b64, 'base64').toString(), 'base64')).toString()); };
async function phone(br, w, tag, o = {}) {
  const ctx = await br.newContext({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel) Chrome/140 Mobile', timezoneId: 'Europe/London', serviceWorkers: o.sw ? 'allow' : 'block', ...(o.ctx || {}) });
  await mock(ctx, w, tag); const page = await ctx.newPage(); page.errs = [];
  page.on('pageerror', (e) => page.errs.push('PAGEERR ' + e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED/.test(m.text())) page.errs.push(m.text()); });
  return { ctx, page };
}
const setLs = (page, o) => page.addInitScript((o) => { if (!sessionStorage.getItem('__seed')) { sessionStorage.setItem('__seed', 1); for (const k in o) localStorage.setItem('chesscoach.' + k, JSON.stringify(o[k])); } }, o);
const idbGet = (page, k) => page.evaluate((k) => new Promise((ok) => { const r = indexedDB.open('chesscoach', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => { const q = r.result.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => { r.result.close(); ok(q.result); }; }; }), k);
const bar = (page) => page.textContent('#newSay');
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const idle = async (page, ms = 60000) => { await page.waitForFunction(() => window.liChessStarted, null, { timeout: ms }); await sleep(300); await page.waitForFunction(() => document.getElementById('newGo').textContent !== 'Stop', null, { timeout: ms }); };
// A page of a workbook as a phone would photograph it: hatched dark squares, letters and numbers, a slight turn, uneven light.
// o: { tilt, black: drawn from Black's side, mark: 'w' | 'b' for the circle beside it, other: a second diagram, cut off }
async function paper(page, fen, o) {
  const url = await page.evaluate(async ([fen, o]) => {
    const c = document.createElement('canvas'), x = c.getContext('2d'), Q = 90; c.width = 1100; c.height = 1450; x.fillStyle = '#5b4a3a'; x.fillRect(0, 0, 1100, 1450);
    const pics = {}; for (const k of ['K', 'Q', 'R', 'B', 'N', 'P']) for (const s of ['w', 'b']) { const i = new Image(); i.src = 'pieces/' + s + k + '.svg'; await i.decode(); pics[s === 'w' ? k : k.toLowerCase()] = i; }
    x.translate(550, 725); x.rotate(o.tilt || 0); x.translate(-550, -725); x.fillStyle = '#f4f2ee'; x.fillRect(20, 20, 1060, 1410); x.fillStyle = x.strokeStyle = '#1b1b22'; x.font = '26px serif'; for (let i = 0; i < 4; i++) x.fillText('White to play and win. Look at every check first, ' + (i + 1), 90, 1300 + i * 34);
    const draw = (f, X, Y) => {
      const cells = f.replace(/\//g, '').replace(/\d/g, (n) => ' '.repeat(+n)).split(''); if (o.black) cells.reverse();
      cells.forEach((p, i) => { const a = X + i % 8 * Q, b = Y + (i >> 3) * Q; if (((i >> 3) + i) % 2) { x.save(); x.beginPath(); x.rect(a, b, Q, Q); x.clip(); x.lineWidth = 1.6; for (let d = -Q; d < Q; d += 9) { x.beginPath(); x.moveTo(a + d, b + Q); x.lineTo(a + d + Q, b); x.stroke(); } x.restore(); } if (p !== ' ') x.drawImage(pics[p], a + 4, b + 4, Q - 8, Q - 8); });
      x.lineWidth = 4; x.strokeRect(X, Y, 8 * Q, 8 * Q); x.font = '34px sans-serif'; for (let i = 0; i < 8; i++) { x.fillText('abcdefgh'[o.black ? 7 - i : i], X + i * Q + 36, Y + 8 * Q + 40); x.fillText(o.black ? i + 1 : 8 - i, X - 36, Y + i * Q + 58); }
    };
    if (fen) draw(fen, 170, 400); if (o.other) draw('8/8/8/3k4/8/3K4/3P4/8', 170, -420);
    if (o.mark) { x.beginPath(); x.arc(950, 1070, 20, 0, 7); x.lineWidth = 3; if (o.mark === 'b') x.fill(); else x.stroke(); }
    x.setTransform(1, 0, 0, 1, 0, 0); const g = x.createLinearGradient(0, 0, 1100, 1450); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.4)'); x.fillStyle = g; x.fillRect(0, 0, 1100, 1450);
    const other = (w, h, f) => { const n = document.createElement('canvas'), y = n.getContext('2d'); n.width = w; n.height = h; f(y); y.drawImage(c, 0, 0); return n.toDataURL('image/png'); };
    if (o.edge) return other(8 * Q, 8 * Q, (y) => y.translate(-170, -400));   // nothing but the board, as in a screenshot
    if (o.cut) return other(700, 1450, (y) => y.translate(-400, 0));   // the left of the board is missing
    if (o.short) return other(840, 1450, (y) => y.translate(-260, 0));   // the photo ends where the second column begins
    if (o.side) return other(1450, 1100, (y) => { y.translate(0, 1100); y.rotate(-Math.PI / 2); });   // the phone was held the other way
    return c.toDataURL('image/png');
  }, [fen, o]);
  return Buffer.from(url.split(',')[1], 'base64');
}
module.exports = { paper, serve, load, cc, li, world, mock, phone, setLs, idbGet, bar, sleep, idle, ghRead, chromium, moves };
