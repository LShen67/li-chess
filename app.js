// Li Chess: patterns across a player's Chess.com / Lichess games, mistakes found by Stockfish on this device,
// and puzzles made from those mistakes. Everything stays in this browser (IndexedDB + localStorage).
import { Chess } from './vendor/chess.js';
import { initReview, accBand, BANDS, SMART } from './review.js';
import { initScan } from './scan.js';
import { initHunt, worth } from './hunt.js';
import { trendCard, pickFocus, weekOf } from './trends.js';
import { coachPage, catchCard } from './coach.js';
import { dangerOf, dangerId, plyOf, trickOf } from './danger.js';
import { recordOf, stronger, mergeHistory } from './history.js';
import { versusCard } from './versus.js';
import { momentsOf, momentsCard } from './moments.js';
import { videoOf, titleOf, listOf, videoCard, videoPage } from './videos.js';
import { dayKey, daysOf, walk, streakStrip, streakPage, wakeNote, eventsOf, together, RULES } from './streak.js';
import { makeGuard, matches, limitOf, closed, soFar, caughtOne, opened, bonus, gameFirst, asleep } from './limit.js';
import { TARGETS, VERSION, aim, targetOf } from './targets.js';
import { led, takesBack } from './tactics.js';
import { strength, KEEP, reviewDay } from './pace.js';
import { initLab, isLaptop } from './lab.js';
import { initSync, gatherProgress, gatherGames, mergeReviews, mergePeople, KEY_PAGE, APP, unknown } from './sync.js';
import qrcode from './vendor/qrcode.js';
import { crewSize, cores, share } from './crew.js';
import { playerGames, NeedsSignIn, signIn, signOut, finishSignIn, signedIn, signedInAs } from './lichess.js';

const $ = (id) => document.getElementById(id);

