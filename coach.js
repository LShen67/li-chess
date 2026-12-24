// A page for the player's coach, to print or save as a PDF: each of the seven tactical targets, how often it was missed and
// found, and positions to go through together.
import { Chess } from './vendor/chess.js';
import { TARGETS } from './targets.js';
import { byTime } from './history.js';

const sum = (list, key) => list.reduce((o, a) => { for (const [k, n] of Object.entries(a[key])) o[k] = (o[k] || 0) + n; return o; }, {});
export function tally(records) {   // see history.js
  const games = records.map((r) => ({ d: r.d, missed: r.m || {}, found: r.f || {}, own: r.o || {} })).sort((a, b) => b.d - a.d);
  const part = (list) => ({ n: list.length, missed: sum(list, 'missed'), found: sum(list, 'found'), own: sum(list, 'own') });
  return { games, all: part(games), last: part(games.slice(0, 10)), before: part(games.slice(10, 20)) };
}
export const rate = (missed, found) => (missed + found ? Math.round(100 * found / (missed + found)) : null);
// The three words, for an eight-year-old. "Gave away" covers both ways it happens: a threat that wasn't noticed, and a chance
// the move itself made.
const KEY = '<dl class="ca-key">' + [['Found', 'You spotted it.'], ['Missed', 'It was there, but you didn\'t see it.'], ['Gave away', 'Your move left one for the other player.']].map(([w, says]) => '<dt>' + w + '</dt><dd>' + says + '</dd>').join('') + '</dl>';
// The catch rate, for the player's own report: of the chances at each target that mattered, how many were taken
export function catchCard(records, since, span) {
  const old = records.some((r) => r.d < since), t = tally(old && span !== 'all' ? records.filter((r) => r.d >= since) : records), n = (o, k) => o[k] || 0, all = (p) => [p.missed, p.found].map((o) => Object.values(o).reduce((a, b) => a + b, 0)), [m, f] = all(t.all), last = rate(...all(t.last)), before = t.before.n === 10 ? rate(...all(t.before)) : null;
  if (!(m + f)) return '';
  const given = Object.values(t.all.own).reduce((a, b) => a + b, 0);
  const row = ([k, x]) => { const a = n(t.all.missed, k), b = n(t.all.found, k), o = n(t.all.own, k), r = rate(a, b);
    return '<div class="ca-r' + (r == null && !o ? ' none' : '') + '"><span class="tno">' + x.no + '</span><span class="ca-n"><b>' + x.name + '</b><span class="note">' + (r == null ? 'no chances yet' : b + ' of ' + (a + b) + ' found') + (o ? '</span><span class="note">gave away ' + o : '') + '</span></span><span class="ca-b" aria-hidden="true"><i style="width:' + (r || 0) + '%"></i></span><b class="ca-p">' + (r == null ? '–' : r + '%') + '</b></div>'; };
  return '<h2>Catch rate</h2><div class="card catch">' + (old ? '<div class="seg" role="group" aria-label="Which games">' + [['recent', 'Last 3 months'], ['all', 'All games']].map(([k, name]) => '<button type="button" data-span="' + k + '" aria-pressed="' + ((span === 'all') === (k === 'all')) + '">' + name + '</button>').join('') + '</div>' : '') + '<p class="tr-say">You catch <b>' + rate(m, f) + '%</b> of the seven targets when it matters: ' + f + ' of ' + (m + f) + ' in ' + t.all.n + ' games.' + (last != null && before != null ? ' In your last 10 games it was ' + last + '%, against ' + before + '% in the 10 before.' : '') + (given ? ' You also gave away ' + given + '.' : '') + '</p>' + KEY + Object.entries(TARGETS).map(row).join('') + '<p class="note">A chance counts when missing it costs at least 20 points of winning chances. With only a few chances the rate jumps about, so look at the numbers beside it too. Gave away counts whether or not the other player took it.</p></div>';
}
const san = (fen, uci) => { try { return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san; } catch (e) { return uci; } };

