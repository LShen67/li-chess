// Sync between the family's devices, through a private GitHub repository (there is no server of our own). Each device
// holds a key that can reach only that repository. A round is: see what changed there, merge it with what is here, and
// send back anything it was missing. Merging only ever adds (the best stars, the deepest review), so two devices can be
// used at once, or offline, and nobody's progress is overwritten.
import { strength, KEEP, reviewDay } from './pace.js';
import { mergeRun } from './limit.js';
import { mergeHistory } from './history.js';
import { mergeStreak } from './streak.js';
import { mergeVideos } from './videos.js';
const API = 'https://api.github.com/repos/LShen67/li-chess-data/contents/';
// Raise this when what is saved gains something new. A device that finds a higher number in the shared files is running an
// older page: it reloads itself before saving anything, so it can't leave out what it doesn't know about.
export const APP = 16;   // 2: reviews in a file for each month; 3: golden caves; 4: at least fifty games; 5: better targets, and what was given away; 6: and the reply to it; 7: tournament games; 8: when mistakes happen, in each game's record; 9: one game a day; 10: its medals only from the day they were first seen; 11: medals for being brave, kept with the days; 12: today's game before the hunt;  13: lessons to watch; 14: up to 400 reviews a player, where an older page would cut them back to 100; 15: and those of the newest games, where an older page would keep the latest reviewed; 16: two puzzles to a monster, where an older page would show the second one as a monster of its own
export const KEY_PAGE = 'https://github.com/settings/personal-access-tokens/new?' + new URLSearchParams({ name: 'Li Chess sync', description: 'Lets Li Chess share progress between our devices', target_name: 'LShen67', expires_in: '366', contents: 'write' });

