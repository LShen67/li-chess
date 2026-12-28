// Random but plausible use of the whole app, with checks after each step. node monkey.cjs <seed> <phone|tablet|laptop> <seconds> [real]
const path = require('path'), H = require(path.join(__dirname, 'harness.cjs')), [, , SEED, KIND, SECS, REAL] = process.argv;
let s = +SEED; const rnd = () => { s = (s * 48271) % 2147483647; return s / 2147483647; }, pick = (a) => a[Math.floor(rnd() * a.length)];
const SIZE = { phone: { width: 390, height: 844 }, side: { width: 844, height: 390 }, tablet: { width: 820, height: 1180 }, laptop: { width: 1366, height: 768 } }, D = 864e5;
(async () => {
  await H.load(); const br = await H.chromium.launch(), { s: srv, url } = await H.serve(REAL ? { real: true } : {}), w = H.world(), now = Date.now(); w.cc.kid = []; w.cc.dad = [];
  for (let i = 0; i < 14; i++) { w.cc.kid.push(H.cc('Kid', now - i * D * 0.8 - 6e4, { color: i % 3 ? 'w' : 'b', res: ['win', 'resigned', 'agreed'][i % 3], n: 24 + i * 3 })); w.cc.dad.push(H.cc('Dad', now - i * D * 1.3 - 9e4, { color: i % 2 ? 'w' : 'b', n: 30 })); }
  const ctx = KIND === 'laptop' ? { viewport: SIZE.laptop, isMobile: false, hasTouch: false, userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/140 Safari/537.36' } : { viewport: SIZE[KIND], userAgent: 'Mozilla/5.0 (iPad; CPU OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1' };
  const { page } = await H.phone(br, w, '', { ctx }); page.on('dialog', (d) => d.accept(d.type() === 'prompt' ? 'x' : undefined).catch(() => {})); page.on('filechooser', () => {}); page.on('popup', (p) => p.close().catch(() => {}));
  await H.setLs(page, { players: { now: '', list: [{ id: '', name: 'Kid' }, { id: 'p2', name: 'Dad' }] }, user: { cc: 'Kid', li: '', max: '300', at: 1 }, 'user@p2': { cc: 'Dad', li: '', max: '300', at: 1 }, power: 'gentle' });
  await page.goto(url); await H.idle(page); await page.click('#newGo'); await H.sleep(400); await H.idle(page); const had = await page.evaluate(() => [document.querySelectorAll('.player').length, (document.getElementById('newSay') || {}).textContent, chessCoachDebug.puzzles().length]); console.log(KIND, 'starts with', had.join(' | ')); const photos = []; for (const [f, o] of [['r1bqk2r/ppp2ppp/2n2n2/3pp3/1b2P3/2NP1N2/PPP2PPP/R1BQKB1R', { tilt: 0.03 }], ['7k/P7/8/8/8/8/8/K7', {}], ['4k3/pp6/8/3n4/8/8/PP3R2/4K3', { mark: 'b' }]]) photos.push({ name: 'a.png', mimeType: 'image/png', buffer: await H.paper(page, f, o) });
  const log = [], bad = new Map(), t0 = Date.now(); let n = 0, nav = 0;
  const seen = (what) => { if (!bad.has(what)) { bad.set(what, log.slice(-7).join(' > ')); } };
  while (Date.now() - t0 < SECS * 1000) {
    n++; let did = '';
    try {
      const r = rnd();
      if (r < 0.06 && await page.isVisible('#tab-review')) { did = 'photo'; await page.locator('input[data-scan]').first().setInputFiles(pick(photos)); await page.waitForTimeout(rnd() < 0.5 ? 200 : 2500); }
      else if (r < 0.1) { did = 'keys'; for (let k = 0; k < 3; k++) await page.keyboard.press(pick(['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Escape', 'Tab', 'Enter'])); }
      else if (r < 0.32) { did = await page.evaluate((x) => { const b = [...document.querySelectorAll('.board')].filter((q) => q.offsetParent && q.closest('.tab.on, #scBox') && q.getBoundingClientRect().width > 150)[0]; if (!b) return ''; const g = [...b.querySelectorAll('.dot, .cap')], q = g.length && x < 0.75 ? g : [...b.querySelectorAll('.mv, .sq')].filter((z) => z.querySelector('img')); const z = q[Math.floor(x * 997) % q.length]; if (!z) return ''; const c = z.getBoundingClientRect(); window.__at = [c.x + c.width / 2, c.y + c.height / 2]; return 'square ' + (z.getAttribute('data-sq') || z.getAttribute('data-i')); }, rnd()); if (did) { await page.evaluate(() => { const [x, y] = window.__at; if (y < 80 || y > innerHeight - 10) scrollBy(0, y - innerHeight / 2); }); const [x, y] = await page.evaluate(() => { const [a, b] = window.__at; return [a, b]; }); const yy = await page.evaluate((y) => y < 80 || y > innerHeight - 10, y) ? null : y; if (yy) { if (KIND === 'laptop') await page.mouse.click(x, yy); else await page.touchscreen.tap(x, yy); } } }
      else {
        const el = await page.evaluateHandle((x) => { const no = /#(syncOff|wipe)/, all = [...document.querySelectorAll('button, summary, select, a[href^="#"], input[type=checkbox], .tabs button')].filter((e) => { const c = e.getBoundingClientRect(); return e.offsetParent && c.width > 4 && !e.disabled && !e.closest('.board') && !/Delete|Remove|Forget|Sign|Download|Laptop|engine/i.test(e.textContent); }); return all[Math.floor(x * all.length)] || null; }, rnd());
        const e = el.asElement(); if (e) { did = await e.evaluate((q) => (q.tagName === 'SELECT' ? 'select ' + (q.id || q.className) : (q.id || q.getAttribute('data-act') || q.getAttribute('data-act2') || q.getAttribute('data-sc') || '') + '"' + q.textContent.trim().slice(0, 24) + '"')); if (did.startsWith('select')) { const o = await e.evaluate((q) => [...q.options].map((z) => z.value)); await e.selectOption(pick(o), { timeout: 1500 }); } else await e.click({ timeout: 1500 }); }
      }
    } catch (x) { did += ' (' + x.message.split('\n')[0].slice(0, 40) + ')'; }
    log.push(did); await page.waitForTimeout(rnd() < 0.3 ? 0 : 90);
    if (page.url().split(/[?#]/)[0] !== url) { nav++; await page.goto(url); await H.idle(page); }
    const q = await page.evaluate(() => { const out = [], de = document.documentElement; if (de.scrollWidth > innerWidth + 1) { const e = [...document.querySelectorAll('body *')].filter((z) => z.getBoundingClientRect().right > innerWidth + 1 && !z.closest('.chips')).map((z) => (z.id || z.className || z.tagName) + ' ' + Math.round(z.getBoundingClientRect().right)).slice(0, 4).join(', '); out.push('page too wide ' + de.scrollWidth + '/' + innerWidth + ' ' + (window.visualViewport ? visualViewport.scale : '') + ': ' + e); }
      const body = document.body.innerText; for (const k of [/undefined/, /\bNaN\b/, /\[object/, /Infinity/, /null\b/]) if (k.test(body)) out.push('text ' + k + ': ' + body.match(new RegExp('.{0,40}' + k.source + '.{0,30}'))[0]);
      const on = [...document.querySelectorAll('.tabs button.on')].length, t = [...document.querySelectorAll('.tab.on')].length; if (on !== 1 || t !== 1) out.push('tabs ' + on + '/' + t);
      if (document.querySelectorAll('.promo').length > 1) out.push('two choosers'); const pr = document.querySelector('.promo'); if (pr && pr.offsetParent && window.chessCoachDebug.review && !chessCoachDebug.review()) out.push('chooser without a board');
      for (const b of document.querySelectorAll('.board')) if (b.offsetParent && b.children.length !== 64) out.push('board with ' + b.children.length); for (const i of document.images) if (i.offsetParent && i.complete && !i.naturalWidth && /pieces/.test(i.src)) out.push('picture missing ' + i.src); return out; }).catch((x) => ['check: ' + x.message.slice(0, 80)]);
    if (q.some((z) => /too wide/.test(z)) && !global.shot) { global.shot = 1; await page.screenshot({ path: 'shot-wide' + SEED + '.png' }).catch(() => {}); }
    q.forEach(seen); page.errs.splice(0).forEach((e) => seen(e.slice(0, 220)));
  }
  // nothing may hang at the end
  await page.waitForTimeout(6000); const end = await page.evaluate(() => { const t = chessCoachDebug.tried(); return t && !t.cls[t.ply - 1] && t.ply > t.base && document.querySelector('#tab-review.on') ? 'a tried move is never judged' : ''; }); if (end) seen(end);
  console.log(KIND, 'seed', SEED, n, 'steps', nav ? nav + ' times left the page' : '', bad.size ? '' : 'nothing found'); for (const [k, v] of bad) console.log('  * ' + k + '\n      after: ' + v);
  await br.close(); srv.closeAllConnections(); srv.close();
})().catch((e) => { console.log('STOPPED', e.message.slice(0, 300)); process.exit(1); });