// With a slow connection a saved old page can meet newer code and fail to start. If starting fails, save the current page and open it again (once a minute at most).
let started = false;
async function freshPage() {
  try {
    if (Date.now() - (+sessionStorage.getItem('chesscoach.fresh') || 0) < 60000) return;
    sessionStorage.setItem('chesscoach.fresh', Date.now());
    const key = location.origin + location.pathname.replace(/index\.html$/, ''), res = await fetch(key, { cache: 'no-store' });
    if (!res.ok) return;
    if ('caches' in window) await (await caches.open('li-chess-v1')).put(key, res);   // the cache and key sw.js uses
    location.reload();
  } catch (e) { /* offline: leave the page as it is */ }
}
window.addEventListener('error', () => { if (!started) freshPage(); });
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pct = (x) => Math.round(x * 100) + '%';
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const day = (ms) => { const d = new Date(ms); return d.getDate() + ' ' + MON[d.getMonth()] + ' ' + d.getFullYear(); };
// Players: each has their own accounts, games, mistakes, puzzles and saved reviews on this device. What isn't personal
// (engine, speed, the Lichess sign-in) is shared. The first player's things keep the names they had before there were others.
const PERSONAL = new Set(['user', 'analysis', 'solved', 'games', 'reviews', 'monsters', 'trophies', 'focus', 'gold', 'guard', 'run', 'streak', 'videos', 'woke', 'extra', 'checked', 'topped', 'halfway', 'history', 'old', 'moments', 'tab', 'sound']);
const people = (() => { try { const p = JSON.parse(localStorage.getItem('chesscoach.players')); if (p && p.list && p.list.length) return p; } catch (e) { /* first time */ } return { now: '', list: [{ id: '', name: 'Player 1' }] }; })();
if (!people.list.some((p) => p.id === people.now)) people.now = people.list[0].id;
const WHO = people.now;   // fixed until the page reopens, so nothing still being saved can land with another player
const SHARED = new Set(['user', 'analysis', 'solved', 'games', 'reviews', 'monsters', 'trophies', 'focus', 'gold', 'guard', 'run', 'streak', 'videos', 'history']);   // what sync shares: not the tab, the sound or the engine
let sync = null, quiet = false;   // quiet: this change came from sync itself
const changed = (k) => { if (sync && !quiet && SHARED.has(k)) sync.soon(); };
const keyFor = (k, id = WHO) => (PERSONAL.has(k) && id ? k + '@' + id : k);
const store = {
  get(k, d, id = WHO) { k = keyFor(k, id); try { const v = localStorage.getItem('chesscoach.' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v, id = WHO) { changed(k); k = keyFor(k, id); const put = () => localStorage.setItem('chesscoach.' + k, JSON.stringify(v));
    try { put(); } catch (e) {   // full, or private mode. The list of mistakes is by far the biggest thing here and can be made again from the reviews, so it gives way
      const big = 'chesscoach.' + keyFor('analysis', id);
      try { if (!/^analysis/.test(k)) { const old = localStorage.getItem(big); localStorage.removeItem(big); try { put(); } catch (x) { if (old) localStorage.setItem(big, old); throw x; } } } catch (x) { if (!store.full) { store.full = true; setTimeout(() => drawBar(), 0); } }
    } },
};
// Games can be thousands of records, so they go in IndexedDB (falls back to memory)
const idb = (() => {
  let dbp = null;
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open('chesscoach', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
  const run = async (mode, fn) => {
    const db = await open();
    return new Promise((res, rej) => {
      const t = db.transaction('kv', mode), req = fn(t.objectStore('kv'));
      t.oncomplete = () => res(req && req.result);
      t.onerror = () => rej(t.error);
    });
  };
  return { get: (k, id = WHO) => run('readonly', (s) => s.get(keyFor(k, id))).catch(() => null), set: (k, v, id = WHO) => { changed(k); return run('readwrite', (s) => s.put(v, keyFor(k, id))).catch(() => null); },
    // Read, change and write in one go, so that two of them (a review being saved, others arriving by sync) can't undo each other
    update: (k, fn, id = WHO) => { changed(k); return open().then((db) => new Promise((res, rej) => { const t = db.transaction('kv', 'readwrite'), s = t.objectStore('kv'), q = s.get(keyFor(k, id)); q.onsuccess = () => { try { s.put(fn(q.result || null), keyFor(k, id)); } catch (e) { t.abort(); rej(e); } }; t.oncomplete = () => res(true); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); })).catch(() => null); },
    drop: (keys) => run('readwrite', (s) => { for (const k of keys) s.delete(k); }).catch(() => null) };
})();

/* ---------------- Loading games ---------------- */

// Opening family: "Sicilian Defense: Najdorf Variation" -> "Sicilian Defense"; Chess.com gives names in URLs
function openingFamily(name) {
  if (!name) return 'Unknown';
  if (name.includes(':')) return name.split(':')[0].trim();
  const w = name.split(/\s+/);
  const i = w.findIndex((x, j) => j < 5 && /^(Opening|Defense|Defence|Attack|Gambit|Game|System)$/.test(x));
  return (i >= 0 ? w.slice(0, i + 1) : w.slice(0, Math.min(3, w.length))).join(' ');
}
function openingFromUrl(url) {
  const slug = decodeURIComponent((url || '').split('/openings/')[1] || '');
  return slug.replace(/-\d+\.{1,3}.*$/, '').replace(/-/g, ' ').trim() || 'Unknown';
}
// SAN moves and clock times ([%clk h:mm:ss]) from a PGN
function parsePgnMoves(pgn) {
  const body = pgn.replace(/^\[.*\]\s*$/gm, ' ');
  const moves = [], clocks = [];
  for (const t of body.match(/\{[^}]*\}|[^\s{}]+/g) || []) {
    if (t[0] === '{') {
      const m = t.match(/%clk\s+(\d+):(\d+):(\d+(?:\.\d+)?)/);
      if (m && moves.length) clocks[moves.length - 1] = +m[1] * 3600 + +m[2] * 60 + +m[3];
    } else if (!/^\d+\.+$/.test(t) && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t) && !/^\$\d+$/.test(t)) {
      moves.push(t.replace(/^\d+\.+/, ''));
    }
  }
  return { moves, clocks: clocks.length ? clocks : null };
}
const CC_LOSS = { checkmated: 'mate', resigned: 'resign', timeout: 'time', abandoned: 'abandon' };
const CC_DRAW = { agreed: 'agreed', repetition: 'repetition', stalemate: 'stalemate', insufficient: 'material', '50move': '50 moves', timevsinsufficient: 'time vs material' };
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function normChessCom(g, user) {
  const u = user.toLowerCase();
  const color = g.white.username.toLowerCase() === u ? 'white' : g.black.username.toLowerCase() === u ? 'black' : null;
  if (!color || g.rules !== 'chess' || (g.initial_setup && g.initial_setup !== START)) return null;
  const me = g[color], op = g[color === 'white' ? 'black' : 'white'];
  let result, how;
  if (me.result === 'win') { result = 'win'; how = CC_LOSS[op.result] || 'other'; }
  else if (CC_DRAW[me.result]) { result = 'draw'; how = CC_DRAW[me.result]; }
  else { result = 'loss'; how = CC_LOSS[me.result] || 'other'; }
  const { moves, clocks } = parsePgnMoves(g.pgn || '');
  const tc = String(g.time_control || '').split('+');
  const full = openingFromUrl(g.eco || ((g.pgn || '').match(/\[ECOUrl "([^"]+)"\]/) || [])[1]);
  return {
    src: 'Chess.com', id: 'c' + (g.uuid || g.url), url: g.url, date: g.end_time * 1000, color,
    myRating: me.rating, oppRating: op.rating, opp: op.username, result, how,
    speed: g.time_class, opening: openingFamily(full), openingFull: full,
    moves, clocks, base: g.time_class === 'daily' ? null : (+tc[0] || null), inc: +tc[1] || 0, evals: null, best: null,
  };
}
const LI_HOW = { mate: 'mate', resign: 'resign', outoftime: 'time', timeout: 'abandon', stalemate: 'stalemate', draw: 'agreed', insufficientMaterialClaim: 'material' };
function normLichess(g, user) {
  if (g.variant !== 'standard' || ['created', 'started', 'aborted', 'noStart', 'unknownFinish'].includes(g.status)) return null;
  const u = user.toLowerCase();
  const id = (c) => ((g.players[c] || {}).user || {}).id;
  const color = id('white') === u ? 'white' : id('black') === u ? 'black' : null;
  if (!color) return null;
  const oc = color === 'white' ? 'black' : 'white';
  const name = (g.opening || {}).name || 'Unknown';
  const an = g.analysis || null;
  return {
    src: 'Lichess', id: 'l' + g.id, url: 'https://lichess.org/' + g.id + (color === 'black' ? '/black' : ''), date: g.lastMoveAt || g.createdAt, color,
    myRating: g.players[color].rating, oppRating: g.players[oc].rating, opp: ((g.players[oc] || {}).user || {}).name || 'Anonymous',
    result: !g.winner ? 'draw' : g.winner === color ? 'win' : 'loss', how: LI_HOW[g.status] || 'other',
    speed: { ultraBullet: 'bullet', correspondence: 'daily' }[g.speed] || g.speed, opening: openingFamily(name), openingFull: name,
    moves: (g.moves || '').split(' ').filter(Boolean), clocks: g.clocks ? g.clocks.map((c) => c / 100) : null,
    base: g.clock ? g.clock.initial : null, inc: g.clock ? g.clock.increment : null,
    // Lichess's own analysis, when the game was analysed there: the eval after each move (White's view), and the best move at mistakes
    evals: an ? an.map((a) => (a.mate != null ? { mate: a.mate } : a.eval != null ? { cp: a.eval } : null)) : null,
    best: an ? an.map((a) => a.best || null) : null,
  };
}

// Only rapid and classical games are used: blitz, bullet and correspondence are left out before counting, so "last 10" is
// ten games that were thought about. (Chess.com has no classical: its longer games are filed under rapid.)
const SPEEDS = ['rapid', 'classical'];
// Games over within 10 moves are left out too, whoever ended them and however: there is nothing to learn from them
const SHORT = 20;   // half-moves: ten each
const counts = (g) => SPEEDS.includes(g.speed) && g.moves.length > SHORT;
// "Last 50" is a number of games; "m3" is the last three months, or the latest fifty games if that is more
const LATEST = 50;
// Games played over the board, at a tournament, come from no account: once added they stay in the list whatever the sites send
const TOURNAMENT = 'Tournament', played = (g) => g.src === TOURNAMENT;
function wanted(choice) {
  const m = /^m(\d+)$/.exec(choice);
  if (!m) return { max: +choice || 300, since: 0, words: '' };
  const d = new Date(), date = d.getDate();
  d.setHours(0, 0, 0, 0);
  d.setMonth(d.getMonth() - m[1]);
  if (d.getDate() !== date) d.setDate(0);   // 31 May less three months is the end of February, not early March
  return { max: Infinity, since: d.getTime(), words: ' in the last ' + m[1] + ' months' };
}
let flight = null;   // cancels the games on their way, when Stop is pressed
async function loadChessCom(user, { max, since, skip }, progress) {   // skip: told of a month that can't be had, when the rest is still worth having
  const base = 'https://api.chess.com/pub/player/' + encodeURIComponent(user.toLowerCase());
  const r = await fetch(base + '/games/archives', { signal: flight && flight.signal });
  if (r.status === 404) throw new Error('Chess.com has no player called "' + user + '"');
  if (!r.ok) throw new Error('Chess.com answered ' + r.status + '; try again later');
  const months = (await r.json()).archives || [];
  const out = [];
  for (let i = months.length - 1; i >= 0 && out.length < max; i--) {   // newest month first, one request at a time
    const [y, mo] = months[i].split('/').slice(-2).map(Number);
    if (Date.UTC(y, mo, 2) < since) break;   // that month ended before the time asked for (a day's grace for time zones)
    progress('Chess.com: ' + months[i].slice(-7).replace('/', '-') + ' (' + out.length + ' games so far)');
    const m = await fetch(months[i], { signal: flight && flight.signal });
    if (m.status === 404) continue;
    if (!m.ok && skip) { skip('Chess.com didn\'t give the games of ' + months[i].slice(-7).replace('/', '-')); continue; }
    if (!m.ok) throw new Error('Chess.com answered ' + m.status + '; try again later');   // never skip a month: later checks start from the newest game, so its games would stay missing
    const games = ((await m.json()).games || []).sort((a, b) => b.end_time - a.end_time);
    for (const g of games) {
      if (!SPEEDS.includes(g.time_class) || g.end_time * 1000 < since) continue;
      const n = normChessCom(g, user);
      if (n && counts(n)) out.push(n);
      if (out.length >= max) break;
    }
  }
  return out;
}

async function loadLichess(user, want, progress) {
  const r = await playerGames(user, want.since ? want : { max: want.max + Math.ceil(want.max / 4) + 5 }, SPEEDS, flight && flight.signal);   // a few spare, to make up for the short ones
  const out = [], reader = r.body.getReader(), dec = new TextDecoder();
  let buf = '';
  const take = (line) => { if (line.trim()) { const n = normLichess(JSON.parse(line), user); if (n && counts(n) && out.length < want.max) out.push(n); } };
  for (;;) {   // the games stream in as one JSON object per line
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) { take(buf.slice(0, i)); buf = buf.slice(i + 1); }
    progress('Lichess: ' + out.length + ' games');
  }
  take(buf);
  return out;
}

/* ---------------- The report ---------------- */

function tally(list) {
  const s = { n: list.length, w: 0, d: 0, l: 0 };
  for (const g of list) s[g.result[0]]++;
  s.score = s.n ? (s.w + s.d / 2) / s.n : 0;
  return s;
}
function groupBy(list, key) {
  const m = new Map();
  for (const g of list) { const k = key(g); if (k == null) continue; if (!m.has(k)) m.set(k, []); m.get(k).push(g); }
  return m;
}
const SPEED = { bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rapid', classical: 'Classical', daily: 'Daily' };
const lowTime = (g) => {   // ran short of time: under 10% of the starting clock (and under a minute) at some point
  if (!g.clocks || !g.base) return null;
  const mine = g.clocks.filter((_, i) => (i % 2 === 0) === (g.color === 'white'));
  return mine.length > 5 && Math.min(...mine) < Math.min(60, g.base * 0.1);
};

function wdlRow(label, s, extra) {
  return '<tr><td>' + label + (extra || '') + '</td><td class="num">' + s.n + '</td><td class="num">' + s.w + ' / ' + s.d + ' / ' + s.l +
    '</td><td class="num"><b>' + pct(s.score) + '</b><div class="bar"><i style="width:' + Math.round(s.score * 100) + '%"></i></div></td></tr>';
}
const wdlHead = (first) => '<tr><th>' + first + '</th><th class="num">Games</th><th class="num">Won / drawn / lost</th><th class="num">Score</th></tr>';

// One chart per site, for a player with one account there. With several, each holds only part of the story (and a rating of
// its own), so there is no rating chart for that site: "Getting better?" covers all the games together.
function ratingCharts(games) {
  const several = { 'Chess.com': accounts($('cc').value).length > 1, Lichess: accounts($('li').value).length > 1 };
  return [...groupBy(games.filter((g) => !several[g.src] && !played(g)), (g) => g.src)].sort((a, b) => b[1].length - a[1].length).map(([src, list]) => ratingChart(list, src)).join('');
}
function ratingChart(games, site) {
  const bySpeed = groupBy(games, (g) => g.speed);
  let main = null;
  for (const [k, v] of bySpeed) if (!main || v.length > bySpeed.get(main).length) main = k;
  const pts = (bySpeed.get(main) || []).filter((g) => g.myRating).sort((a, b) => a.date - b.date);
  if (pts.length < 3) return '';
  const W = Math.max(260, Math.min(600, window.innerWidth - 64)), H = 130, P = 22;   // as wide as it is shown on a phone, or its words are squashed
  const rs = pts.map((g) => g.myRating), lo = Math.min(...rs), hi = Math.max(...rs), t0 = pts[0].date, t1 = pts[pts.length - 1].date || t0 + 1;
  const x = (t) => P + (W - 2 * P) * (t - t0) / Math.max(1, t1 - t0), y = (r) => H - P - (H - 2 * P) * (r - lo) / Math.max(1, hi - lo);
  const d = pts.map((g, i) => (i ? 'L' : 'M') + x(g.date).toFixed(1) + ' ' + y(g.myRating).toFixed(1)).join(' ');
  return '<div class="card wide"><h3>' + SPEED[main] + ' rating on ' + esc(site) + ', last ' + pts.length + ' games</h3><svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="Rating over time">' +
    '<path class="ln" d="' + d + '"/><text x="2" y="' + (y(hi) + 4) + '">' + hi + '</text><text x="2" y="' + (y(lo) + 4) + '">' + lo + '</text>' +
    '<text x="' + P + '" y="' + (H - 4) + '">' + day(t0) + '</text><text x="' + (W - P) + '" y="' + (H - 4) + '" text-anchor="end">' + day(t1) + '</text></svg>' +
    '<p class="note">Now ' + rs[rs.length - 1] + ' (' + (rs[rs.length - 1] - rs[0] >= 0 ? '+' : '') + (rs[rs.length - 1] - rs[0]) + ' over these games).</p></div>';
}

function insights(games, parts) {
  const out = [];
  for (const color of ['white', 'black']) {
    const ops = [...groupBy(games.filter((g) => g.color === color), (g) => g.opening)].map(([k, v]) => [k, tally(v)]).filter(([, s]) => s.n >= 5);
    const worst = ops.slice().sort((a, b) => a[1].score - b[1].score)[0], best = ops.slice().sort((a, b) => b[1].score - a[1].score)[0];
    if (worst && worst[1].score <= 0.45) out.push('As ' + (color === 'white' ? 'White' : 'Black') + ' you score <b class="bad">' + pct(worst[1].score) + '</b> in the ' + esc(worst[0]) + ' (' + worst[1].n + ' games): your weakest opening.');
    if (best && best[1].score >= 0.6 && best !== worst) out.push('As ' + (color === 'white' ? 'White' : 'Black') + ' the ' + esc(best[0]) + ' works well: <b class="good">' + pct(best[1].score) + '</b> in ' + best[1].n + ' games.');
  }
  const w = parts.white, b = parts.black;
  if (w.n >= 10 && b.n >= 10 && Math.abs(w.score - b.score) >= 0.1) out.push('You score ' + pct(w.score) + ' as White but ' + pct(b.score) + ' as Black.');
  const vs = parts.vs;
  if (vs.lower && vs.lower.n >= 8 && vs.lower.score < 0.6) out.push('Against lower-rated players you score only ' + pct(vs.lower.score) + ': points slip away in games you should win.');
  if (vs.higher && vs.higher.n >= 8 && vs.higher.score >= 0.4) out.push('Against higher-rated players you score a strong ' + pct(vs.higher.score) + '.');
  const losses = games.filter((g) => g.result === 'loss');
  const onTime = losses.filter((g) => g.how === 'time').length;
  if (losses.length >= 10 && onTime / losses.length >= 0.15) out.push(pct(onTime / losses.length) + ' of your losses are on time: try to play the opening faster.');
  const lt = games.filter((g) => lowTime(g) === true), ok = games.filter((g) => lowTime(g) === false);
  if (lt.length >= 10 && ok.length >= 10 && tally(ok).score - tally(lt).score >= 0.15) out.push('When you get short of time you score ' + pct(tally(lt).score) + ', against ' + pct(tally(ok).score) + ' otherwise.');
  const quick = losses.filter((g) => g.moves.length <= 50 && g.how !== 'time' && g.how !== 'abandon');
  if (losses.length >= 10 && quick.length / losses.length >= 0.3) out.push(pct(quick.length / losses.length) + ' of your losses are over within 25 moves: see Practise for early mistakes.');
  return out;
}

function renderReport(games) {
  const el = $('tab-report');
  if (!games.length) { el.innerHTML = '<p class="empty">No games found for these usernames.</p>'; return; }
  const all = tally(games), white = tally(games.filter((g) => g.color === 'white')), black = tally(games.filter((g) => g.color === 'black'));
  const vs = {};
  for (const [k, v] of groupBy(games.filter((g) => g.myRating && g.oppRating), (g) => (g.oppRating - g.myRating > 100 ? 'higher' : g.oppRating - g.myRating < -100 ? 'lower' : 'similar'))) vs[k] = tally(v);
  const srcs = [...groupBy(games, (g) => g.src)].map(([k, v]) => v.length + (k === TOURNAMENT ? ' at tournaments' : ' on ' + k)).join(', ');
  let h = '<div class="card"><div class="stats">' +
    '<div class="stat"><b>' + all.n + '</b><span>games (' + esc(srcs) + ')</span></div>' +
    '<div class="stat"><b>' + pct(all.score) + '</b><span>score · ' + all.w + ' won, ' + all.d + ' drawn, ' + all.l + ' lost</span></div>' +
    '<div class="stat"><b>' + pct(white.score) + '</b><span>as White (' + white.n + ')</span></div>' +
    '<div class="stat"><b>' + pct(black.score) + '</b><span>as Black (' + black.n + ')</span></div></div></div>';
  const tips = insights(games, { white, black, vs });
  h += '<h2>What to work on</h2><div class="card">' + (tips.length ? '<ul class="insights"><li>' + tips.join('</li><li>') + '</li></ul>' : '<p class="empty">No clear weak spots in these games: try loading more games.</p>') + '</div>';
  h += '<h2>Openings</h2><div class="grid">';
  for (const color of ['white', 'black']) {
    const ops = [...groupBy(games.filter((g) => g.color === color), (g) => g.opening)].map(([k, v]) => [k, tally(v)]).sort((a, b) => b[1].n - a[1].n).slice(0, 10);
    const rated = ops.filter(([, s]) => s.n >= 5), best = rated.slice().sort((a, b) => b[1].score - a[1].score)[0], worst = rated.slice().sort((a, b) => a[1].score - b[1].score)[0];
    h += '<div class="card"><h3>As ' + (color === 'white' ? 'White' : 'Black') + '</h3><table>' + wdlHead('Opening') +
      ops.map(([k, s]) => wdlRow(esc(k), s, (best && k === best[0] && rated.length > 1 ? '<span class="tag">best</span>' : '') + (worst && k === worst[0] && rated.length > 1 ? '<span class="tag">weakest</span>' : ''))).join('') + '</table></div>';
  }
  h += '</div><h2>Results</h2><div class="grid">';
  h += '<div class="card"><h3>By opponent rating</h3><table>' + wdlHead('Opponent') + [['lower', 'Lower (100+ below)'], ['similar', 'Similar (within 100)'], ['higher', 'Higher (100+ above)']].filter(([k]) => vs[k]).map(([k, label]) => wdlRow(label, vs[k])).join('') + '</table></div>';
  const len = groupBy(games, (g) => (g.moves.length <= 50 ? 'Up to 25 moves' : g.moves.length <= 120 ? '26 to 60 moves' : 'Over 60 moves'));
  h += '<div class="card"><h3>By game length</h3><table>' + wdlHead('') + ['Up to 25 moves', '26 to 60 moves', 'Over 60 moves'].filter((k) => len.has(k)).map((k) => wdlRow(k, tally(len.get(k)))).join('') + '</table></div>';
  const how = (res) => [...groupBy(games.filter((g) => g.result === res), (g) => g.how)].sort((a, b) => b[1].length - a[1].length).map(([k, v]) => k + ' ' + v.length).join(', ') || 'none';
  const lt = games.filter((g) => lowTime(g) === true), withClock = games.filter((g) => lowTime(g) !== null);
  h += '<div class="card"><h3>How games end</h3><table><tr><td>Wins</td><td>' + how('win') + '</td></tr><tr><td>Losses</td><td>' + how('loss') + '</td></tr><tr><td>Draws</td><td>' + how('draw') + '</td></tr></table>' +
    (withClock.length ? '<p class="note">Short of time (under 10% of your clock) in ' + lt.length + ' of ' + withClock.length + ' timed games' + (lt.length ? '; you scored ' + pct(tally(lt).score) + ' in those' : '') + '.</p>' : '') + '</div>';
  h += ratingCharts(games) + '</div>';
  const open = !!el.querySelector('.more[open]');
  setTimeout(drawLong, 0);
  setTimeout(drawStreak, 0); setTimeout(drawVideos, 0);
  const lessons = $('vdUrl') && $('vdUrl').value ? $('videos') : null;   // a link being typed
  el.innerHTML = '<div id="streak"></div><div id="videos"></div><div id="focus"></div><h2>Recent games</h2><div class="card" id="recentGames"></div><div id="catch"></div><div id="trend"></div><div id="moments"></div><div id="versus"></div><details class="more"' + (open ? ' open' : '') + '><summary>More statistics</summary>' + h + '</details>';
  if (lessons) $('videos').replaceWith(lessons);
  reviewsChanged();
}
const short = (g) => String(g.oppRating || 'unrated');   // the opponent's rating says enough; the name isn't needed
function trendTip(hit) {   // a point on either chart: say its numbers, and mark it on both
  const card = hit.closest('.trend'), i = +hit.getAttribute('data-i');
  card.querySelector('.tr-tip').textContent = card.getAttribute('data-tips').split('|')[i];
  for (const svg of card.querySelectorAll('svg')) svg.querySelectorAll('.hit').forEach((x, k) => x.classList.toggle('on', k === i));
}
$('tab-report').addEventListener('mouseover', (e) => { const h = e.target.closest('.hit'); if (h) trendTip(h); });
// The latest games, with how well the player did; those numbers come from the saved reviews
const recent = { by: 'date', dir: -1, show: 15, from: 'all' };   // from: 'all', 'online' or 'played' (at a tournament)
async function drawRecent(known) {
  const all = known || (await idb.get('reviews')) || { order: [], items: {} }, el = $('recentGames');
  if (!el || !review) return;
  const when = (t) => { const d = new Date(t); return d.getDate() + ' ' + MON[d.getMonth()] + (Date.now() - t < 330 * 864e5 ? '' : ' ' + String(d.getFullYear()).slice(2)); };
  const tour = GAMES.filter(played).length;
  if (!tour) recent.from = 'all';
  const inList = (g) => recent.from === 'all' || played(g) === (recent.from === 'played');
  const find = review.finder(all), sideOf = (g) => (g.color === 'white' ? 'w' : 'b');
  const count = (n, kind) => (n ? '<span class="rv-k k-' + kind + '">' + n + '</span>' : '<span class="note">0</span>');
  const tint = (a, quick) => '<span class="ac ac-' + accBand(a) + '"' + (quick ? ' title="Quick check only"' : '') + '>' + (quick ? '<i role="img" aria-label="Quick check only: ">⚡</i>' : '') + a + '%</span>', quick = review.quickOnes(all).length, time = quick ? review.upgradeTime(quick) : '', mine = GAMES.filter(inList).map((g) => { const id = find(g), t = id && all.items[id].tot && all.items[id].tot[sideOf(g)]; return t ? t.acc : null; }).filter((x) => x != null);
  const avg = mine.length ? Math.round(mine.reduce((a, b) => a + b, 0) / mine.length) : 0;
  // Sorted by whichever heading was tapped; games that have no such number yet always come last, and ties are newest first
  const stat = (g) => { const id = find(g); return (id && all.items[id].tot && all.items[id].tot[sideOf(g)]) || {}; };
  const value = { date: (g) => g.date, side: (g) => (g.color === 'white' ? 1 : 0), opp: (g) => g.oppRating, result: (g) => ({ win: 2, draw: 1, loss: 0 }[g.result]), acc: (g) => stat(g).acc, brilliant: (g) => stat(g).brilliant, great: (g) => stat(g).great, blunder: (g) => stat(g).blunder }[recent.by];
  const rows = GAMES.map((g, i) => ({ g, i, v: value(g) })).filter((x) => inList(x.g)).sort((a, b) => (a.v == null) - (b.v == null) || (a.v == null ? 0 : (a.v - b.v) * recent.dir) || b.g.date - a.g.date);
  const head = (k, text, cls, name) => '<th class="' + (cls || '') + '" aria-sort="' + (recent.by === k ? (recent.dir > 0 ? 'ascending' : 'descending') : 'none') + '"><button type="button" class="so" data-sort="' + k + '"' + (name ? ' aria-label="' + name + '" title="' + name + '"' : '') + '>' + text + '</button></th>';
  const pick = tour ? '<div class="seg" role="group" aria-label="Which games">' + [['all', 'All', GAMES.length], ['online', 'Online', GAMES.length - tour], ['played', 'Tournament', tour]].map(([k, name, n]) => '<button type="button" data-from="' + k + '" aria-pressed="' + (recent.from === k) + '">' + name + ' · ' + n + '</button>').join('') + '</div>' : '';
  el.innerHTML = pick + (mine.length > 1 ? '<p class="avg">Average accuracy ' + tint(avg) + ' over ' + many(mine.length) + ' reviewed</p>' : '') + (quick ? '<div class="quick"><span><b>⚡ Quick check only</b> on ' + many(quick) + ', so their numbers are less exact.</span><button type="button" class="btn" data-upgrade>Upgrade to Smart' + (time ? ' · about ' + time : '') + '</button></div>' : '') + '<table class="recent"><tr>' + head('date', 'Date') + head('side', 'Played') + head('opp', 'Against') + head('result', 'Result') + head('acc', 'Accuracy', 'num') + ['brilliant', 'great', 'blunder'].map((k) => head(k, '<span class="rv-k k-' + k + '">' + { brilliant: '!!', great: '!', blunder: '??' }[k] + '</span>', 'num', { brilliant: 'Brilliant moves', great: 'Great moves', blunder: 'Blunders' }[k])).join('') + '</tr>' +
    rows.slice(0, recent.show).map(({ g, i }) => {
      const id = find(g), t = id && all.items[id].tot && all.items[id].tot[sideOf(g)], link = (text) => '<button type="button" class="rg" data-game="' + i + '">' + text + '</button>';
      return '<tr><td>' + when(g.date) + '</td><td class="side"><img src="pieces/' + (g.color === 'white' ? 'w' : 'b') + 'K.svg" alt="" width="20" height="20">' + (g.color === 'white' ? 'White' : 'Black') + '</td><td>' + esc(short(g)) + '</td><td><button type="button" class="rg rs ' + (g.result === 'win' ? 'good' : g.result === 'loss' ? 'bad' : '') + '" data-game="' + i + '">' + { win: 'Won', loss: 'Lost', draw: 'Draw' }[g.result] + '</button></td>' +
        (t ? '<td class="num">' + link(t.acc == null ? 'Open' : tint(t.acc, all.items[id].depth < SMART)) + '</td><td class="num">' + count(t.brilliant, 'brilliant') + '</td><td class="num">' + count(t.great, 'great') + '</td><td class="num">' + count(t.blunder, 'blunder') + '</td>' : '<td class="num" colspan="4">' + link(id ? 'Open' : 'Review it') + '</td>') + '</tr>';
    }).join('') + '</table>' + (rows.length > recent.show ? '<button type="button" class="btn ghost" data-more style="margin-top:10px">Show more (' + (rows.length - recent.show) + ')</button>' : '') + (mine.length ? '<p class="bands">' + BANDS.map(([, c, text]) => '<span class="ac ac-' + c + '">' + text + '</span>').join('') + '</p>' : '') + '<p class="note">Tap a heading to sort, and again to turn it round. <b>!!</b> brilliant moves, <b>!</b> great moves, <b>??</b> blunders, by you, not your opponent. Tap an accuracy to see that review. Check new games reviews the ones still missing.</p>';
}
// This week's one thing to work on, with three puzzles of that kind from the player's own games
function drawFocus() {
  const el = $('focus');
  if (!el) return;
  const recent = GAMES.filter((g) => ANALYSIS[g.id]).slice(0, 30), missed = PUZZLES.filter((p) => p.m.t && !p.gave && recent.includes(p.g)).map((p) => p.m.t);
  const old = store.get('focus', null), f = pickFocus(missed, recent.length, PUZZLES.map((p) => ({ id: p.id, t: p.m.t })), SOLVED, old);
  if (f && f !== old) store.set('focus', f);
  if (!f) { el.innerHTML = ''; return; }
  const t = TARGETS[f.theme], did = f.ids.filter((id) => SOLVED[id]).length;
  el.innerHTML = '<h2>This week\'s target</h2><div class="card focus"><p class="fo-say"><span class="tno">' + t.no + '</span> <b>' + t.name + '.</b> You missed ' + f.n + ' ' + t.many + ' in your last ' + f.games + ' checked games. ' + t.tip + '</p><div class="row">' +
    f.ids.map((id, i) => '<button type="button" class="btn' + (SOLVED[id] ? ' ghost' : '') + '" data-focus="' + esc(id) + '">' + (SOLVED[id] ? '✓ ' : '') + 'Puzzle ' + (i + 1) + '</button>').join('') + '</div><p class="note">' + (did === f.ids.length ? 'All done for this week. Well played! A new one comes on Monday.' : 'From your own games. ' + (did ? did + ' of ' + f.ids.length + ' solved.' : 'A new one comes every Monday.')) + ' <button type="button" class="linky" data-targets>See all seven targets</button> · <button type="button" class="linky" data-coach>Page for the coach</button></p></div>';
  if (hunt) hunt.golden();
}
// The statistics over time, from the small records of every game (history.js)
let span = 'recent';
function drawLong() {
  if (!$('catch')) return;
  const all = Object.values(HISTORY), by = store.get('trendBy', 'games');
  $('catch').innerHTML = catchCard(all, recentSince(), span, buildPuzzles().filter((p) => p.gave && !SOLVED[p.id]).length, by === 'games30' ? 30 : 20);
  $('trend').innerHTML = trendCard(all, by);
  $('moments').innerHTML = momentsCard(all, store.get('momN', 50));
  drawVersus();
}
// When the mistakes happened (moments.js). A game is worked out once for each review of it, a few at a time, and kept here;
// what was found goes into the game's record, for every device
let timing = null;
async function drawMoments(known) {
  if (!review || !GAMES.length) return;
  const mine = timing = {}, all = known || (await idb.get('reviews')) || { order: [], items: {} }, find = review.finder(all), kept = (await idb.get('moments')) || {}, now = {}, V = 1;
  let fresh = 0;
  for (const g of recentOnly(GAMES)) {
    const id = find(g), it = id && all.items[id];
    if (!it || !it.ev || it.ev.length !== g.moves.length + 1) continue;
    const mark = V + ':' + it.at;
    if (kept[g.id] && kept[g.id].mark === mark) { now[g.id] = kept[g.id]; continue; }
    await new Promise((ok) => setTimeout(ok, fresh ? 40 : 1500));   // gently: the page opens first, and can be used meanwhile
    if (timing !== mine) return;   // asked again meanwhile
    const r = await review.kit.prepare(it.moves, it.meta, it.clocks);
    if (r.error) continue;
    r.ev = it.ev; r.info = it.info;
    for (let i = 0; i < r.played.length; i++) review.kit.label(i, r);
    now[g.id] = { mark, s: momentsOf(g, r, strength(it)) };
    if (++fresh % 10 === 0) await idb.set('moments', { ...kept, ...now });   // so a closed page doesn't start all over again
  }
  if (timing !== mine) return;
  if (fresh || Object.keys(kept).length !== Object.keys(now).length) await idb.set('moments', now);
  const add = {};   // into the records of the games, where this review says more than what is there
  for (const [id, x] of Object.entries(now)) { const h = HISTORY[id]; if (h && x.s && (!h.s || (h.s.by || 0) < x.s.by)) add[id] = { ...h, s: x.s }; }   // never counts of equal strength for its own: two devices would keep undoing each other
  if (Object.keys(add).length) { Object.assign(HISTORY, add); await idb.update('history', (h) => ({ ...(h || {}), ...add })); drawLong(); }
}
// Lessons to watch (videos.js): YouTube videos picked for the player, shown here and in the hunt
let vdSay = '';
function drawVideos() {
  const el = $('videos'), at = document.activeElement; if (!el || (at && at.id === 'vdUrl' && at.value)) return;   // not while a link is being typed
  const html = videoCard(store.get('videos', {}), esc, vdSay);
  if (el.is !== html) { el.innerHTML = html; el.is = html; }
}
function setVideo(id, change) {   // change(what is there) -> what should be; every change is stamped, so the latest wins on every device
  const all = store.get('videos', {}), next = change(all[id]);
  if (next) { store.set('videos', { ...all, [id]: { ...next, at: Date.now() } }); drawVideos(); if (hunt) hunt.draw(); }
}
async function addVideo(text) {
  const v = videoOf(text), say2 = (t) => { vdSay = t; const s = $('vdSay'); if (s) s.textContent = t; };
  if (!v) { say2('That isn\'t a YouTube link. Copy the link of the video and paste it here.'); return; }
  say2('Looking it up…');
  let info = { title: '', by: '' };
  try { info = await titleOf(v.url); } catch (e) { if (!(e instanceof TypeError)) { say2('YouTube has no video at that link.'); return; } }   // offline: it is added without its title
  vdSay = 'Added.'; if ($('vdUrl')) $('vdUrl').value = '';
  setVideo(v.id, (old) => ({ ...(old && !old.gone ? old : { added: Date.now() }), url: v.url, title: info.title || (old && old.title) || '', by: info.by || (old && old.by) || '', gone: false }));
}
$('tab-report').addEventListener('submit', (e) => { if (e.target.id === 'vdForm') { e.preventDefault(); addVideo($('vdUrl').value); } });
// One game a day (streak.js): the log of days is kept with the player's progress, so it outlasts the games on the device
let FAMILY = [];   // the other players here: { name, s, log, together }
function streakOf(id, history, games, others = []) {   // others: the logs of the rest of the family, for the medal they share
  const today = dayKey(Date.now()), kept = store.get('streak', null, id), log = daysOf(kept && kept.days, history, games), now = !!kept && kept.v === RULES, from = (now && kept.from) || today;   // kept under older rules: a fresh start today
  const extra = { ...((now && kept.extra) || {}) }, first = (k, d) => { if (d && (!extra[k] || d < extra[k])) extra[k] = d; };   // the medals from single games stay won when the game has left the device
  for (const [k, d] of Object.entries(eventsOf(games, from))) first(k, d);
  for (const o of others) first('team', together(log, o, today).first(from));
  return { today, kept, now, log, from, extra, s: walk(log, today, from, extra) };
}
function myStreak() {   // and remember which medals have been shown
  const x = streakOf(WHO, HISTORY, GAMES, FAMILY.map((f) => f.log)), got = x.s.medals.filter((m) => m.got), seen = x.now ? x.kept.seen || {} : {};
  const next = { v: RULES, days: Object.fromEntries(Object.entries(x.log).sort()), from: x.from, seen, extra: Object.fromEntries(Object.entries(x.extra).sort()) };
  if (GAMES.length && JSON.stringify(next) !== JSON.stringify(x.kept)) store.set('streak', next);
  return { ...x, fresh: got.filter((m) => !seen[m.id]) };
}
function seenMedals() {
  const x = myStreak(), kept = store.get('streak', null);
  if (kept && x.fresh.length) store.set('streak', { ...kept, seen: { ...kept.seen, ...Object.fromEntries(x.fresh.map((m) => [m.id, 1])) } });
}
const sleeping = () => asleep(store.get('guard', null), store.get('run', null), playedToday(), dayKey(Date.now()));   // the hunt waits for today's game
const playedToday = () => { const k = dayKey(Date.now()); return GAMES.some((g) => dayKey(g.date) === k); };
const guardNow = () => { const g = store.get('guard', null); return g && g.on ? { ...g, limit: limitOf(g) + (playedToday() ? 1 : 0) } : g; };   // today's game earns one more monster
const extraToday = () => { const g = store.get('guard', null); return !!(g && g.on && playedToday() && !closed(g, store.get('run', null))); };   // nothing to promise while the caves are closed
async function familyStreaks() {
  const mine = streakOf(WHO, HISTORY, GAMES);
  FAMILY = (await Promise.all(people.list.filter((p) => p.id !== WHO).map(async (p) => { const g = await idb.get('games', p.id), x = streakOf(p.id, (await idb.get('history', p.id)) || {}, g && g.games ? g.games.filter(counts) : []); return { name: p.name, s: x.s, log: x.log, together: together(mine.log, x.log, mine.today) }; }))).filter((f) => f.s.played);
}
// What the hunt says about today's games. Never a score or a rating: what was good, and what there is to catch
function todayNote() {
  const k = dayKey(Date.now()), list = GAMES.filter((g) => dayKey(g.date) === k).sort((x, y) => y.date - x.date);
  if (!list.length || !hunt) return '';
  const mine = new Set(list.map((g) => g.id)), { all, left } = hunt.of([...mine]), looked = list.every((g) => ANALYSIS[g.id]);
  const cup = Object.entries(TROPHIES).filter(([, t]) => t.date === k).map(([id, t]) => ({ id, ...t })).sort((x, y) => (x.kind === y.kind ? 0 : x.kind === 'brilliant' ? -1 : 1))[0];
  const recs = list.map((g) => HISTORY[g.id]).filter((r) => r && r.a != null), tricks = recs.reduce((n, r) => n + Object.values(r.f || {}).reduce((x, y) => x + y, 0), 0), acc = recs.length ? Math.max(...recs.map((r) => r.a)) : null;
  const before = Object.entries(HISTORY).filter(([id, r]) => !mine.has(id) && r.a != null).map(([, r]) => r).sort((x, y) => y.d - x.d).slice(0, 20), usual = before.length >= 5 ? before.reduce((n, r) => n + r.a, 0) / before.length : null;
  const tough = list[0].result === 'loss', some = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
  const lines = [left ? (tough ? 'It left ' : 'Your game left ') + some(left, 'new monster') + ' to catch!' : all ? 'You caught all ' + some(all, 'monster') + ' from it!' : looked ? 'No monsters got in. Careful play!' : 'Its monsters are still to be found.',
    cup ? '⭐ You played a ' + cup.kind + ' move: <b>' + esc(cup.san) + '</b>! <button type="button" class="h-mini" data-trophy="' + esc(cup.id) + '">Watch it</button>' : '',
    tricks ? '🎯 You spotted ' + some(tricks, 'trick') + '.' : '', acc != null && usual != null && Math.round(acc) > Math.round(usual) ? '📈 Your accuracy was ' + Math.round(acc) + '%. Your usual is ' + Math.round(usual) + '%!' : ''].filter(Boolean);
  return '<div class="h-today"><b>' + (tough ? 'Tough game today. Every game makes you stronger!' : 'Well played today!') + '</b>' + lines.map((l) => '<span>' + l + '</span>').join('') + '</div>';
}
const nudge = () => { const f = FAMILY.find((x) => x.together && x.together.theirs && !x.together.mine); return f ? esc(f.name) + ' has already played today!' : ''; };
const streakHtml = (open) => { const x = myStreak(); return streakPage(x.s, x.log, x.today, { fresh: x.fresh, family: FAMILY, open, link: true, extra: extraToday(), short: SHORT / 2, from: x.from }, esc); };
async function drawStreak() {
  if (!$('streak') || !GAMES.length) return;
  await familyStreaks();
  const el = $('streak'); if (!el) return;
  const html = '<h2>One game a day</h2><div class="card streak">' + streakHtml(!!el.querySelector('.sk-more[open]')) + '</div>';
  if (el.is !== html) { el.innerHTML = html; el.is = html; }
}
// Side by side with the other players, on a grown-up's report only: not for a player whose hunt has a limit
async function drawVersus() {
  const limited = store.get('guard', null), me = people.list.find((p) => p.id === WHO), others = people.list.filter((p) => p.id !== WHO);
  const cards = limited && limited.on ? [] : await Promise.all(others.map(async (p) => versusCard({ name: me.name, records: Object.values(HISTORY) }, { name: p.name, records: Object.values((await idb.get('history', p.id)) || {}) }, esc)));
  const el = $('versus'), html = cards.join('');
  if (el && el.vs !== html) { el.innerHTML = html; el.vs = html; }   // left alone when nothing changed, so an open list stays open
}
function openCoach() {
  const me = people.list.find((p) => p.id === WHO), rated = Object.values(HISTORY).filter((r) => r.a != null);
  $('coachOut').innerHTML = coachPage({ name: me ? me.name : 'Player', records: Object.values(HISTORY), puzzles: PUZZLES, accuracy: rated.length ? String(Math.round(rated.reduce((n, r) => n + r.a, 0) / rated.length)) : '', gold: store.get('gold', {}), boardHtml, esc, day });
  document.body.classList.add('coaching');
  window.scrollTo(0, 0);
}
$('coachClose').onclick = () => { document.body.classList.remove('coaching'); window.scrollTo(0, 0); };
$('coachPrint').onclick = () => window.print();
function openPuzzle(id, stay) {   // stay: picked from the list on the page, so the filter is left as it is
  const at = PUZZLES.find((p) => p.id === id);
  pGave = !!(at && at.gave);
  if (!stay) pFilter = at && at.t ? at.t : 'all';
  pNow = id;
  puzzlesOld = false;
  openTab('practise');
  renderPuzzles();
  window.scrollTo(0, 0);
}
$('tab-report').addEventListener('toggle', (e) => { if (e.target.matches && e.target.matches('.sk-more') && e.target.open) seenMedals(); }, true);   // the medals have been looked at
$('tab-report').addEventListener('click', (e) => {
  const vs = e.target.closest('[data-vseen]'), vd = e.target.closest('[data-vdel]');
  if (vs) { vdSay = ''; setVideo(vs.getAttribute('data-vseen'), (v) => v && { ...v, seen: v.seen ? 0 : Date.now() }); return; }
  if (vd) { vdSay = ''; setVideo(vd.getAttribute('data-vdel'), (v) => v && { ...v, gone: true }); return; }
  const fo = e.target.closest('[data-focus]'), hit = e.target.closest('.hit');
  if (e.target.closest('[data-targets],[data-gave]')) { pGave = !!e.target.closest('[data-gave]'); pFilter = 'all'; pNow = null; puzzlesOld = true; openTab('practise'); window.scrollTo(0, 0); return; }
  const by = e.target.closest('[data-by]'), sp = e.target.closest('[data-span]');
  if (by) { store.set('trendBy', by.getAttribute('data-by')); drawLong(); return; }
  const mom = e.target.closest('[data-mom]');
  if (mom) { store.set('momN', mom.getAttribute('data-mom')); drawLong(); return; }
  if (sp) { span = sp.getAttribute('data-span'); drawLong(); return; }
  if (e.target.closest('[data-coach]')) { openCoach(); return; }
  if (fo) { openPuzzle(fo.getAttribute('data-focus')); return; }
  if (hit) { trendTip(hit); return; }
  const so = e.target.closest('[data-sort]');
  if (so) {   // the first tap puts the newest or highest on top; another turns it round
    const k = so.getAttribute('data-sort');
    if (recent.by === k) recent.dir = -recent.dir; else { recent.by = k; recent.dir = -1; }
    recent.show = 15;
    drawRecent().then(() => { const b = document.querySelector('[data-sort="' + k + '"]'); if (b) b.focus({ preventScroll: true }); });
    return;
  }
  const from = e.target.closest('[data-from]');
  if (from) { recent.from = from.getAttribute('data-from'); recent.show = 15; drawRecent(); return; }
  if (e.target.closest('[data-more]')) { recent.show += 30; drawRecent(); return; }
  if (e.target.closest('[data-upgrade]')) { openTab('review'); window.scrollTo(0, 0); review.upgrade(); return; }
  const b = e.target.closest('[data-game]'), g = b && GAMES[+b.getAttribute('data-game')];
  if (!g) return;
  openTab('review');
  window.scrollTo(0, 0);
  review.openGame(g);
});

/* ---------------- Stockfish (WebAssembly, in a worker) ---------------- */

class Engine {
  constructor(url) {   // the small built-in engine, unless told otherwise (see engine-full.js)
    this.w = new Worker(url || 'vendor/stockfish-19-lite-single.js');
    this.listeners = [];
    this.w.onmessage = (e) => { const line = String(e.data); for (const f of this.listeners.slice()) f(line); };
    this.chain = this.cmd('uci', (l) => l === 'uciok').then(() => this.cmd('isready', (l) => l === 'readyok'));
    this.died = new Promise((_, no) => { this.w.onerror = (e) => { if (e.preventDefault) e.preventDefault(); no(new Error(e.message || 'the engine stopped')); }; });
    this.died.catch(() => {});
    this.ready = Promise.race([this.chain, this.died]);
    this.ready.catch(() => {});
  }
  cmd(c, until) {
    return new Promise((res) => {
      const f = (l) => { if (until(l)) { this.listeners = this.listeners.filter((x) => x !== f); res(l); } };
      this.listeners.push(f);
      this.w.postMessage(c);
    });
  }
  // Score from White's point of view, plus the best move (UCI, e.g. e2e4) and the main line
  evaluate(fen, depth) {
    const job = async () => {
      let last = {};
      const f = (l) => {
        const m = l.startsWith('info') && l.match(/ score (cp|mate) (-?\d+)/);
        if (m && !/ (lowerbound|upperbound)/.test(l)) { const pv = l.match(/ pv (.+)$/); last = { [m[1]]: +m[2], pv: pv ? pv[1].split(' ') : [] }; }
      };
      this.listeners.push(f);
      this.w.postMessage('position fen ' + fen);
      const bm = await this.cmd('go depth ' + depth, (l) => l.startsWith('bestmove'));
      this.listeners = this.listeners.filter((x) => x !== f);
      const sign = fen.split(' ')[1] === 'w' ? 1 : -1, best = bm.split(' ')[1];
      return { cp: last.cp != null ? last.cp * sign : null, mate: last.mate != null ? last.mate * sign : null, best: best && best !== '(none)' ? best : null, pv: last.pv || [] };
    };
    const p = this.chain.then(job);
    this.chain = p.catch(() => {});
    return p;
  }
  // The best few lines (scores from White's point of view), deepest first seen last; onInfo hears them as they deepen
  // most: give up after so many seconds, with the best found by then
  analyse(fen, { depth = 16, multipv = 1, most, onInfo } = {}) {
    const job = async () => {
      const sign = fen.split(' ')[1] === 'w' ? 1 : -1, lines = [];
      const f = (l) => {
        if (!l.startsWith('info') || / (lowerbound|upperbound)/.test(l)) return;
        const m = l.match(/ depth (\d+) .*?multipv (\d+) score (cp|mate) (-?\d+)/), pv = l.match(/ pv (.+)$/);
        if (!m || !pv) return;
        lines[+m[2] - 1] = { depth: +m[1], [m[3]]: +m[4] * sign, pv: pv[1].split(' ') };
        if (onInfo) onInfo(lines.filter(Boolean), +m[1]);
      };
      this.listeners.push(f);
      this.w.postMessage('setoption name MultiPV value ' + multipv);
      this.w.postMessage('position fen ' + fen);
      const bm = await this.cmd('go depth ' + depth + (most ? ' movetime ' + Math.ceil(most * 1000) : ''), (l) => l.startsWith('bestmove'));
      this.listeners = this.listeners.filter((x) => x !== f);
      this.w.postMessage('setoption name MultiPV value 1');
      const best = bm.split(' ')[1];
      return { lines: lines.filter(Boolean), best: best && best !== '(none)' ? best : null };
    };
    const p = this.chain.then(job);
    this.chain = p.catch(() => {});
    return p;
  }
  stop() { this.w.postMessage('stop'); }   // ends the search in progress; it still reports its best so far
}

// Lichess's win-percentage scale: how much a move changes your winning chances (https://lichess.org/page/accuracy)
function winPct(e, me) {
  if (!e) return null;
  if (e.mate != null) { const m = me === 'w' ? e.mate : -e.mate; return m > 0 ? 100 : 0; }
  const cp = Math.max(-1000, Math.min(1000, me === 'w' ? e.cp : -e.cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}
function phaseOf(fen, ply) {
  const v = { q: 9, r: 5, b: 3, n: 3 };
  let m = 0;
  for (const c of fen.split(' ')[0]) m += v[c.toLowerCase()] || 0;
  return m <= 26 ? 'endgame' : ply < 20 ? 'opening' : 'middlegame';
}
const DEPTH = 10, SKIP = 4;

function positions(moves) {
  const c = new Chess(), fens = [c.fen()], ucis = [];
  for (const san of moves) {
    let mv;
    try { mv = c.move(san); } catch (e) { break; }
    ucis.push(mv.from + mv.to + (mv.promotion || ''));
    fens.push(c.fen());
  }
  return { fens, ucis };
}
function endEval(fen) {   // checkmate / stalemate need no engine
  const c = new Chess(fen);
  if (c.isCheckmate()) return { cp: fen.split(' ')[1] === 'w' ? -100000 : 100000 };
  if (c.isDraw() || c.isStalemate()) return { cp: 0 };
  return null;
}

async function analyseGame(g, engine, onPly, stopped) {
  const { fens, ucis } = positions(g.moves);
  const ev = new Array(fens.length).fill(null), best = new Array(fens.length).fill(null), lines = [];
  if (g.evals && g.evals.length >= ucis.length - 1) {   // already analysed on Lichess: use its evaluations
    ev[0] = { cp: 20 };
    for (let i = 1; i < fens.length; i++) ev[i] = endEval(fens[i]) || g.evals[i - 1];
    for (let i = 0; i < ucis.length; i++) best[i] = g.best ? g.best[i] : null;
  } else {
    for (let i = SKIP; i < fens.length; i++) {
      if (stopped()) return null;
      const end = endEval(fens[i]);
      if (end) { ev[i] = end; continue; }
      const r = await engine.evaluate(fens[i], DEPTH);
      ev[i] = r.mate != null ? { mate: r.mate } : { cp: r.cp };
      best[i] = r.best; lines[i] = r.pv;
      onPly(i, fens.length);
    }
  }
  return mistakesOf(g, fens, ucis, ev, best, g.evals ? 'lichess' : DEPTH, lines);
}
const big = (m) => m.mateMissed || m.kind !== 'inaccuracy';   // worth learning from
// The player's mistakes in a game, from an evaluation of every position (White's side) and the best move and line in each
// clear: for each position, whether the best move stood out: by at least 5 points of winning chances, as in judge()
function mistakesOf(g, fens, ucis, ev, best, depth, lines, clear = []) {
  const me = g.color === 'white' ? 'w' : 'b', mistakes = [];
  let thrown = false;
  for (let i = 0; i < ucis.length; i++) {
    if (fens[i].split(' ')[1] !== me || !ev[i] || !ev[i + 1]) continue;
    const before = winPct(ev[i], me), after = winPct(ev[i + 1], me), drop = before - after;
    if (before >= 80 && g.result !== 'win') thrown = true;
    if (drop < 10) continue;
    const mateMissed = ev[i].mate != null && (me === 'w' ? ev[i].mate > 0 : ev[i].mate < 0) && !(ev[i + 1].mate != null && (me === 'w' ? ev[i + 1].mate > 0 : ev[i + 1].mate < 0));
    mistakes.push({ ply: i, san: g.moves[i], played: ucis[i], fen: fens[i], best: best[i], before: Math.round(before), after: Math.round(after),
      kind: drop >= 30 ? 'blunder' : drop >= 20 ? 'mistake' : 'inaccuracy', phase: phaseOf(fens[i], i), mateMissed, piece: /^[KQRBN]/.test(g.moves[i]) ? g.moves[i][0] : 'P' });
    const m = mistakes[mistakes.length - 1];
    if (!big(m)) continue;
    m.t = targetOf(m.fen, m.best, lines[i], led(fens[i - 1], ucis[i - 1]));
    // No chance missed: did it hand the opponent one instead? The same seven targets, on the player's own side.
    if (!m.t && m.kind !== 'inaccuracy' && lines[i + 1]) {
      m.o = targetOf(fens[i + 1], lines[i + 1][0], lines[i + 1], led(fens[i], ucis[i]));
      if (m.o) m.r = lines[i + 1][0];   // the reply that goes for it, for the puzzles (danger.js)
      if (m.o && clear[i + 1] === false) m.many = 1;   // but others were about as good
    }
  }
  return { plies: ucis.length, myMoves: Math.ceil((ucis.length - (me === 'w' ? 0 : 1)) / 2), mistakes, thrown, depth, d: g.date, v: VERSION };
}
// The targets the player did find, by the same yardstick as the missed ones: the best move was played, it went for a target, and
// the next best would have cost at least 20 points of winning chances; or it was checkmate. Just taking back doesn't count. A
// fork, and then taking the piece it won, is one find, not two.
function foundIn(g, fens, ucis, info) {
  const me = g.color === 'white' ? 'w' : 'b', out = {};
  let won = null;
  for (let i = SKIP; i < ucis.length; i++) {
    if (fens[i].split(' ')[1] !== me) continue;
    const l = info[i] ? info[i].lines : [], last = won, was = led(fens[i - 1], ucis[i - 1]), now = led(fens[i], ucis[i]);
    won = null;
    if (i === ucis.length - 1 && new Chess(fens[i + 1]).isCheckmate()) { out.king = (out.king || 0) + 1; continue; }   // checkmate was given
    if (!l[1] || l[0].pv[0] !== ucis[i] || winPct(l[0], me) - winPct(l[1], me) < 20 || takesBack(was, now)) continue;
    const x = aim(fens[i], ucis[i], l[0].pv, was);
    if (!x) continue;
    won = x.sq;
    if (last !== now.to) out[x.t] = (out[x.t] || 0) + 1;
  }
  return out;
}
// A reviewed game needs no second check: its mistakes, puzzles and monsters come from the review, and again from a stronger one
function summarise(g, it) {   // a review, as the mistakes made and the targets found
  const by = strength(it);
  const { fens, ucis } = positions(g.moves);
  return { ...mistakesOf(g, fens, ucis, it.ev.map((e, i) => (i < SKIP ? null : e)), it.info.map((x) => (x && x.lines[0] && x.lines[0].pv[0]) || null), it.depth, it.info.map((x) => (x && x.lines[0] ? x.lines[0].pv : null)), it.info.map((x) => !x || !x.lines[1] || Math.abs(winPct(x.lines[0], 'w') - winPct(x.lines[1], 'w')) >= 5)), by, d: g.date, f: foundIn(g, fens, ucis, it.info) };
}
async function learnFrom(all) {
  if (!review) return false;
  const find = review.finder(all);
  let n = 0;
  for (const g of GAMES) {
    const id = find(g), it = id && all.items[id], by = it ? strength(it) : 0;
    if (!it || !it.ev || it.ev.length !== g.moves.length + 1 || (ANALYSIS[g.id] && ((ANALYSIS[g.id].by || 0) > by || (ANALYSIS[g.id].by === by && ANALYSIS[g.id].v === VERSION && !ANALYSIS[g.id].mistakes.some((m) => m.o && !m.r))))) continue;
    ANALYSIS[g.id] = summarise(g, it);
    if (++n % 3 === 0) await new Promise((ok) => setTimeout(ok, 0));   // let the screen breathe
  }
  for (const g of GAMES) {   // checked but not reviewed, before the tactical targets were known: label them from the best move alone
    const a = ANALYSIS[g.id];
    if (!a || a.v === VERSION) continue;
    ANALYSIS[g.id] = { ...a, v: VERSION, d: g.date, mistakes: a.mistakes.map((m) => (big(m) ? { ...m, t: targetOf(m.fen, m.best) } : m)) };
    if (++n % 3 === 0) await new Promise((ok) => setTimeout(ok, 0));
  }
  if (n) store.set('analysis', ANALYSIS);
  const fresh = {};   // and a small record of each, for good
  for (const g of GAMES) { const id = find(g), it = id && all.items[id], a = ANALYSIS[g.id], h = HISTORY[g.id]; if (it && it.tot && a && a.f && (!h || h.by < a.by || (h.by === a.by && (h.v !== a.v || h.a !== it.tot[g.color === 'white' ? 'w' : 'b'].acc)))) fresh[g.id] = { ...recordOf(g, it, a), ...(h && h.s ? { s: h.s } : {}) }; }
  if (Object.keys(fresh).length) { Object.assign(HISTORY, fresh); await idb.update('history', (h) => ({ ...(h || {}), ...fresh })); }
  return n > 0;
}
// Brilliant and great moves become trophies, which stay even when a review is cleared away to make room. Not from quick
// checks, which can take an ordinary move for a great one.
function awardTrophies(all) {
  const mine = [$('cc').value, $('li').value].flatMap(accounts).map((x) => x.toLowerCase());
  let n = 0;
  for (const id of all.order) {
    const it = all.items[id], me = it.meta.me, t = it.tot && it.tot[me];
    if (!t || !t.gems || !t.gems.length || it.depth < SMART || !(it.meta.gid || mine.includes(String(me === 'w' ? it.meta.white : it.meta.black).toLowerCase()))) continue;
    const todo = t.gems.filter(([ply, kind]) => { const have = TROPHIES[id + ':' + ply]; return !have || (have.kind === 'great' && kind === 'brilliant'); });
    if (!todo.length) continue;
    const { fens, ucis } = positions(it.moves);
    for (const [ply, kind] of todo) { TROPHIES[id + ':' + ply] = { kind, fen: fens[ply], uci: ucis[ply], san: it.moves[ply], color: me === 'w' ? 'white' : 'black', opp: (me === 'w' ? it.meta.blackElo : it.meta.whiteElo) || null, date: it.meta.date || '', move: Math.floor(ply / 2) + 1 }; n++; }
  }
  if (n) store.set('trophies', TROPHIES);
  return n > 0;
}
// Whenever the saved reviews change, everything that is drawn from them follows
let taking = null, puzzlesOld = false;
async function reviewsChanged(known) {
  const all = known || (await idb.get('reviews')) || { order: [], items: {} };
  drawRecent(all);
  drawMoments(all);
  if (taking) { taking = all; return; }   // one at a time; the latest goes next
  taking = all;
  for (let now = null; now !== taking;) {
    now = taking;
    const won = awardTrophies(now), learnt = await learnFrom(now);
    if (learnt) { renderMistakes(); if ($('tab-practise').classList.contains('on')) puzzlesOld = true; else renderPuzzles(); }   // not in the middle of a puzzle
    if ((won || learnt) && hunt) hunt.draw();
    if (!checking) drawBar();
  }
  taking = null;
  drawFocus();
  drawLong();
}

/* ---------------- Phone power ---------------- */

// Keep the screen on while something runs: a phone that sleeps pauses it
let awake = null, wantAwake = false;
async function stayAwake(on) {
  wantAwake = on;
  try {
    if (on && navigator.wakeLock && !awake) awake = await navigator.wakeLock.request('screen');
    if (!on && awake) { const a = awake; awake = null; await a.release(); }
  } catch (e) { /* not available */ }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && wantAwake) { awake = null; stayAwake(true); } });
const powers = document.querySelectorAll('.power');   // one choice, offered on both tabs that use the engine
for (const p of powers) {
  const n = cores();
  p.innerHTML = '<option value="fast">Fast: ' + crewSize('fast') + ' of ' + n + ' cores</option><option value="half">Balanced: ' + crewSize('half') + ' cores</option><option value="gentle">Gentle: 1 core, saves battery</option>';
  p.value = store.get('power', 'fast');
  p.onchange = () => { store.set('power', p.value); for (const q of powers) q.value = p.value; };
}

/* ---------------- Mistakes tab ---------------- */

let GAMES = [], running = false, stopFlag = false;
const ANALYSIS = store.get('analysis', {}), HISTORY = {};
const PIECE = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight', P: 'pawn' };

function renderMistakes() {
  const done = GAMES.filter((g) => ANALYSIS[g.id]);
  const out = $('mistakesOut');
  if (!done.length) { out.innerHTML = ''; return; }
  const all = done.map((g) => ({ g, a: ANALYSIS[g.id] }));
  const ms = all.flatMap(({ a }) => a.mistakes), blunders = ms.filter((m) => m.kind === 'blunder');
  const per = (k) => (ms.filter((m) => m.kind === k).length / done.length).toFixed(1);
  const withBlunder = all.filter(({ a }) => a.mistakes.some((m) => m.kind === 'blunder')).length;
  const phases = ['opening', 'middlegame', 'endgame'].map((p) => [p, blunders.filter((m) => m.phase === p).length]);
  const thrown = all.filter(({ a }) => a.thrown), missed = all.filter(({ a }) => a.mistakes.some((m) => m.mateMissed));
  let h = '<h2>Mistakes in your last ' + done.length + ' checked games</h2><div class="card"><div class="stats">' +
    '<div class="stat"><b>' + per('blunder') + '</b><span>blunders a game</span></div><div class="stat"><b>' + per('mistake') + '</b><span>mistakes a game</span></div>' +
    '<div class="stat"><b>' + pct(withBlunder / done.length) + '</b><span>games with a blunder</span></div><div class="stat"><b>' + thrown.length + '</b><span>winning positions not won</span></div>' +
    '<div class="stat"><b>' + missed.length + '</b><span>games with a missed mate</span></div></div></div><div class="grid" style="margin-top:14px">';
  if (blunders.length) {
    const most = Math.max(...phases.map(([, n]) => n)), tops = phases.filter(([, n]) => n === most).map(([p]) => p);
    h += '<div class="card"><h3>When you blunder</h3><table>' + phases.map(([p, n]) => '<tr><td>' + p[0].toUpperCase() + p.slice(1) + '</td><td class="num">' + n + '</td><td class="num"><div class="bar"><i style="width:' + Math.round(100 * n / blunders.length) + '%"></i></div></td></tr>').join('') +
      '</table><p class="note">' + (tops.length === 1 ? 'Most blunders come in the <b>' + tops[0] + '</b> (' + pct(most / blunders.length) + ').' : 'Blunders come equally in the <b>' + tops.join('</b> and <b>') + '</b>.') + '</p></div>';
  }
  const worst = (a) => a.mistakes.filter((x) => x.before >= 80).sort((x, y) => (y.before - y.after) - (x.before - x.after))[0], mate = (a) => a.mistakes.find((x) => x.mateMissed);
  const gameList = (rows, which, why) => rows.slice(0, 8).map(({ g, a }) => '<tr><td><button type="button" class="linky" data-see="' + esc(g.id) + '" data-ply="' + ((which(a) || {}).ply || 0) + '">' + day(g.date) + ' vs ' + esc(g.opp) + '</button><br><span class="note">' + esc(g.openingFull) + ' · ' + g.result + '</span></td><td class="num">' + why(which(a)) + '</td></tr>').join('');
  if (thrown.length) h += '<div class="card"><h3>Winning positions not won</h3><table>' + gameList(thrown, worst, (m) => { return m ? 'move ' + (Math.floor(m.ply / 2) + 1) + ' ' + esc(m.san) : ''; }) + '</table></div>';
  if (missed.length) h += '<div class="card"><h3>Missed mates</h3><table>' + gameList(missed, mate, (m) => { return 'move ' + (Math.floor(m.ply / 2) + 1) + ' (played ' + esc(m.san) + ')'; }) + '</table></div>';
  const open = !!out.querySelector('.more[open]');
  out.innerHTML = '<details class="more"' + (open ? ' open' : '') + '><summary>More about your mistakes</summary>' + h + '</div></details>';
  out.onclick = (e) => { const b = e.target.closest('[data-see]'), g = b && GAMES.find((x) => x.id === b.getAttribute('data-see')); if (g) seeGame(g, +b.getAttribute('data-ply')); };
}
// A light check of the latest so many games nobody has looked at yet, so the hunt has monsters without waiting for reviews
async function analyseRecent(next) {
  if (running || !GAMES.length) return;
  const todo = recentOnly(GAMES).filter((g) => !ANALYSIS[g.id]).slice(0, next);
  if (!todo.length) return;
  running = true; stopFlag = false;
  let crew = Array.from({ length: Math.min(todo.length, crewSize(store.get('power', 'fast'))) }, () => new Engine());
  const all = crew.slice(), part = todo.map(() => 0);
  stayAwake(true);
  const show = () => {
    if (hunt) hunt.progress(part.filter((x) => x === 1).length, todo.length);
  };
  try {
    show();
    crew = await share(crew, todo.length, async (engine, k) => {
      const g = todo[k];
      const res = await analyseGame(g, engine, (i, total) => { part[k] = Math.min(0.99, i / total); show(); }, () => stopFlag);
      if (!res) return;
      part[k] = 1;
      if (!(ANALYSIS[g.id] && ANALYSIS[g.id].by)) ANALYSIS[g.id] = res;   // unless it was reviewed meanwhile
      store.set('analysis', ANALYSIS);
      show();
      renderMistakes();
    }, () => stopFlag);
  } catch (e) {
    console.error(e);
  } finally {
    for (const e of all) e.w.terminate();
    stayAwake(false);
    running = false;
    renderMistakes(); renderPuzzles();
    if (hunt) hunt.draw();
  }
}

/* ---------------- Puzzles from your own games ---------------- */

let pGave = false, pFilter = 'all';   // the chances missed, or those given away; and of them 'all', one of the seven targets, or 'other'
const inFilter = (p) => !!p.gave === pGave && (pFilter === 'all' || (pFilter === 'other' ? !p.t : p.t === pFilter));
// Solved puzzles are put away, on every device, unless they are asked for (pSolved). pNow: the one on show
let PUZZLES = [], pNow = null, pSolved = false, pState = null, checker = null;
const reread = () => { for (const [k, o] of [['solved', SOLVED], ['monsters', MONSTERS], ['trophies', TROPHIES], ['analysis', ANALYSIS]]) Object.assign(o, store.get(k, {})); };   // another window of the app may have saved something
window.addEventListener('storage', (e) => { if (/^chesscoach\.(solved|monsters|trophies|analysis)/.test(e.key || '')) reread(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) reread(); });
const toDo = (p) => pSolved || !SOLVED[p.id];
const SOLVED = store.get('solved', {}), MONSTERS = store.get('monsters', {}), TROPHIES = store.get('trophies', {});
// Puzzles, monsters and the weekly target come from the latest fifty games; older games are for the statistics only
const recentSince = () => wanted('m3').since;
const recentOnly = (games) => games.filter((g, i) => i < LATEST || (played(g) && Date.now() - g.date < 365 * 864e5));   // newest first; tournament games count for a year
function buildPuzzles() {
  const out = [];
  for (const g of recentOnly(GAMES)) {
    const a = ANALYSIS[g.id];
    if (!a) continue;
    for (const m of a.mistakes) {
      const gave = dangerOf(m);
      if (gave) { out.push({ id: dangerId(g.id, m.ply), g, m, t: m.o, gave, cat: TARGETS[m.o].name }); continue; }
      if (!m.best || m.best === m.played || !(m.mateMissed || (m.kind === 'blunder' && m.before >= 50) || (m.t && m.before >= 35))) continue;
      out.push({ id: g.id + ':' + m.ply, g, m, t: m.t, cat: m.t ? TARGETS[m.t].name : m.mateMissed ? 'Missed mate' : m.before >= 80 ? 'Winning move missed' : 'Other mistakes' });
    }
  }
  return out;
}
function boardHtml(fen, flip, sel, targets, last, hint) {
  const c = new Chess(fen), files = 'abcdefgh';
  let h = '';
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
    const file = flip ? 7 - f : f, rank = flip ? r + 1 : 8 - r, sq = files[file] + rank, p = c.get(sq);
    const cls = ['sq', (file + rank) % 2 === 0 ? 'dk' : '', sq === sel ? 'sel' : '', last && last.includes(sq) ? 'last' : '', hint && hint.includes(sq) ? 'hint' : '',
      targets && targets[sq] ? (p ? 'cap' : 'dot') : ''].filter(Boolean).join(' ');
    h += '<button type="button" class="' + cls + '" data-sq="' + sq + '" aria-label="' + sq + (p ? ' ' + (p.color === 'w' ? 'white' : 'black') + ' ' + PIECE[p.type.toUpperCase()] : '') + '">' +
      (p ? '<img src="pieces/' + p.color + p.type.toUpperCase() + '.svg" alt="">' : '') +
      (r === 7 ? '<span class="co f">' + files[file] + '</span>' : '') + (f === 0 ? '<span class="co r">' + rank + '</span>' : '') + '</button>';
  }
  return h;
}
// What the puzzle is about: only said when asked for, or once it is solved
function theme() {
  const p = pState.p, t = TARGETS[p.t], el = $('pTheme');
  if (!el) return;
  el.innerHTML = '<b>' + (t ? t.no + '. ' + t.name : p.cat) + '.</b> ' + (t ? t.clue : p.m.mateMissed ? 'There is a checkmate to be found.' : p.m.before >= 80 ? 'You were winning here. Find the move that keeps it that way.' : 'None of the seven targets this time: look for the strongest, safest move.');
  el.hidden = false;
  $('pHint').disabled = true;
}
const better = (p, prev) => '<b>' + (p.g.color === 'white' ? 'White' : 'Black') + ' to move.</b> ' + (prev ? esc(p.g.opp) + ' just played <b>' + esc(prev.san) + '</b> (marked on the board). ' : '') + 'Find a ' + (p.gave ? 'safer' : 'better') + ' move than the one you played.';
function renderPuzzles() {
  PUZZLES = buildPuzzles();
  const out = $('puzzleOut');
  if (!PUZZLES.length) {
    out.innerHTML = '<p class="empty">' + (GAMES.some((g) => ANALYSIS[g.id]) ? 'No puzzles yet: the checked games had no clear missed chances.' : 'Puzzles from your own games appear here. Tap <b>Check new games</b> to find them.') + '</p>';
    return;
  }
  const first = !pState, there = (id) => PUZZLES.find((x) => x.id === id);
  if (!PUZZLES.some((x) => !!x.gave === pGave) || (first && !there(pNow) && !PUZZLES.some((x) => !!x.gave === pGave && toDo(x)) && PUZZLES.some(toDo))) pGave = !pGave;
  if (!there(pNow) && !PUZZLES.some((x) => inFilter(x) && toDo(x))) pFilter = 'all';
  const kind = PUZZLES.filter((x) => !!x.gave === pGave), left = kind.filter(toDo), order = kind.filter(inFilter), list = order.filter(toDo), gaveN = PUZZLES.filter((x) => x.gave && toDo(x)).length, both = kind.length < PUZZLES.length;
  const scrolled = out.querySelector('.chips') ? out.querySelector('.chips').scrollLeft : 0, solved = kind.filter((x) => SOLVED[x.id]).length, p = order.find((x) => x.id === pNow) || list[0];
  // From the one on show to the nearest that is still to do, round and round
  const move = (by) => { const at = order.indexOf(p); for (let k = 1; k <= order.length; k++) { const x = order[(at + by * k + order.length * 2) % order.length]; if (x !== p && toDo(x)) { pNow = x.id; renderPuzzles(); return; } } pNow = null; renderPuzzles(); };
  const n = (k) => left.filter((x) => (k === 'other' ? !x.t : x.t === k)).length, chip = (k, inner, cls) => '<button type="button" class="chip' + (cls || '') + (pFilter === k ? ' on' : '') + '" data-chip="' + k + '" aria-pressed="' + (pFilter === k) + '">' + inner + '</button>', t = TARGETS[pFilter];
  const chips = '<h2 id="targets">' + (pGave ? 'What did you give away?' : 'What did you miss?') + '</h2>' + (both ? '<div class="seg" role="group" aria-label="Which puzzles">' + [[false, 'Missed'], [true, 'Gave away']].map(([k, name]) => '<button type="button" data-pgave="' + (k ? 1 : 0) + '" aria-pressed="' + (k === pGave) + '">' + name + ' · ' + (k ? gaveN : PUZZLES.filter(toDo).length - gaveN) + '</button>').join('') + '</div>' : '') + '<div class="chips">' + chip('all', '<span>All</span><span>' + left.length + '</span>', ' all') + Object.entries(TARGETS).filter(([k]) => n(k) || pFilter === k).map(([k, x]) => chip(k, '<span class="tno">' + x.no + '</span><span>' + x.name + '</span><span>' + n(k) + '</span>')).join('') + (n('other') ? chip('other', '<span>Other</span><span>' + n('other') + '</span>', ' all') : '') + '</div>' +
    (t ? '<p class="aim">' + t.what + ' <b>Try this:</b> ' + t.tip + '</p>' : '');
  const row = (x) => '<button type="button" class="tgame" data-focus="' + esc(x.id) + '"><span>' + (SOLVED[x.id] ? '✓ ' : '') + day(x.g.date) + ' · against ' + esc(short(x.g)) + '</span><span class="note">move ' + (Math.floor(x.m.ply / 2) + 1) + ', you played <b>' + esc(x.m.san) + '</b></span></button>';
  const put = solved ? '<button type="button" class="linky" id="pOld">' + (pSolved ? 'Hide the solved ones' : 'Show the ' + solved + ' solved') + '</button>' : '';
  const wire = () => {
    for (const b of out.querySelectorAll('[data-chip]')) b.onclick = () => { pFilter = b.getAttribute('data-chip'); pNow = null; renderPuzzles(); };
    for (const b of out.querySelectorAll('[data-pgave]')) b.onclick = () => { pGave = b.getAttribute('data-pgave') === '1'; pFilter = 'all'; pNow = null; pState = pState || {}; renderPuzzles(); };
    for (const b of out.querySelectorAll('[data-focus]')) b.onclick = () => openPuzzle(b.getAttribute('data-focus'), true);
    if ($('pOld')) $('pOld').onclick = () => { pSolved = !pSolved; if (!pSolved) pNow = null; renderPuzzles(); };
  };
  if (!p) {   // nothing left here
    pState = {}; pNow = null;
    out.innerHTML = chips + '<div class="card"><h3 style="margin:0">All solved!</h3><p>' + (PUZZLES.some(toDo) ? 'Nothing left to do here. The other list still has some.' : 'You have solved every puzzle. New games bring new ones.') + '</p>' + put + '</div>';
    wire();
    return;
  }
  const prev = moveBefore(p.id);
  pNow = p.id;
  out.innerHTML = chips + '<div class="puzzle"><div><div class="board" id="board"></div></div><div class="card">' +
    '<div class="row" style="justify-content:space-between"><h3 style="margin:0">' + (list.includes(p) ? 'Puzzle ' + (list.indexOf(p) + 1) + ' of ' + list.length : 'A puzzle you have solved') + '</h3>' +
    '</div>' +
    (SOLVED[p.id] ? '<p style="margin:10px 0 4px"><span class="tag" style="margin:0">solved</span></p>' : '') +
    '<p id="pAsk">' + (p.gave ? 'You played <b>' + esc(p.m.san) + '</b> (marked on the board). Now be the other player. <b>What is their best move?</b>' : better(p, prev)) + '</p>' +
    '<p class="note">From your game vs ' + esc(p.g.opp) + ', ' + day(p.g.date) + ' (' + (SPEED[p.g.speed] || '') + ', move ' + (Math.floor(p.m.ply / 2) + 1) + '). You played <b>' + esc(p.m.san) + '</b>, which took your winning chances from ' + p.m.before + '% to ' + p.m.after + '%. <button type="button" class="linky" id="pGame">See it in the game</button></p>' +
    '<div class="verdict" id="verdict" aria-live="polite"></div><p class="p-hint" id="pTheme" aria-live="polite" hidden></p>' +
    '<div class="row p-row"><button class="btn ghost" type="button" id="pPrev">Previous</button><button class="btn ghost" type="button" id="pHint">Hint</button><button class="btn ghost" type="button" id="pShow">Show answer</button><button class="btn" type="button" id="pNext">Next</button></div>' +
    '<p class="note">Solved ' + solved + ' of ' + kind.length + '. ' + (put ? put + ' ' : '') + 'Tap a piece, then where it should go.</p></div></div><details class="more"><summary>Choose by game (' + list.length + ')</summary>' + list.map(row).join('') + '</details>';
  if (scrolled) out.querySelector('.chips').scrollLeft = scrolled;
  const from = p.gave ? [p.m.played.slice(0, 2), p.m.played.slice(2, 4)] : prev ? [prev.from, prev.to] : null, goal = p.gave || p.m;
  pState = { p, goal, fen: goal.fen, sel: null, targets: null, last: from, prev: from, before: prev, hint: null, done: false };
  drawPuzzle();
  wire();
  $('pGame').onclick = () => seeGame(p.g, p.m.ply + (pState.goal.danger ? 1 : 0));   // the position on the board now
  $('pHint').onclick = theme;
  $('pPrev').onclick = () => move(-1);
  $('pNext').onclick = () => move(1);
  $('pShow').onclick = () => {
    if (pState.wait) return;
    const goal = pState.goal, b = goal.best, c = new Chess(goal.fen);
    let san = b;
    try { san = c.move({ from: b.slice(0, 2), to: b.slice(2, 4), promotion: b[4] || 'q' }).san; } catch (e) { /* keep UCI */ }
    Object.assign(pState, { hint: [b.slice(0, 2), b.slice(2, 4)], fen: goal.fen, last: pState.prev, sel: null, targets: null });
    drawPuzzle();
    say(goal.danger ? 'They would play ' + san + '. Try it on the board, then find a safer move.' : 'The engine\'s move: ' + san, '');
  };
}
function drawPuzzle() {
  const s = pState, el = $('board');
  if (!el) return;
  el.innerHTML = boardHtml(s.fen, s.p.g.color === 'black', s.sel, s.targets, s.last, s.hint);
  el.onclick = (e) => { const b = e.target.closest('[data-sq]'); if (b) tapSquare(b.getAttribute('data-sq')); };
}
function say(text, cls) { const v = $('verdict'); v.textContent = text; v.className = 'verdict' + (cls ? ' ' + cls : ''); }
// The opponent's move just before a mistake, with the position it was played in; id is "<game>:<ply>"
function moveBefore(id, games = GAMES) {
  const at = plyOf(id), g = at && games.find((x) => x.id === at.game), ply = at && at.ply;
  if (!g || !(ply > 0)) return null;
  const c = new Chess();
  try {
    for (let i = 0; i < ply - 1; i++) c.move(g.moves[i]);
    const fen = c.fen(), m = c.move(g.moves[ply - 1]);
    return { from: m.from, to: m.to, san: m.san, fen };
  } catch (e) { return null; }
}
// Asks the checking engine. One that has died (a phone short of memory) never answers, so a new one is started and asked once more
async function ask(fen, depth, again) {
  const e = checker = checker || new Engine();
  try { return await Promise.race([e.evaluate(fen, depth), e.died]); } catch (x) {
    e.w.terminate(); if (checker === e) checker = null;
    if (again) throw x;
    return ask(fen, depth, true);
  }
}
// Another move can be just as good as the engine's: ask Stockfish about the position after it
async function judge(m, color, fenAfter) {
  const look = async (fen) => { const r = endEval(fen) || await ask(fen, DEPTH); return r.mate != null ? { mate: r.mate } : { cp: r.cp }; };
  const mine = color === 'white' ? 'w' : 'b', me = m.danger ? (mine === 'w' ? 'b' : 'w') : mine, r = await look(fenAfter), w = winPct(r, me);
  const mates = (e) => e.mate != null || Math.abs(e.cp) >= 1e5;   // or checkmate on the board
  if (!m.danger && m.mateMissed && !mates(r)) {   // a checkmate was there to be found: a quiet move that merely stays far ahead isn't it, if the same look sees the mate after the best move
    const b = new Chess(m.fen);
    b.move({ from: m.best.slice(0, 2), to: m.best.slice(2, 4), promotion: m.best[4] });
    const top = await look(b.fen());
    if (mates(top)) { const far = await ask(fenAfter, DEPTH + 8); return { w, ok: far.mate != null && winPct({ mate: far.mate }, me) === 100 && Math.abs(far.mate) <= Math.abs(top.mate || 0) + 1 }; }   // another mate about as quick, only harder to see, is as good
  }
  if (!m.danger) return { w, ok: w >= Math.min(m.before, 99) - 5 || (m.mateMissed && w === 100) };
  // What was given away has to be found: once a side is winning, any quiet move keeps its winning chances, so this one must
  // be worth about as much as the best, to within a pawn, both looked at equally deep. close: good for them, but not the best
  const c = new Chess(m.fen), worth = (e) => (me === 'w' ? 1 : -1) * (e.mate != null ? (e.mate > 0 ? 1e4 : -1e4) : e.cp);
  c.move({ from: m.best.slice(0, 2), to: m.best.slice(2, 4), promotion: m.best[4] });
  const less = worth(await look(c.fen())) - worth(r);
  return { w, close: w >= 65 && less <= 300, ok: less <= 80 };
}
// What comes after a good move: the other side's best answer, and then the best move for this player again. Null if the
// game is over by then, or only one move is possible, so there is nothing to find.
async function follow(color, fen) {
  if (endEval(fen)) return null;
  const me = color === 'white' ? 'w' : 'b', c = new Chess(fen), r = await ask(fen, DEPTH + 4);
  if (!r.best) return null;
  const m = c.move({ from: r.best.slice(0, 2), to: r.best.slice(2, 4), promotion: r.best[4] }), at = c.fen();
  if (endEval(at) || c.moves().length < 2) return null;
  const n = await ask(at, DEPTH + 4);
  if (!n.best) return null;
  const w = winPct(n.mate != null ? { mate: n.mate } : { cp: n.cp }, me);
  return { fen: at, reply: { from: m.from, to: m.to, san: m.san }, best: n.best, before: Math.round(w), mateMissed: n.mate != null && w === 100 };
}
async function tapSquare(sq) {
  const s = pState, g = s.goal;
  if (s.done || s.wait) return;
  const c = new Chess(s.fen), again = () => { s.wait = true; setTimeout(() => { if (pState === s && !s.done) { s.wait = false; s.fen = g.fen; s.last = s.prev; drawPuzzle(); } }, 1400); };
  if (s.sel && s.targets && s.targets[sq]) {
    const mv = s.targets[sq];
    const promo = mv.promotion ? (g.best.slice(0, 4) === mv.from + mv.to && g.best[4] ? g.best[4] : 'q') : undefined;
    const done = c.move({ from: mv.from, to: mv.to, promotion: promo });
    const uci = done.from + done.to + (done.promotion || '');
    const fenAfter = c.fen();
    s.fen = fenAfter; s.sel = null; s.targets = null; s.hint = null; s.last = [done.from, done.to];
    drawPuzzle();
    if (uci === g.best) return g.danger ? seen(s, done) : solved('Correct! That\'s the engine\'s best move.');
    if (uci === g.played) {   // the move from the game is the mistake itself
      say('That\'s the move you played in the game. Look for something ' + (s.p.gave ? 'safer.' : 'better.'), 'no');
      return again();
    }
    say('Checking…', '');
    s.wait = true;
    let seenAs = null;
    try { seenAs = await judge(g, s.p.g.color, fenAfter); } catch (e) { /* no engine */ }
    if (pState === s && !seenAs) { s.wait = false; say('The engine couldn\'t check that move. Try again.', ''); return again(); }
    if (!seenAs) return;
    const { w, ok, close } = seenAs;
    if (pState !== s) return;   // another puzzle was opened meanwhile
    s.wait = false;
    if (ok) return g.danger ? seen(s, done) : solved('Correct! ' + done.san + ' is as good as the engine\'s move.');
    say(g.danger ? done.san + (close ? ' is good for them, but they have something even better.' : ' isn\'t it. Try again.') : done.san + ' isn\'t it: your winning chances would be ' + Math.round(w) + '%. Try again.', 'no');
    return again();
  }
  const p = c.get(sq);
  if (p && p.color === c.turn()) {
    s.sel = sq; s.targets = {};
    for (const m of c.moves({ square: sq, verbose: true })) s.targets[m.to] = m;
  } else { s.sel = null; s.targets = null; }
  drawPuzzle();
}
// What was given away has been found. Back to before the move, for a safer one
function seen(s, done) {
  const { p, before } = s, theirs = p.g.moves[p.m.ply + 1];
  s.wait = true;
  say('Yes! They could ' + trickOf(s.goal, done) + '.' + (!theirs ? '' : theirs === p.gave.san ? ' And in the game they did.' : ' In the game they missed it.'), 'ok');
  setTimeout(() => {
    if (pState !== s) return;
    const from = before ? [before.from, before.to] : null;
    Object.assign(s, { goal: p.m, fen: p.m.fen, last: from, prev: from, sel: null, targets: null, hint: null, wait: false });
    $('pAsk').innerHTML = 'Now go back to before you played <b>' + esc(p.m.san) + '</b>. ' + better(p, before);
    say('Step 2 of 2', '');
    drawPuzzle();
  }, 2600);
}
function solved(text) {
  pState.done = true;
  SOLVED[pState.p.id] = Date.now();
  store.set('solved', SOLVED);
  say(text, 'ok');
  theme();
}

/* ---------------- Start-up ---------------- */

let review = null, scan = null;
try { review = initReview({ $, esc, Engine, stayAwake, boardHtml, endEval, idb, store, laptop: isLaptop(), games: () => GAMES, short, other: (t) => scan.other(t), scanning: () => !!scan && scan.scanning(), shown: () => { if (scan) scan.hide(); }, saved: reviewsChanged, said: (text, share) => { if (checking) drawBar(text, share); } }); } catch (e) { console.error(e); freshPage(); }   // loading games must work even if this can't
let hunt = null, lab = null;
try { scan = initScan({ $, open: (fen, black) => { review.openPosition(fen, black); $('rvOut').scrollIntoView(); }, cover: (on) => { if (on) review.pause(); $('rvOut').hidden = on || !review.state(); $('rvSetup').classList.toggle('folded', on || !!review.state()); if (!on) review.resume(); } }); $('scBack').onclick = () => scan.back(); } catch (e) { console.error(e); freshPage(); }   // a puzzle from paper
try {
  hunt = initHunt({ gold: {   // this week's three golden monsters: the puzzles of the weekly target
    now: () => { const f = store.get('focus', null); return f && f.v === 2 && f.week === weekOf(Date.now()) && TARGETS[f.theme] ? { week: f.week, theme: f.theme, ids: f.ids, got: (store.get('gold', {})[f.week] || { got: {} }).got } : null; },
    won: (id, first) => { const f = store.get('focus', null), all = store.get('gold', {}), w = all[f.week] || { theme: f.theme, n: f.ids.length, got: {} }; if (!w.got[id]) w.got[id] = { at: Date.now(), first }; all[f.week] = w; store.set('gold', all); if (first) store.set('run', bonus(store.get('run', null))); return f.ids.filter((x) => !w.got[x]).length; },
    weeks: () => Object.entries(store.get('gold', {})).filter(([, w]) => Object.keys(w.got).length >= (w.n || 3) && TARGETS[w.theme]).sort((x, y) => (x[0] < y[0] ? 1 : -1)) },
    limit: {   // how the hunt asks about its limit
    closed: () => closed(store.get('guard', null), store.get('run', null)),
    left: () => { const g = guardNow(); return g && g.on ? Math.max(0, g.limit - soFar(store.get('run', null))) : null; },
    count: () => store.set('run', caughtOne(guardNow(), store.get('run', null))),
    open: async (text) => { const wrong = await checkPassword(text); if (!wrong) { store.set('run', opened(store.get('run', null) || {}, Date.now(), dayKey(Date.now()))); drawPeople(); drawLimit(); } return wrong; } },
    gate: { asleep: () => sleeping(), looking: () => !!checking, blind: () => { const u = store.get('user', null); return !u || (!u.cc && !signedIn()); } },   // blind: this device isn't signed in to Lichess, so it can't see new games itself   // today's game first: the caves wait for it
    $, esc, store, boardHtml, judge, follow, before: moveBefore, caught: MONSTERS,
    // The others' monsters. While somebody's own caves are closed, or wait for their game of the day, nobody else opens them either
    family: async () => (await Promise.all(people.list.filter((p) => p.id !== WHO).map(async (p) => { const g = await idb.get('games', p.id), gu = store.get('guard', null, p.id), run = store.get('run', null, p.id), day = dayKey(Date.now()); return { shut: closed(gu, run) || asleep(gu, run, !!(g && g.games && g.games.some((x) => dayKey(x.date) === day)), day), name: p.name, games: g && g.games ? g.games.filter(counts) : [], analysis: store.get('analysis', {}, p.id) }; }))).filter((p) => !p.shut && p.games.some((g) => p.analysis[g.id])), trophies: TROPHIES, games: () => GAMES, analysis: () => ANALYSIS, busy: () => running, recent: recentOnly, search: () => analyseRecent(20), setup: () => { openTab('report'); openSettings(true); showSetup(true); }, leave: () => { store.set('tab', 'report'); openTab('report'); window.scrollTo(0, 0); },
    name: () => { const n = (people.list.find((p) => p.id === WHO) || {}).name || ''; return /^Player 1$/.test(n) ? '' : n; },
    videos: { count: () => listOf(store.get('videos', {})).length, left: () => listOf(store.get('videos', {})).filter((v) => !v.seen).length, page: () => videoPage(store.get('videos', {}), esc), seen: (id) => setVideo(id, (v) => v && { ...v, seen: v.seen ? 0 : Date.now() }) },   // lessons to watch
    wake: {   // the day's game has come in: once a day on each device, the monsters wake up with a fanfare
      due: () => gameFirst(store.get('guard', null)) && playedToday() && store.get('woke', '') !== dayKey(Date.now()),
      note: () => { const x = myStreak(); return wakeNote(x.s, x.fresh, extraToday()); },
      done: () => { store.set('woke', dayKey(Date.now())); seenMedals(); } },
    streak: { strip: () => { if (!GAMES.length) return ''; const x = myStreak(); return streakStrip(x.s, x.log, x.today, x.fresh, extraToday(), nudge()); }, today: todayNote, page: () => streakHtml(true), seen: seenMedals, family: familyStreaks },
    solved: (id) => { SOLVED[id] = SOLVED[id] || Date.now(); store.set('solved', SOLVED); } });
} catch (e) { console.error(e); freshPage(); }
function showAll() {
  renderReport(GAMES); renderMistakes();
  if (pState && pState.p && GAMES.some((g) => g.id === pState.p.g.id) && $('tab-practise').classList.contains('on')) puzzlesOld = true; else renderPuzzles();   // never in the middle of a puzzle
  if (review) review.fillPick(); if (hunt) hunt.draw();
}
// once games are loaded, the form folds to one line (it takes the whole screen on a phone)
function showSetup(open, text) {
  $('setupCard').hidden = !open;
  $('setupSummary').hidden = open;
  if (text) $('summaryText').textContent = text;
}
const many = (n) => n + ' game' + (n === 1 ? '' : 's');
function summary(at) {
  const cc = $('cc').value.trim(), li = $('li').value.trim();
  return [cc ? 'Chess.com: ' + cc : '', li ? 'Lichess: ' + li : ''].filter(Boolean).join(' · ') + ' · ' + many(GAMES.length) + ', loaded ' + day(at);
}
// A box can hold several usernames ("name1, name2"): one player, several accounts
const accounts = (text) => { const seen = new Set(); return String(text || '').split(/[\s,;]+/).filter((x) => x && !seen.has(x.toLowerCase()) && seen.add(x.toLowerCase())); };
const same = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase();
async function loadGames(quiet) {   // quiet: only fetch what is newer than the games already here; returns what went wrong
  if (!quiet) for (const id of ['cc', 'li']) $(id).value = accounts($(id).value).join(', ');
  const kept = quiet && store.get('user', null), cc = kept ? kept.cc || '' : $('cc').value.trim(), li = kept ? kept.li || '' : $('li').value.trim(), max = kept ? String(kept.max || 300) : $('max').value, want = wanted(max);   // by itself it goes by the names that were saved: something half typed may be in the boxes
  if (!cc && !li) { $('loadStatus').textContent = 'Type at least one username.'; return []; }
  const was = store.get('user', null);
  if (!quiet || !was || was.cc !== cc || was.li !== li) store.set('user', { cc, li, max, at: Date.now() });
  $('load').disabled = true;
  const say2 = (t) => { $('loadStatus').textContent = t; if (checking) drawBar(t + '…'); };
  $('liSign').hidden = true;
  const before = await idb.get('games'), got = before && before.games ? before.games.filter((g) => played(g) && counts(g)) : [], problems = [];
  const mine = flight = new AbortController();
  let fresh = 0, slip = false;
  const jobs = [...accounts(cc).map((u) => ['Chess.com', loadChessCom, u]), ...accounts(li).map((u) => ['Lichess', loadLichess, u])];
  for (const [name, fn, user] of jobs) {   // one at a time, as both sites ask
    try {
      const here = quiet && before && before.games ? before.games.filter((g) => g.src === name && same(g.me || (name === 'Lichess' ? before.li : before.cc), user)) : [];
      const none = store.get('none', {}), k = name + ':' + user.toLowerCase() + ':' + max, asked = Date.now(); let skipped = false;   // an account that had no such games at all: from then on, only what is newer
      const list = await fn(user, here.length ? { max: Infinity, since: Math.max(...here.map((g) => g.date)) - 6e4 } : quiet && none[k] ? { max: Infinity, since: none[k] - 864e5 } : { ...want, skip: (why) => { problems.push(why); skipped = true; } }, say2);
      if (skipped && before && before.games) got.push(...before.games.filter((g) => g.src === name && same(g.me || (name === 'Lichess' ? before.li : before.cc), user) && counts(g)));
      if (!list.length && !here.length && !skipped) store.set('none', { ...store.get('none', {}), [k]: none[k] || asked });
      for (const g of list) g.me = user;
      got.push(...list, ...here.filter(counts));
      fresh += list.length + here.length;
    } catch (e) {
      // one account failing must not lose what it gave last time
      if (before && before.games) got.push(...before.games.filter((g) => g.src === name && same(g.me || (name === 'Lichess' ? before.li : before.cc), user) && counts(g)));
      if (e instanceof NeedsSignIn) { $('liSign').hidden = false; account(); }
      // a network or security block (no answer at all) shows up as a TypeError from fetch
      const why = mine.signal.aborted ? 'Stopped before all games were in' : e instanceof TypeError ? name + ' couldn\'t be reached from this browser just now (no connection, or it\'s blocking this network); try again later' : e.message;
      if (/has no player called/.test(why) && !(was && accounts(name === 'Lichess' ? was.li : was.cc).some((x) => same(x, user)))) slip = true;   // a new name that nobody has
      if (!problems.includes(why)) problems.push(why);
    }
  }
  const newest = () => { const ids = new Set(); return got.sort((a, b) => b.date - a.date).filter((g) => !ids.has(g.id) && ids.add(g.id)); };   // a game between two of the player's own accounts comes twice: keep one
  // Fewer than fifty in those months: fetch the latest fifty, whenever they were played. Someone who hasn't played that many is asked about once a week.
  if (want.since && !problems.length && newest().length < LATEST && !(quiet && Date.now() - (store.get('topped', 0) || 0) < 7 * 864e5)) {
    try {
      for (const [, fn, user] of jobs) { const list = await fn(user, { max: LATEST, since: 0 }, say2); for (const g of list) g.me = user; got.push(...list); fresh += list.length; }
      store.set('topped', Date.now());
    } catch (e) { console.warn('Older games didn\'t come this time', e); }   // what is here will do; it asks again next time
  }
  if (flight === mine) flight = null;   // a Stop later on is not for what is fetched after this
  const now = await idb.get('games');   // sync may have brought games meanwhile
  if (now && now.games && now.at !== (before || {}).at) got.push(...now.games.filter((g) => counts(g) && (played(g) || jobs.some(([name, , user]) => name === g.src && same(g.me, user)))));
  $('load').disabled = false;
  if (!quiet && was && (was.cc !== cc || was.li !== li)) {
    if (slip) store.set('user', { ...was, at: Date.now() });   // a slip of the finger: the old names stay
    else if (!fresh && !problems.length) { GAMES = newest(); await idb.set('games', { games: GAMES, at: Date.now(), cc, li }); showAll(); drawBar(''); }   // the games of the old names are not this one's
  }
  if (!fresh) { say2(problems.join('. ') || 'No rapid or classical games of more than 10 moves found' + want.words + '.'); return problems; }
  const next = newest().filter((g, i) => played(g) || (want.since ? i < LATEST || g.date >= want.since : i < want.max));
  if (quiet && next.length === GAMES.length && next.every((g, i) => g.id === GAMES[i].id)) return problems;   // nothing new: nothing to save or draw
  GAMES = next;   // the latest across all accounts
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* optional */ }   // ask the browser not to clear what is saved here when space runs low
  await idb.set('games', { games: GAMES, at: Date.now(), cc, li });
  say2('Loaded ' + many(GAMES.length) + ' just now.' + (problems.length ? ' ' + problems.join('. ') + '.' + (got.length > fresh ? ' Games from last time are still here.' : '') : ''));
  if (!problems.length) { showSetup(false, summary(Date.now())); if (!quiet) openSettings(false); }
  showAll();
  drawBar();
  return problems;
}
/* ---------------- Check new games: load them, and review them ---------------- */

