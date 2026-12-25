// The long view: one small record for every game ever analysed, kept when the game itself is long gone from the lists, for the
// monthly and quarterly statistics. A record: { d: date, by: strength of the analysis, a: accuracy, x: blunders, b: brilliant,
// g: great, c: colour, r: result, m: { target: missed }, f: { target: found },
// o: { target: given away, to the opponent }, s: when its mistakes happened (moments.js) }
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length, total = (o) => Object.values(o || {}).reduce((x, y) => x + y, 0);

export function recordOf(g, item, a) {   // item: its review; a: its mistakes and what was found (app.js)
  const t = item.tot[g.color === 'white' ? 'w' : 'b'], m = {}, o = {};
  for (const x of a.mistakes) if (x.t && (x.mateMissed || x.before >= 35)) m[x.t] = (m[x.t] || 0) + 1; else if (x.o) o[x.o] = (o[x.o] || 0) + 1;
  return { d: g.date, by: a.by, v: a.v, a: t.acc, x: t.blunder, b: t.brilliant, g: t.great, c: g.color[0], r: g.result[0], m, f: a.f || {}, o };
}
const flat = (o) => JSON.stringify(Object.entries(o).map(([k, v]) => [k, v && typeof v === 'object' ? Object.entries(v).sort() : v]).sort());
const told = (x) => (x.s ? x.s.by || 0 : -1);   // s: when its mistakes happened (moments.js), and from how strong a review
export const stronger = (x, y) => (!x ? y : !y ? x : (x.by || 0) !== (y.by || 0) ? ((x.by || 0) > (y.by || 0) ? x : y) : (x.v || 0) !== (y.v || 0) ? ((x.v || 0) > (y.v || 0) ? x : y) : told(x) !== told(y) ? (told(x) > told(y) ? x : y) : flat(x) >= flat(y) ? x : y);
export function mergeHistory(a, b) { const out = { ...(a || {}) }; for (const [k, v] of Object.entries(b || {})) out[k] = stronger(out[k], v); return out; }

// Games are taken in twenties, as ten hold too few chances to say much; in tens or fives while there are only a few.
// want: 30 for thirties, once there are enough games for two sets worth comparing.
export const setSize = (n, want) => (want === 30 && n >= 40 ? 30 : n >= 30 ? 20 : n > 10 ? 10 : 5);
// The latest set against the one just before it: the same two the charts end with. Neither may have fewer than ten games.
export function lately(records, want) {
  const s = records.filter((r) => r.a != null).sort((a, b) => b.d - a.d), size = setSize(s.length, want), last = s.slice(0, size), before = s.slice(size, 2 * size), ok = last.length >= 10 && before.length >= 10;
  return { ok, last: ok ? last : [], before: ok ? before : [] };
}
// One point's worth of records, however they were put together
export function point(records) {
  const rated = records.filter((r) => r.a != null), told = records.filter((r) => r.o), gave = told.reduce((n, r) => n + total(r.o), 0), m = records.reduce((n, r) => n + total(r.m), 0), f = records.reduce((n, r) => n + total(r.f), 0);
  return { n: records.length, acc: rated.length ? mean(rated.map((r) => r.a)) : null, blunder: mean(records.map((r) => r.x || 0)), chances: m + f, caught: f, rate: m + f ? 100 * f / (m + f) : null, gave, gives: told.length ? gave / told.length : null };   // gives: chances given away, for each game (records from before that was counted are left out)
}
// By calendar month or quarter, the latest twelve; one with fewer than five games is marked, as it says less
export function byTime(records, unit) {
  const sets = new Map();
  for (const r of records) { const d = new Date(r.d), q = unit === 'quarter' ? Math.floor(d.getMonth() / 3) : d.getMonth(), k = d.getFullYear() * 12 + q; if (!sets.has(k)) sets.set(k, { y: d.getFullYear(), q, all: [] }); sets.get(k).all.push(r); }
  return [...sets.entries()].sort((a, b) => a[0] - b[0]).slice(-12).map(([, s]) => { const y = String(s.y).slice(2), p = point(s.all); return { ...p, few: p.n < 5, name: unit === 'quarter' ? 'Q' + (s.q + 1) + ' ' + y : MON[s.q] + (s.q === 0 ? ' ' + y : ''), full: unit === 'quarter' ? MON[s.q * 3] + ' to ' + MON[s.q * 3 + 2] + ' ' + s.y : MON[s.q] + ' ' + s.y, dates: p.n + ' game' + (p.n === 1 ? '' : 's') }; }).filter((p) => p.acc != null);
}
