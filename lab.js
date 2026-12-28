// Laptop analysis: deep reviews of every player's games, using all of a computer's cores. Only offered on a computer; phones
// and tablets go on giving smart reviews, and get these by sync (the strongest review of a game is always the one kept).
import { cores, share } from './crew.js';
import { haveFull, downloadFull, startFull } from './engine-full.js';
import { strength, howLong, KEEP } from './pace.js';
import { VERSION } from './targets.js';

export function isLaptop() {
  const mobile = (navigator.userAgentData && navigator.userAgentData.mobile) || /Android|iPhone|iPad|Mobile/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);   // an iPad calls itself a Mac
  return !mobile && matchMedia('(hover: hover) and (pointer: fine)').matches;
}
// Engines side by side are close to that many times faster, up to the number of cores. Each full one takes about half a
// gigabyte, and the browser and the system need some too.
export function teamSize(hard, kind) {
  const n = cores(), want = hard === 'one' ? 1 : hard === 'half' ? Math.ceil(n / 2) : hard === 'most' ? Math.max(1, n - 1) : n, memory = navigator.deviceMemory || 4;
  return Math.max(1, Math.min(want, kind === 'full' ? Math.floor((memory - 2) / 0.6) : 32));
}
const LEVELS = [[16, 'Deep'], [20, 'Deepest'], [24, 'Maximum']], CHUNK = 6, MOST = KEEP;   // as many games a player as reviews are kept

