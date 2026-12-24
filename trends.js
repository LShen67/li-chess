// How the reviewed games are going over time, and the one thing worth working on this week.
import { point, byTime, lately, setSize } from './history.js';
const DAY = 864e5, MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monday = (t) => { const d = new Date(t); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return d; };
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;

// records: see history.js. In twenties, or thirties, counted back from the latest (in tens or fives while there are only a few). The first
// games, too few to fill a set, are a point of their own; one with fewer than ten games is drawn hollow. The latest twelve points.
export function periods(records, want) {
  const s = records.filter((r) => r.a != null).sort((a, b) => b.d - a.d), size = setSize(s.length, want), list = [], many = (n) => n + ' game' + (n === 1 ? '' : 's');
  const day = (t) => { const d = new Date(t); return d.getDate() + ' ' + MON[d.getMonth()] + (d.getFullYear() === new Date(s[0].d).getFullYear() ? '' : ' ' + d.getFullYear()); };
  for (let k = 0; k * size < s.length && k < 12; k++) {
    const all = s.slice(k * size, (k + 1) * size), n = all.length, part = n < size, from = day(all[n - 1].d), to = day(all[0].d);
    list.unshift({ ...point(all), few: n < 10, name: !k ? 'Latest' : part ? 'First ' + n : k * size + ' ago', full: !k ? 'Latest ' + many(n) : part ? 'First ' + many(n) : 'Games ' + (k * size + 1) + ' to ' + (k + 1) * size + ' back', dates: from === to ? to : from + ' to ' + to });
  }
  return { size, list };
}
// The latest games against the ones just before them, in words
function compare(now, old, first, second) {
  const a = Math.round(now.acc - old.acc), x = now.blunder, y = old.blunder, one = (v) => v.toFixed(1), level = (p, q) => Math.abs(Math.round(p * 10) - Math.round(q * 10)) < 2, c = now.chances >= 5 && old.chances >= 5 ? Math.round(now.rate - old.rate) : null;
  return first + ' against ' + second + ': accuracy is ' + (Math.abs(a) < 2 ? 'about the same' : (a > 0 ? '<b class="good">up ' : '<b class="bad">down ') + Math.abs(a) + ' points</b>') +
    ', and blunders ' + (level(x, y) ? 'are about the same, at ' + one(x) + ' a game' : (x < y ? 'are <b class="good">down' : 'are <b class="bad">up') + '</b> from ' + one(y) + ' to ' + one(x) + ' a game') + '.' +
    (c == null ? '' : ' Catch rate: ' + Math.round(now.rate) + '%, ' + (Math.abs(c) < 5 ? 'about the same as before.' : (c > 0 ? '<b class="good">up' : '<b class="bad">down') + '</b> from ' + Math.round(old.rate) + '%.')) +
    (now.gives == null || old.gives == null ? '' : ' Gave away: ' + one(now.gives) + ' a game, ' + (level(now.gives, old.gives) ? 'about the same as before.' : (now.gives < old.gives ? '<b class="good">down' : '<b class="bad">up') + '</b> from ' + one(old.gives) + '.'));
}
export function trendWords(records, want) {
  const { ok, last, before } = lately(records, want);
  return ok ? compare(point(last), point(before), 'Last ' + last.length + ' games', 'the ' + before.length + ' before') : '';
}
// records: every game analysed. by: 'games' (in twenties), 'games30', 'month' or 'quarter'
export function trendCard(records, by) {
  const plain = periods(records), more = periods(records, 30), thirty = more.size === 30, sets = by === 'games30' ? more : plain, timed = by === 'month' || by === 'quarter' ? byTime(records, by) : null, list = timed || sets.list, each = timed ? 'by ' + by : 'every ' + sets.size + ' games';
  const choice = '<div class="seg" role="group" aria-label="Points">' + [['games', plain.size + ' games'], ...(thirty ? [['games30', '30 games']] : []), ['month', 'Month'], ['quarter', 'Quarter']].map(([k, name]) => '<button type="button" data-by="' + k + '" aria-pressed="' + (k === (timed ? by : by === 'games30' && thirty ? by : 'games')) + '">' + name + '</button>').join('') + '</div>';
  if (list.length < 2) return timed || sets.list.length ? '<h2>Getting better?</h2><div class="card trend">' + choice + '<p class="note">' + (timed ? 'Only one ' + by + ' so far. The Laptop tab can add older games.' : 'A few more reviewed games are needed.') + '</p></div>' : '';
  const full = timed ? list.filter((p) => !p.few).slice(-2) : [], words = timed ? (full.length === 2 ? compare(full[1], full[0], full[1].full, full[0].full) : '') : trendWords(records, by === 'games30' ? 30 : 20);
  const W = 340, L = 36, R = 46, IN = 14, n = list.length, step = (W - L - R - IN) / (n - 1), x = (i) => L + IN + step * i, every = Math.ceil(n / 5), last = list[n - 1];
  const names = (y) => list.map((p, i) => ((n - 1 - i) % every ? '' : '<text x="' + x(i).toFixed(1) + '" y="' + y + '" text-anchor="middle">' + p.name + '</text>')).join('');
  const grid = (vals, y, unit) => vals.map((v) => '<line class="gr" x1="' + L + '" x2="' + (W - R + 8) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text x="' + (L - 5) + '" y="' + (y(v) + 3.5) + '" text-anchor="end">' + v + unit + '</text>').join('');
  const wide = Math.min(72, Math.max(step, 24)), hit = (h) => list.map((p, i) => '<rect class="hit" data-i="' + i + '" x="' + (x(i) - wide / 2).toFixed(1) + '" y="0" width="' + wide.toFixed(1) + '" height="' + h + '"/>').join('');
  const figure = (title, h, body) => '<figure><figcaption>' + title + ', ' + each + '</figcaption><svg viewBox="0 0 ' + W + ' ' + h + '" role="img" aria-label="' + title + ', ' + each + '">' + body + names(h - 4) + hit(h) + '</svg></figure>';
  const line = (title, key, lo) => {   // a percentage over time; a point without a value is left out
    const y = (v) => 12 + 86 * (100 - v) / (100 - lo), on = list.map((p, i) => ({ p, i })).filter(({ p }) => p[key] != null), end = on[on.length - 1];
    return figure(title, 118, grid([lo, Math.round((lo + 100) / 2), 100], y, '%') + '<path class="tl" d="' + on.map(({ p, i }, k) => (k ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(p[key]).toFixed(1)).join('') + '"/>' + on.map(({ p, i }) => '<circle class="td' + (p.few || (key === 'rate' && p.chances < 5) ? ' few' : '') + '" cx="' + x(i).toFixed(1) + '" cy="' + y(p[key]).toFixed(1) + '" r="4"/>').join('') + '<text class="v" x="' + (x(end.i) + 8) + '" y="' + (y(end.p[key]) + 4).toFixed(1) + '">' + Math.round(end.p[key]) + '%</text>');
  };
  const bars = (title, key) => {   // so many a game
    const on = list.map((p, i) => ({ p, i })).filter(({ p }) => p[key] != null), end = on[on.length - 1], top = Math.max(1, Math.ceil(Math.max(...on.map(({ p }) => p[key])))), y = (v) => 10 + 56 * (1 - v / top), w = Math.min(20, step * 0.6);
    const bar = ({ p, i }) => { const h = y(0) - y(p[key]), r = Math.min(4, h); return h < 0.5 ? '' : '<path class="br' + (p.few ? ' few' : '') + '" d="M' + (x(i) - w / 2).toFixed(1) + ' ' + y(0) + 'v' + -(h - r).toFixed(1) + 'q0 ' + -r + ' ' + r + ' ' + -r + 'h' + (w - 2 * r).toFixed(1) + 'q' + r + ' 0 ' + r + ' ' + r + 'v' + (h - r).toFixed(1) + 'z"/>'; };
    return figure(title, 86, grid([0, top], y, '') + on.map(bar).join('') + '<text class="v" x="' + (x(end.i) + w / 2 + 4) + '" y="' + (y(end.p[key]) + 4).toFixed(1) + '">' + end.p[key].toFixed(1) + '</text>');
  };
  const drawn = (key) => list.filter((p) => p[key] != null).length > 1, gives = (p) => (p.gives == null ? '–' : p.gives.toFixed(1));
  const rate = (p) => (p.rate == null ? '–' : Math.round(p.rate) + '%'), tip = (p) => p.full + ' (' + p.dates + '): ' + Math.round(p.acc) + '% accuracy, ' + p.blunder.toFixed(1) + ' blunders a game' + (p.rate == null ? '' : ', catch rate ' + rate(p) + ' (' + p.caught + ' of ' + p.chances + ')') + (p.gives == null ? '' : ', gave away ' + gives(p) + ' a game (' + p.gave + ')'), hollow = list.some((p) => p.few || p.chances < 5);
  return '<h2>Getting better?</h2><div class="card trend" data-tips="' + list.map(tip).join('|') + '">' + choice + (words ? '<p class="tr-say">' + words + '</p>' : '') + '<div class="tr-two">' +
    line('Accuracy', 'acc', Math.max(0, Math.floor((Math.min(...list.map((p) => p.acc)) - 3) / 10) * 10)) + (drawn('rate') ? line('Catch rate', 'rate', 0) : '') +
    bars('Blunders a game', 'blunder') + (drawn('gives') ? bars('Gave away a game', 'gives') : '') + '</div><p class="note tr-tip" aria-live="polite">Tap a point to see its numbers.' + (hollow ? ' Hollow ones rest on only a few games or chances, so they say less.' : '') + (!timed && n < 4 ? ' The Laptop tab can add older games.' : '') + '</p>' +
    '<details><summary>Show as a table</summary><table><tr><th>' + (timed ? by[0].toUpperCase() + by.slice(1) : 'Games') + '</th><th class="num">Accuracy</th><th class="num">Blunders a game</th><th class="num">Catch rate</th><th class="num">Gave away a game</th></tr>' + list.slice().reverse().map((p) => '<tr><td>' + p.full + '<br><span class="note">' + p.dates + '</span></td><td class="num">' + Math.round(p.acc) + '%</td><td class="num">' + p.blunder.toFixed(1) + '</td><td class="num">' + rate(p) + '</td><td class="num">' + gives(p) + '</td></tr>').join('') + '</table></details></div>';
}

/* ----- one thing to work on ----- */
// The seven tactical targets (targets.js), each with the share of missed chances it usually makes up, to settle
// which comes first when two are level
const USUAL = { unprotected: 0.3, king: 0.2, fork: 0.15, weak: 0.1, pin: 0.1, lineup: 0.08, trapped: 0.07 };
export const weekOf = (t) => { const d = monday(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
// missed: the targets missed in recent games. puzzles: [{ id, t }], newest first. The choice lasts the week.
export function pickFocus(missed, games, puzzles, solved, old, now = Date.now()) {
  const week = weekOf(now), V = 2, left = (ids) => ids.filter((id) => puzzles.some((p) => p.id === id)), mine = old && old.v === V && USUAL[old.theme] ? old : null;
  const three = (theme, have) => { const fits = puzzles.filter((p) => p.t === theme && !have.includes(p.id)); return [...have, ...[...fits.filter((p) => !solved[p.id]), ...fits.filter((p) => solved[p.id])].map((p) => p.id)].slice(0, 3); };
  if (mine && mine.week === week) { const have = left(mine.ids), ids = have.length === mine.ids.length ? mine.ids : three(mine.theme, have); if (ids.length) return ids === mine.ids ? mine : { ...mine, ids }; }
  if (missed.length < 3) return null;
  const score = Object.keys(USUAL).map((k) => { const n = missed.filter((t) => t === k).length; return { k, n, s: n / missed.length - USUAL[k], ids: three(k, []) }; }).filter((x) => x.n >= 2 && x.ids.length).sort((a, b) => b.n - a.n || b.s - a.s);   // the one missed most; when level, the one missed more than is usual
  const pick = score.find((x) => !(mine && mine.theme === x.k)) || score[0];   // something new each week, when there is something
  return pick ? { v: V, week, theme: pick.k, n: pick.n, games, ids: pick.ids, at: now } : null;
}
