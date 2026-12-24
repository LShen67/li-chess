// How well a player moves after a short or a long think, in the middlegame and the endgame. From the games in the lists that
// have been reviewed and came with clock times.
import { moveAcc } from './review.js';

export const STEPS = [[0, 'Under 5 s'], [5, '5 to 10 s'], [10, '10 to 20 s'], [20, '20 to 40 s'], [40, 'Over 40 s']];
const SHORT = ['<5s', '5–10', '10–20', '20–40', '40s+'], FEW = 30, USUAL = [0, 1, 2, 5, 10, 15, 20, 30, 40, 60, 180];

// The seconds added for each move: as the site says, or worked out from the clock, which never gains more than that in a move.
// A couple of odd jumps are let go: time given by the opponent, or an arbiter putting the clock right.
export function addedOf(g) {
  if (g.inc != null) return g.inc;
  const gains = [];
  for (let i = 2; i < g.moves.length; i++) if (g.clocks[i] != null && g.clocks[i - 2] != null) gains.push(g.clocks[i] - g.clocks[i - 2]);
  const spare = Math.max(2, gains.length * 0.03);
  return USUAL.find((s) => gains.filter((x) => x > s + 0.6).length <= spare) ?? USUAL[USUAL.length - 1];
}
// One game: for each of the two phases and each step, [moves, their accuracy added up, blunders]. r: the review, with its labels
export function timesOf(g, r, phaseOf) {
  if (!g.clocks) return null;
  const add = addedOf(g), out = { middlegame: STEPS.map(() => [0, 0, 0]), endgame: STEPS.map(() => [0, 0, 0]) };
  for (let i = 2; i < r.played.length; i++) {
    const c = r.cls[i], part = out[phaseOf(r.fens[i], i)];
    if (!part || !c || c.kind === 'forced' || r.played[i].color !== g.color[0] || g.clocks[i] == null || g.clocks[i - 2] == null) continue;   // with only one legal move there is nothing to think about
    const t = g.clocks[i - 2] - g.clocks[i] + add;
    if (t < -2) continue;   // the clock was changed
    const at = part[STEPS.reduce((k, [from], n) => (t >= from ? n : k), 0)];
    at[0]++; at[1] += moveAcc(100, 100 - c.loss); at[2] += c.kind === 'blunder' ? 1 : 0;
  }
  return out;
}
export function timesCard(games) {   // games: what timesOf gave for each
  const sum = (ph) => STEPS.map((_, k) => games.reduce((a, g) => a.map((v, j) => v + g[ph][k][j]), [0, 0, 0])).map(([n, a, b]) => ({ n, b, acc: n ? a / n : null, rate: n ? 100 * b / n : null }));
  const parts = [['Middlegame', sum('middlegame')], ['Endgame', sum('endgame')]], all = parts.flatMap(([, p]) => p).filter((x) => x.n);
  if (games.length < 5 || all.reduce((n, x) => n + x.n, 0) < 200) return '';
  const W = 340, L = 36, R = 8, H = 118, step = (W - L - R) / STEPS.length, x = (i) => L + step * (i + 0.5), w = 26, big = all.filter((p) => p.n >= FEW);
  const low = Math.max(0, Math.floor((Math.min(...all.map((p) => p.acc)) - 4) / 10) * 10), top = Math.max(5, Math.ceil(Math.max(...all.map((p) => p.rate)) / 5) * 5);
  const grid = (vals, y) => vals.map((v) => '<line class="gr" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text x="' + (L - 5) + '" y="' + (y(v) + 3.5) + '" text-anchor="end">' + v + '%</text>').join('');
  const figure = (title, body) => '<figure><figcaption>' + title + '</figcaption><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + title + ', by time spent on the move">' + body + SHORT.map((t, i) => '<text x="' + x(i).toFixed(1) + '" y="' + (H - 4) + '" text-anchor="middle">' + t + '</text>').join('') + STEPS.map((_, i) => '<rect class="hit" data-i="' + i + '" x="' + (x(i) - step / 2).toFixed(1) + '" y="0" width="' + step.toFixed(1) + '" height="' + H + '"/>').join('') + '</svg></figure>';
  const label = (i, y, v) => '<text class="v" x="' + x(i).toFixed(1) + '" y="' + y.toFixed(1) + '" text-anchor="middle">' + v + '%</text>';
  const line = (name, p) => { const y = (v) => 20 + 74 * (100 - v) / (100 - low), on = p.map((q, i) => ({ q, i })).filter(({ q }) => q.n); return figure(name + ': accuracy', grid([low, 100], y) + '<path class="tl" d="' + on.map(({ q, i }, k) => (k ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(q.acc).toFixed(1)).join('') + '"/>' + on.map(({ q, i }) => '<circle class="td' + (q.n < FEW ? ' few' : '') + '" cx="' + x(i).toFixed(1) + '" cy="' + y(q.acc).toFixed(1) + '" r="4"/>' + label(i, y(q.acc) - 8, Math.round(q.acc))).join('')); };
  const bars = (name, p) => { const y = (v) => 20 + 74 * (1 - v / top); return figure(name + ': moves that were blunders', grid([0, top], y) + p.map((q, i) => { if (!q.n) return ''; const h = y(0) - y(q.rate), r = Math.min(4, h); return (h < 0.5 ? '' : '<path class="br' + (q.n < FEW ? ' few' : '') + '" d="M' + (x(i) - w / 2).toFixed(1) + ' ' + y(0) + 'v' + -(h - r).toFixed(1) + 'q0 ' + -r + ' ' + r + ' ' + -r + 'h' + (w - 2 * r) + 'q' + r + ' 0 ' + r + ' ' + r + 'v' + (h - r).toFixed(1) + 'z"/>') + label(i, y(q.rate) - 5, q.rate < 9.95 ? q.rate.toFixed(1) : Math.round(q.rate)); }).join('')); };
  // In words: a quick move against a long think, where there are enough of both
  const say = parts.map(([name, p]) => { const a = p[0], z = p[4]; if (a.n < FEW || z.n < FEW) return ''; const d = z.rate - a.rate; return 'In the <b>' + name.toLowerCase() + '</b>, ' + (Math.abs(d) < 1.5 ? 'quick moves and long thinks go wrong about equally often (' + a.rate.toFixed(1) + '% and ' + z.rate.toFixed(1) + '%).' : (d > 0 ? 'moves you think about for over 40 seconds are blunders more often' : 'moves you play in under 5 seconds are blunders more often') + ': ' + Math.max(a.rate, z.rate).toFixed(1) + '%, against ' + Math.min(a.rate, z.rate).toFixed(1) + '% ' + (d > 0 ? 'for those under 5 seconds.' : 'for those over 40.')); }).filter(Boolean).join(' ');
  const one = (q) => (q.n ? Math.round(q.acc) + '% accuracy, ' + q.b + ' blunder' + (q.b === 1 ? '' : 's') + ' in ' + q.n + ' moves (' + q.rate.toFixed(1) + '%)' : 'no moves'), tips = STEPS.map(([, t], i) => t + ': ' + parts.map(([name, p]) => name.toLowerCase() + ' ' + one(p[i])).join('; '));
  const cells = (q) => '<td class="num">' + q.n + '</td><td class="num">' + (q.n ? Math.round(q.acc) + '%' : '–') + '</td><td class="num">' + (q.n ? q.rate.toFixed(1) + '%' : '–') + '</td>';
  return '<h2>Thinking time</h2><div class="card trend" data-tips="' + tips.join('|') + '"><p class="note" style="margin-top:0">By the time you spent on each move, in your last ' + games.length + ' reviewed games.</p>' + (say ? '<p class="tr-say">' + say + '</p>' : '') + '<div class="tr-two">' + parts.map(([name, p]) => line(name, p)).join('') + parts.map(([name, p]) => bars(name, p)).join('') + '</div><p class="note tr-tip" aria-live="polite">Tap a column to see its numbers.' + (big.length < all.length ? ' Hollow ones rest on fewer than ' + FEW + ' moves.' : '') + '</p>' +
    '<p class="note">Long thinks usually come in the hardest positions, so more mistakes there don\'t mean that thinking hurts. Look out for a high bar on the left: those are moves played too fast.</p>' +
    '<details><summary>Show as a table</summary>' + parts.map(([name, p]) => '<table><tr><th>' + name + '</th><th class="num">Moves</th><th class="num">Accuracy</th><th class="num">Blunders</th></tr>' + p.map((q, i) => '<tr><td>' + STEPS[i][1] + '</td>' + cells(q) + '</tr>').join('') + '</table>').join('') + '</details></div>';
}