let checking = null;
const settled = async () => { while (taking) await new Promise((ok) => setTimeout(ok, 60)); };
const unreviewed = async (list) => { const all = (await idb.get('reviews')) || { order: [], items: {} }, find = review.finder(all), last = all.order.length >= KEEP ? all.order.map((id) => reviewDay(all.items[id])).sort()[0] : ''; return list.filter((g) => !find(g) && new Date(g.date).toISOString().slice(0, 10) > last); };   // older than all that are kept: there is no room for its review
async function drawBar(text, share) {
  const bar = $('newBar'), u = store.get('user', null);
  bar.hidden = !GAMES.length && !(u && (u.cc || u.li));
  bar.classList.toggle('going', !!checking);
  $('newGo').textContent = checking ? 'Stop' : 'Check new games';
  if (store.full && !checking) text = 'This browser has no room left, so what is new isn\'t being saved on this device.';
  if (share != null) $('newDone').style.width = Math.round(share * 100) + '%';
  if (text != null) { $('newSay').textContent = text; return; }
  if (checking || !GAMES.length || !review) return;
  const left = (await unreviewed(GAMES)).length;
  if (!checking) $('newSay').textContent = many(GAMES.length) + (left ? ', ' + left + ' still to review' : ', all reviewed');
}
// One button for everything: fetch the games played since last time, then give the latest ones a smart review, which also
// finds their puzzles and monsters. auto: the app does it by itself on opening, for a few games and without fuss.
async function checkNew(auto) {
  if (checking || busy()) { if (!auto && !checking) drawBar('Something is being checked already.'); return; }
  const u = store.get('user', null);
  if (!u || !(u.cc || u.li)) { if (!auto) { openSettings(true); showSetup(true); } return; }
  const mine = checking = { stop: false }, had = new Set(GAMES.map((g) => g.id)), hid = new Set(hunt ? hunt.hiding() : []);
  let problems = [], n = 0, left = 0;
  store.set('checked', Date.now());
  drawBar('Looking for new games…', 0);
  try {
    problems = await loadGames(true);
    if (hunt) hunt.draw();   // today's game may have come in: the caves open at once, before any reviewing
    if (!$('liSign').hidden && !auto) { openSettings(true); showSetup(true); }   // Lichess wants a sign-in: offer it now, and carry on with the games already here
    const fresh = GAMES.filter((g) => !had.has(g.id)).length, away = auto && ($('tab-review').classList.contains('on') || document.hidden || (hunt && hunt.playing()));   // don't take the board away from someone using it
    const todo = mine.stop || away ? [] : (await unreviewed(auto ? GAMES.slice(0, 5) : GAMES)).slice(0, auto ? 3 : 10);
    if (todo.length) n = await review.reviewGames(todo);
    await settled();
    left = (await unreviewed(GAMES)).length;
    const born = hunt ? hunt.hiding().filter((id) => !hid.has(id)).length : 0, some = (k, w) => k + ' ' + w + (k === 1 ? '' : 's');
    checking = null;
    const words = [had.size && fresh ? some(fresh, 'new game') : had.size ? (problems.length ? '' : 'No new games') : many(GAMES.length), n ? n + ' reviewed' : '', born ? some(worth(born), 'new monster') : '', left ? left + ' still to review' : ''].filter(Boolean).join(', ');
    if (hunt && born && (fresh || n)) hunt.news(born);
    drawBar(problems.length && auto && !fresh && !n ? (mine.stop ? 'Stopped.' : $('liSign').hidden ? 'Not every site could be reached just now.' : 'Lichess wasn\'t checked: this device needs a sign-in (settings).') + (left ? ' ' + left + ' still to review.' : '') : [...problems, words].filter(Boolean).join('. ') + '.', 1);
  } catch (e) { console.error(e); checking = null; drawBar('That didn\'t work. Try again in a minute.', 0); }
}
const onPaper = () => (scan && scan.scanning()) || (review && review.state() && review.state().alone && $('tab-review').classList.contains('on'));   // in the middle of a puzzle from paper
function autoCheck() {   // on opening the app, or coming back to it, at most every half an hour (five minutes until today's game is in)
  const u = store.get('user', null);
  if (onPaper()) return;
  if (!GAMES.length || !u || checking || busy() || document.hidden || navigator.onLine === false || Date.now() - (store.get('checked', 0) || 0) < (playedToday() ? 18e5 : sleeping() ? 6e4 : 3e5)) return;   // sooner while today's game is still to come
  if (!u.cc && !signedIn()) return;   // Lichess needs a sign-in on this device; another one may bring the games by sync
  checkNew(true);
}
// From Practise to that very position in the game's review, and back again
let cameFrom = 0;
function seeGame(g, at) {
  cameFrom = window.scrollY;
  openTab('review');
  $('rvBack').hidden = false;
  window.scrollTo(0, 0);
  review.openGame(g, at).then(() => { if (!$('rvBack').hidden) $('rvBack').scrollIntoView(); });   // straight to the board
}
$('rvBack').onclick = () => { openTab('practise'); window.scrollTo(0, cameFrom); };
function openTab(name) {
  $('rvBack').hidden = true;
  for (const x of document.querySelectorAll('.tabs button')) x.classList.toggle('on', x.getAttribute('data-tab') === name);
  for (const t of document.querySelectorAll('.tab')) t.classList.toggle('on', t.id === 'tab-' + name);
  document.body.classList.toggle('hunting', name === 'hunt');   // the hunt keeps the screen simple
  $('newBar').classList.toggle('off', name === 'review' || name === 'laptop');
  if (name === 'practise' && puzzlesOld) { puzzlesOld = false; renderPuzzles(); }
  if (name === 'report') drawFocus();
  if (name === 'laptop' && lab) lab.draw();
  if (name === 'review' && review) review.shown(); else if (review && review.state() && review.state().alone) review.pause();   // nobody is looking at that board now
  if (name === 'review' && scan) scan.ready();
  if (name === 'hunt' && hunt) hunt.draw();
}
document.querySelector('.tabs').onclick = (e) => {
  const b = e.target.closest('[data-tab]');
  if (!b) return;
  store.set('tab', b.getAttribute('data-tab'));   // each player comes back to the tab they used last
  openTab(b.getAttribute('data-tab'));
};
/* ---------------- Players ---------------- */