export function coachPage({ name, records, puzzles, accuracy, gold, boardHtml, esc, day }) {
  const t = tally(records), quarters = byTime(records, 'quarter').reverse(), num = (o, k) => o[k] || 0, total = (o) => Object.values(o).reduce((a, b) => a + b, 0);
  if (!t.games.length) return '<p class="empty">Nothing to show yet: check some games first.</p>';
  const row = ([k, x]) => { const m = num(t.all.missed, k), f = num(t.all.found, k), a = num(t.last.missed, k), b = num(t.before.missed, k), o = num(t.all.own, k);
    return '<tr><td class="num">' + x.no + '</td><td><b>' + x.name + '</b></td><td class="num"><b>' + m + '</b></td><td class="num">' + f + '</td><td class="num">' + (rate(m, f) == null ? '–' : rate(m, f) + '%') + '</td><td class="num">' + o + '</td><td class="num">' + a + '</td><td class="num">' + (t.before.n ? b : '–') + '</td></tr>'; };
  const order = Object.keys(TARGETS).sort((a, b) => num(t.all.missed, b) - num(t.all.missed, a)), show = [];   // examples: the targets missed most, the latest of each, three in all
  for (let k = 0; show.length < 3 && k < 3; k++) for (const key of order) { const p = puzzles.filter((q) => q.m.t === key)[k]; if (p && show.length < 3) show.push(p); }
  const weeks = Object.entries(gold || {}).filter(([, w]) => TARGETS[w.theme]).sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, 8);
  return '<h1>' + esc(name) + ': tactical targets</h1><p>' + t.all.n + ' rapid and classical games, ' + day(t.games[t.games.length - 1].d) + ' to ' + day(t.games[0].d) + (accuracy ? '. Average accuracy ' + accuracy + '%' : '') + '. Made on ' + day(Date.now()) + '.</p>' +
    '<h2>Missed, found and given away</h2><table class="co-t"><tr><th class="num">No.</th><th>Target</th><th class="num">Missed</th><th class="num">Found</th><th class="num">Catch rate</th><th class="num">Gave away</th><th class="num">Missed in last 10 games</th><th class="num">In the 10 before</th></tr>' + Object.entries(TARGETS).map(row).join('') +
    '<tr class="co-s"><td></td><td>All seven</td><td class="num">' + total(t.all.missed) + '</td><td class="num">' + total(t.all.found) + '</td><td class="num">' + (total(t.all.missed) + total(t.all.found) ? Math.round(100 * total(t.all.found) / (total(t.all.missed) + total(t.all.found))) + '%' : '–') + '</td><td class="num">' + total(t.all.own) + '</td><td class="num">' + total(t.last.missed) + '</td><td class="num">' + (t.before.n ? total(t.before.missed) : '–') + '</td></tr></table>' +
    '<p class="note">A target counts when it mattered: not playing the best move there cost, or would have cost, at least 20 points of winning chances. Giving checkmate counts as found, too. Gave away: a mistake that left the opponent one of these chances, taken or not. Worked out by Li Chess with Stockfish, one target to a move. On Lichess puzzles it had never seen, checkmates aside, it named the right target for 94% of those rated up to 1200 and 87% of those from 1200 to 1700, so an odd label now and then is still to be expected.</p>' +
    (quarters.length > 1 ? '<h2>Quarter by quarter</h2><table class="co-t"><tr><th>Quarter</th><th class="num">Games</th><th class="num">Accuracy</th><th class="num">Blunders a game</th><th class="num">Catch rate</th><th class="num">Chances</th></tr>' + quarters.map((q) => '<tr><td>' + q.full + '</td><td class="num">' + q.n + '</td><td class="num">' + Math.round(q.acc) + '%</td><td class="num">' + q.blunder.toFixed(1) + '</td><td class="num">' + (q.rate == null ? '–' : Math.round(q.rate) + '%') + '</td><td class="num">' + q.chances + '</td></tr>').join('') + '</table>' : '') +
    (show.length ? '<h2>To go through together</h2><div class="co-b">' + show.map((p) => '<figure><div class="board">' + boardHtml(p.m.fen, p.g.color === 'black', null, null, null, null) + '</div><figcaption><b>' + TARGETS[p.m.t].no + '. ' + TARGETS[p.m.t].name + '</b><br>' + (p.g.color === 'white' ? 'White' : 'Black') + ' to move. ' + day(p.g.date) + ', against ' + (p.g.oppRating || 'an unrated player') + ', move ' + (Math.floor(p.m.ply / 2) + 1) + '.<br>Played ' + esc(p.m.san) + '. Better: <b>' + esc(san(p.m.fen, p.m.best)) + '</b></figcaption></figure>').join('') + '</div>' : '') +
    (weeks.length ? '<h2>Weekly practice</h2><table class="co-t"><tr><th>Week from</th><th>Target</th><th class="num">Golden puzzles solved</th><th class="num">First time, no clues</th></tr>' + weeks.map(([w, x]) => { const g = Object.values(x.got || {}); return '<tr><td>' + day(new Date(w + 'T12:00').getTime()) + '</td><td>' + TARGETS[x.theme].no + '. ' + TARGETS[x.theme].name + '</td><td class="num">' + g.length + '</td><td class="num">' + g.filter((y) => y.first).length + '</td></tr>'; }).join('') + '</table>' : '');
}
