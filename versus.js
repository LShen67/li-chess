// Two players side by side, over the latest games of each: for a grown-up's own report (app.js decides whose).
import { TARGETS } from './targets.js';
import { point } from './history.js';

const LAST = 30, FEWEST = 10, one = (v) => v.toFixed(1), pc = (v) => Math.round(v) + '%', count = (o, k) => (o && o[k]) || 0;
function side({ name, records }) {
  const s = records.filter((r) => r.a != null).sort((a, b) => b.d - a.d).slice(0, LAST), n = (x) => s.filter((r) => r.r === x).length;
  if (s.length < FEWEST) return null;
  const each = (k) => s.reduce((t, r) => t + (r[k] || 0), 0) / s.length, by = Object.keys(TARGETS).map((k) => { const f = s.reduce((t, r) => t + count(r.f, k), 0), m = s.reduce((t, r) => t + count(r.m, k), 0); return { found: f, all: f + m, gave: s.reduce((t, r) => t + count(r.o, k), 0) }; });
  return { name, ...point(s), won: n('w'), drawn: n('d'), lost: n('l'), score: 100 * (n('w') + n('d') / 2) / s.length, brilliant: each('b'), great: each('g'), by, from: s[s.length - 1].d };
}
// What is compared: its name, the number, how it is shown, how far apart counts as ahead (rounded as shown), and whether less is better
const ROWS = [
  ['Accuracy', 'acc', (p) => pc(p.acc), 2],
  ['Score', 'score', (p) => pc(p.score) + '<br><span class="note">' + p.won + 'W ' + p.drawn + 'D ' + p.lost + 'L</span>', 5],
  ['Brilliant moves a game', 'brilliant', (p) => one(p.brilliant), 0.2],
  ['Great moves a game', 'great', (p) => one(p.great), 0.2],
  ['Blunders a game', 'blunder', (p) => one(p.blunder), 0.2, true],
  ['Catch rate', 'rate', (p) => (p.rate == null ? '–' : pc(p.rate) + '<br><span class="note">' + p.caught + ' of ' + p.chances + '</span>'), 5],
  ['Giveaways a game', 'gives', (p) => (p.gives == null ? '–' : one(p.gives)), 0.2, true],
];
// Who is ahead: 1 the first, -1 the second, 0 level, null when one of them has no number
export function ahead(a, b, gap, less) {
  if (a == null || b == null) return null;
  const u = gap < 1 ? 10 : 1, d = Math.round(a * u) - Math.round(b * u);
  return Math.abs(d) < Math.round(gap * u) ? 0 : (d > 0) !== !!less ? 1 : -1;
}
export function versusCard(me, other, esc) {
  const a = side(me), b = side(other);
  if (!a || !b) return '';
  const names = [esc(a.name), esc(b.name)], games = a.n === b.n ? 'the last ' + a.n + ' games of each' : 'the last ' + a.n + ' games of ' + names[0] + ' and ' + b.n + ' of ' + names[1];
  const cell = (text, best) => '<td class="num">' + (best ? '<b>' + text + '</b>' : text) + '</td>';
  const rows = ROWS.map(([title, k, show, gap, less]) => { const w = ahead(a[k], b[k], gap, less); return '<tr><td>' + title + (less ? '<br><span class="note">lower is better</span>' : '') + '</td>' + cell(show(a), w === 1) + cell(show(b), w === -1) + '<td class="vs-w">' + (w == null ? '–' : w ? names[w === 1 ? 0 : 1] : 'Level') + '</td></tr>'; }).join('');
  const part = (x) => (x.all ? x.found + ' of ' + x.all : '–'), targets = Object.values(TARGETS).map((t, i) => '<tr><td>' + t.no + '. ' + t.name + '</td><td class="num">' + part(a.by[i]) + '</td><td class="num">' + part(b.by[i]) + '</td><td class="num">' + a.by[i].gave + '</td><td class="num">' + b.by[i].gave + '</td></tr>').join('');
  return '<h2>' + names.join(' and ') + '</h2><div class="card versus"><p class="note">Over ' + games + '.</p><table><tr><th></th><th class="num">' + names[0] + '</th><th class="num">' + names[1] + '</th><th class="vs-w">Ahead</th></tr>' + rows + '</table>' +
    '<details><summary>The seven targets</summary><table><tr><th>Target</th><th class="num">' + names[0] + ' found</th><th class="num">' + names[1] + ' found</th><th class="num">' + names[0] + ' gave away</th><th class="num">' + names[1] + ' gave away</th></tr>' + targets + '</table></details>' +
    '<p class="note">Score counts a win as 1 and a draw as a half (W won, D drawn, L lost). Level means too close to call. You play different opponents, so this shows how each of you plays, not who would win.</p></div>';
}