const savePeople = () => { try { localStorage.setItem('chesscoach.players', JSON.stringify(people)); } catch (e) { /* private mode */ } };
const busy = () => running || (review && review.busy()) || (lab && lab.running());
function drawPeople() {
  $('players').innerHTML = people.list.map((p) => '<button type="button" class="player' + (p.id === people.now ? ' on' : '') + '" data-player="' + esc(p.id) + '" aria-pressed="' + (p.id === people.now) + '">' + esc(p.name) + '</button>').join('');
  $('actsFor').textContent = 'Settings for ' + ((people.list.find((p) => p.id === WHO) || {}).name || 'this player');
  $('playerActs').innerHTML = '<button type="button" class="player add" data-do="add">+ Add player</button><button type="button" class="player add" data-do="rename">Rename</button>' + (people.list.length > 1 ? '<button type="button" class="player add" data-do="remove">Remove</button>' : '') + '<button type="button" class="player add" data-do="sync">' + (sync && sync.on() ? 'Synced ✓' : 'Sync devices') + '</button><button type="button" class="player add" data-do="limit">Hunt limit: ' + ((store.get('guard', null) || {}).on ? 'on' : 'off') + '</button>';
}
async function wipe(id) {
  const keys = [...PERSONAL].map((k) => keyFor(k, id));
  for (const k of keys) try { localStorage.removeItem('chesscoach.' + k); } catch (err) { /* nothing stored */ }
  await idb.drop(keys);
}
const sameName = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
const cleanName = (t) => String(t || '').trim().slice(0, 24);
function switchTo(id) {   // reopen as the other player: everything on the page then belongs to them
  if (busy() && !checking && !confirm('Games are still being checked. Switch player and stop? What is finished stays saved.')) return;
  people.now = id;
  savePeople();
  location.reload();
}
function openSettings(on) {
  $('settings').hidden = !on;
  document.body.classList.toggle('setting', on);   // the settings have the screen to themselves
  $('gear').setAttribute('aria-expanded', on);
  if (on) window.scrollTo(0, 0);
}
$('gear').onclick = () => openSettings($('settings').hidden);
$('setDone').onclick = () => openSettings(false);
$('players').onclick = $('playerActs').onclick = async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const me = people.list.find((p) => p.id === WHO), what = b.getAttribute('data-do');
  if (!what) { const id = b.getAttribute('data-player'); if (id !== people.now) switchTo(id); return; }
  if (what === 'add') {
    const name = cleanName(prompt('Name of the new player:', ''));
    if (!name || (busy() && !confirm('Games are still being checked. Add a player and stop? What is finished stays saved.'))) return;
    if (people.list.some((p) => sameName(p.name, name))) { alert('There is already a player called ' + name + '.'); return; }
    const id = 'p' + Date.now().toString(36);
    const guard = store.get('guard', null);
    if (guard && guard.on) store.set('guard', { ...guard, at: Date.now() }, id);   // a new player starts with the same limit and password: adding one is no way around it
    people.list.push({ id, name, sid: id + Math.random().toString(36).slice(2, 8), nameAt: Date.now() });
    people.now = id;
    savePeople();
    location.reload();
  } else if (what === 'rename') {
    const name = cleanName(prompt('Name for this player:', me.name));
    if (!name) return;
    if (!/^player 1$/i.test(name) && people.list.some((p) => p !== me && sameName(p.name, name))) {
      if (busy()) { alert('Games are still being checked. Try again when that is done.'); return; }
      if (!confirm('There is already a player called ' + name + '. Combine the two into one? Everything from both is kept, but they can\'t be separated again.')) return;
      me.name = name; me.nameAt = Date.now();
      const all = known(people.list);
      await sync.api.setPeople(mergePeople(all, all));
      if (sync.on()) sync.soon(0);
      return;
    }
    me.name = name; me.nameAt = Date.now(); savePeople(); drawPeople(); if (sync.on()) sync.soon(0);
  } else if (what === 'limit') {
    $('limitCard').hidden = !$('limitCard').hidden;
    drawLimit();
  } else if (what === 'sync') {
    $('syncCard').hidden = !$('syncCard').hidden;
    drawSync();
  } else if (what === 'remove') {
    if (!confirm('Remove ' + me.name + (sync.on() ? ' from ALL your synced devices,' : ' from this device,') + ' with their loaded games, checked mistakes, solved puzzles and saved reviews? This can\'t be undone. Their Lichess and Chess.com accounts are not affected.')) return;
    if (sync.on() && me.sid) people.gone = [...(people.gone || []), me.sid];
    await wipe(me.id);
    people.list = people.list.filter((p) => p !== me);
    people.now = people.list[0].id;
    savePeople();
    location.reload();
  }
};

