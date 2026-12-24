// A page for the player's coach, to print or save as a PDF: each of the seven tactical targets, how often it was missed and
// found, and positions to go through together.
import { Chess } from './vendor/chess.js';
import { TARGETS } from './targets.js';

const sum = (list, key) => list.reduce((o, a) => { for (const [k, n] of Object.entries(a[key])) o[k] = (o[k] || 0) + n; return o; }, {});
// analysis: { game id: { d: date, mistakes, f: { target: times found } } }. Every game ever checked counts, also those no longer loaded.
export function tally(analysis) {
  const games = Object.entries(analysis).filter(([, a]) => a.d).map(([id, a]) => ({ id, d: a.d, whole: !!a.f, found: a.f || {}, missed: a.mistakes.filter((m) => m.t && (m.mateMissed || m.before >= 35)).reduce((o, m) => ({ ...o, [m.t]: (o[m.t] || 0) + 1 }), {}) })).sort((a, b) => b.d - a.d);
  const part = (list) => ({ n: list.length, missed: sum(list, 'missed'), found: sum(list, 'found') });
  return { games, all: part(games), last: part(games.slice(0, 10)), before: part(games.slice(10, 20)) };
}
export const rate = (missed, found) => (missed + found ? Math.round(100 * found / (missed + found)) : null);
// The catch rate, for the player's own report: of the chances at each target that mattered, how many were taken
export function catchCard(analysis) {
  const t = tally(analysis), n = (o, k) => o[k] || 0, all = (p) => [p.missed, p.found].map((o) => Object.values(o).reduce((a, b) => a + b, 0)), [m, f] = all(t.all), last = rate(...all(t.last)), before = t.before.n === 10 ? rate(...all(t.before)) : null;
  if (!(m + f)) return '';
  const row = ([k, x]) => { const a = n(t.all.missed, k), b = n(t.all.found, k), r = rate(a, b);
    return '<div class="ca-r' + (r == null ? ' none' : '') + '"><span class="tno">' + x.no + '</span><span class="ca-n"><b>' + x.name + '</b><span class="note">' + (r == null ? 'no chances yet' : b + ' of ' + (a + b) + ' caught') + '</span></span><span class="ca-b" aria-hidden="true"><i style="width:' + (r || 0) + '%"></i></span><b class="ca-p">' + (r == null ? '–' : r + '%') + '</b></div>'; };
  return '<h2>Catch rate</h2><div class="card catch"><p class="tr-say">You catch <b>' + rate(m, f) + '%</b> of the seven targets when it matters: ' + f + ' of ' + (m + f) + '.' + (last != null && before != null ? ' In your last 10 games it was ' + last + '%, against ' + before + '% in the 10 before.' : '') + '</p>' + Object.entries(TARGETS).map(row).join('') + '<p class="note">A chance counts when missing it costs at least 20 points of winning chances. With only a few chances the rate jumps about, so look at the numbers beside it too.</p></div>';
}
const san = (fen, uci) => { try { return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san; } catch (e) { return uci; } };

export function coachPage({ name, analysis, puzzles, accuracy, gold, boardHtml, esc, day }) {
  const t = tally(analysis), num = (o, k) => o[k] || 0, total = (o) => Object.values(o).reduce((a, b) => a + b, 0);
  if (!t.games.length) return '<p class="empty">Nothing to show yet: check some games first.</p>';
  const row = ([k, x]) => { const m = num(t.all.missed, k), f = num(t.all.found, k), a = num(t.last.missed, k), b = num(t.before.missed, k);
    return '<tr><td class="num">' + x.no + '</td><td><b>' + x.name + '</b></td><td class="num"><b>' + m + '</b></td><td class="num">' + f + '</td><td class="num">' + (rate(m, f) == null ? '–' : rate(m, f) + '%') + '</td><td class="num">' + a + '</td><td class="num">' + (t.before.n ? b : '–') + '</td></tr>'; };
  const order = Object.keys(TARGETS).sort((a, b) => num(t.all.missed, b) - num(t.all.missed, a)), show = [];   // examples: the targets missed most, the latest of each, three in all
  for (let k = 0; show.length < 3 && k < 3; k++) for (const key of order) { const p = puzzles.filter((q) => q.m.t === key)[k]; if (p && show.length < 3) show.push(p); }
  const weeks = Object.entries(gold || {}).filter(([, w]) => TARGETS[w.theme]).sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, 8);
  return '<h1>' + esc(name) + ': tactical targets</h1><p>' + t.all.n + ' rapid and classical games, ' + day(t.games[t.games.length - 1].d) + ' to ' + day(t.games[0].d) + (accuracy ? '. Average accuracy ' + accuracy + '%' : '') + '. Made on ' + day(Date.now()) + '.</p>' +
    '<h2>Missed and found</h2><table class="co-t"><tr><th class="num">No.</th><th>Target</th><th class="num">Missed</th><th class="num">Found</th><th class="num">Catch rate</th><th class="num">Missed in last 10 games</th><th class="num">In the 10 before</th></tr>' + Object.entries(TARGETS).map(row).join('') +
    '<tr class="co-s"><td></td><td>All seven</td><td class="num">' + total(t.all.missed) + '</td><td class="num">' + total(t.all.found) + '</td><td class="num">' + (total(t.all.missed) + total(t.all.found) ? Math.round(100 * total(t.all.found) / (total(t.all.missed) + total(t.all.found))) + '%' : '–') + '</td><td class="num">' + total(t.last.missed) + '</td><td class="num">' + (t.before.n ? total(t.before.missed) : '–') + '</td></tr></table>' +
    '<p class="note">A target counts when it mattered: not playing the best move there cost, or would have cost, at least 20 points of winning chances. Giving checkmate counts as found, too. Worked out by Li Chess with Stockfish, one target to a move, so an odd label now and then is to be expected.' + (t.games.some((g) => !g.whole) ? ' Found moves are counted in reviewed games only.' : '') + '</p>' +
    (show.length ? '<h2>To go through together</h2><div class="co-b">' + show.map((p) => '<figure><div class="board">' + boardHtml(p.m.fen, p.g.color === 'black', null, null, null, null) + '</div><figcaption><b>' + TARGETS[p.m.t].no + '. ' + TARGETS[p.m.t].name + '</b><br>' + (p.g.color === 'white' ? 'White' : 'Black') + ' to move. ' + day(p.g.date) + ', against ' + (p.g.oppRating || 'an unrated player') + ', move ' + (Math.floor(p.m.ply / 2) + 1) + '.<br>Played ' + esc(p.m.san) + '. Better: <b>' + esc(san(p.m.fen, p.m.best)) + '</b></figcaption></figure>').join('') + '</div>' : '') +
    (weeks.length ? '<h2>Weekly practice</h2><table class="co-t"><tr><th>Week from</th><th>Target</th><th class="num">Golden puzzles solved</th><th class="num">First time, no clues</th></tr>' + weeks.map(([w, x]) => { const g = Object.values(x.got || {}); return '<tr><td>' + day(new Date(w + 'T12:00').getTime()) + '</td><td>' + TARGETS[x.theme].no + '. ' + TARGETS[x.theme].name + '</td><td class="num">' + g.length + '</td><td class="num">' + g.filter((y) => y.first).length + '</td></tr>'; }).join('') + '</table>' : '');
}
