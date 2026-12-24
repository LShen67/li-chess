// How the reviewed games are going over time, and the one thing worth working on this week.
const DAY = 864e5, MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monday = (t) => { const d = new Date(t); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return d; };
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;

// games: [{ date, acc, blunder }], in tens counted back from the latest, so every point rests on as many games as the next
// (in fives while there are fewer than twenty). Games left over at the old end are left out. The latest twelve points.
export function periods(games) {
  const s = games.slice().sort((a, b) => b.date - a.date), size = s.length < 20 ? 5 : 10, list = [];
  const day = (t) => { const d = new Date(t); return d.getDate() + ' ' + MON[d.getMonth()]; };
  for (let k = 0; (k + 1) * size <= s.length && k < 12; k++) {
    const all = s.slice(k * size, (k + 1) * size), from = day(all[size - 1].date), to = day(all[0].date);
    list.unshift({ name: k ? k * size + ' ago' : 'Latest', full: k ? 'Games ' + (k * size + 1) + ' to ' + (k + 1) * size + ' back' : 'Latest ' + size + ' games', dates: from === to ? to : from + ' to ' + to, acc: mean(all.map((g) => g.acc)), blunder: mean(all.map((g) => g.blunder)) });
  }
  return { size, list };
}
// The latest games against the ones just before them, in words
export function trendWords(games) {
  const s = games.slice().sort((a, b) => b.date - a.date), k = Math.min(10, Math.floor(s.length / 2));
  if (k < 3) return '';
  const now = s.slice(0, k), old = s.slice(k, 2 * k), a = Math.round(mean(now.map((g) => g.acc)) - mean(old.map((g) => g.acc))), x = mean(now.map((g) => g.blunder)), y = mean(old.map((g) => g.blunder)), one = (v) => v.toFixed(1);
  return 'Last ' + k + ' games against the ' + k + ' before: accuracy is ' + (Math.abs(a) < 2 ? 'about the same' : (a > 0 ? '<b class="good">up ' : '<b class="bad">down ') + Math.abs(a) + ' points</b>') +
    ', and blunders ' + (Math.abs(x - y) < 0.2 ? 'are about the same, at ' + one(x) + ' a game' : (x < y ? 'are <b class="good">down' : 'are <b class="bad">up') + '</b> from ' + one(y) + ' to ' + one(x) + ' a game') + '.';
}
export function trendCard(games) {
  const { size, list } = periods(games);
  if (list.length < 2) return '';
  const W = 340, L = 36, R = 46, IN = 14, n = list.length, step = (W - L - R - IN) / (n - 1), x = (i) => L + IN + step * i, every = Math.ceil(n / 5);
  const names = (y) => list.map((p, i) => ((n - 1 - i) % every ? '' : '<text x="' + x(i).toFixed(1) + '" y="' + y + '" text-anchor="middle">' + p.name + '</text>')).join('');
  const lo = Math.max(0, Math.floor((Math.min(...list.map((p) => p.acc)) - 3) / 10) * 10), ya = (v) => 12 + 86 * (100 - v) / (100 - lo), last = list[n - 1];
  const grid = (vals, y, unit) => vals.map((v) => '<line class="gr" x1="' + L + '" x2="' + (W - R + 8) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text x="' + (L - 5) + '" y="' + (y(v) + 3.5) + '" text-anchor="end">' + v + unit + '</text>').join('');
  const top = Math.max(1, Math.ceil(Math.max(...list.map((p) => p.blunder)))), yb = (v) => 10 + 56 * (1 - v / top), w = Math.min(20, step * 0.6);
  const hit = (h) => list.map((p, i) => '<rect class="hit" data-i="' + i + '" x="' + (x(i) - Math.max(step, 24) / 2).toFixed(1) + '" y="0" width="' + Math.max(step, 24).toFixed(1) + '" height="' + h + '"/>').join('');
  const bar = (p, i) => { const y = yb(p.blunder), h = yb(0) - y, r = Math.min(4, h); return h < 0.5 ? '' : '<path class="br" d="M' + (x(i) - w / 2).toFixed(1) + ' ' + yb(0) + 'v' + -(h - r).toFixed(1) + 'q0 ' + -r + ' ' + r + ' ' + -r + 'h' + (w - 2 * r).toFixed(1) + 'q' + r + ' 0 ' + r + ' ' + r + 'v' + (h - r).toFixed(1) + 'z"/>'; };
  const tip = (p) => p.full + ' (' + p.dates + '): ' + Math.round(p.acc) + '% accuracy, ' + p.blunder.toFixed(1) + ' blunders a game', words = trendWords(games);
  return '<h2>Getting better?</h2><div class="card trend" data-tips="' + list.map(tip).join('|') + '">' + (words ? '<p class="tr-say">' + words + '</p>' : '') +
    '<div class="tr-two"><figure><figcaption>Accuracy, every ' + size + ' games</figcaption><svg viewBox="0 0 ' + W + ' 118" role="img" aria-label="Average accuracy, every ' + size + ' games">' + grid([lo, Math.round((lo + 100) / 2), 100], ya, '%') +
    '<path class="tl" d="' + list.map((p, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + ya(p.acc).toFixed(1)).join('') + '"/>' + list.map((p, i) => '<circle class="td" cx="' + x(i).toFixed(1) + '" cy="' + ya(p.acc).toFixed(1) + '" r="4"/>').join('') +
    '<text class="v" x="' + (x(n - 1) + 8) + '" y="' + (ya(last.acc) + 4).toFixed(1) + '">' + Math.round(last.acc) + '%</text>' + names(114) + hit(118) + '</svg></figure>' +
    '<figure><figcaption>Blunders a game, every ' + size + ' games</figcaption><svg viewBox="0 0 ' + W + ' 86" role="img" aria-label="Blunders a game, every ' + size + ' games">' + grid([0, top], yb, '') + list.map(bar).join('') +
    '<text class="v" x="' + (x(n - 1) + w / 2 + 4) + '" y="' + (yb(last.blunder) + 4).toFixed(1) + '">' + last.blunder.toFixed(1) + '</text>' + names(82) + hit(86) + '</svg></figure></div><p class="note tr-tip" aria-live="polite">Tap a point to see its numbers. Reviewed games only.</p>' +
    '<details><summary>Show as a table</summary><table><tr><th>Games</th><th class="num">Accuracy</th><th class="num">Blunders a game</th></tr>' + list.slice().reverse().map((p) => '<tr><td>' + p.full + '<br><span class="note">' + p.dates + '</span></td><td class="num">' + Math.round(p.acc) + '%</td><td class="num">' + p.blunder.toFixed(1) + '</td></tr>').join('') + '</table></details></div>';
}

/* ----- one thing to work on ----- */
// Each theme: which mistakes it covers, the share of mistakes to expect of it anyway, what to say, and what to try
export const THEMES = {
  taken: [(m) => m.taken, 0.35, 'let your opponent take something straight away', 'Before you let go of a piece, look at everything your opponent could take.'],
  mate: [(m) => m.mateMissed, 0.08, 'missed a checkmate', 'Look at every check first. One of them may be the end of the game.'],
  winning: [(m) => m.before >= 80, 0.25, 'came when you were already winning', 'When you are ahead, stay calm: keep everything safe and swap pieces off.'],
  opening: [(m) => m.phase === 'opening', 0.2, 'came in the opening', 'In the first ten moves, check that every piece you move is safe where it lands.'],
  middlegame: [(m) => m.phase === 'middlegame', 0.5, 'came in the middlegame', 'Before each move, ask: what does my opponent want to do next?'],
  endgame: [(m) => m.phase === 'endgame', 0.25, 'came in the endgame', 'When few pieces are left, slow down and bring your king into the game.'],
  queen: [(m) => m.piece === 'Q', 0.18, 'were queen moves', 'Your queen is precious: before she moves, check who can attack her there.'],
};
export const weekOf = (t) => { const d = monday(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
// mistakes: the big ones from recent games. puzzles: [{ id, m }], newest first. The choice lasts the week.
export function pickFocus(mistakes, puzzles, solved, old, now = Date.now()) {
  const week = weekOf(now), left = (ids) => ids.filter((id) => puzzles.some((p) => p.id === id));
  const three = (theme, have) => { const fits = puzzles.filter((p) => THEMES[theme][0](p.m) && !have.includes(p.id)); return [...have, ...[...fits.filter((p) => !solved[p.id]), ...fits.filter((p) => solved[p.id])].map((p) => p.id)].slice(0, 3); };
  if (old && old.week === week && THEMES[old.theme]) { const have = left(old.ids), ids = have.length === old.ids.length ? old.ids : three(old.theme, have); if (ids.length) return ids === old.ids ? old : { ...old, ids }; }
  if (mistakes.length < 5) return null;
  const score = Object.keys(THEMES).map((k) => { const n = mistakes.filter(THEMES[k][0]).length; return { k, n, s: n / mistakes.length - THEMES[k][1], ids: three(k, []) }; }).filter((x) => x.n >= 3 && x.ids.length).sort((a, b) => b.s - a.s);
  const pick = score.find((x) => x.s > 0 && !(old && old.theme === x.k)) || score[0];   // something new each week, when there is something
  return pick ? { week, theme: pick.k, n: pick.n, of: mistakes.length, ids: pick.ids, at: now } : null;
}