/* ---------------- The hunt limit (limit.js) ---------------- */

// Checks a grown-up's password. A wrong one makes the next try wait, longer each time, so it can't be guessed by the hour.
async function checkPassword(text) {
  const guard = store.get('guard', null), t = store.get('tries', null) || { n: 0, until: 0 }, wait = Math.ceil((t.until - Date.now()) / 1000);
  if (wait > 0) return 'Too many tries. Wait ' + (wait > 90 ? Math.ceil(wait / 60) + ' minutes' : wait + ' seconds') + ', then try again.';
  if (!guard || (await matches(guard, text))) { store.set('tries', null); return ''; }
  const n = t.n + 1;
  store.set('tries', { n, until: n >= 3 ? Date.now() + 30000 * Math.min(20, 2 ** (n - 3)) : 0 });
  return 'That isn\'t the password.';
}
function drawLimit() {
  const box = $('limitCard'), g = store.get('guard', null), me = people.list.find((p) => p.id === WHO), run = store.get('run', null);
  if (!box || box.hidden || box.contains(document.activeElement)) return;   // not while a password is being typed
  const name = esc(me ? me.name : 'This player'), pick = '<label style="min-width:150px">Close the caves after<select id="liN">' + [4, 6, 8, 10, 15].map((n) => '<option value="' + n + '"' + (n === 6 ? ' selected' : '') + '>' + n + ' monsters</option>').join('') + '</select></label>', field = (id, text) => '<label style="min-width:150px">' + text + '<input id="' + id + '" type="password" autocomplete="off" maxlength="40"></label>';
  box.innerHTML = '<h3>Hunt limit for ' + name + '</h3>' + (g && g.on
    ? '<p style="margin:0 0 6px">On. After ' + limitOf(g) + ' monsters in one go (' + (limitOf(g) + 1) + ' once today\'s game is played) the caves close, and only your password opens them. Each monster takes two puzzles.' + (closed(g, run) ? ' <b>They are closed now.</b>' : '') + '</p><p style="margin:0 0 10px"><b>Today\'s game first: ' + (gameFirst(g) ? 'on' : 'off') + '.</b> ' + (gameFirst(g) ? 'Each day the caves stay shut until ' + name + ' has played a game' + (sleeping() ? '. <b>They are waiting for today\'s game now.</b>' : '.') : 'The hunt is open before the day\'s game.') + '</p><div class="row" style="align-items:flex-end">' + field('liOld', 'Your password') + (closed(g, run) || sleeping() ? '<button class="btn" type="button" data-limit="open">Open the caves' + (sleeping() ? ' for today' : '') + '</button>' : '') + '<button class="btn ghost" type="button" data-limit="first">' + (gameFirst(g) ? 'Hunt without a game first' : 'Today\'s game first') + '</button><button class="btn ghost" type="button" data-limit="off">Turn off the limit</button></div>'
    : '<p style="margin:0 0 10px">After this many monsters in one go the caves close, until you type a password. Choose one ' + name + ' won\'t guess, and not one you use anywhere else.</p><div class="row" style="align-items:flex-end">' + pick + field('liNew', 'New password') + field('liTwo', 'Again') + '<button class="btn" type="button" data-limit="on">Turn on</button></div><label class="check" style="display:flex;gap:8px;align-items:center;margin-top:10px"><input type="checkbox" id="liFirst" checked style="width:20px;height:20px;margin:0;flex:none"> Today\'s game first: the caves stay shut each day until ' + name + ' has played a game</label>') +
    '<p class="note" id="liSay" aria-live="polite"></p>';
}
$('limitCard').onclick = async (e) => {
  const b = e.target.closest('[data-limit]'); if (!b) return;
  const what = b.getAttribute('data-limit'), say2 = (t) => { $('liSay').textContent = t; };
  if (what === 'on') {
    const p = $('liNew').value;
    if (p.length < 4) { say2('Use at least 4 letters or numbers.'); return; }
    if (p !== $('liTwo').value) { say2('The two don\'t match. Type them again.'); return; }
    store.set('guard', await makeGuard(p, +$('liN').value, $('liFirst').checked));
    store.set('run', { n: 0, last: 0, shut: 0, open: Date.now() });
  } else {
    const wrong = await checkPassword($('liOld').value);
    if (wrong) { say2(wrong); $('liOld').value = ''; return; }
    if (what === 'open') store.set('run', opened(store.get('run', null) || {}, Date.now(), dayKey(Date.now())));
    else if (what === 'first') { const g = store.get('guard', null); store.set('guard', { ...g, first: !gameFirst(g), at: Date.now() }); }
    else store.set('guard', { on: false, at: Date.now() });
  }
  if (document.activeElement) document.activeElement.blur();
  drawPeople(); drawLimit();
  if (hunt) hunt.draw();
};

