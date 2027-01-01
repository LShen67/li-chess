// The app in a real browser, with made-up players, games and sites. Needs Playwright with Chromium.
// Run: node tests/app.test.cjs [part of a name]        APP_DIR=<folder> tests another copy
'use strict';
const H = require('./harness.cjs'), D = 864e5, only = process.argv[2];
let failed = 0;
const check = (name, ok, more) => { if (!ok) failed++; console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (more == null ? '' : '   [' + String(more).replace(/\s+/g, ' ').slice(0, 220) + ']')); };
const LAPTOP = { viewport: { width: 1366, height: 768 }, isMobile: false, hasTouch: false, userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/140 Safari/537.36' };
const KEY = { key: 'github_pat_' + 'x'.repeat(30) }, kid = (o) => ({ user: { cc: 'Kid', li: '', max: '300', at: 1 }, ...o });
const look = async (p) => { await H.idle(p); await p.click('#newGo'); await H.sleep(400); await H.idle(p); };
const games = async (p) => { const g = await H.idbGet(p, 'games'); return g ? g.games : []; };
const sync = async (p) => { await p.evaluate(() => { document.getElementById('settings').hidden = false; if (document.getElementById('syncCard').hidden) document.querySelector('[data-do=sync]').click(); document.querySelector('[data-sync=now]').click(); }); await H.sleep(1500); };
const hub = (w, kind) => [...w.gh.keys()].filter((n) => n.includes('.' + kind)).map((n) => H.ghRead(w, n));

const tests = {
  async 'a month that fails'({ br, url, w, now }) {
    for (let i = 0; i < 6; i++) w.cc.kid.push(H.cc('Kid', Date.UTC(2026, 11, 10 + i, 15)));
    const { page } = await H.phone(br, w); await H.setLs(page, kid());
    await page.clock.install({ time: Date.UTC(2026, 11, 30, 12) }); await page.goto(url); await look(page);
    w.cc.kid.push(H.cc('Kid', Date.UTC(2026, 11, 31, 16)), H.cc('Kid', Date.UTC(2027, 0, 1, 11)));
    w.failMonth['2026/12'] = 429; await page.clock.setSystemTime(Date.UTC(2027, 0, 1, 12)); await look(page);
    w.failMonth = {}; await look(page);
    check('a month that failed once loses no game', (await games(page)).length === 8, (await games(page)).length + ' of 8');
    w.failMonth['2026/12'] = 500; await page.click('#gear'); await page.click('#change'); await page.click('#load'); await H.sleep(1200);
    check('loading by hand while a month fails keeps what is here', (await games(page)).length === 8, await page.textContent('#loadStatus'));
  },
  async 'two devices'({ br, url, w, now }) {
    w.li.kidl = []; for (let i = 1; i < 5; i++) { w.cc.kid.push(H.cc('Kid', now - i * D)); w.li.kidl.push(H.li('KidL', now - i * D - 36e5)); }
    const A = (await H.phone(br, w)).page, B = (await H.phone(br, w)).page, u = { user: { cc: 'Kid', li: 'KidL', max: '300', at: 1 }, sync: KEY, power: 'gentle' };
    await H.setLs(A, { ...u, lichess: { token: 'tok', name: 'x' } }); await H.setLs(B, u);
    await A.goto(url); await look(A); await sync(A); await B.goto(url); await H.idle(B); await H.sleep(2500); await H.idle(B);
    w.li.kidl.push(H.li('KidL', now - 6e4)); await look(A); await sync(A); w.cc.kid.push(H.cc('Kid', now - 3e4)); w.delay['api.chess.com'] = 700;
    await B.evaluate(() => { const r = Date.now, o = 31 * 6e4; Date.now = () => r() + o; document.dispatchEvent(new Event('visibilitychange')); });
    await H.sleep(5000); await H.idle(B); w.delay = {}; await sync(B); await sync(A);
    check('a device that is not signed in does not take games away', [await games(A), await games(B), hub(w, 'games')[0].games].every((g) => g.length === 10), [(await games(A)).length, (await games(B)).length, hub(w, 'games')[0].games.length]);
  },
  async 'storage cleared by the browser'({ br, url, w, now }) {
    for (let i = 1; i < 6; i++) w.cc.kid.push(H.cc('Kid', now - i * D));
    const { page, ctx } = await H.phone(br, w); await H.setLs(page, kid({ sync: KEY })); await page.goto(url); await look(page); await sync(page);
    const n = () => [hub(w, 'games')[0] && hub(w, 'games')[0].games.length, hub(w, 'reviews').reduce((k, r) => k + r.order.length, 0), Object.keys(hub(w, 'history')[0]).length].join(), before = n();
    await page.goto(new URL(url).origin + '/none'); await (await ctx.newCDPSession(page)).send('Storage.clearDataForOrigin', { origin: new URL(url).origin, storageTypes: 'indexeddb' });
    await page.goto(url); await H.idle(page); await H.sleep(2500); await H.idle(page);
    check('storage that was cleared is filled again, not sent as empty', n() === before && (await games(page)).length === 5, before + ' -> ' + n());
  },
  async 'names'({ br, url, w, now }) {
    w.cc.kid = [1, 2, 3, 4].map((i) => H.cc('Kid', now - i * D)); w.cc.newkid = [H.cc('NewKid', now - D, { speed: 'blitz' })];
    const { page } = await H.phone(br, w); await H.setLs(page, kid()); await page.goto(url); await look(page);
    const as = async (name) => { await page.click('#gear'); await page.click('#change'); await page.fill('#cc', name); await page.click('#load'); await H.sleep(900); };
    await as('Typoo'); const u = await page.evaluate(() => JSON.parse(localStorage.getItem('chesscoach.user')).cc);
    check('a name that does not exist is not kept', u === 'Kid' && (await games(page)).length === 4, u);
    await page.reload(); await H.idle(page); await as('NewKid');
    check('another account never shows the games of the old one', (await games(page)).length === 0, (await games(page)).length);
  },
  async 'waiting for today'({ br, url, w, now }) {
    w.li.kidl = [H.li('KidL', now - 2 * D), H.li('KidL', now - 3 * D)]; w.cc.kid = [H.cc('Kid', now - 40 * D, { speed: 'blitz' })]; w.months = []; for (let y = 2024; y < 2027; y++) for (let m = 1; m < 13; m++) w.months.push(y + '/' + String(m).padStart(2, '0'));
    const { page } = await H.phone(br, w); await H.setLs(page, { user: { cc: 'Kid', li: 'KidL', max: '300', at: 1 }, lichess: { token: 'tok', name: 'KidL' }, guard: { on: true, limit: 8, first: true, salt: 'a', hash: 'b', at: 1 } });
    await page.clock.install({ time: now }); await page.goto(url); await look(page); w.log.length = 0;
    for (let i = 0; i < 5; i++) { await page.clock.fastForward(61000); await H.sleep(500); await H.idle(page); }
    const n = w.log.filter((x) => /chess\.com/.test(x.u)).length; check('waiting for a game does not read the whole archive every minute', n > 0 && n <= 15, n + ' requests in 5 minutes');
  },
  async 'two windows'({ br, url, w, now }) {
    w.cc.kid = [1, 2, 3].map((i) => H.cc('Kid', now - i * D));
    const { page, ctx } = await H.phone(br, w); await H.setLs(page, kid()); await page.goto(url); await look(page); const p2 = await ctx.newPage(); await p2.goto(url); await H.idle(p2);
    const solve = async (p, i) => {
      await p.bringToFront(); await p.click('[data-tab=practise]'); await p.evaluate((k) => document.querySelectorAll('.tgame[data-focus]')[k].click(), i);
      for (let k = 0; k < 2; k++) { const st = await p.evaluate(() => chessCoachDebug.now()); if (st.done) break; await p.click('#board [data-sq=' + st.goal.best.slice(0, 2) + ']'); await p.click('#board [data-sq=' + st.goal.best.slice(2, 4) + ']'); await H.sleep(2500); }
    };
    await solve(page, 0); await solve(p2, 1); const n = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('chesscoach.solved') || '{}')).length);
    check('two windows do not wipe each other\'s puzzles', n === 2, n + ' of 2');
  },
  async 'a check that failed'({ br, url, w, now }) {
    w.cc.kid = [1, 2, 3].map((i) => H.cc('Kid', now - i * D)); w.li.kidl = [H.li('KidL', now - 5 * D)];
    const { page } = await H.phone(br, w); await H.setLs(page, { user: { cc: 'Kid', li: 'KidL', max: '300', at: 1 }, lichess: { token: 'tok', name: 'KidL' } }); await page.goto(url); await look(page);
    const again = async () => { await page.evaluate(() => localStorage.setItem('chesscoach.checked', '0')); await page.reload(); await H.idle(page); await H.sleep(900); await H.idle(page); return H.bar(page); };
    w.token = 'other'; const a = await again(); check('a refused sign-in is said', /Lichess wasn't checked/.test(a), a);
    w.ccStatus = 503; w.liStatus = 503; const b = await again(); check('sites that are down are said', /could be reached/.test(b) || /wasn't checked/.test(b), b);
  },
  async 'one more player'({ br, url, w, now }) {
    w.cc.kid = [1, 2].map((i) => H.cc('Kid', now - i * D)); const { page } = await H.phone(br, w); await H.setLs(page, kid({ sync: KEY })); await page.goto(url); await look(page);
    page.on('dialog', (d) => d.accept('Second')); await page.click('#gear'); await page.click('[data-do=add]'); await H.sleep(3500); await H.idle(page);
    check('a new player can fill in a name', await page.isVisible('#cc') && !/Bringing over/.test(await page.textContent('#tab-report')), await page.textContent('#tab-report'));
  },
  async 'the next day'({ br, url, w }) {
    const T = Date.UTC(2026, 11, 27, 17); w.cc.kid = [0, 1, 2].map((i) => H.cc('Kid', T - i * D));
    const { page } = await H.phone(br, w); await H.setLs(page, kid()); await page.clock.install({ time: T + 36e5 }); await page.goto(url); await look(page);
    const day = () => page.textContent('#streak .sk-say'), one = await day(); await page.clock.setSystemTime(T + D); await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await H.sleep(1200); await H.idle(page);
    check('an app left open knows that it is another day', /done/.test(one) && !/done/.test(await day()), await day());
  },
  async 'offline'({ br, url, w, st, now }) {
    w.cc.kid = [1, 2].map((i) => H.cc('Kid', now - i * D)); const { page } = await H.phone(br, w, '', { sw: true }); await page.goto(url); await page.waitForFunction(() => window.liChessStarted); await H.sleep(2000);
    const on = async () => { await page.reload().catch(() => {}); await H.sleep(2000); return page.evaluate(() => !!window.liChessStarted).catch(() => false); };
    st.hook = (p, q) => { q.socket.destroy(); return true; }; check('it opens without a signal after one visit', await on());
    st.hook = (p, q, r) => { r.writeHead(503); r.end('no'); return true; }; check('and when its host is out of order', await on()); st.hook = null;
  },
  async 'slow down'({ br, url, w, now }) {
    w.cc.kid = [H.cc('Kid', now - D)]; const { page } = await H.phone(br, w); await H.setLs(page, kid({ sync: KEY })); await page.goto(url); await look(page); await sync(page);
    w.ghFail = () => ({ status: 403, headers: { 'retry-after': '60', 'x-ratelimit-remaining': '4000' } }); await sync(page);
    const say = await page.textContent('#syncCard'); check('GitHub\'s "slow down" is not taken for a bad key', !/Make one with|can't reach li-chess/.test(say), say.slice(0, 160));
  },
  async 'Stop'({ br, url, w, now }) {
    w.cc.kid = [H.cc('Kid', now - D)]; const { page } = await H.phone(br, w); await H.setLs(page, kid()); await page.goto(url); await look(page); w.delay['api.chess.com'] = 8000;
    await page.click('#newGo'); await H.sleep(500); await page.click('#newGo'); await H.sleep(1200);
    check('Stop stops the loading too', await page.textContent('#newGo') !== 'Stop' && (await games(page)).length === 1, await H.bar(page));
  },
  async 'a way around the limit'({ br, url, w, now }) {
    w.cc.kid = [1, 2, 3].map((i) => H.cc('Kid', now - i * D)); const guard = { on: true, limit: 8, first: true, salt: 'a', hash: 'b', at: 1 };
    const { page } = await H.phone(br, w); await H.setLs(page, kid({ guard, players: { now: '', list: [{ id: '', name: 'Kid' }, { id: 'p2', name: 'Big' }] } })); await page.goto(url); await look(page);
    const theirs = async () => { await page.evaluate(() => { document.getElementById('settings').hidden || document.getElementById('setDone').click(); document.querySelector('[data-tab=hunt]').click(); }); await H.sleep(700); return page.locator('[data-whose="Kid"]').count(); };
    await page.click('#gear'); await page.click('[data-player=p2]'); await H.sleep(1500); await H.idle(page);
    check('another player can\'t open caves that wait for today\'s game', await theirs() === 0);
    await page.evaluate(() => localStorage.setItem('chesscoach.guard', '{"on":false,"at":2}')); await page.reload(); await H.idle(page);
    check('and can when there is no limit', await theirs() === 1);
    await page.evaluate((g) => { localStorage.setItem('chesscoach.guard', JSON.stringify(g)); const p = JSON.parse(localStorage.getItem('chesscoach.players')); p.now = ''; localStorage.setItem('chesscoach.players', JSON.stringify(p)); }, guard); await page.reload(); await H.idle(page);
    page.on('dialog', (d) => d.accept(d.type() === 'prompt' ? 'Zed' : undefined)); await page.evaluate(() => { document.querySelector('[data-tab=report]').click(); document.getElementById('gear').click(); }); await page.evaluate(() => document.querySelector('[data-do=add]').click()); await H.sleep(1500); await H.idle(page);
    check('a new player starts with the same limit', await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('chesscoach.players')); return p.list.length === 3 && JSON.parse(localStorage.getItem('chesscoach.guard@' + p.now)).on; }));
  },
  async 'two puzzles to a monster'({ br, url, w, now }) {
    w.cc.kid = Array.from({ length: 12 }, (_, i) => H.cc('Kid', now - (i ? i * D : 6e4), { n: 40 })); const { page } = await H.phone(br, w);
    await H.setLs(page, kid({ guard: { on: true, limit: 8, first: false, salt: 'a', hash: 'b', at: 1 }, sound: false })); await page.goto(url); await look(page);
    const get = (k) => page.evaluate((k) => JSON.parse(localStorage.getItem('chesscoach.' + k) || '{}'), k), monsters = async () => Object.values(await get('monsters')).filter((x) => !x.part).length, now2 = () => page.evaluate(() => window.huntNow());
    const caves = async () => { await page.evaluate(() => { document.querySelector('[data-tab=hunt]').click(); const b = document.querySelector('#huntOut [data-hunt=cave]'); if (b) b.click(); const p = document.querySelector('[data-hunt=plain]'); if (p) p.click(); }); await H.sleep(150); };
    const left = async () => +(/(\d+) more before bedtime/.exec(await page.textContent('#huntOut')) || [])[1];
    // Plays the right moves until this puzzle is over: a trickster or a big monster takes more than one
    const solve = async () => { const ready = () => page.waitForFunction(() => window.huntNow() && !window.huntNow().wait, null, { timeout: 12000 }); await ready(); const f = await now2();
      for (let g = f, k = 0; k < 4; k++) { await page.click('#huntBoard [data-sq="' + g.best.slice(0, 2) + '"]'); await page.click('#huntBoard [data-sq="' + g.best.slice(2, 4) + '"]'); await page.waitForFunction(([id]) => document.querySelector('.h-win') || !window.huntNow().wait || (JSON.parse(localStorage.getItem('chesscoach.halfway') || '{}')[id] && /One down/.test(document.getElementById('huntSay').textContent)), [f.monster], { timeout: 12000 }); g = await now2(); if (g.wait || g.puzzle !== f.puzzle || await page.locator('.h-win').count()) break; } return f; };
    await caves(); check('a limit of 8 from before is 6 now, and 1 more for today\'s game', await left() === 7, await left());
    check('a cave says two puzzles', /2 puzzles/.test(await page.textContent('.h-cave')));
    await page.click('.h-cave'); const a = await solve(), id = a.monster;
    check('one right is halfway, and no monster yet', await monsters() === 0 && !!(await get('halfway'))[id] && !!(await get('solved'))[id], JSON.stringify(await get('halfway')));
    await caves(); check('running away keeps it, and uses nothing up', /1 more puzzle/.test(await page.textContent('.h-cave')) && await left() === 7);
    await page.click('.h-cave'); const b = await solve(); check('it goes on with another puzzle for the same monster', b.monster === id && b.puzzle !== id, b.puzzle);
    await page.waitForSelector('.h-win'); const m = await get('monsters');
    check('two right make one monster', await monsters() === 1 && m[b.puzzle].part === id && m[id].mate === b.puzzle && !(await get('halfway'))[id], Object.keys(m).join());
    await caves(); check('and one is used up', await left() === 6, await left()); await page.click('[data-hunt=album]'); check('one monster in the album', await page.locator('.h-pet[data-pick]').count() === 1); await caves();
    let puzzles = 2; for (let k = 0; k < 6; k++) { await page.click('.h-cave'); const one = await solve(); await page.waitForFunction((was) => window.huntNow().puzzle !== was, one.puzzle, { timeout: 9000 }); await solve(); puzzles += 2; await page.waitForSelector('.h-win'); if (k < 5) await caves(); }
    check('after 7 monsters and 14 puzzles the caves close', puzzles === 14 && /last one for now/.test(await page.textContent('.h-win')) && await monsters() === 7, await monsters()); await caves();
    check('and say so', /gone to bed/.test(await page.textContent('#huntOut'))); check('no errors', !page.errs.length, page.errs.join());
  },
  async 'judging moves'({ br, w, now }) {
    const { s, st, url } = await H.serve({ real: true }), { page } = await H.phone(br, w); await page.goto(url); await H.idle(page);
    const judge = (fen, best, uci, more) => page.evaluate(async ([fen, best, uci, more]) => { const { Chess } = await import('./vendor/chess.js'), c = new Chess(fen), side = fen.split(' ')[1] === 'w' ? 'white' : 'black'; c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4) }); return Promise.race([chessCoachDebug.judge({ fen, best, ...more }, side, c.fen()), new Promise((ok) => setTimeout(() => ok({ ok: 'no answer' }), 15000))]); }, [fen, best, uci, more]);
    let once = 0; st.hook = (p, q, r) => { if (!/lite-single\.js$/.test(p) || once++) return false; r.writeHead(404); r.end('no'); return true; };
    const M = ['1k6/1bp5/4Q3/2p3q1/Pp6/5P2/3r4/5K2 b - - 0 46', 'g5g2'], miss = { before: 100, mateMissed: true }, a = await judge(...M, 'b8a8', miss);
    check('an engine that failed to start is started again', a.ok !== 'no answer' && once > 1, a.ok);
    check('any move is not a checkmate found', a.ok === false && (await judge(...M, 'g5g2', miss)).ok === true, JSON.stringify(a));
    const b = await judge('2k5/p1p5/2p4K/4q1P1/8/1P1r4/q5P1/8 b - - 0 44', 'a2g2', 'e5f6', miss); check('another checkmate that is as quick is right too', b.ok === true, JSON.stringify(b)); s.closeAllConnections(); s.close();
  },
  async 'names in the boxes'({ br, url, w, now }) {
    w.li.kidl = [1, 2].map((i) => H.li('KidL', now - i * D)); w.cc.kid = [H.cc('Kid', now - D)]; const { page } = await H.phone(br, w); await H.setLs(page, { user: { cc: 'Kid', li: 'KidL', max: '300', at: 1 }, lichess: { token: 'tok', name: 'x' } }); await page.goto(url); await look(page);
    await page.evaluate(() => { document.getElementById('li').value = ''; }); await look(page); const u = await page.evaluate(() => JSON.parse(localStorage.getItem('chesscoach.user')).li);
    check('a check goes by the saved names, not by what is in the boxes', u === 'KidL' && (await games(page)).length === 3, u);
  },
  async 'one bad month'({ br, url, w, now }) {
    for (let i = 0; i < 5; i++) w.cc.kid.push(H.cc('Kid', Date.UTC(2026, 7 + i, 10))); w.failMonth['2026/09'] = 500; const { page } = await H.phone(br, w); await page.goto(url); await H.idle(page);
    if (!(await page.isVisible('#cc'))) await page.click('#gear'); await page.fill('#cc', 'Kid'); await page.click('#load'); await H.sleep(1500); await H.idle(page);
    check('a month that always fails does not keep the rest away', (await games(page)).length === 4 && /2026-09/.test(await page.textContent('#loadStatus')), await page.textContent('#loadStatus'));
  },
  async 'counting again'({ br, url, w, now }) {
    w.cc.kid = [1, 2, 3].map((i) => H.cc('Kid', now - i * D)); const { page } = await H.phone(br, w); await H.setLs(page, kid()); await page.goto(url); await look(page);
    await page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('chesscoach', 1); r.onsuccess = () => { const t = r.result.transaction('kv', 'readwrite'), s = t.objectStore('kv'), q = s.get('reviews'); q.onsuccess = () => { let i = 0; for (const x of Object.values(q.result.items)) { delete x.tot.v; if (!i++) x.tot.w.brilliant = 99; } s.put(q.result, 'reviews'); }; t.oncomplete = () => { r.result.close(); ok(); }; }; }));
    await page.reload(); await H.idle(page); let t; const until = Date.now() + 15000; do { await H.sleep(500); t = Object.values((await H.idbGet(page, 'reviews')).items).map((x) => [x.tot.v, x.tot.w.brilliant]); } while (t.some(([v]) => v !== 2) && Date.now() < until);
    check('older totals are counted again, once', t.length === 3 && t.every(([v, n]) => v === 2 && n < 99), JSON.stringify(t));
  },
  async 'a laptop without its engine'({ br, url, w, now }) {
    w.cc.kid = [1, 2].map((i) => H.cc('Kid', now - i * D)); const { page } = await H.phone(br, w, '', { ctx: LAPTOP }); await H.setLs(page, kid({ engine: 'full' })); await page.goto(url); await look(page);
    check('a laptop whose big engine is gone reviews with the small one', /(2|all) reviewed/.test(await H.bar(page)), await H.bar(page));
  },
  async 'an engine that never starts'({ br, url, w, st, now }) {
    w.cc.kid = [H.cc('Kid', now - D)]; st.hook = (p, q, r) => { if (!/stockfish-19-single\.js$/.test(p)) return false; r.writeHead(200, { 'content-type': 'text/javascript' }); r.end('onmessage = () => {};'); return true; };
    const { page } = await H.phone(br, w, '', { ctx: LAPTOP }); await H.setLs(page, kid()); await page.goto(url); await look(page);
    await page.evaluate(async () => { const c = await caches.open('li-chess-engine'), f = await (await fetch('engine-full.js')).text(); await c.put('engine/stockfish-' + /version: '([^']+)'/.exec(f)[1] + '-full.wasm', new Response(new Blob(['x'], { type: 'application/wasm' }))); });
    await page.reload(); await H.idle(page); await page.click('[data-tab=laptop]'); await H.sleep(800); await page.selectOption('#labDepth', { index: 1 }).catch(() => {}); await H.sleep(300); await page.click('#labGo'); await page.click('#labStop'); await H.sleep(1500);
    check('Stop works while the engines are starting', await page.isVisible('#labGo') && !(await page.isVisible('#labStop').catch(() => false)));
  },
  async 'a puzzle from paper'({ br, url, w }) {
    const { page } = await H.phone(br, w), FEN = 'r1bqk2r/ppp2ppp/2n2n2/3pp3/1b2P3/2NP1N2/PPP2PPP/R1BQKB1R', fault = []; page.on('pageerror', (e) => fault.push(e.message));
    w.cc.kid = [H.cc('Kid', Date.now() - D)]; await H.setLs(page, kid()); await page.goto(url); await H.idle(page); await page.click('[data-tab=review]');
    const input = '#rvSetup .rv-form input[data-scan]:not([capture])', read = () => page.waitForSelector('#scBoard, .sc-photo', { timeout: 60000 });
    const now = () => page.evaluate(() => { const s = chessCoachDebug.scan(), c = s.black ? s.cells.slice().reverse() : s.cells; let f = ''; for (let r = 0; r < 8; r++) f += (r ? '/' : '') + c.slice(r * 8, r * 8 + 8).map((p) => p || '1').join('').replace(/1+/g, (m) => m.length); return { fen: f, turn: s.turn, black: s.black }; });
    await page.setInputFiles(input, { name: 'a.png', mimeType: 'image/png', buffer: await H.paper(page, FEN, { tilt: 0.05, mark: 'b', other: true }) }); await read();
    let s = await now(); check('a photographed diagram is read, beside another one', s.fen === FEN, s.fen); check('a filled circle beside it: Black to move', s.turn === 'b' && !s.black);
    check('and it says how it knows', /circle beside the board/.test(await page.textContent('#scWhy')) && (await page.getAttribute('#scBox [data-turn=b]', 'aria-pressed')) === 'true');
    await page.click('#scBoard [data-i="0"]'); await page.click('#scPal [data-put=""]'); s = await now(); check('a square can be changed', s.fen.startsWith('2bqk2r'), s.fen);
    await page.click('#scBoard [data-i="60"]'); await page.click('#scPal [data-put=""]'); check('without a king it says so, and waits', /White has no king/.test(await page.textContent('#scWrong')) && await page.isDisabled('[data-sc=go]'));
    await page.click('#scBoard [data-i="60"]'); await page.click('#scPal [data-put="K"]'); await page.click('[data-turn=w]'); await page.click('[data-sc=go]');
    const R = await page.evaluate(() => { const r = chessCoachDebug.review(); return { fen: r.fens[0], n: r.played.length }; }); check('it opens in Review', R.n === 0 && R.fen === '2bqk2r/' + FEN.split('/').slice(1).join('/') + ' w KQk - 0 1', R.fen);
    check('without the parts that need a game', !(await page.isVisible('#rvGraph')) && !(await page.isVisible('#rvMoves')) && !(await page.isVisible('#rvSummary')) && /White to move/.test(await page.textContent('#rvCoach')));
    const arrows = () => page.waitForFunction(() => document.querySelectorAll('#rvArrows line').length > 0, null, { timeout: 15000 }).then(() => page.locator('#rvArrows line').count()).catch(() => 0);
    await H.sleep(600); check('it opens without arrows, and without giving anything away', (await page.locator('#rvArrows line').count()) === 0 && !(await page.textContent('#rvDeep')) && !(await page.textContent('#rvEvalText')) && (await page.textContent('[data-act=arrow]')) === 'Show arrows');
    const judged = () => page.waitForFunction(() => { const t = chessCoachDebug.tried(); return t && t.cls[0] && !t.busy && !t.note; }, null, { timeout: 15000 }).catch(() => {});
    await page.click('#rvBoard [data-sq=h2]'); await page.click('#rvBoard [data-sq=h3]'); await judged(); const hush = (await page.textContent('#rvCoach')) + (await page.textContent('#rvTry')); check('a move tried without arrows is judged, but the best one is not told', !/was better|Best moves here|Better:|slightly prefers/.test(hush) && /You found it|Tap Show arrows/.test(hush), hush); await page.click('[data-act2=leave]');
    await page.click('#rvCtl [data-act=arrow]'); check('Show arrows shows the best moves', (await arrows()) > 0 && /three best/.test(await page.textContent('#rvDeep')) && /arrows are the best moves/.test(await page.textContent('#rvCoach')));
    await page.click('#rvCtl [data-act=arrow]'); await H.sleep(500); check('Hide arrows hides them, and the engine keeps quiet', (await page.locator('#rvArrows line').count()) === 0 && !(await page.textContent('#rvDeep')) && /Find the best move/.test(await page.textContent('#rvCoach')) && (await page.textContent('#rvDeepGo')) === 'Show the best moves', await page.textContent('#rvDeepBox'));
    await page.click('#rvCtl [data-act=arrow]'); check('and shows them again', (await arrows()) > 0);
    await page.click('#rvTurn [data-first=b]'); await arrows(); const T = await page.evaluate(() => ({ fen: chessCoachDebug.review().fens[0], say: document.getElementById('rvCoach').textContent, deep: document.getElementById('rvDeep').textContent, n: document.querySelectorAll('#rvArrows line').length }));
    check('Black can be told to move first, beside the board, and the best moves follow', / b KQk /.test(T.fen) && /Black to move/.test(T.say) && /1… /.test(T.deep) && T.n > 0, T.fen + ' ' + T.deep.slice(0, 80)); await page.click('#rvTurn [data-first=w]'); await arrows();
    await page.click('#rvBoard [data-sq=a2]'); await page.click('#rvBoard [data-sq=a3]'); await page.waitForFunction(() => { const t = chessCoachDebug.tried(); return t && t.cls[0] && !t.busy; }, null, { timeout: 15000 }).catch(() => {});
    const say = await page.textContent('#rvTry'); check('a move on it is judged', /1\. a3/.test(say) && /Back to the position/.test(say), say);
    await page.click('[data-act2=leave]'); check('Back to the position: its arrows are there again', (await arrows()) > 0 && !(await page.evaluate(() => chessCoachDebug.tried())));
    await page.click('#scBack'); check('and back to change it', await page.isVisible('#scBoard') && !(await page.isVisible('#rvOut')));
    await page.setInputFiles('#scBox input[data-scan]', { name: 'b.png', mimeType: 'image/png', buffer: await H.paper(page, FEN, { black: true, tilt: -0.04 }) }); await page.waitForFunction((f) => chessCoachDebug.scan().black, null, { timeout: 60000 }).catch(() => {}); s = await now(); check('a diagram drawn from Black\'s side', s.fen === FEN && s.black && s.turn === 'w', JSON.stringify(s));
    await page.setInputFiles('#scBox input[data-scan]', { name: 'c.png', mimeType: 'image/png', buffer: await H.paper(page, null, {}) }); await page.waitForSelector('.sc-photo', { timeout: 60000 }).catch(() => {}); check('a page without a board asks where it is', /No whole board/.test(await page.textContent('#scBox')), await page.textContent('#scBox'));
    await page.setInputFiles('#scBox input[data-scan]', { name: 'd.txt', mimeType: 'text/plain', buffer: Buffer.from('no picture') }); await page.waitForFunction(() => /couldn't be opened/.test(document.getElementById('scBox').textContent), null, { timeout: 8000 }).catch(() => {}); check('a file that is no picture', /couldn't be opened/.test(await page.textContent('#scBox')));
    await page.click('[data-sc=close]'); check('Close brings back what was there', !(await page.isVisible('#scBox')) && await page.isVisible('#rvOut'));
    check('without errors', !fault.length, fault.join(' | '));
  },
  async 'one puzzle after another'({ br, url, w }) {
    const { page } = await H.phone(br, w), A = 'r1bqk2r/ppp2ppp/2n2n2/3pp3/1b2P3/2NP1N2/PPP2PPP/R1BQKB1R', B = '4k3/pp6/8/3n4/8/8/PP2R3/4K3', fault = []; page.on('pageerror', (e) => fault.push(e.message));
    w.cc.kid = [H.cc('Kid', Date.now() - D)]; await H.setLs(page, kid()); await page.goto(url); await look(page); await page.click('[data-tab=review]');
    const input = '#rvSetup .rv-form input[data-scan]:not([capture])', scan = async (fen) => { await page.setInputFiles((await page.isVisible('#scMore')) ? '#scMore input' : input, { name: 'a.png', mimeType: 'image/png', buffer: await H.paper(page, fen, { tilt: 0.02 }) }); await page.waitForSelector('#scBoard', { timeout: 60000 }); };
    const fen = () => page.evaluate(() => chessCoachDebug.review().fens[0]), text = (q) => page.evaluate((q) => document.querySelector(q).textContent, q), arrows = () => page.waitForFunction(() => document.querySelectorAll('#rvArrows line').length > 0, null, { timeout: 8000 }).then(() => true, () => false), judged = () => page.waitForFunction(() => { const t = chessCoachDebug.tried(); return t && t.cls[t.ply - 1] && !t.busy; }, null, { timeout: 8000 }).then(() => true, () => false), play = async (m) => { for (const q of m) await page.click('#rvBoard [data-sq=' + q + ']'); };
    const want = async (on) => { if (((await page.getAttribute('#rvCtl [data-act=arrow]', 'aria-pressed')) === 'true') !== on) await page.click('#rvCtl [data-act=arrow]'); }, count = () => page.locator('#rvArrows line').count();
    await scan(A); await page.evaluate(() => { document.querySelector('[data-sc=go]').click(); const b = document.querySelector('[data-act=arrow]'); if (b.getAttribute('aria-pressed') !== 'true') b.click(); document.getElementById('scBack').click(); document.querySelector('[data-sc=close]').click(); }); check('changed, and closed at once: the arrows still come', await arrows());
    await scan(B); check('a king in check says whose move it is', (await page.evaluate(() => chessCoachDebug.scan().turn)) === 'b'); await page.click('#scBoard [data-i="52"]'); await page.click('#scPal [data-put=""]'); check('and no longer once that piece is gone', (await page.getAttribute('#scBox [data-turn=w]', 'aria-pressed')) === 'true' && /^White, unless/.test(await text('#scWhy')), await text('#scWhy'));
    await page.click('[data-sc=close]'); await page.click('#rvTurn [data-first=b]'); check('another picture, closed again: the tabs are still about the position on the board', (await fen()) === A + ' b KQkq - 0 1', await fen());
    await page.click('#scBack'); check('and it can still be changed', await page.isVisible('#scBoard') && (await page.evaluate(() => chessCoachDebug.scan().cells.filter(Boolean).length)) === A.replace(/[\d/]/g, '').length);
    await page.click('#scBoard [data-i="59"]'); await page.click('#scPal [data-put=""]'); await page.click('[data-sc=close]'); await page.click('#rvTurn [data-first=w]'); check('changes that were closed, not analysed, are forgotten', (await fen()) === A + ' w KQkq - 0 1', await fen());
    await arrows(); await want(false); await play(['a2', 'a4']); check('arrows off, and then a move: it is judged', await judged() && / is /.test(await text('#rvTry')) && (await count()) === 0, await text('#rvTry'));
    await page.click('[data-act2=reply]'); await judged(); await want(true); check('arrows on again in the middle of a line', (await count()) > 0); await page.click('[data-try="1"]'); check('and one move earlier', (await count()) > 0);
    await page.click('[data-act2=leave]'); check('then back to the position: its own arrows', await arrows() && /White to move/.test(await text('#rvCoach')) && /three best/.test(await text('#rvDeep')) && !!(await text('#rvEvalText')), await text('#rvDeep'));
    await play(['a2', 'a4']); await judged(); await want(false); await page.click('[data-act2=leave]'); await H.sleep(500); check('arrows off during a try, and back: nothing gives the move away', (await count()) === 0 && !(await text('#rvEvalText')) && !(await text('#rvDeep')) && (await text('#rvDeepGo')) !== 'Stop', await text('#rvEvalText') + (await text('#rvDeep')));
    await play(['a2', 'a4']); await judged(); await page.click('[data-act2=leave]'); await H.sleep(300); check('nor does another try', (await count()) === 0 && !(await text('#rvEvalText')) && !(await text('#rvDeep')));
    await page.evaluate(() => { document.querySelector('#rvBoard [data-sq=e2]').focus(); document.querySelector('[data-act=arrow]').click(); }); await arrows(); await H.sleep(400); check('new arrows leave the square chosen with the keyboard', (await page.evaluate(() => document.activeElement.getAttribute('data-sq'))) === 'e2');
    for (const q of ['a2', 'a4']) { await page.focus('#rvBoard [data-sq=' + q + ']'); await page.keyboard.press('Enter'); } await judged(); await H.sleep(400); check('a move with the keyboard: the square keeps the focus', (await page.evaluate(() => document.activeElement.getAttribute('data-sq'))) === 'a4');
    await page.keyboard.press('ArrowLeft'); check('one step back from the first move: the position, with its arrows', /White to move/.test(await text('#rvCoach')) && await arrows() && !(await page.evaluate(() => chessCoachDebug.tried())), await text('#rvCoach'));
    await page.click('#scBack'); await page.click('[data-sc=frame]'); check('Move the frame starts at the top of the photo', await page.evaluate(() => { const b = document.querySelector('.sc-photo').getBoundingClientRect(); return b.top > 60 && b.top < 200; })); await page.click('[data-sc=close]');
    await page.setViewportSize({ width: 740, height: 360 }); await page.click('#scBack'); check('a phone on its side: the board fits, with the pieces beside it', await page.evaluate(() => { const b = document.getElementById('scBoard').getBoundingClientRect(), p = document.getElementById('scPal').getBoundingClientRect(); return b.height < 300 && p.top < b.bottom && p.left > b.right && document.documentElement.scrollWidth <= innerWidth; })); await page.click('[data-sc=close]'); await arrows();
    await page.click('#rvAgain'); await page.click('#rvRecent [data-open]'); await page.waitForFunction(() => !chessCoachDebug.review().alone, null, { timeout: 8000 }).catch(() => {}); check('a game opened after it doesn\'t show the puzzle\'s best moves', !(await text('#rvDeep')) && !(await page.isVisible('#rvTurn')), await text('#rvDeep'));
    await page.evaluate(() => { document.querySelector('[data-act=last]').click(); document.querySelector('[data-act=prev]').click(); document.getElementById('rvDeepGo').click(); }); await page.waitForFunction(() => /three best/.test(document.getElementById('rvDeep').textContent), null, { timeout: 8000 }).catch(() => {}); await page.evaluate(() => document.querySelector('[data-act=first]').click()); check('nor another move the ones of the move before', !(await text('#rvDeep')), await text('#rvDeep'));
    check('without errors', !fault.length, fault.join(' | '));
  },
  async 'a puzzle on the board, and the rest of the app'({ br, url, w }) {
    for (let i = 1; i < 5; i++) w.cc.kid.push(H.cc('Kid', Date.now() - i * D, { n: 40 }));
    const { page } = await H.phone(br, w), FEN = '4k3/pp6/8/3n4/8/8/PP3R2/4K3', input = '#rvSetup .rv-form input[data-scan]:not([capture])', now = () => page.evaluate(() => { const r = chessCoachDebug.review(); return (r.alone ? 'puzzle' : 'game') + ', ' + document.getElementById('newSay').textContent; }); let loads = 0;
    await H.setLs(page, kid({ sync: KEY })); await page.goto(url); await H.idle(page); page.on('load', () => loads++); const photo = { name: 'a.png', mimeType: 'image/png', buffer: await H.paper(page, FEN, { tilt: 0.02 }) }, scan = async () => { await page.setInputFiles((await page.isVisible('#scMore')) ? '#scMore input' : input, photo); await page.waitForSelector('#scBoard', { timeout: 60000 }); };
    await page.click('#newGo'); await page.click('[data-tab=review]'); await scan();
    await page.evaluate(() => new Promise((ok) => { let late = null; const go = () => { clearTimeout(late); m.disconnect(); document.querySelector('[data-sc=go]').click(); ok(); }, m = new MutationObserver(() => { const r = chessCoachDebug.review(); if (r && r.done && !r.alone && /Checked in/.test(document.getElementById('rvStatus').textContent)) go(); }); m.observe(document.getElementById('rvStatus'), { childList: true }); late = setTimeout(go, 15000); }));
    await H.idle(page); await H.sleep(1500); check('opened just as one of several games is saved: the next one doesn\'t take its place', /^puzzle.*still to review/.test(await now()), await now());
    if ((await page.getAttribute('#rvCtl [data-act=arrow]', 'aria-pressed')) !== 'true') await page.click('#rvCtl [data-act=arrow]'); w.delay['api.chess.com'] = 1500; await page.click('[data-tab=report]'); await page.click('#newGo'); await page.click('[data-tab=review]'); await H.sleep(1000); await H.idle(page); w.delay = {}; check('games that come in while it is used wait for the next check', /^puzzle.*still to review/.test(await now()), await now());
    await page.click('[data-tab=practise]'); w.cc.kid.push(H.cc('Kid', Date.now() - 6e4)); await page.evaluate(() => { localStorage.setItem('chesscoach.checked', '0'); document.dispatchEvent(new Event('visibilitychange')); }); await page.waitForFunction(() => { const r = chessCoachDebug.review(); return !r.alone; }, null, { timeout: 15000 }).catch(() => {}); const during = await now(); await H.idle(page);
    check('on another tab they are reviewed, and then the puzzle comes back', /^game/.test(during) && /^puzzle/.test(await now()), during + ' / ' + await now());
    await page.click('[data-tab=review]'); await page.waitForFunction(() => document.querySelectorAll('#rvArrows line').length > 0, null, { timeout: 8000 }).catch(() => {}); check('with its arrows', (await page.locator('#rvArrows line').count()) > 0 && await page.isVisible('#rvTurn'));
    const zip = (o) => Buffer.from(require('zlib').gzipSync(Buffer.from(JSON.stringify(o))).toString('base64')).toString('base64'), again = async () => { await page.evaluate(() => window.dispatchEvent(new Event('online'))); await H.sleep(1500); return loads; };
    w.gh.set('people.txt', { sha: 'newer', b64: zip({ app: 999, list: [], gone: [] }) }); check('a newer version on another device doesn\'t reopen the page under a puzzle', (await again()) === 0, loads); await scan(); check('nor while one is being checked', (await again()) === 0 && await page.isVisible('#scBoard'), loads);
    await page.click('[data-tab=report]'); await page.click('[data-tab=review]'); await page.click('[data-sc=close]'); await page.click('[data-tab=report]'); check('but it does later', (await again()) > 0, loads);
  },
  async 'the engine rests when nobody looks'({ br, w }) {
    const { s, url } = await H.serve({ real: true }); w.cc.kid = [H.cc('Kid', Date.now() - D)]; const { page } = await H.phone(br, w); await H.setLs(page, kid()); await page.goto(url); await H.idle(page); await page.click('[data-tab=review]');
    await page.setInputFiles('#rvSetup .rv-form input[data-scan]:not([capture])', { name: 'a.png', mimeType: 'image/png', buffer: await H.paper(page, 'r1bqk2r/ppp2ppp/2n2n2/3pp3/1b2P3/2NP1N2/PPP2PPP/R1BQKB1R', {}) }); await page.waitForSelector('#scBoard', { timeout: 60000 }); await page.click('[data-sc=go]'); if ((await page.getAttribute('#rvCtl [data-act=arrow]', 'aria-pressed')) !== 'true') await page.click('#rvCtl [data-act=arrow]'); await page.waitForFunction(() => document.querySelectorAll('#rvArrows line').length > 0, null, { timeout: 15000 }).catch(() => {});
    const on = () => page.evaluate(() => document.getElementById('rvDeepGo').textContent === 'Stop'), was = await on(); await page.click('[data-tab=practise]'); const off = await on(); await page.click('[data-tab=review]'); check('a puzzle\'s engine stops on another tab, and goes on when it is back', was && !off && await on(), [was, off, await on()]);
    await page.click('[data-act=flip]'); await page.click('#rvTurn [data-first=b]'); await page.click('#rvTurn [data-first=w]'); await page.click('#rvTurn [data-first=b]'); await page.waitForFunction(() => /1… /.test(document.getElementById('rvDeep').textContent), null, { timeout: 15000 }).catch(() => {}); check('White, Black, White, Black: the moves shown are Black\'s', /1… /.test(await page.textContent('#rvDeep')) && !/ 1\. /.test(await page.textContent('#rvDeep')), await page.textContent('#rvDeep')); s.closeAllConnections(); s.close();
  },
  async 'arrows before the big engine is there'({ br, url, w, st }) {
    w.cc.kid = [H.cc('Kid', Date.now() - D)]; st.hook = (p, q, r) => { if (!/stockfish-19-single\.js$/.test(p)) return false; r.writeHead(200, { 'content-type': 'text/javascript' }); r.end('onmessage = () => {};'); return true; };   // it never gets ready
    const { page } = await H.phone(br, w); await H.setLs(page, kid({ engine: 'full' })); await page.goto(url); await H.idle(page);
    await page.evaluate(async () => { const c = await caches.open('li-chess-engine'), f = await (await fetch('engine-full.js')).text(); await c.put('engine/stockfish-' + /version: '([^']+)'/.exec(f)[1] + '-full.wasm', new Response(new Blob(['x']))); });
    await page.click('[data-tab=review]'); await page.setInputFiles('#rvSetup .rv-form input[data-scan]:not([capture])', { name: 'a.png', mimeType: 'image/png', buffer: await H.paper(page, '4k3/pp6/8/3n4/8/8/PP3R2/4K3', {}) }); await page.waitForSelector('#scBoard', { timeout: 60000 });
    await page.click('[data-sc=go]'); await page.click('#rvCtl [data-act=arrow]'); const t0 = Date.now(); await page.waitForFunction(() => document.querySelectorAll('#rvArrows line').length > 0, null, { timeout: 15000 }).catch(() => {}); check('the small engine shows arrows while the big one is still starting', (await page.locator('#rvArrows line').count()) > 0 && (await page.textContent('#rvDeepGo')) === 'Stop', Date.now() - t0 + ' ms');
  },
  async 'a puzzle from paper: a screenshot, and pictures on their side'({ br, url, w }) {
    const { page } = await H.phone(br, w); w.cc.kid = [H.cc('Kid', Date.now() - D)]; await H.setLs(page, kid()); await page.goto(url); await H.idle(page); await page.click('[data-tab=review]');
    const read = async (fen, o) => { await page.setInputFiles('input[data-scan]:not([capture])', { name: 'a.png', mimeType: 'image/png', buffer: await H.paper(page, fen, o) }); await page.waitForFunction(() => document.querySelector('#scBox p.sc-busy'), null, { timeout: 5000 }).catch(() => {}); await page.waitForSelector('#scBoard, .sc-photo', { timeout: 60000 }); return page.evaluate(() => { const c = chessCoachDebug.scan().cells; let f = ''; for (let r = 0; r < 8; r++) f += (r ? '/' : '') + c.slice(r * 8, r * 8 + 8).map((p) => p || '1').join('').replace(/1+/g, (m) => m.length); return f; }); };
    for (const [name, fen, o] of [['a board that fills the picture to its edges', 'r1bqk2r/ppp2ppp/2n2n2/3pp3/1b2P3/2NP1N2/PPP2PPP/R1BQKB1R', { edge: true }], ['an ending with four pieces, on its side', '8/5k2/8/2p5/8/3B4/4K3/8', { side: true }], ['an ending with two kings and a pawn, on its side', '8/8/4k3/8/4P3/4K3/8/8', { side: true }]]) { const got = await read(fen, o); check(name, got === fen, got); await page.click('[data-sc=close]'); }
    await read('r1bqk2r/ppp2ppp/2n2n2/3pp3/1b2P3/2NP1N2/PPP2PPP/R1BQKB1R', { cut: true }); check('a board of which a part is missing isn\'t made up: it asks', await page.isVisible('.sc-photo') && !(await page.isVisible('#scBoard')));
  },
  async 'changing one\'s mind while the big engine starts'({ br, url, w, st }) {
    w.cc.kid = [H.cc('Kid', Date.now() - D)]; const js = (r, code) => { r.writeHead(200, { 'content-type': 'text/javascript' }); r.end(code); return true; };   // the big one never gets ready, the small one takes a second for everything unless it is stopped
    st.hook = (p, q, r) => (/stockfish-19-single\.js$/.test(p) ? js(r, 'onmessage = () => {};') : /lite-single\.js$/.test(p) && !/inner/.test(q.url) ? js(r, "const w = new Worker('/li-chess/vendor/stockfish-19-lite-single.js?inner'); let t = null, go = null; const start = () => { clearTimeout(t); if (go) w.postMessage(go); go = null; }; w.onmessage = (e) => postMessage(e.data); onmessage = (e) => { const l = String(e.data); if (l.startsWith('go')) { go = l; t = setTimeout(start, 1000); } else if (l === 'stop') start(); else w.postMessage(l); };") : false);
    const { page } = await H.phone(br, w); await H.setLs(page, kid({ engine: 'full' })); await page.goto(url); await H.idle(page); await page.evaluate(async () => { const c = await caches.open('li-chess-engine'), f = await (await fetch('engine-full.js')).text(); await c.put('engine/stockfish-' + /version: '([^']+)'/.exec(f)[1] + '-full.wasm', new Response(new Blob(['x']))); });
    await page.click('[data-tab=review]'); await page.setInputFiles('#rvSetup .rv-form input[data-scan]:not([capture])', { name: 'a.png', mimeType: 'image/png', buffer: await H.paper(page, '4k3/pp6/8/3n4/8/8/PP3R2/4K3', {}) }); await page.waitForSelector('#scBoard', { timeout: 60000 }); await page.click('[data-sc=go]');
    if ((await page.getAttribute('#rvCtl [data-act=arrow]', 'aria-pressed')) !== 'true') await page.click('#rvCtl [data-act=arrow]'); await page.evaluate(async () => { for (const t of 'bwbwb') { document.querySelector('#rvTurn [data-first=' + t + ']').click(); await new Promise((ok) => setTimeout(ok, 100)); } }); const t0 = Date.now(); await page.waitForFunction(() => /1… /.test(document.getElementById('rvDeep').textContent), null, { timeout: 15000 }).catch(() => {}); check('White, Black, White, Black …: the last one doesn\'t wait for the others', Date.now() - t0 < 2500 && (await page.locator('#rvArrows line').count()) > 0, Date.now() - t0 + ' ms');
  },
  async 'the big engine has started'({ br, url, w, st }) {
    w.cc.kid = [H.cc('Kid', Date.now() - D)]; st.hook = (p, q, r) => { if (!/stockfish-19-single\.js$/.test(p)) return false; r.writeHead(200, { 'content-type': 'text/javascript' }); r.end("const q = []; let w = null; setTimeout(() => { w = new Worker('/li-chess/vendor/stockfish-19-lite-single.js'); w.onmessage = (e) => postMessage(e.data); q.forEach((x) => w.postMessage(x)); }, 1500); onmessage = (e) => { if (typeof e.data === 'string') { if (w) w.postMessage(e.data); else q.push(e.data); } };"); return true; };   // it takes a moment
    const { page } = await H.phone(br, w); await H.setLs(page, kid({ engine: 'full' })); await page.goto(url); await H.idle(page); const say = () => page.textContent('#rvStatus');
    await page.evaluate(async () => { const c = await caches.open('li-chess-engine'), f = await (await fetch('engine-full.js')).text(); await c.put('engine/stockfish-' + /version: '([^']+)'/.exec(f)[1] + '-full.wasm', new Response(new Blob(['x']))); });
    await page.click('[data-tab=review]'); await page.setInputFiles('#rvSetup .rv-form input[data-scan]:not([capture])', { name: 'a.png', mimeType: 'image/png', buffer: await H.paper(page, '4k3/pp6/8/3n4/8/8/PP3R2/4K3', {}) }); await page.waitForSelector('#scBoard', { timeout: 60000 }); await page.click('[data-sc=go]');
    if ((await page.getAttribute('#rvCtl [data-act=arrow]', 'aria-pressed')) !== 'true') await page.click('#rvCtl [data-act=arrow]'); const first = await say(); await page.waitForFunction(() => !/Starting/.test(document.getElementById('rvStatus').textContent), null, { timeout: 10000 }).catch(() => {}); check('the page doesn\'t go on saying that the big engine is starting', /Starting/.test(first) && /position on its own/.test(await say()), first + ' / ' + await say());
  },
  async 'the reader and a bad connection'({ br, url, w, st }) {
    w.cc.kid = [H.cc('Kid', Date.now() - D)]; const FEN = '4k3/pp6/8/3n4/8/8/PP3R2/4K3', input = '#rvSetup .rv-form input[data-scan]:not([capture])'; let away = true, asked = 0;
    st.hook = (p, q) => { if (!/see\.bin$/.test(p)) return false; asked++; if (away) { q.socket.destroy(); return true; } return false; };
    const open = async () => { const { page } = await H.phone(br, w); await H.setLs(page, kid()); await page.goto(url); await H.idle(page); return page; }, box = (page) => page.textContent('#scBox');
    const A = await open(), photo = { name: 'a.png', mimeType: 'image/png', buffer: await H.paper(A, FEN, { tilt: 0.02 }) };
    await A.click('[data-tab=review]'); await H.sleep(300); await A.setInputFiles(input, photo); setTimeout(() => { away = false; }, 2500);
    await A.waitForSelector('#scBoard', { timeout: 60000 }).catch(() => {}); check('no network for a moment after the camera: it waits, and reads', await A.isVisible('#scBoard') && asked > 1, asked + ' tries; ' + (await box(A)).slice(0, 80));
    away = true; const B = await open(); await B.click('[data-tab=review]'); await B.setInputFiles(input, photo); await B.waitForSelector('[data-sc=retry]', { timeout: 40000 }).catch(() => {});
    const said = await box(B); check('no network at all: it says so, with the details', /couldn't be fetched/.test(said) && /Details: \S/.test(said), said);
    away = false; await B.click('[data-sc=retry]'); await B.waitForSelector('#scBoard', { timeout: 60000 }).catch(() => {}); check('Try again reads the same picture', await B.isVisible('#scBoard'));
    const C = await open(); await C.click('[data-tab=review]'); const until = Date.now() + 8000, n = asked; while (asked === n && Date.now() < until) await H.sleep(50); await H.sleep(700); away = true; const m = asked; await C.setInputFiles(input, photo); await C.waitForSelector('#scBoard', { timeout: 60000 }).catch(() => {}); check('opening Review has fetched the reader already', await C.isVisible('#scBoard') && asked === m, asked - m);
  },
  async 'the reader over a slow connection'({ br, url, w, st }) {
    w.cc.kid = [H.cc('Kid', Date.now() - D)]; const FEN = '4k3/pp6/8/3n4/8/8/PP3R2/4K3', all = require('fs').readFileSync(require('path').join(process.env.APP_DIR || __dirname + '/..', 'see.bin')); let asked = 0;
    st.hook = (p, q, r) => { if (!/see\.bin$/.test(p)) return false; asked++; let i = 0; r.writeHead(200, { 'content-type': 'application/octet-stream' }); const t = setInterval(() => { r.write(all.subarray(i, i += 9500)); if (i >= all.length) { clearInterval(t); r.end(); } }, 250); q.on('close', () => clearInterval(t)); return true; };   // it takes 24 seconds
    const { page } = await H.phone(br, w); await H.setLs(page, kid()); await page.goto(url); await H.idle(page); await page.click('[data-tab=review]'); await page.setInputFiles('#rvSetup .rv-form input[data-scan]:not([capture])', { name: 'a.png', mimeType: 'image/png', buffer: await H.paper(page, FEN, { tilt: 0.02 }) });
    await page.waitForSelector('#scBoard', { timeout: 34000 }).catch(() => {}); check('a slow connection only takes longer', await page.isVisible('#scBoard') && asked === 1, asked + ' tries; ' + (await page.textContent('#scBox')).slice(0, 80));
  },
  async 'scanning while games come in'({ br, url, w }) {
    for (let i = 1; i < 6; i++) w.cc.kid.push(H.cc('Kid', Date.now() - i * D, { n: 60 }));
    const { page } = await H.phone(br, w), FEN = '4k3/pp6/8/3n4/8/8/PP3R2/4K3', input = '#rvSetup .rv-form input[data-scan]:not([capture])'; page.on('filechooser', () => {});
    await H.setLs(page, kid()); await page.goto(url); await H.idle(page); const photo = { name: 'a.png', mimeType: 'image/png', buffer: await H.paper(page, FEN, { tilt: 0.02 }) };
    await page.click('#newGo'); await page.waitForFunction(() => { const r = chessCoachDebug.review(); return r && !r.done; }, null, { timeout: 15000 }); await page.click('[data-tab=review]');
    await page.setInputFiles(input, photo); await page.waitForSelector('#scBoard', { timeout: 60000 }); await H.idle(page); await H.sleep(500);
    check('games reviewed meanwhile stay behind the scan', await page.isVisible('#scBoard') && !(await page.isVisible('#rvOut')) && /reviewed/.test(await page.evaluate(() => document.getElementById('newBar').textContent)), await page.evaluate(() => document.getElementById('newBar').textContent));
    await page.click('[data-sc=go]'); check('and the position opens', (await page.evaluate(() => chessCoachDebug.review().fens[0])).startsWith(FEN));
    const back = async () => { w.cc.kid.push(H.cc('Kid', Date.now() - 6e4)); const n = w.log.length; await page.evaluate(() => { localStorage.setItem('chesscoach.checked', '0'); document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('focus')); }); await H.sleep(1200); return w.log.slice(n).filter((x) => /chess\.com/.test(x.u)).length; };
    check('coming back to the app doesn\'t take the position away', (await back()) === 0);
    await page.click('#rvAgain'); await page.click('[data-tab=report]'); await page.evaluate((s) => document.querySelector(s).click(), input); check('nor while the camera is open', (await back()) === 0);
    await page.evaluate((s) => document.querySelector(s).dispatchEvent(new Event('cancel', { bubbles: true })), input); check('but it does look once no picture came', (await back()) > 0);
  },
  async 'no room left'({ br, url, w, now }) {
    w.cc.kid = [H.cc('Kid', now - D)]; const { page } = await H.phone(br, w); await H.setLs(page, kid()); await page.goto(url); await look(page);
    const had = await page.evaluate(() => { let n = 1 << 20, i = 0; while (n > 8) { try { localStorage.setItem('fill' + i++, 'x'.repeat(n)); } catch (e) { n >>= 1; } } return !!localStorage.getItem('chesscoach.analysis'); });
    await page.click('[data-tab=practise]'); await page.evaluate(() => document.querySelector('.tgame[data-focus]').click());
    for (let k = 0; k < 2; k++) { const s = await page.evaluate(() => chessCoachDebug.now()); if (s.done) break; await page.click('#board [data-sq=' + s.goal.best.slice(0, 2) + ']'); await page.click('#board [data-sq=' + s.goal.best.slice(2, 4) + ']'); await H.sleep(2500); }
    const n = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('chesscoach.solved') || '{}')).length); check('a solved puzzle is kept when the storage is full', had && n === 1, n);
  },
  async 'a puzzle, and then a game'({ br, url, w }) {
    for (let i = 1; i < 3; i++) w.cc.kid.push(H.cc('Kid', Date.now() - i * D));
    const { page } = await H.phone(br, w, '', { ctx: LAPTOP }), fault = []; page.on('pageerror', (e) => fault.push(e.message)); await H.setLs(page, kid()); await page.goto(url); await look(page); await page.click('[data-tab=review]');
    const text = (q) => page.evaluate((q) => document.querySelector(q).textContent, q), aria = () => page.getAttribute('#rvCtl [data-act=arrow]', 'aria-pressed'), saved = async () => { await page.evaluate(() => document.querySelector('#rvRecent [data-open]').click()); await page.waitForFunction(() => !chessCoachDebug.review().alone && /Checked on/.test(document.getElementById('rvStatus').textContent), null, { timeout: 8000 }).catch(() => {}); };
    check('several games reviewed: moves can be tried on the last one at once', (await page.locator('#rvBoard .mv').count()) === 16 && await page.isVisible('#rvTry'));
    await saved(); check('a game has its arrows', (await aria()) === 'true');
    await page.locator('#rvBoard').scrollIntoViewIfNeeded(); const b = await page.locator('#rvBoard [data-sq=e2]').boundingBox(); await page.mouse.move(b.x + 20, b.y + 20); await page.mouse.down(); await page.mouse.move(b.x + 40, b.y - 60, { steps: 4 });
    const held = () => page.evaluate(() => [...document.querySelectorAll('#rvBoard img')].filter((i) => i.style.transform).length), was = await held(); w.cc.kid.push(H.cc('Kid', Date.now() - 6e4)); await page.evaluate(() => document.getElementById('newGo').click()); await H.sleep(400); await H.idle(page); await page.mouse.up(); check('a piece held while another game comes on the board goes back to its square', was === 1 && (await held()) === 0, was + ' ' + await held());
    await page.setInputFiles('#rvSetup .rv-form input[data-scan]:not([capture])', { name: 'a.png', mimeType: 'image/png', buffer: await H.paper(page, '4k3/pp6/8/3n4/8/8/PP3R2/4K3', { tilt: 0.02 }) }); await page.waitForSelector('#scBoard', { timeout: 60000 }); await page.click('[data-sc=go]');
    const judged = () => page.waitForFunction(() => { const t = chessCoachDebug.tried(); return t && t.cls[t.ply - 1] && !t.busy && !t.note; }, null, { timeout: 8000 }).catch(() => {});
    for (const q of ['a2', 'a4']) await page.click('#rvBoard [data-sq=' + q + ']'); await judged(); const one = await text('#rvTry'); await page.click('[data-act2=reply]'); await judged(); const two = await text('#rvTry'); check('without arrows the other side\'s reply is told, but not one\'s own next move', /Likely reply/.test(one) && / is /.test(two) && !/Likely reply/.test(two), one + ' / ' + two);
    await page.click('[data-try="1"]'); check('nor is it lost on the way back', /Likely reply/.test(await text('#rvTry')));
    w.cc.kid.push(H.cc('Kid', Date.now() - 3e4)); w.delay['api.chess.com'] = 700; await page.click('[data-tab=report]'); await page.click('#newGo'); await page.click('[data-tab=review]'); await page.evaluate(() => { const i = document.querySelector('#scMore input'); i.addEventListener('click', (e) => e.preventDefault(), { once: true }); i.click(); });
    await H.sleep(500); await H.idle(page); w.delay = {}; check('the camera closed without a picture, after games were reviewed meanwhile: the puzzle is there', await page.isVisible('#rvBoard') && await page.isVisible('#rvTurn')); check('with the moves that were being tried on it', await page.evaluate(() => { const t = chessCoachDebug.tried(); return !!t && t.played.length === 2 && t.ply === 1; }) && /a4 is /.test(await text('#rvTry')), await text('#rvTry')); await page.evaluate(() => document.querySelector('#scMore input').dispatchEvent(new Event('cancel', { bubbles: true })));
    const off = await aria(); await saved(); await page.click('#rvCtl [data-act=next]'); check('a puzzle without arrows doesn\'t take them from the games', off === 'false' && (await aria()) === 'true' && (await page.locator('#rvArrows line').count()) > 0, off + ' ' + await aria());
    await page.click('#rvCtl [data-act=arrow]'); await saved(); check('but turned off in a game they stay off in the next', (await aria()) === 'false');
    check('without errors', !fault.length, fault.join(' | '));
  },
  async 'a game reviewed behind the screen of a puzzle'({ br, url, w }) {
    w.cc.kid = [H.cc('Kid', Date.now() - D)]; const { page } = await H.phone(br, w); await H.setLs(page, kid()); await page.goto(url); await look(page);
    w.cc.kid.push(H.cc('Kid', Date.now() - 6e4)); w.delay['api.chess.com'] = 700; await page.click('#newGo'); await page.click('[data-tab=review]');
    const scan = async () => { await page.setInputFiles('#rvSetup .rv-form input[data-scan]:not([capture])', { name: 'a.png', mimeType: 'image/png', buffer: await H.paper(page, '4k3/pp6/8/3n4/8/8/PP3R2/4K3', { tilt: 0.02 }) }); await page.waitForSelector('#scBoard', { timeout: 60000 }); };
    await scan(); await H.idle(page); await H.sleep(500); await page.click('[data-sc=close]'); await H.sleep(300);
    const g = await page.evaluate(() => ({ room: document.getElementById('rvGraph').clientWidth, svg: +document.querySelector('#rvGraph svg').getAttribute('width'), page: document.documentElement.scrollWidth })); check('closed again: the game\'s graph fits the screen', g.room > 0 && g.svg <= g.room && g.page <= 412, JSON.stringify(g));
    await scan(); await page.click('[data-sc=go]'); await H.sleep(200); const say = await page.evaluate(() => { document.getElementById('rvDeepGo').click(); return document.querySelector('[data-act=arrow]').textContent; }); check('Show the best moves: the other button knows at once', say === 'Hide arrows', say);
  },
  async 'a puzzle from paper: a missing row, a pawn that becomes a knight, and your own move'({ br, url, w }) {
    const { page } = await H.phone(br, w), input = 'input[data-scan]:not([capture])'; w.cc.kid = [H.cc('Kid', Date.now() - D)]; await H.setLs(page, kid()); await page.goto(url); await H.idle(page); await page.click('[data-tab=review]');
    const scan = async (fen, o) => { await page.setInputFiles(input, { name: 'a.png', mimeType: 'image/png', buffer: await H.paper(page, fen, o) }); await page.waitForFunction(() => document.querySelector('#scBox p.sc-busy'), null, { timeout: 5000 }).catch(() => {}); await page.waitForSelector('#scBoard, .sc-photo', { timeout: 60000 }); };
    const FEN = 'r1bqk2r/ppp2ppp/2n2n2/3pp3/1b2P3/2NP1N2/PPP2PPP/R1BQKB1R'; await scan(FEN, { short: true });
    const s = await page.evaluate(() => chessCoachDebug.scan()), want = FEN.replace(/\//g, '').replace(/\d/g, (n) => ' '.repeat(+n)).split('').map((c) => c.trim()), rest = s.cells.filter((_, k) => k % 8).join('.') === want.filter((_, k) => k % 8).join('.');
    check('a photo without the first column: the other seven are read', rest, s.cells.map((c) => c || '-').join('')); check('and the missing one is left to fill in', s.cells.every((c, k) => k % 8 || (!c && s.unsure[k])) && /One row of the board isn't in the picture/.test(await page.textContent('#scBox')));
    await page.click('[data-sc=frame]'); check('its frame stays on the photo', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && chessCoachDebug.scan().quad.every((p) => p[0] >= 0))); await page.click('[data-sc=close]');
    await scan('7k/P7/8/8/8/8/8/K7', {}); await page.click('[data-sc=go]'); await page.click('#rvBoard [data-sq=a7]'); await page.click('#rvBoard [data-sq=a8]');
    check('a pawn at the end: the player is asked', (await page.locator('.promo [data-p]').count()) === 4 && !(await page.evaluate(() => chessCoachDebug.tried()))); await page.click('.promo [data-p=n]');
    const T = await page.evaluate(() => chessCoachDebug.tried().played[0].san); check('and it becomes a knight', T === 'a8=N' && (await page.locator('.promo').count()) === 0, T);
    await page.click('[data-act2=leave]'); await page.click('#rvBoard [data-sq=a7]'); await page.click('#rvBoard [data-sq=a8]'); await page.click('.promo-no'); check('or changes their mind', (await page.locator('.promo').count()) === 0 && !(await page.evaluate(() => chessCoachDebug.tried())));
    await page.click('#rvBoard [data-sq=a7]'); await page.click('#rvBoard [data-sq=a8]'); await page.click('#scBack'); await page.click('[data-sc=go]'); check('the question is gone when the position is opened again', (await page.locator('.promo').count()) === 0);
    const judged = () => page.waitForFunction(() => { const t = chessCoachDebug.tried(); return t && t.cls[t.ply - 1] && !t.busy && !t.note; }, null, { timeout: 15000 }).catch(() => {});
    await page.click('#rvBoard [data-sq=a1]'); await page.click('#rvBoard [data-sq=b2]'); await judged(); const his = await page.isEnabled('[data-act2=reply]'); await page.click('[data-act2=reply]'); await judged();
    check('without arrows the engine plays the other side only', his && !(await page.isEnabled('[data-act2=reply]')) && (await page.textContent('[data-act2=reply]')) === 'Your move', await page.textContent('#rvTry'));
    await page.click('#rvCtl [data-act=arrow]'); check('with arrows it plays either', await page.isEnabled('[data-act2=reply]') && (await page.textContent('[data-act2=reply]')) === 'Play best reply');
  },
  async 'boards on a tablet, and on a phone on its side'({ br, url, w }) {
    for (let k = 1; k < 5; k++) w.cc.kid.push(H.cc('Kid', Date.now() - k * D, { n: 40, res: 'resigned' }));
    const at = async (viewport) => {
      const { page } = await H.phone(br, w, '', { ctx: { viewport } }); await H.setLs(page, kid()); await page.goto(url); await look(page); await page.click('[data-tab=review]'); await page.waitForSelector('.rv-chip', { timeout: 15000 }); await page.click('.rv-chip'); await page.waitForSelector('#rvBoard [data-sq]');
      const size = (id) => page.evaluate((id) => { const b = document.getElementById(id).getBoundingClientRect(), t = document.querySelector('.tabs').getBoundingClientRect(); return { w: Math.round(b.width), h: Math.round(b.height), wide: document.documentElement.scrollWidth > innerWidth, tabs: Math.round(t.height) }; }, id), rv = await size('rvBoard');
      await page.setInputFiles('input[data-scan]:not([capture])', { name: 'a.png', mimeType: 'image/png', buffer: await H.paper(page, '4k3/pp6/8/3n4/8/8/PP3R2/4K3', {}) }); await page.waitForSelector('#scBoard', { timeout: 60000 }); const key = await page.evaluate(() => Math.round(document.querySelector('#scPal button').getBoundingClientRect().width)); await page.context().close(); return { rv, key };
    };
    const tab = await at({ width: 820, height: 1180 }), side = await at({ width: 844, height: 390 });
    check('a tablet shows a large board, and pieces to choose that a finger can hit', tab.rv.w >= 600 && !tab.rv.wide && tab.key >= 34, JSON.stringify(tab)); check('on a phone on its side the whole board fits under the tabs', side.rv.h > 250 && side.rv.h + side.rv.tabs + 30 <= 392 && !side.rv.wide, JSON.stringify(side));
  },
  async 'the graph of a game, and the settings'({ br, url, w }) {
    w.cc.kid = [H.cc('Kid', Date.now() - D, { n: 40 })]; const { page } = await H.phone(br, w); await H.setLs(page, kid()); await page.goto(url); await look(page); await page.click('[data-tab=review]'); await page.waitForSelector('.rv-chip'); await page.click('.rv-chip'); await page.waitForSelector('#rvGraph svg');
    const wide = () => page.evaluate(() => ({ graph: document.querySelector('#rvGraph svg') ? document.querySelector('#rvGraph svg').getBoundingClientRect().width : 0, room: document.getElementById('rvGraph').clientWidth, page: document.documentElement.scrollWidth, screen: innerWidth }));
    await page.click('#gear'); await page.setViewportSize({ width: 390, height: 844 }); await H.sleep(400); await page.click('#rvBoard [data-sq=e2]', { timeout: 300 }).catch(() => {}); await page.keyboard.press('ArrowRight'); await H.sleep(200); await page.click('#setDone'); await H.sleep(400); const a = await wide();
    check('drawn behind the settings, the graph still fits', a.graph > 200 && a.graph <= a.room && a.page <= a.screen, JSON.stringify(a));
    await page.setViewportSize({ width: 740, height: 900 }); await H.sleep(400); const b = await wide(); check('and it follows the width of the screen', b.graph === b.room && b.graph > a.graph, JSON.stringify(b));
  },
};
(async () => {
  await H.load(); const br = await H.chromium.launch(), safari = process.env.BROWSER === 'webkit', todo = Object.entries(tests).filter(([n]) => (!only || n.includes(only)) && !(safari && /^(storage cleared by the browser|an engine that never starts)$/.test(n)));   // those two need tools that only Chromium has, or a stored engine, which WebKit's private windows forget
  const next = async () => { for (let t; (t = todo.shift());) {
    const { s, st, url } = await H.serve(), w = H.world(); w.cc.kid = [];
    try { await t[1]({ br, url, st, w, now: Date.now() }); } catch (e) { check(t[0] + ' came to a stop: ' + e.message.split('\n')[0], false); }
    s.closeAllConnections(); s.close();
  } };
  await Promise.all([1, 2, 3, 4].map(next)); await br.close(); console.log(failed ? failed + ' FAILED' : 'All passed'); process.exit(failed ? 1 : 0);
})();