export function initLab(api) {
  const { $, esc, store, idb, Engine, kit } = api, out = $('labOut');
  let run = null, plan = null, loading = null, note = '', timed = false, trouble = '';
  const KIND = 'full';   // a computer has the room for the full-strength engine, so it is the only one used here
  const get = (k, d) => (store.get('lab', null) || {})[k] ?? d, put = (k, v) => store.set('lab', { ...(store.get('lab', null) || {}), [k]: v });
  const depth = () => +get('depth', 20), hard = () => get('hard', 'all'), wants = (id) => !(get('skip', []) || []).includes(id || '-');

  // What there is to do: games with no review as strong as the one wanted; those with none at all first, then the newest
  async function look() {
    const kind = KIND, ready = await haveFull(), aim = strength({ depth: depth(), eng: kind }), people = [];
    for (const p of api.people()) {
      const g = await idb.get('games', p.id), all = (await idb.get('reviews', p.id)) || { order: [], items: {} }, find = kit.finder(all);
      const games = (g && g.games ? g.games.filter(api.counts) : []).slice(0, MOST), todo = [];
      for (const x of games) { const id = find(x), it = id && all.items[id]; if (!it || strength(it) < aim) todo.push({ p, g: x, old: it || null }); }
      people.push({ ...p, games: games.length, todo });
    }
    return { kind, ready, people };
  }
  const chosen = () => plan.people.filter((p) => wants(p.id)).flatMap((p) => p.todo).sort((a, b) => (a.old ? 1 : 0) - (b.old ? 1 : 0) || b.g.date - a.g.date);
  function estimate(list, d) {
    return kit.pace.takes(plan.kind, d, list.reduce((n, x) => n + x.g.moves.length + 1, 0), teamSize(hard(), plan.kind));
  }

  async function draw() {
    if (run) return;
    plan = await look();
    if (run) return;
    const list = chosen(), n = teamSize(hard(), plan.kind), time = (d) => { const s = estimate(list, d); return s ? ' · about ' + howLong(s) : ''; };
    out.innerHTML = '<div class="card"><h3>Laptop analysis</h3><p style="margin:0 0 12px">Deep reviews of all your games, using this laptop\'s full power. Your phones and iPad get them by sync, and carry on with quick smart reviews in between.</p>' +
      '<div class="lab-who">' + plan.people.map((p) => '<label class="lab-p"><input type="checkbox" data-who="' + esc(p.id) + '"' + (wants(p.id) ? ' checked' : '') + '><span><b>' + esc(p.name) + '</b><br><span class="note">' + (p.todo.length ? p.todo.length + ' of ' + p.games + ' games to deepen' : p.games ? (p.games === 1 ? 'its one game is' : 'all ' + p.games + ' games are') + ' done at this level' : 'no games on this laptop yet') + '</span></span></label>').join('') + '</div>' +
      '<div class="row" style="align-items:flex-end;margin-top:12px"><label style="min-width:240px">How deep<select id="labDepth">' + LEVELS.map(([d, name]) => '<option value="' + d + '"' + (d === depth() ? ' selected' : '') + '>' + name + (d === depth() ? time(d) : '') + '</option>').join('') + '</select></label>' +
      '<label style="min-width:240px">Power<select id="labHard">' + [['all', 'Everything'], ['most', 'Leave one core free'], ['half', 'Half']].map(([k, name]) => { const t = teamSize(k, plan.kind); return '<option value="' + k + '"' + (k === hard() ? ' selected' : '') + '>' + name + ': ' + t + ' engine' + (t === 1 ? '' : 's') + '</option>'; }).join('') + '</select></label>' +
      '<button class="btn" type="button" id="labGo"' + (list.length && plan.ready ? '' : ' disabled') + '>' + (list.length ? 'Analyse ' + list.length + ' game' + (list.length === 1 ? '' : 's') : 'Nothing to do') + '</button></div>' +
      (plan.ready ? '<p class="note">Full-strength engine, on ' + n + ' of this laptop\'s ' + cores() + ' cores.</p>' : '<p class="note" id="labGetSay" aria-live="polite">' + (trouble ? esc(trouble) + ' <button class="btn ghost" type="button" id="labGet">Try again</button>' : 'Getting the full-strength engine (99 MB, once)…') + '</p>') +
      '<p class="note">Plug the laptop in, and keep Li Chess as the tab on show. Each game is saved as it finishes, so you can stop at any time. New games: tap Check new games on the Report first.</p>' + (note ? '<p style="margin:10px 0 0" aria-live="polite">' + note + '</p>' : '') + '</div><div id="labDone"></div>';
    for (const b of out.querySelectorAll('[data-who]')) b.onchange = () => { const id = b.getAttribute('data-who') || '-', skip = (get('skip', []) || []).filter((x) => x !== id); put('skip', b.checked ? skip : [...skip, id]); draw(); };
    $('labDepth').onchange = () => { put('depth', +$('labDepth').value); note = ''; draw(); };
    $('labHard').onchange = () => { put('hard', $('labHard').value); draw(); };
    $('labGo').onclick = start;
    if ($('labGet')) $('labGet').onclick = () => { trouble = ''; draw(); fetchEngine().then(background); };
    if (!timed && !bg && !kit.pace.takes(KIND, SMART, 1, 1)) { timed = true; kit.pace.time().then(() => { if (!run && $('labGo')) draw(); if (!bg) drawBg(); }); }   // a second or two of work, for the first estimates
    survey();
  }
  // The full engine comes by itself, once; until it is here, reviews on the other tabs use the small one
  async function fetchEngine() {
    if (loading) return;
    if (await haveFull()) { store.set('engine', 'full'); return; }
    loading = new AbortController();
    try { await downloadFull((x) => { if ($('labGetSay')) $('labGetSay').textContent = x < 1 ? 'Getting the full-strength engine: ' + Math.floor(x * 100) + '% of 99 MB' : 'Checking the engine…'; }, loading.signal); store.set('engine', 'full'); trouble = ''; } catch (e) { trouble = e instanceof TypeError ? 'The engine\'s download was interrupted.' : e.message; }
    loading = null;
    if ($('labDepth')) draw();
  }

  // A full engine, or null when Stop came first (one that won't start keeps trying for a minute and a half)
  async function started(over) {
    const coming = startFull(Engine); let look;
    const e = await Promise.race([coming, new Promise((ok) => { look = setInterval(() => { if (over()) ok(null); }, 200); })]).finally(() => clearInterval(look));
    if (!e) coming.then((late) => late.w.terminate(), () => {});
    return e;
  }

  function drawRun() {
    out.innerHTML = '<div class="card"><h3>Laptop analysis</h3><p id="labSay" aria-live="polite" style="margin:0 0 8px">Starting the engines…</p><div class="progress"><i id="labBar"></i></div><div class="row" style="margin-top:12px"><button class="btn ghost" type="button" id="labStop">Stop</button></div><p class="note">Keep Li Chess as the tab on show, and the laptop plugged in. Finished games are saved.</p></div><div id="labDone"></div>';
    $('labStop').onclick = () => { if (run) { run.stop = true; for (const e of run.team) e.stop(); $('labSay').textContent = 'Stopping…'; } };
  }
  const say = (t, share) => { if ($('labSay')) $('labSay').textContent = t; if (share != null && $('labBar')) $('labBar').style.width = (share * 100).toFixed(1) + '%'; };
  function listDone(rows) {
    if (!$('labDone') || !rows.length) return;
    $('labDone').innerHTML = '<h2>Finished</h2><div class="card"><table><tr><th>Player</th><th>Game</th><th class="num">Accuracy</th></tr>' + rows.slice(0, 30).map((x) => '<tr><td>' + esc(x.who) + '</td><td>' + esc(x.game) + '</td><td class="num"><b>' + (x.now == null ? '' : x.now + '%') + '</b>' + (x.was != null && x.was !== x.now ? ' <span class="note">was ' + x.was + '%</span>' : '') + '</td></tr>').join('') + '</table>' + (rows.length > 30 ? '<p class="note">And ' + (rows.length - 30) + ' more.</p>' : '') + '</div>';
  }

  /* ----- older games, in the background, for the long-term statistics ----- */
  // Only a small record of each result is kept. Quick looks at every position once, smart looks again at the turning points,
  // the others go deeper everywhere. It carries on by itself whenever Li Chess is open here, until it is paused, and gives
  // way to the deep analysis.
  const RANGE = [['m6', 'Last 6 months'], ['m12', 'Last year'], ['m24', 'Last 2 years'], ['m240', 'Everything']], SMART = 15;
  const LOOKS = [[12, 'Quick'], [SMART, 'Smart'], [16, 'Deep'], [20, 'Deepest']], POWER = [['one', 'Gentle'], ['half', 'Half'], ['most', 'All but one core'], ['all', 'Everything']];
  // What each is good for. On 23 real games, against their deepest reviews: quick was off by 2.3 points of accuracy a game (9 at
  // most) and smart by 1.4 (5 at most); the catch rate over them all was 54% and 58%, against 58%.
  const ABOUT = {
    12: 'Quick looks at every move once. Good for a first picture, though a single game can be a few points off.',
    [SMART]: 'Smart looks at every move, then again, deeper, at the key moments. Its results come very close to Deepest: plenty for these charts.',
    16: 'Deep looks further at every move, not just the key moments.',
    20: 'Deepest is as thorough as the deep reviews above. It takes far longer, and changes these charts little.',
  };
  let bg = null, bgNote = '', bgAsk = false, lock = null;
  let sum = null, finding = null;   // sum: how many older games there are, and what is left to do at each depth
  const range = () => get('range', 'm12'), bgDepth = () => +get('bgDepth', SMART), bgPower = () => get('bgPower', 'half'), box = $('labBg');
  const known = () => (sum && sum.range === range() ? sum : null), done = (h, d) => !!h && h.by >= strength({ depth: d, eng: KIND }) && h.v === VERSION;
  const team = (k) => { const n = teamSize(k, KIND); return n + ' engine' + (n === 1 ? '' : 's'); };
  // How long the rest takes at that depth and power; or a hundred games, while it isn't known how many there are
  function time(d, k) {
    const all = known() && known().all ? known() : null, s = kit.pace.takes(KIND, d, all ? all.left[d].positions : 100 * (2 * kit.pace.moves() + 1), teamSize(k, KIND));
    return all && !all.left[d].games ? 'done' : s ? 'about ' + howLong(s) + (all ? '' : ' for 100 games') : '';
  }
  const dot = (t) => (t ? ' · ' + t : ''), rangeName = ([k, name]) => name + dot(known() && known().spans[k] != null ? known().spans[k] + ' games' : ''), depthName = ([d, name]) => name + dot(time(d, bgPower())), powerName = ([k, name]) => name + ': ' + team(k) + dot(time(bgDepth(), k));
  const powers = () => POWER.filter(([k], i) => !POWER.slice(0, i).some(([x]) => teamSize(x, KIND) === teamSize(k, KIND)));   // a small laptop has fewer to choose from
  function times() {   // the numbers in the lists, kept up to date, but not under someone's finger
    for (const [id, list, name] of [['bgRange', RANGE, rangeName], ['bgDepth', LOOKS, depthName], ['bgPower', powers(), powerName]]) if ($(id) && document.activeElement !== $(id)) list.forEach((x, i) => { if ($(id).options[i]) $(id).options[i].textContent = name(x); });
  }
  function idle() {   // what there is to do, when nothing is going on
    const all = known(), t = time(bgDepth(), bgPower());
    if (!all) return finding ? 'Counting the older games…' : 'It runs only while Li Chess is open, and you can pause it at any time.';
    if (!all.all) return all.missing ? '' : 'No older games found that far back.';
    const todo = all.left[bgDepth()].games;
    return all.all + ' older games (' + all.who + '). ' + (todo ? (todo === all.all ? 'All' : todo) + ' still to do at this depth' + (t ? ': ' + t + ' with ' + team(bgPower()) : '') + '. It runs only while Li Chess is open, and you can pause it at any time.' : 'All done at this depth.');
  }
  function drawBg(text, share) {
    if (text != null && $('bgSay')) { $('bgSay').textContent = text; if (share != null) $('bgBar').style.width = (share * 100).toFixed(1) + '%'; return; }
    const on = !!get('bgOn', false), size = teamSize(bgPower(), KIND), pick = (id, label, list) => '<label style="flex:1 1 240px">' + label + '<select id="' + id + '">' + list.map(([k, name, here]) => '<option value="' + k + '"' + (here ? ' selected' : '') + '>' + name + '</option>').join('') + '</select></label>';
    box.innerHTML = '<div class="card" style="margin-top:14px"><h3>Long-term statistics</h3><p style="margin:0 0 12px">Older games, analysed quietly in the background for the monthly and quarterly charts. They never become puzzles or monsters.</p><div class="row" style="align-items:flex-end">' +
      pick('bgRange', 'How far back', RANGE.map((x) => [x[0], rangeName(x), x[0] === range()])) + pick('bgDepth', 'How deep', LOOKS.map((x) => [x[0], depthName(x), x[0] === bgDepth()])) + pick('bgPower', 'Power', powers().map((x) => [x[0], powerName(x), teamSize(x[0], KIND) === size])) +
      '<button class="btn' + (on ? ' ghost' : '') + '" type="button" id="bgGo">' + (on ? 'Pause' : 'Start') + '</button></div><p class="note">' + ABOUT[bgDepth()] + '</p><p id="bgSay" aria-live="polite" style="margin:12px 0 0">' + esc((bgNote + ' ' + (on ? (bgNote ? '' : run ? 'Waiting for the deep analysis to finish.' : plan && !plan.ready ? 'It starts when the full-strength engine is here.' : 'Starting…') : idle())).trim()) + '</p><div class="progress"' + (on ? '' : ' hidden') + '><i id="bgBar"></i></div>' + (bgAsk ? '<button class="btn" type="button" id="bgSign" style="margin-top:10px">Sign in with Lichess</button>' : '') + '</div>';
    for (const [id, key] of [['bgRange', 'range'], ['bgDepth', 'bgDepth'], ['bgPower', 'bgPower']]) $(id).onchange = async () => { put(key, $(id).value); bgNote = ''; await halt(); drawBg(); if (get('bgOn', false)) background(); else survey(); };   // finished games stay; it goes on in the new way
    $('bgGo').onclick = async () => { const now = !get('bgOn', false); put('bgOn', now); bgNote = now ? '' : 'Paused. What is done stays.'; drawBg(); if (bg && (!now || bg.stop)) { await halt(); if (!bg) drawBg(); } if (get('bgOn', false)) background(); };
    if ($('bgSign')) $('bgSign').onclick = () => api.signIn();
  }
  async function halt() { if (!bg) return; const mine = bg; mine.stop = true; for (const e of mine.team) e.stop(); await mine.done; }
  async function awake(on) {   // keep a laptop that is plugged in from dozing off meanwhile
    try { if (on && !lock && navigator.getBattery && (await navigator.getBattery()).charging) lock = await navigator.wakeLock.request('screen'); if (!on && lock) { const l = lock; lock = null; await l.release(); } } catch (e) { lock = null; }
  }
  // The older games of every player, with what is known of them. Fetched again once a week, or to go further back than before.
  async function gather(stop) {
    const r = range(), from = api.since(r), people = [];
    let missing = null;
    for (const p of api.people()) {
      let old = await idb.get('old', p.id);
      if (!old || api.since(old.range) > from || Date.now() - old.at > 7 * 864e5) {
        drawBg('Finding ' + p.name + '\'s older games…', 0);
        const { games, failed } = await api.older(p, from, (t) => { if (stop && stop()) throw new Error('stopped'); drawBg('Finding ' + p.name + '\'s older games: ' + t); });   // a pause is heard at once, not after years of games
        if (failed) { missing = failed; const had = new Set(games.map((g) => g.id)); if (old) games.push(...old.games.filter((g) => !had.has(g.id))); }   // a site didn't answer: carry on with the rest, and ask again next time
        old = { at: failed ? 0 : Date.now(), range: r, games };
        await idb.set('old', old, p.id);
      }
      if (stop && stop()) break;
      people.push({ p, games: old.games.filter((g) => g.date >= from), had: (await idb.get('history', p.id)) || {} });
    }
    const left = Object.fromEntries(LOOKS.map(([d]) => [d, { games: 0, positions: 0 }]));
    for (const { games, had } of people) for (const g of games) for (const [d] of LOOKS) if (!done(had[g.id], d)) { left[d].games++; left[d].positions += g.moves.length + 1; }
    const spans = Object.fromEntries(RANGE.map(([k]) => [k, api.since(k)]).filter(([, t]) => t >= from).map(([k, t]) => [k, people.reduce((n, x) => n + x.games.filter((g) => g.date >= t).length, 0)]));
    return { range: r, people, missing, left, spans, all: people.reduce((n, x) => n + x.games.length, 0), who: people.map((x) => x.p.name + ' ' + x.games.length).join(', ') };
  }
  function lacking({ missing, all }) {   // what to say when a site didn't give its games
    bgAsk = !!missing && api.needsSignIn(missing);
    return !missing ? '' : bgAsk ? 'Lichess needs a sign-in on this laptop to find ' + (all ? 'the rest' : 'the older games') + '.' : 'Some older games couldn\'t be fetched just now. It tries again when Li Chess is next opened.';
  }
  async function survey() {   // count them before anything is started, so that the times can be compared
    if (bg || finding || known()) return;
    finding = gather();
    if ($('bgSay')) drawBg();
    try { sum = await finding; if (!bg) bgNote = lacking(sum); } catch (e) { console.error(e); }
    const again = sum && !known();   // another range was chosen meanwhile
    finding = null;
    if (bg) return;
    drawBg();
    if (again) survey();
  }
  async function background() {
    if (bg || run || !get('bgOn', false)) return;
    if (!(await haveFull())) { bgNote = 'It starts when the full-strength engine is here.'; drawBg(); return; }
    if (finding) await finding.catch(() => {});
    if (bg || run || !get('bgOn', false)) return;
    let finished = null;
    const mine = bg = { stop: false, team: [], done: new Promise((ok) => { finished = ok; }) }, over = () => mine.stop, depth = bgDepth();
    bgNote = ''; bgAsk = false; drawBg();
    let n = 0, sent = Date.now(), left = 0, did = 0, saving = Promise.resolve();
    try {
      const found = await gather(over);
      if (!over()) sum = found;
      const all = found.all, todo = found.people.flatMap(({ p, games, had }) => games.filter((g) => !done(had[g.id], depth)).map((g) => ({ p, g, was: had[g.id] }))).sort((x, y) => y.g.date - x.g.date), count = todo.length, had = all - count;
      left = found.left[depth].positions;
      const off = ({ g, was }) => { for (const [d] of LOOKS) if (d <= depth && !done(was, d)) { found.left[d].games--; found.left[d].positions -= g.moves.length + 1; } };   // one fewer to do
      const size = Math.min(teamSize(bgPower(), KIND), Math.max(1, count * 4));
      for (let k = 0; k < size && count && !over(); k++) try { const e = await started(over); if (!e) break; mine.team.push(e); } catch (e) { if (!mine.team.length) throw e; break; }
      const t0 = Date.now(), jobs = [], ask = kit.pace.patient(KIND, over);
      let open = 0, next = 0, told = 0;
      const tell = () => {
        const s = (Date.now() - t0) / 1000, guess = kit.pace.takes(KIND, depth, left, mine.team.length || 1), rest = n > 1 ? s / did * left : guess;
        drawBg((had + n) + ' of ' + all + ' older games done' + (rest ? ' · about ' + howLong(rest) + ' left' : '') + ' · ' + mine.team.length + ' engine' + (mine.team.length === 1 ? '' : 's') + ' in the background', all ? (had + n) / all : 1);
        if (Date.now() - told > 10000) { told = Date.now(); if (did >= 200 && !guess) kit.pace.learn(KIND, depth, did, s, mine.team.length); times(); }
      };
      tell();
      const cut = (r, list, d) => { for (let a = 0; a < list.length; a += CHUNK) { jobs.push({ r, list: list.slice(a, a + CHUNK), d }); r.wait++; } };
      const settle = async (r) => {   // all its positions are in: look closer at the turning points, or finish it
        for (let i = 0; i < r.played.length; i++) kit.label(i, r);
        const more = depth === SMART && r.round++ < 3 ? kit.turningPoints(r).filter((i) => !r.close.has(i)) : [];
        if (more.length) { more.forEach((i) => r.close.add(i)); cut(r, more, 16); return; }
        open--; n++; did += r.fens.length; left -= r.fens.length;
        const { p, g } = r.from, rec = api.record(g, kit.item(r), r);
        off(r.from);
        saving = saving.then(() => api.quietly(() => idb.update('history', (h) => ({ ...(h || {}), [g.id]: rec }), p.id))).then(() => api.recorded(p.id, g, rec));
        await saving;
        if (Date.now() - sent > 240000) { sent = Date.now(); api.send(); }
        tell();
      };
      const worker = async (eng) => {
        while (!over()) {
          let job = jobs.shift();
          if (!job && next < count) {   // the next game
            const x = todo[next++], r = await kit.prepare(...kit.argsOf(x.g, store.get('user', {}, x.p.id)));
            if (r.error || r.played.length < 2) { off(x); left -= x.g.moves.length + 1; continue; }   // it can't be read
            Object.assign(r, { from: x, depth, eng: KIND, wait: 0, round: 0, close: new Set() }); open++;
            cut(r, r.fens.map((_, i) => i), depth === SMART ? 12 : depth); continue;
          }
          if (!job) { if (!open) return; await new Promise((ok) => setTimeout(ok, 60)); continue; }
          try {
            for (const i of job.list) {
              if (over()) return;
              const end = kit.endEval(job.r.fens[i]);
              if (end) { job.r.ev[i] = end; job.r.info[i] = { lines: [], depth: job.d }; continue; }
              const res = await Promise.race([ask(eng, job.r.fens[i], { depth: job.d, multipv: 2 }), eng.died]);
              if (over()) return;
              const top = res.lines[0] || { cp: 0, pv: [] };
              job.r.ev[i] = top.mate != null ? { mate: top.mate } : { cp: top.cp };
              job.r.info[i] = { depth: job.d, lines: res.lines.map((l) => ({ ...(l.mate != null ? { mate: l.mate } : { cp: l.cp }), pv: l.pv.slice(0, 12) })) };
            }
          } catch (e) { jobs.unshift(job); mine.team = mine.team.filter((q) => q !== eng); eng.w.terminate(); if (!mine.team.length) throw e; return; }   // this engine was lost: another takes its work
          if (--job.r.wait === 0) await settle(job.r);
        }
      };
      awake(true);
      await Promise.all(mine.team.slice().map(worker));
      await saving;
      if (did >= 200) kit.pace.learn(KIND, depth, did, (Date.now() - t0) / 1000, mine.team.length);
      if (!over()) bgNote = ((all ? 'All ' + all + ' older games are done. New ones join by themselves as time goes by.' : found.missing ? '' : 'No older games found that far back.') + ' ' + lacking(found)).trim();
    } catch (e) {
      bgNote = 'It stopped: ' + (e.message || 'something went wrong') + '.';
      console.error(e);
    }
    awake(false);
    for (const e of mine.team) e.w.terminate();
    bg = null;
    finished();
    if (n) api.send();
    if (!mine.stop) drawBg();
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && bg) awake(true); });

  async function start() {
    if (run) return;
    if (api.busy()) { note = 'Something is being checked already. Try again when it is done.'; draw(); return; }
    const list = chosen(), d = depth(), kind = plan.kind, mine = run = { stop: false, team: [] }, rows = [], over = () => mine.stop;
    note = '';
    drawRun();
    if (bg) { await halt(); bgNote = ''; }   // the memory and the cores are for this now
    drawBg();
    api.stayAwake(true);
    let saving = Promise.resolve(), sent = Date.now(), did = 0, total = 0, t0 = 0, full = 0, failed = '';
    try {
      const jobs = [];
      for (const x of list) {
        const r = await kit.prepare(...kit.argsOf(x.g, store.get('user', {}, x.p.id)));
        if (r.error || r.played.length < 2) continue;
        r.depth = d; r.eng = kind; r.left = r.fens.length; r.from = x; total += r.fens.length; full++;
        for (let a = 0; a < r.fens.length; a += CHUNK) jobs.push([r, a, Math.min(r.fens.length, a + CHUNK)]);   // neighbours together: the engine remembers what they have in common
        if (full % 5 === 0) await new Promise((ok) => setTimeout(ok, 0));
      }
      const n = Math.min(teamSize(hard(), kind), jobs.length);
      for (let k = 0; k < n && !over(); k++) {   // one after another: starting them together needs the most memory at once
        try { const e = await started(over); if (!e) break; mine.team.push(e); say('Starting the engines: ' + mine.team.length + ' of ' + n); } catch (e) { if (!mine.team.length) throw e; break; }   // no room for another: carry on with these
      }
      t0 = Date.now();
      const ask = kit.pace.patient(kind, over), finish = (r) => {
        for (let i = 0; i < r.played.length; i++) kit.label(i, r);
        const item = kit.item(r), id = kit.idOf(r), who = r.from.p, side = r.from.g.color === 'white' ? 'w' : 'b', was = r.from.old && r.from.old.tot && r.from.old.tot[side] ? r.from.old.tot[side].acc : null;
        saving = saving.then(async () => {
          await api.quietly(() => idb.update('reviews', (all) => kit.keep(all, id, item), who.id));
          rows.unshift({ who: who.name, game: new Date(r.from.g.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ', against ' + api.short(r.from.g), now: item.tot[side].acc, was });
          listDone(rows);
          if (who.id === api.who) api.refresh();
          if (Date.now() - sent > 240000) { sent = Date.now(); api.send(); }   // every few minutes, not after every game
        }).catch((e) => { failed = 'A game couldn\'t be saved: this laptop may be out of room.'; console.error(e); mine.stop = true; });
        return saving;
      };
      await share(mine.team, jobs.length, async (eng, k) => {
        const [r, a, b] = jobs[k];
        for (let i = a; i < b; i++) {
          if (over()) return;
          if (r.info[i]) continue;   // done before an engine was lost
          const end = kit.endEval(r.fens[i]);
          if (end) { r.ev[i] = end; r.info[i] = { lines: [], depth: d }; }
          else {
            const res = await ask(eng, r.fens[i], { depth: d, multipv: 2 });
            if (over()) return;
            const top = res.lines[0] || { cp: 0, pv: [] };
            r.ev[i] = top.mate != null ? { mate: top.mate } : { cp: top.cp };
            r.info[i] = { depth: d, lines: res.lines.map((l) => ({ ...(l.mate != null ? { mate: l.mate } : { cp: l.cp }), pv: l.pv.slice(0, 12) })) };
          }
          did++;
          const s = (Date.now() - t0) / 1000, left = s / did * (total - did);
          say(rows.length + ' of ' + full + ' games finished' + (did > mine.team.length * 3 ? ' · about ' + howLong(left) + ' left' : '') + ' · ' + mine.team.length + ' engines at work', did / total);
          if (--r.left === 0) await finish(r);
        }
      }, over);
    } catch (e) { console.error(e); failed = 'The engines stopped unexpectedly. Try again with less power.'; }
    await saving;
    if (did >= 20 && t0) kit.pace.learn(kind, d, did, (Date.now() - t0) / 1000, mine.team.length);
    for (const e of mine.team) e.w.terminate();
    api.stayAwake(false);
    run = null;
    note = (failed ? '<b>' + esc(failed) + '</b> ' : '') + (rows.length ? '<b>' + rows.length + ' game' + (rows.length === 1 ? '' : 's') + ' analysed' + (t0 ? ' in ' + howLong((Date.now() - t0) / 1000) : '') + '.</b> ' + (api.synced() ? 'They are on their way to your other devices.' : 'Turn on sync in the settings to see them on your other devices.') : failed ? '' : 'Stopped before a game was finished.');
    if (rows.length) api.send();
    await draw();
    listDone(rows);
    bgNote = ''; drawBg(); background();
  }
  drawBg();
  fetchEngine().then(() => setTimeout(background, 4000));   // once the page has settled
  return { draw, running: () => !!run };
}
