// Laptop analysis: deep reviews of every player's games, using all of a computer's cores. Only offered on a computer; phones
// and tablets go on giving smart reviews, and get these by sync (the strongest review of a game is always the one kept).
import { cores, share } from './crew.js';
import { haveFull, downloadFull, startFull } from './engine-full.js';
import { strength, howLong, KEEP } from './pace.js';

export function isLaptop() {
  const mobile = (navigator.userAgentData && navigator.userAgentData.mobile) || /Android|iPhone|iPad|Mobile/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);   // an iPad calls itself a Mac
  return !mobile && matchMedia('(hover: hover) and (pointer: fine)').matches;
}
// Engines side by side are close to that many times faster, up to the number of cores. Each full one takes about half a
// gigabyte, and the browser and the system need some too.
export function teamSize(hard, kind) {
  const n = cores(), want = hard === 'half' ? Math.ceil(n / 2) : hard === 'most' ? Math.max(1, n - 1) : n, memory = navigator.deviceMemory || 4;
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
    const one = kit.pace.per(plan.kind, d);
    return one ? list.reduce((n, x) => n + x.g.moves.length + 1, 0) * one / teamSize(hard(), plan.kind) : null;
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
    if ($('labGet')) $('labGet').onclick = () => { trouble = ''; draw(); fetchEngine(); };
    if (!timed && list.length && !kit.pace.per(plan.kind, depth())) { timed = true; kit.pace.time().then(() => { if (!run && $('labGo')) draw(); }); }   // a second or two of work, for the first estimate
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

  function drawRun() {
    out.innerHTML = '<div class="card"><h3>Laptop analysis</h3><p id="labSay" aria-live="polite" style="margin:0 0 8px">Starting the engines…</p><div class="progress"><i id="labBar"></i></div><div class="row" style="margin-top:12px"><button class="btn ghost" type="button" id="labStop">Stop</button></div><p class="note">Keep Li Chess as the tab on show, and the laptop plugged in. Finished games are saved.</p></div><div id="labDone"></div>';
    $('labStop').onclick = () => { if (run) { run.stop = true; for (const e of run.team) e.stop(); $('labSay').textContent = 'Stopping…'; } };
  }
  const say = (t, share) => { if ($('labSay')) $('labSay').textContent = t; if (share != null && $('labBar')) $('labBar').style.width = (share * 100).toFixed(1) + '%'; };
  function listDone(rows) {
    if (!$('labDone') || !rows.length) return;
    $('labDone').innerHTML = '<h2>Finished</h2><div class="card"><table><tr><th>Player</th><th>Game</th><th class="num">Accuracy</th></tr>' + rows.slice(0, 30).map((x) => '<tr><td>' + esc(x.who) + '</td><td>' + esc(x.game) + '</td><td class="num"><b>' + (x.now == null ? '' : x.now + '%') + '</b>' + (x.was != null && x.was !== x.now ? ' <span class="note">was ' + x.was + '%</span>' : '') + '</td></tr>').join('') + '</table>' + (rows.length > 30 ? '<p class="note">And ' + (rows.length - 30) + ' more.</p>' : '') + '</div>';
  }

  async function start() {
    if (run) return;
    if (api.busy()) { note = 'Something is being checked already. Try again when it is done.'; draw(); return; }
    const list = chosen(), d = depth(), kind = plan.kind, mine = run = { stop: false, team: [] }, rows = [], over = () => mine.stop;
    note = '';
    drawRun();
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
        try { const e = await startFull(Engine); await e.ready; mine.team.push(e); say('Starting the engines: ' + mine.team.length + ' of ' + n); } catch (e) { if (!mine.team.length) throw e; break; }   // no room for another: carry on with these
      }
      t0 = Date.now();
      const finish = (r) => {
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
            const res = await eng.analyse(r.fens[i], { depth: d, multipv: 2 });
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
  }
  fetchEngine();
  return { draw, running: () => !!run };
}