/* ---------------- Sync between devices (sync.js) ---------------- */

const newSid = () => 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const blank = async (p) => !store.get('user', null, p.id) && !Object.keys(store.get('monsters', {}, p.id) || {}).length && !(await idb.get('games', p.id)) && !(await idb.get('reviews', p.id));
let moved = false;
const editing = () => { const u = store.get('user', null) || {}; return !$('settings').hidden && !$('setupCard').hidden && (accounts($('cc').value).join() !== accounts(u.cc).join() || accounts($('li').value).join() !== accounts(u.li).join() || $('max').value !== String(u.max || 300)); };   // usernames being typed
function known(list) {   // these players, as sync.js wants them; acc is every account they have used, to recognise them by
  for (const p of list) {
    const u = store.get('user', null, p.id) || {};
    if (!p.sid) p.sid = newSid();
    p.acc = [...new Set([...(p.acc || []), ...accounts(u.cc).map((x) => 'c:' + x.toLowerCase()), ...accounts(u.li).map((x) => 'l:' + x.toLowerCase())])].sort();
  }
  savePeople();
  return { app: APP, gone: people.gone || [], same: people.same || {}, list: list.map((p) => ({ sid: p.sid, name: p.name, nameAt: p.nameAt || 0, acc: p.acc })).sort((x, y) => (x.sid < y.sid ? -1 : 1)) };
}
async function combine(all) {   // players here who turned out to be one person become one, keeping everything from each
  people.same = all.same;
  for (const p of people.list) if (all.same[p.sid]) p.sid = all.same[p.sid];
  for (const sid of new Set(people.list.map((p) => p.sid))) {
    const them = sid ? people.list.filter((p) => p.sid === sid) : [];
    if (them.length < 2) continue;
    const keep = them.find((p) => p.id === WHO) || them[0];
    for (const p of them) if (p !== keep) {
      await sync.api.setProgress(keep.id, sync.api.progress(p.id), gatherProgress);
      await sync.api.setGames(keep.id, await sync.api.games(p.id), gatherGames);
      await sync.api.setReviews(keep.id, await sync.api.reviews(p.id), mergeReviews);
      await sync.api.setHistory(keep.id, await sync.api.history(p.id), mergeHistory);
      if (people.spare === p.id) delete people.spare;
      people.list = people.list.filter((x) => x !== p);
      savePeople();
      await wipe(p.id);
    }
  }
}
sync = initSync({
  show: () => { drawPeople(); drawSync(); },
  moved: () => moved,
  update(to) {   // this page is older than another device's: fetch the new one, unless something is going on
    if (busy() || (hunt && hunt.playing()) || onPaper()) return;
    let tried = {};
    try { tried = JSON.parse(sessionStorage.getItem('chesscoach.update')) || {}; } catch (e) { /* none */ }
    if (tried.to === to && tried.n >= 2) return;   // it didn't help: the message says what to do
    try { sessionStorage.setItem('chesscoach.update', JSON.stringify({ to, n: tried.to === to ? tried.n + 1 : 1 })); } catch (e) { return; }
    location.reload();
  },
  everyone: () => people.list.map(({ id, sid }) => ({ id, sid })),
  // Who plays here. On a device joining the others, an unused "Player 1" steps aside for the people already there.
  async people(joining) {
    if (joining) {
      const used = [];
      for (const p of people.list) if (!(await blank(p) && /^Player 1$/.test(p.name))) used.push(p);
      people.spare = used.length ? null : people.list[0].id;
      return known(used);
    }
    return known(people.list);
  },
  async setPeople(all) {
    people.gone = all.gone;
    await combine(all);
    for (const r of all.list) {
      const mine = people.list.find((p) => p.sid === r.sid);
      if (mine) { mine.name = r.name; mine.nameAt = r.nameAt; mine.acc = r.acc; } else people.list.push({ id: 'p' + Math.random().toString(36).slice(2, 10), sid: r.sid, name: r.name, nameAt: r.nameAt, acc: r.acc });
    }
    for (const p of people.list.slice()) {
      if (all.gone.includes(p.sid) || (people.spare === p.id && all.list.length)) { people.list = people.list.filter((x) => x !== p); await wipe(p.id); }
    }
    delete people.spare;
    if (!people.list.length) people.list.push({ id: 'p' + Math.random().toString(36).slice(2, 10), name: 'Player 1' });
    if (!people.list.some((p) => p.id === WHO)) { people.now = people.list[0].id; moved = true; }
    savePeople();
    drawPeople();
  },
  progress: (id) => ({ ...store.get('extra', {}, id), ...(id === WHO ? { user: store.get('user', null), solved: { ...SOLVED }, analysis: { ...ANALYSIS }, monsters: { ...MONSTERS }, trophies: { ...TROPHIES }, focus: store.get('focus', null), gold: store.get('gold', {}), guard: store.get('guard', null), run: store.get('run', null), streak: store.get('streak', null), videos: store.get('videos', {}) } : { user: store.get('user', null, id), solved: store.get('solved', {}, id), analysis: store.get('analysis', {}, id), monsters: store.get('monsters', {}, id), trophies: store.get('trophies', {}, id), focus: store.get('focus', null, id), gold: store.get('gold', {}, id), guard: store.get('guard', null, id), run: store.get('run', null, id), streak: store.get('streak', null, id), videos: store.get('videos', {}, id) }) }),
  setProgress(id, x, merge) {
    const all = merge(sync.api.progress(id), x);   // something may have been added here while the other device's was arriving
    const typing = id === WHO && editing();
    quiet = true;
    if (Object.keys(unknown(all)).length) store.set('extra', unknown(all), id);   // saved by a newer version: passed on untouched
    if (id === WHO) { Object.assign(SOLVED, all.solved); Object.assign(ANALYSIS, all.analysis); Object.assign(MONSTERS, all.monsters); Object.assign(TROPHIES, all.trophies); if (all.user && !typing) { $('cc').value = all.user.cc || ''; $('li').value = all.user.li || ''; $('max').value = String(all.user.max || 300); } }
    for (const k of ['user', 'solved', 'analysis', 'monsters', 'trophies', 'focus', 'gold', 'guard', 'run', 'streak', 'videos']) if (all[k]) store.set(k, all[k], id);
    quiet = false;
    if (id === WHO) { redraw(); drawPeople(); drawLimit(); } else if (hunt) hunt.family();
  },
  games: (id) => idb.get('games', id),
  async setGames(id, x, merge) {
    let all = null;
    quiet = true; const saved = idb.update('games', (now) => (all = merge(now, x)), id); quiet = false; await saved;
    if (id !== WHO && hunt) hunt.family();   // their game of the day may have come in
    if (id !== WHO || !all) return;
    GAMES = all.games.filter(counts);
    if (GAMES.length && !editing()) showSetup(false, summary(all.at));
    redraw();
  },
  history: async (id) => (await idb.get('history', id)) || {},
  async setHistory(id, x, merge) {
    let all = null;
    quiet = true; const saved = idb.update('history', (now) => (all = merge(now || {}, x)), id); quiet = false; await saved;
    if (id === WHO && all) { Object.assign(HISTORY, all); drawLong(); } else if (all) drawVersus();
  },
  reviews: async (id) => (await idb.get('reviews', id)) || { order: [], items: {} },
  async setReviews(id, x, merge) {
    quiet = true; const saved = idb.update('reviews', (now) => merge(now || { order: [], items: {} }, x), id); quiet = false; await saved;
    if (id === WHO && review) review.refresh();
  },
});
if (isLaptop() && review) {   // a computer: offer its full power
  $('labTab').hidden = false;
  lab = initLab({ $, esc, store, idb, Engine, stayAwake, counts, short, kit: review.kit, who: WHO, people: () => people.list.map(({ id, name }) => ({ id, name })), busy, refresh: () => review.refresh(),
    signIn: () => signIn({}), needsSignIn: (e) => e instanceof NeedsSignIn, since: (choice) => wanted(choice).since,
    // A player's games from before the ones in the lists, for the long-term statistics
    async older(p, since, progress) {
      const u = store.get('user', null, p.id) || {}, got = [], ids = new Set(), here = await idb.get('games', p.id), first = new Set(here && here.games ? recentOnly(here.games).map((g) => g.id) : []);   // the recent ones in the list get proper reviews
      let failed = null;
      for (const [fn, names] of [[loadLichess, accounts(u.li)], [loadChessCom, accounts(u.cc)]]) for (const name of names) {
        let list = [];
        try { list = await fn(name, { max: Infinity, since, skip: (why) => { failed = failed || new Error(why); } }, progress); } catch (e) { failed = e instanceof NeedsSignIn || !failed ? e : failed; }
        for (const g of list) { if (first.has(g.id) || ids.has(g.id)) continue; ids.add(g.id); got.push({ src: g.src, id: g.id, url: g.url, date: g.date, color: g.color, myRating: g.myRating, oppRating: g.oppRating, opp: g.opp, result: g.result, how: g.how, speed: g.speed, opening: g.opening, openingFull: g.openingFull, moves: g.moves, clocks: g.clocks, base: g.base, inc: g.inc, me: name }); }
      }
      return { games: got.sort((x, y) => y.date - x.date), failed };
    },
    record: (g, it, r) => ({ ...recordOf(g, it, summarise(g, it)), ...(r ? { s: momentsOf(g, r, strength(it)) } : {}) }), recorded: (id, g, r) => { if (id === WHO) { HISTORY[g.id] = stronger(HISTORY[g.id], r); drawLong(); } },
    quietly: (fn) => { quiet = true; try { return fn(); } finally { quiet = false; } }, send: () => sync.soon(0), synced: () => sync.on() });
}
const redraw = () => { if (GAMES.length && !running) showAll(); else if (hunt) hunt.draw(); };
const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : day(t); };
let adding = false;
function drawSync() {
  const box = $('syncCard'); if (!box || box.hidden) return;
  const s = sync.status();
  if (!sync.supported()) { box.innerHTML = '<h3>Sync devices</h3><p>This browser is too old to sync. Please update it.</p>'; return; }
  if (s.status === 'off') {
    if ($('syncKey') && !s.words) return;   // don't wipe a key that is being typed
    box.innerHTML = '<h3>Sync devices</h3><p style="margin:0 0 8px">Keep every player\'s monsters, puzzles, reviews and games the same on all your devices. They are kept in your own private GitHub storage, <b>li-chess-data</b>. You make one key, once; other devices just scan a code.</p>' +
      '<ol style="margin:0 0 10px;padding-left:20px"><li><a href="' + esc(KEY_PAGE) + '" target="_blank" rel="noopener">Open GitHub\'s key page</a> (already filled in).</li><li>Under <b>Repository access</b>, choose <b>Only select repositories</b> and pick <b>li-chess-data</b>.</li><li>Tap <b>Generate token</b>, then copy it.</li><li>Paste it here (or paste the link copied from another device):</li></ol>' +
      '<div class="row"><input id="syncKey" type="password" autocomplete="off" placeholder="github_pat_…" style="flex:1 1 200px;width:auto;margin:0"><button class="btn" type="button" data-sync="connect">Connect</button></div>' + (s.words ? '<p class="bad" style="margin:8px 0 0">' + esc(s.words) + '</p>' : '');
    return;
  }
  const mine = people.list.find((p) => p.id === WHO), n = GAMES.length;
  const line = s.status === 'busy' ? 'Syncing…' : s.status === 'idle' ? 'Last synced ' + (s.last ? ago(s.last) : 'never') + '.' : s.words;
  let h = '<h3>Sync devices</h3><p style="margin:0 0 10px"' + (s.status === 'trouble' ? ' class="bad"' : '') + '>' + esc(line) + (mine ? ' ' + esc(mine.name) + ' has ' + many(n) + ' and ' + Object.values(MONSTERS).filter((m) => !m.part).length + ' monsters here; your other devices should show the same.' : '') + '</p><div class="row"><button class="btn" type="button" data-sync="now">Sync now</button><button class="btn ghost" type="button" data-sync="add">' + (adding ? 'Hide the code' : 'Add another device') + '</button><button class="btn ghost" type="button" data-sync="off">Stop syncing here</button></div>';
  if (adding) {
    const q = qrcode(0, 'M'); q.addData(joinLink()); q.make();
    h += '<div style="margin-top:14px"><p style="margin:0 0 8px">On the other device, point the camera at this code and open the link.</p><div class="qr">' + q.createSvgTag({ cellSize: 4, margin: 12, scalable: true }) + '</div><div class="row" style="margin-top:10px"><button class="btn ghost" type="button" data-sync="copy">Copy the link instead</button></div><p class="note">This code is the key to your saved progress. Only show it to your own devices, and don\'t post a picture of it.</p></div>';
  }
  box.innerHTML = h;
}
const joinLink = () => location.origin + location.pathname.replace(/index\.html$/, '') + '#sync=' + encodeURIComponent(sync.key());
$('syncCard').onclick = async (e) => {
  const b = e.target.closest('[data-sync]'); if (!b) return;
  const what = b.getAttribute('data-sync');
  if (what === 'connect') { const key = decodeURIComponent($('syncKey').value.trim().replace(/^.*#sync=/, '')); if (!/^(github_pat_|ghp_)\w{20,}$/.test(key)) { alert('That doesn\'t look like a GitHub key. It starts with github_pat_'); return; } await sync.connect(key); }
  else if (what === 'now') sync.now();
  else if (what === 'add') { adding = !adding; drawSync(); }
  else if (what === 'copy') { try { await navigator.clipboard.writeText(joinLink()); b.textContent = 'Copied: open it on the other device'; } catch (err) { prompt('Copy this link:', joinLink()); } }
  else if (what === 'off' && confirm('Stop syncing on this device? What is here stays, and your other devices carry on.')) { adding = false; sync.leave(); }
};

function account() {
  $('liAccount').hidden = !signedIn();
  $('liName').textContent = 'Signed in to Lichess' + (signedInAs() ? ' as ' + signedInAs() : '');
}
$('liSign').onclick = () => { $('loadStatus').textContent = 'Opening Lichess…'; signIn({ load: true }); };
$('liOut').onclick = async () => { await signOut(); account(); $('loadStatus').textContent = 'Signed out of Lichess.'; };
$('load').onclick = () => loadGames();
$('newGo').onclick = () => { if (checking) { checking.stop = true; if (flight) flight.abort(); if (review) review.stop(); } else checkNew(false); };
let shownDay = dayKey(Date.now());
const newDay = () => { const k = dayKey(Date.now()); if (k === shownDay) return; shownDay = k; drawStreak(); drawFocus(); if (hunt) { hunt.draw(); hunt.family(); } };   // the app can stay open for days
document.addEventListener('visibilitychange', () => { if (!document.hidden) { newDay(); autoCheck(); } });
setInterval(() => { newDay(); if (sleeping()) autoCheck(); }, 6e4);   // while the hunt waits for today's game, keep looking for it
$('change').onclick = () => showSetup(true);
for (const id of ['cc', 'li']) $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') loadGames(); });
drawPeople();
const lastTab = { mistakes: 'practise', puzzles: 'practise' }[store.get('tab', 'report')] || store.get('tab', 'report');   // two tabs became one
if ($('tab-' + lastTab) && (lastTab !== 'laptop' || lab)) openTab(lastTab);
(async () => {
  const u = store.get('user', null);
  if (u) { $('cc').value = u.cc || ''; $('li').value = u.li || ''; $('max').value = String(u.max || 300); }
  const saved = await idb.get('games');
  Object.assign(HISTORY, (await idb.get('history')) || {});
  if (saved && saved.games) GAMES = saved.games.filter(counts);   // games loaded before these rules may include blitz and short ones
  if (GAMES.length) {
    $('loadStatus').textContent = many(GAMES.length) + ', loaded ' + day(saved.at) + '. Tap Load my games for the latest.';
    showSetup(false, summary(saved.at));
    showAll();
  }
  if (!GAMES.length && !u) { if (sync.on()) $('tab-report').innerHTML = '<p class="empty">Bringing over your games from your other devices…</p>'; else openSettings(true); }   // nothing set up yet: start there
  drawBar();
  account();
  for (const p of people.list) {   // accounts chosen before sync existed have no time: use when their games were loaded, so the newest wins
    const u = store.get('user', null, p.id), g = u && !u.at && (await idb.get('games', p.id));
    if (g && g.at) store.set('user', { ...u, at: g.at }, p.id);
  }
  const join = /^#sync=([\w%]+)$/.exec(location.hash);   // a link or QR code from another of the family's devices
  if (join) {
    history.replaceState(null, '', location.pathname);
    openTab('report');
    openSettings(true);
    $('syncCard').hidden = false;
    await sync.connect(decodeURIComponent(join[1]));
    drawSync();
    if (GAMES.length) openSettings(false);   // everything has arrived: on to the games
  } else if (sync.on()) await Promise.race([sync.now(), new Promise((ok) => setTimeout(ok, 12000))]);   // the other devices may have the new games already
  if (!GAMES.length && !store.get('user', null) && sync.on() && $('settings').hidden) { $('tab-report').innerHTML = '<p class="empty">Enter a Chess.com or Lichess username in the settings, and tap <b>Load my games</b>.</p>'; openSettings(true); showSetup(true); }   // a new player: there is nothing to bring over
  const back = await finishSignIn();   // returning from Lichess's sign-in page
  if (back) {
    account();
    if (!back.ok) { openSettings(true); showSetup(true); $('loadStatus').textContent = back.why; $('liSign').hidden = false; }
    else if (back.then && back.then.load) checkNew(false);
  } else autoCheck();
})();
window.chessCoachDebug = { judge, scan: () => scan && scan.state(), tried: () => review && review.tried(), review: () => review && review.state(), puzzles: () => PUZZLES.map((p) => ({ id: p.id, fen: p.m.fen, best: p.m.best, played: p.m.played, cat: p.cat, id2: p.g.id, gave: p.gave || null })), now: () => pState && { id: pState.p.id, goal: pState.goal, done: pState.done, wait: !!pState.wait } };   // for the tests
// Li Chess can be installed as an app of its own (manifest.webmanifest). Where the browser
// offers that, show a button; it stays hidden once installed, and in browsers that only install from their own menu.
let installEvent = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e; $('install').hidden = false; });
window.addEventListener('appinstalled', () => { installEvent = null; $('install').hidden = true; });
$('install').onclick = async () => {
  if (!installEvent) return;
  installEvent.prompt();
  try { await installEvent.userChoice; } catch (e) { /* closed */ }
  installEvent = null;
  $('install').hidden = true;
};
started = window.liChessStarted = true;
if (/couldn't start/.test($('loadStatus').textContent)) $('loadStatus').textContent = '';
if ('serviceWorker' in navigator) {
  if (!navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', () => { for (const u of new Set([location.origin + location.pathname, ...performance.getEntriesByType('resource').map((x) => x.name).filter((x) => x.startsWith(new URL('./', location.href).href))])) fetch(u).catch(() => {}); }, { once: true });   // what came before it was ready is fetched again, to be kept
  navigator.serviceWorker.register('sw.js').catch(() => {});
}   // offline support