/* ----- merging: the same answer whichever device does it ----- */
const stable = (o) => (Array.isArray(o) ? '[' + o.map(stable).join(',') + ']' : o && typeof o === 'object' ? '{' + Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + stable(o[k])).join(',') + '}' : JSON.stringify(o ?? null));
function print(o) {   // a short fingerprint of some data
  const s = stable(o); let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36) + s.length.toString(36);
}
const later = (a, b) => (!a ? b : !b ? a : (a.at || 0) !== (b.at || 0) ? ((a.at || 0) > (b.at || 0) ? a : b) : stable(a) >= stable(b) ? a : b);
const union = (a, b, pick) => { const out = { ...(a || {}) }; for (const k of Object.keys(b || {})) out[k] = k in out ? pick(out[k], b[k]) : b[k]; return out; };
const first = (a, b) => (stable(a) >= stable(b) ? a : b);
// A monster caught on two devices: the best stars, the first catch, and whichever device met it last says when it is due back
function oneMonster(x, y) {
  const split = ({ stars, at, seen, lvl, due, ...core }) => core, turn = (m) => [m.seen || 0, m.lvl || 0, m.due || 0];
  const p = turn(x), q = turn(y), i = [0, 1, 2].find((k) => p[k] !== q[k]), t = i == null || p[i] > q[i] ? p : q;
  const core = !x.part !== !y.part ? split(x.part ? y : x) : first(split(x), split(y));   // a monster here, only the second puzzle of one there: it stays a monster
  return { ...core, stars: Math.max(x.stars || 0, y.stars || 0), at: Math.min(x.at || 8e15, y.at || 8e15), ...(t[0] ? { seen: t[0], lvl: t[1], due: t[2] } : {}) };
}
const replies = (a) => (a.mistakes || []).filter((m) => m.r).length;
const KNOWN = ['user', 'solved', 'analysis', 'monsters', 'trophies', 'guard', 'run', 'focus', 'gold', 'streak', 'videos'];
const rest = (o) => Object.fromEntries(Object.entries(o || {}).filter(([k]) => !KNOWN.includes(k)));   // from a newer version: kept, though not understood
export const unknown = rest;
export const mergeProgress = (a, b) => ({
  ...union(rest(a), rest(b), first),
  user: later(a.user, b.user) || null,
  solved: union(a.solved, b.solved, (x, y) => Math.min(x, y)),
  analysis: union(a.analysis, b.analysis, (x, y) => ((x.by || 0) !== (y.by || 0) ? ((x.by || 0) > (y.by || 0) ? x : y) : (x.v || 0) !== (y.v || 0) ? ((x.v || 0) > (y.v || 0) ? x : y) : replies(x) !== replies(y) ? (replies(x) > replies(y) ? x : y) : first(x, y))),   // from the stronger check, then the newer way of labelling, then the fuller one
  monsters: union(a.monsters, b.monsters, oneMonster),
  trophies: union(a.trophies, b.trophies, first),
  guard: later(a.guard, b.guard) || null,
  run: mergeRun(a.run, b.run),
  videos: mergeVideos(a.videos, b.videos),   // lessons to watch
  streak: mergeStreak(a.streak, b.streak),   // one game a day: the days played, when shields began, the medals already shown
  gold: union(a.gold, b.gold, (x, y) => ({ theme: x.theme <= y.theme ? x.theme : y.theme, n: Math.max(x.n || 1, y.n || 1), got: union(x.got, y.got, (p, q) => ({ at: Math.min(p.at, q.at), first: p.at === q.at ? p.first || q.first : p.at < q.at ? p.first : q.first })) })),   // by week: which golden monsters were caught, and whether first time
  focus: !a.focus || !b.focus ? a.focus || b.focus || null : (a.focus.v || 0) !== (b.focus.v || 0) ? ((a.focus.v || 0) > (b.focus.v || 0) ? a.focus : b.focus) : a.focus.week !== b.focus.week ? (a.focus.week > b.focus.week ? a.focus : b.focus) : a.focus.at !== b.focus.at ? (a.focus.at < b.focus.at ? a.focus : b.focus) : first(a.focus, b.focus),   // this week's; the first device to choose decides
});
// The list fetched last wins, but tournament games belong to no account and would not be fetched again: those are all kept
export function mergeGames(a, b) {
  const own = (g) => g.src === 'Tournament', kept = {};
  for (const x of [a, b]) for (const g of (x && x.games) || []) if (own(g)) kept[g.id] = kept[g.id] ? first(kept[g.id], g) : g;
  if (!a || !b) return a || b || null;
  const bare = (x) => ({ ...x, games: x.games.filter((g) => !own(g)) }), p = bare(a), q = bare(b), top = later(p, q), low = top === p ? q : p;
  // An account's games newer than any of it in the list on top: the device that saved last couldn't fetch them itself
  const acc = (g) => g.src + ':' + String(g.me || '').toLowerCase(), newest = {}, ids = new Set(top.games.map((g) => g.id));
  for (const g of top.games) newest[acc(g)] = Math.max(newest[acc(g)] || 0, g.date);
  for (const g of low.games) if (!ids.has(g.id) && g.date > (newest[acc(g)] || Infinity)) kept[g.id] = g;
  if (!Object.keys(kept).length) return top;
  return { ...top, games: [...top.games, ...Object.values(kept)].sort((x, y) => y.date - x.date || (x.id < y.id ? -1 : 1)) };
}
// When two players turn out to be one person, their accounts and loaded games are put together, not just the latest kept
const names = (x, y) => { const seen = new Set(); return [x, y].join(',').split(/[\s,;]+/).filter((n) => n && !seen.has(n.toLowerCase()) && seen.add(n.toLowerCase())).join(', '); };
const count = (t) => names(t, '').split(', ').filter(Boolean).length;
function together(a, b, extra) {
  const top = later(a, b), low = top === a ? b : a;
  if (!a || !b) return top || null;
  const cc = names(top.cc, low.cc), li = names(top.li, low.li), more = extra(top, low);
  return count(cc) === count(top.cc || '') && count(li) === count(top.li || '') && !more ? top : { ...top, ...more, cc, li, at: (top.at || 0) + 1 };
}
export const gatherProgress = (a, b) => ({ ...mergeProgress(a, b), user: together(a.user, b.user, () => null) });
export const gatherGames = (a, b) => together(a, b, (top, low) => {
  const have = new Set(top.games.map((g) => g.id)), add = low.games.filter((g) => !have.has(g.id));
  return add.length ? { games: [...top.games, ...add].sort((x, y) => y.date - x.date) } : null;
});
export function mergeReviews(a, b) {
  const rank = (r) => [strength(r), (r.sum ? 1 : 0) + (!r.tot ? 0 : r.tot.w && r.tot.w.gems ? 3 + (r.tot.v || 0) : r.tot.w && r.tot.w.great != null ? 2 : 1), r.at || 0];
  const items = union(a && a.items, b && b.items, (x, y) => { const p = rank(x), q = rank(y); for (let i = 0; i < p.length; i++) if (p[i] !== q[i]) return p[i] > q[i] ? x : y; return first(x, y); });
  const day = Object.fromEntries(Object.keys(items).map((x) => [x, reviewDay(items[x])])), late = (x, y) => (items[y].at || 0) - (items[x].at || 0) || (x < y ? -1 : 1);
  const order = Object.keys(items).sort((x, y) => (day[x] < day[y] ? 1 : day[x] > day[y] ? -1 : late(x, y))).slice(0, KEEP).sort(late);   // the newest games stay
  return { order, items: Object.fromEntries(order.map((id) => [id, items[id]])) };
}
// People. Each device names its own first player "Player 1", so the same person can turn up twice. Two players are the same
// person if they have the same name, or if one still has the default name and they share a chess account. "same" remembers
// which ids turned out to be one person (id -> the id that is kept, always the smallest), so nothing is left behind.
const unnamed = (p) => /^player 1$/i.test(p.name.trim()), plain = (p) => p.name.trim().toLowerCase();
const onePerson = (p, q) => (unnamed(p) || unnamed(q) ? p.acc.some((x) => q.acc.includes(x)) : plain(p) === plain(q));
// Reviews are by far the biggest thing saved, and the storage keeps every old version, so they are split by the month the game
// was played in: a save then sends only the month that changed.
export const monthOf = (it) => { const m = /^\d{4}-\d\d/.exec((it.meta && it.meta.date) || ''); return m ? m[0] : 'other'; };
export function ofMonth(all, month) { const order = all.order.filter((id) => monthOf(all.items[id]) === month); return { order, items: Object.fromEntries(order.map((id) => [id, all.items[id]])) }; }
// What tells two lots of reviews apart, without reading every move of them: a review never changes without one of these changing
const gist = (r) => print(r.order.slice().sort().map((id) => { const it = r.items[id]; return [id, it.at || 0, it.depth || 0, it.eng || '', it.sum == null ? 0 : 1, it.tot ? (it.tot.w && it.tot.w.gems ? 3 + (it.tot.v || 0) : 1) : 0]; }));
export function mergePeople(a, b) {
  const up = {}, find = (x) => { while (up[x]) x = up[x]; return x; };
  const link = (x, y) => { x = find(x); y = find(y); if (x !== y) up[x < y ? y : x] = x < y ? x : y; };
  for (const s of [a.same, b.same]) for (const [x, y] of Object.entries(s || {})) link(x, y);
  const gone = [...new Set([...(a.gone || []), ...(b.gone || [])])].sort();
  const better = (p, q) => (unnamed(p) !== unnamed(q) ? (unnamed(p) ? q : p) : p.nameAt !== q.nameAt ? (p.nameAt > q.nameAt ? p : q) : p.name >= q.name ? p : q);
  const join = (p, q) => ({ sid: find(p.sid), name: better(p, q).name, nameAt: better(p, q).nameAt, acc: [...new Set([...p.acc, ...q.acc])].sort() });
  let list = [];
  const add = (p) => { const i = list.findIndex((q) => find(q.sid) === find(p.sid)); if (i < 0) list.push({ ...p, sid: find(p.sid) }); else list[i] = join(list[i], p); };
  for (const p of [...(a.list || []), ...(b.list || [])]) {
    if (gone.includes(find(p.sid)) || (gone.includes(p.sid) && !up[p.sid])) continue;
    add({ sid: p.sid, name: p.name, nameAt: p.nameAt || 0, acc: [...(p.acc || [])].sort() });
  }
  for (let again = true; again;) {
    again = false;
    list.sort((x, y) => (x.sid < y.sid ? -1 : 1));
    for (let i = 0; i < list.length && !again; i++) for (let k = i + 1; k < list.length && !again; k++) if (onePerson(list[i], list[k])) {
      link(list[i].sid, list[k].sid);
      const all = list; list = []; all.forEach(add); again = true;
    }
  }
  return { app: Math.max(APP, a.app || 0, b.app || 0), gone, list, same: Object.fromEntries(Object.keys(up).sort().map((x) => [x, find(x)])) };
}

/* ----- talking to GitHub ----- */
class Trouble extends Error { constructor(text, kind) { super(text); this.kind = kind; } }
async function zip(text) { return new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()); }
async function unzip(buffer) { return new Response(new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'))).text(); }
const bytesOf = (text) => Uint8Array.from(atob(text.trim()), (c) => c.charCodeAt(0));
function b64(bytes) { let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768)); return btoa(s); }

export function initSync(api) {
  const KEY = 'chesscoach.sync';
  let st = {};
  try { st = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { st = {}; }
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* private mode */ } };
  let going = null, timer = null, status = st.key ? 'idle' : 'off', words = '', lastTry = 0;
  const set = (s, w) => { status = s; words = w || ''; api.show(); };

  async function call(path, options = {}) {
    let r;
    try { r = await fetch(API + path, { cache: 'no-store', signal: AbortSignal.timeout(9e4), ...options, headers: { Authorization: 'Bearer ' + st.key, Accept: 'application/vnd.github+json', ...(options.headers || {}) } }); } catch (e) { throw new Trouble('No connection just now. It will sync by itself later.', 'offline'); }
    if (r.status === 401) throw new Trouble('The key has expired or was removed. Make a new one to carry on.', 'key');
    if (r.status === 409 || (r.status === 422 && options.method)) throw new Trouble('Another device was saving too', 'again');
    if (r.status === 429 || (r.status === 403 && (r.headers.get('x-ratelimit-remaining') === '0' || r.headers.get('retry-after')))) throw new Trouble('GitHub asked us to slow down. It will sync by itself later.', 'offline');
    if (r.status === 403 || r.status === 404) throw new Trouble(options.method ? 'The key can read the saved progress but not change it. Make one with Contents set to "Read and write".' : 'The key can\'t reach li-chess-data. When making it, choose "Only select repositories" and pick li-chess-data.', 'key');
    if (!r.ok) throw new Trouble('GitHub answered ' + r.status + '. It will try again later.', 'offline');
    return r;
  }
  const fetched = async (name) => JSON.parse(await unzip(bytesOf(await (await call(name, { headers: { Accept: 'application/vnd.github.raw+json' } })).text())));
  async function file(shas, name, read, merge, write, empty, print2 = print, lost = empty) {
    const seen = (st.files || (st.files = {}))[name] || {}, here = await read(), mark = print2(here), there = shas[name];
    let all = here, send;
    if (there && (there !== seen.sha || (mark !== seen.mark && lost(here)))) {   // nothing here, but something there: the browser has cleared it away, so it is fetched again, never sent as empty
      const remote = await fetched(name);
      all = merge(here, remote);
      if (print2(all) !== mark) await write(all);
      send = print2(all) !== print2(remote);
    } else send = there ? mark !== seen.mark : !empty(here);
    let sha = there;
    if (send) {
      const r = await call(name, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: 'Sync', content: btoa(b64(await zip(stable(all)))), ...(there ? { sha: there } : {}) }) });
      sha = (await r.json()).content.sha;
    }
    if (sha) { st.files[name] = { sha, mark: print2(all) }; keep(); }
  }
  async function round() {
    const shas = {};
    for (const f of await (await call('?t=' + Date.now())).json()) shas[f.name] = f.sha;
    const joining = !!shas['people.txt'] && !st.joined;
    if (shas['people.txt'] && shas['people.txt'] !== ((st.files || {})['people.txt'] || {}).sha) {
      const theirs = await fetched('people.txt');
      if ((theirs.app || 0) > APP) { api.update(theirs.app); throw new Trouble('A newer Li Chess is out. Close it and open it again to carry on syncing.', 'old'); }
    }
    let who = null;
    await file(shas, 'people.txt', async () => {
      const raw = await api.people(joining);
      who = mergePeople(raw, raw);
      if (stable(who) !== stable(raw)) await api.setPeople(who);   // two players on this device are the same person
      return who;
    }, (a, b) => (who = mergePeople(a, b)), api.setPeople, () => false);
    st.joined = true; keep();
    if (api.moved()) return 'moved';   // the player on screen was replaced or removed: the page reopens
    const kinds = [['progress', mergeProgress, gatherProgress, api.progress, api.setProgress, (x) => !x.user && !Object.keys(x.monsters).length && !Object.keys(x.analysis).length], ['games', mergeGames, gatherGames, api.games, api.setGames, (x) => !x], ['reviews', mergeReviews, mergeReviews, api.reviews, api.setReviews, (x) => !x.order.length], ['history', mergeHistory, mergeHistory, api.history, api.setHistory, (x) => !Object.keys(x).length]];
    for (const { id, sid } of api.everyone()) for (const [kind, merge, gather, read, write, empty] of kinds) {
      // What was saved under this person's other ids comes along too, and reviews from before they were split by month. Once
      // it is all safely under its proper name, it is tidied away.
      const others = Object.keys(who.same).filter((old) => who.same[old] === sid), split = kind === 'reviews';
      const olds = Object.keys(shas).filter((name) => others.some((old) => (split ? name.startsWith(old + '.reviews.') : name === old + '.' + kind + '.txt')) || (split && name === sid + '.reviews.txt'));
      for (const name of olds) await write(id, await fetched(name), gather);
      if (split) {
        const mine = await read(id), prefix = sid + '.reviews.', there = Object.keys(shas).filter((n) => n.startsWith(prefix) && n !== prefix + 'txt').map((n) => n.slice(prefix.length, -4));
        for (const month of [...new Set([...mine.order.map((k) => monthOf(mine.items[k])), ...there])].sort().reverse()) {
          await file(shas, prefix + month + '.txt', async () => ofMonth(await read(id), month), merge, (x) => write(id, x, merge), empty, gist, () => !mine.order.length);
        }
      } else await file(shas, sid + '.' + kind + '.txt', () => read(id), merge, (x) => write(id, x, merge), empty);
      for (const name of olds) try { await call(name, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: 'Sync', sha: shas[name] }) }); delete st.files[name]; } catch (e) { /* another device did it, or next time */ }
    }
    return 'done';
  }
  async function now() {
    if (!st.key) return false;
    if (going) return going;
    clearTimeout(timer); timer = null;
    lastTry = Date.now();
    going = (async () => {
      set('busy');
      try {
        let end;
        for (let go = 0; ; go++) { try { end = await round(); break; } catch (e) { if (e.kind !== 'again' || go > 3) throw e; await new Promise((ok) => setTimeout(ok, 400 + Math.random() * 900)); } }
        st.last = Date.now(); keep();
        set('idle');
        if (end === 'moved') location.reload();
        return true;
      } catch (e) {
        if (!e.kind) console.error(e);
        set(e.kind === 'offline' || e.kind === 'again' || e.kind === 'old' ? 'waiting' : 'trouble', e.kind === 'again' ? 'Another device is saving. It will try again shortly.' : e.kind ? e.message : 'Something went wrong while syncing. It will try again later.');
        if (e.kind !== 'key') soon(60000);
        return false;
      } finally { going = null; }
    })();
    return going;
  }
  function soon(wait = 6000) {   // something changed here: send it in a moment, with whatever else changes meanwhile
    if (!st.key || timer) return;
    timer = setTimeout(() => { timer = null; now(); }, Math.max(wait, 20000 - (Date.now() - lastTry)));
  }
  if (typeof window !== 'undefined') {
    document.addEventListener('visibilitychange', () => { if (!st.key) return; if (document.hidden) { if (timer) now(); } else if (Date.now() - lastTry > 20000) now(); });
    window.addEventListener('online', () => { if (st.key) now(); });
    setInterval(() => { if (st.key && !document.hidden && status !== 'trouble' && Date.now() - lastTry > 150000) now(); }, 30000);
  }
  return {
    api, now, soon, on: () => !!st.key, status: () => ({ status, words, last: st.last }), key: () => st.key,
    supported: () => typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined',
    async connect(key) { st = { key: key.trim() }; keep(); const ok = await now(); if (!ok && status === 'trouble') { const w = words; st = {}; keep(); set('off', w); } return ok; },
    leave() { st = {}; keep(); clearTimeout(timer); timer = null; set('off'); },
  };
}
