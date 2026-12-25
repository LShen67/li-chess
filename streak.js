// One game a day. Which days had a game, the run of days in a row, the shields that save a missed day, the medals
// and the records. Everything is worked out afresh from the log of days, so two devices always agree.
// A day is a day on the device's own clock.
const pad = (n) => String(n).padStart(2, '0'), MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const dayKey = (t) => { const d = new Date(t); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const at = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d, 12); };   // noon: safe when the clocks change
export const plus = (k, n) => { const d = at(k); d.setDate(d.getDate() + n); return dayKey(d); };
const weekday = (k) => (at(k).getDay() + 6) % 7;   // Monday is 0
const nice = (k) => { const d = at(k); return d.getDate() + ' ' + MON[d.getMonth()] + ' ' + d.getFullYear(); };
const days = (n) => n + ' day' + (n === 1 ? '' : 's');
export const EVERY = 5, HOLD = 2;   // a shield for every five days in a row; two at most

// The log: games on each day. kept: the log so far; history: every game's small record; games: the games on the device.
// A day never loses games, so one that has left the device is still counted.
export function daysOf(kept, history, games) {
  const when = {}, n = {}, out = { ...(kept || {}) };
  for (const [id, r] of Object.entries(history || {})) if (r && r.d) when[id] = r.d;
  for (const g of games || []) if (g.date) when[g.id] = g.date;
  for (const t of Object.values(when)) { const k = dayKey(t); n[k] = (n[k] || 0) + 1; }
  for (const [k, v] of Object.entries(n)) out[k] = Math.max(out[k] || 0, v);
  return out;
}
// Two devices: the fuller day, the earlier start, every medal already shown
export function mergeStreak(a, b) {
  if (!a || !b) return a || b || null;
  const d = { ...a.days }; for (const [k, v] of Object.entries(b.days || {})) d[k] = Math.max(d[k] || 0, v);
  return { days: Object.fromEntries(Object.entries(d).sort()), from: !a.from || !b.from ? a.from || b.from || null : a.from < b.from ? a.from : b.from, seen: { ...(b.seen || {}), ...(a.seen || {}) } };
}

const RUNS = [[3, 'bronze'], [7, 'silver'], [14, 'gold'], [30, 'gold'], [50, 'diamond'], [100, 'diamond']], GAMES = [[25, 'bronze'], [50, 'bronze'], [100, 'silver'], [200, 'gold'], [300, 'gold'], [500, 'diamond']];
// Every medal: id, picture, name, how it is won, colour, and whether it stays a surprise until won
const MEDALS = [
  ...RUNS.map(([n, tier]) => ({ id: 'run' + n, icon: '🔥', name: n + ' in a row', how: 'Play on ' + n + ' days in a row', tier, run: n })),
  { id: 'record', icon: '🚀', name: 'Record breaker', how: 'Beat your longest run', tier: 'gold' },
  { id: 'week', icon: '📅', name: 'Perfect week', how: 'Play every day from Monday to Sunday', tier: 'silver' },
  { id: 'month10', icon: '🗓️', name: '10-day month', how: 'Play on 10 days in one month', tier: 'bronze' },
  { id: 'month20', icon: '🗓️', name: '20-day month', how: 'Play on 20 days in one month', tier: 'gold' },
  ...GAMES.map(([n, tier]) => ({ id: 'games' + n, icon: '♟️', name: n + ' games', how: 'Play ' + n + ' games', tier, games: n })),
  { id: 'double', icon: '✌️', name: 'Double day', how: 'Two games in one day', tier: 'bronze', secret: true },
  { id: 'back', icon: '🦘', name: 'Bounce back', how: 'Came back after a week away', tier: 'bronze', secret: true },
  { id: 'weekend', icon: '🎈', name: 'Weekend player', how: 'Played on Saturday and on Sunday', tier: 'bronze', secret: true },
  { id: 'shield', icon: '🛡️', name: 'Saved by a shield', how: 'A shield kept your run going', tier: 'silver', secret: true },
  { id: 'tournament', icon: '🏟️', name: 'Tournament player', how: 'Played in a tournament', tier: 'silver', secret: true },
];

// log: games on each day. today: its key. from: the day shields began (runs before it had none). also: { tournament: day }
export function walk(log, today, from, also = {}) {
  const keys = Object.keys(log || {}).filter((k) => log[k] > 0 && k <= today).sort(), won = {}, saved = [], month = {};
  const s = { run: 0, best: 0, bestEnd: null, base: 0, shields: 0, toShield: EVERY, saved, today: !!(log && log[today]), played: keys.length, games: 0, won, month, most: 0, mostDay: null, first: keys[0] || null };
  const win = (id, k) => { if (!won[id]) won[id] = k; };
  let last = null;
  for (let k = keys[0]; k && k <= today; k = plus(k, 1)) {
    const n = log[k] || 0;
    if (n) {
      s.run++; s.games += n;
      if (from && k >= from && s.run % EVERY === 0 && s.shields < HOLD) s.shields++;
      const m = k.slice(0, 7); month[m] = (month[m] || 0) + 1;
      if (n > s.most) { s.most = n; s.mostDay = k; }
      for (const [r] of RUNS) if (s.run >= r) win('run' + r, k);
      for (const [g] of GAMES) if (s.games >= g) win('games' + g, k);
      if (month[m] >= 10) win('month10', k); if (month[m] >= 20) win('month20', k);
      if (n >= 2) win('double', k);
      if (last && (at(k) - at(last)) / 864e5 > 7.5) win('back', k);
      if (weekday(k) === 6 && log[plus(k, -1)]) win('weekend', k);
      if (weekday(k) === 6 && [1, 2, 3, 4, 5, 6].every((i) => log[plus(k, -i)])) win('week', k);
      if (from && k >= from && s.base >= 2 && s.run > s.base) win('record', k);
      last = k;
    } else if (k !== today) {   // today can still be played
      if (s.shields > 0) { s.shields--; saved.push(k); win('shield', k); } else s.run = 0;
    }
    if (s.run > s.best) { s.best = s.run; s.bestEnd = k; }
    if (!from || k < from) s.base = s.best;
  }
  if (also.tournament) win('tournament', also.tournament);
  s.toShield = EVERY - (s.run % EVERY);
  s.medals = MEDALS.map((m) => ({ ...m, got: won[m.id] || null, at: m.run ? Math.min(s.run, m.run) : m.games ? Math.min(s.games, m.games) : null, of: m.run || m.games || null }));
  s.next = s.medals.find((m) => m.run && !m.got) || null;
  const top = Object.entries(month).sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? 1 : -1))[0];
  s.topMonth = top ? { key: top[0], n: top[1] } : null;
  s.thisMonth = month[today.slice(0, 7)] || 0;
  return s;
}

/* ----- how it looks ----- */
const badge = (m, fresh) => (m.got
  ? '<div class="sk-m ' + m.tier + (fresh ? ' new' : '') + '"><span class="sk-b" aria-hidden="true">' + m.icon + '</span><b>' + m.name + '</b><small>' + (fresh ? 'New! ' : '') + nice(m.got) + '</small></div>'
  : m.secret ? '<div class="sk-m locked"><span class="sk-b" aria-hidden="true">?</span><b>Surprise</b><small>Keep playing to find it</small></div>'
    : '<div class="sk-m locked"><span class="sk-b" aria-hidden="true">' + m.icon + '</span><b>' + m.name + '</b><small>' + (m.id === 'record' ? 'Beat your longest run' : m.of ? m.at + ' of ' + m.of : m.how) + '</small></div>');
// This week, Monday to Sunday: played, saved by a shield, today, or still to come
function week(s, log, today) {
  const mon = plus(today, -weekday(today));
  return '<div class="sk-week" role="img" aria-label="This week">' + ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((c, i) => { const k = plus(mon, i), cls = log[k] ? 'on' : s.saved.includes(k) ? 'saved' : k > today ? 'later' : k === today ? '' : 'off'; return '<span class="' + cls + (k === today ? ' now' : '') + '"><i>' + (log[k] ? '✓' : s.saved.includes(k) ? '🛡️' : '') + '</i>' + c + '</span>'; }).join('') + '</div>';
}
const say = (s) => (s.today ? (s.run > 1 ? 'Today\'s game is done. That\'s ' + days(s.run) + ' in a row!' : 'Today\'s game is done. Play tomorrow to start a run!')
  : s.run ? 'Play one game today to make it ' + days(s.run + 1) + ' in a row.' : 'Play one game today to start a new run.');
const shields = (s) => '<span class="sk-sh" title="Shields">' + Array.from({ length: HOLD }, (_, i) => '<i class="' + (i < s.shields ? 'on' : '') + '">🛡️</i>').join('') + '</span>';
const shieldSay = (s) => (s.shields >= HOLD ? 'You have both shields. A shield saves your run if you miss a day.' : (s.shields ? 'You have ' + s.shields + ' shield. ' : 'A shield saves your run if you miss a day. ') + (s.run ? 'Next shield in ' + days(s.toShield) + '.' : 'Win one with ' + EVERY + ' days in a row.'));
// The small strip for the hunt: the run, today, and any new medal
export function streakStrip(s, log, today, fresh, extra) {
  return '<button type="button" class="sk-strip' + (s.today ? ' done' : '') + '" data-hunt="streak"><span class="sk-fire" aria-hidden="true">' + (s.run ? '🔥' : '✨') + '</span><span class="sk-n"><b>' + s.run + '</b> ' + (s.run === 1 ? 'day' : 'days') + ' in a row</span>' + shields(s) +
    '<span class="sk-say">' + (fresh.length ? '🏅 New medal: ' + fresh[0].name + '! Tap to see.' : say(s) + (extra ? ' You win an extra monster today!' : '')) + '</span>' + week(s, log, today) + '</button>';
}
// The whole page: the run, this week, shields, medals, records, the month, and the family
// o: { fresh: medals not yet shown, family: [{ name, s }], open: whether the cabinet starts open, link: whether to offer Lichess }
export function streakPage(s, log, today, o, esc) {
  const got = s.medals.filter((m) => m.got).length, isNew = new Set(o.fresh.map((m) => m.id)), d = at(today), y = d.getFullYear(), mo = d.getMonth(), first = (new Date(y, mo, 1).getDay() + 6) % 7, len = new Date(y, mo + 1, 0).getDate();
  const cells = Array.from({ length: first }, () => '<span></span>').concat(Array.from({ length: len }, (_, i) => { const k = y + '-' + pad(mo + 1) + '-' + pad(i + 1); return '<span class="' + (log[k] ? 'on' : s.saved.includes(k) ? 'saved' : '') + (k === today ? ' now' : '') + '">' + (i + 1) + '</span>'; })).join('');
  const rec = [['Longest run', s.best ? days(s.best) + (s.bestEnd ? ' <small>to ' + nice(s.bestEnd) + '</small>' : '') : '–'], ['Most days in a month', s.topMonth ? s.topMonth.n + ' <small>' + MONTH[+s.topMonth.key.slice(5) - 1] + ' ' + s.topMonth.key.slice(0, 4) + '</small>' : '–'], ['Most games in a day', s.most ? s.most + ' <small>' + nice(s.mostDay) + '</small>' : '–'], ['Days played', String(s.played)], ['Games played', String(s.games)]];
  const fam = (o.family || []).map((f) => '<div class="sk-fam"><b>' + esc(f.name) + '</b><span>' + (f.s.run ? '🔥 ' + days(f.s.run) + ' in a row' : 'No run yet') + '</span><span>' + (f.s.today ? '✓ played today' : 'not yet today') + '</span><span>best ' + f.s.best + '</span></div>').join('');
  return '<div class="sk-top' + (s.today ? ' done' : '') + '"><div class="sk-big"><span class="sk-fire" aria-hidden="true">' + (s.run ? '🔥' : '✨') + '</span><b>' + s.run + '</b><span>' + (s.run === 1 ? 'day' : 'days') + ' in a row</span></div>' +
    '<div class="sk-side"><p class="sk-say">' + say(s) + (o.extra ? ' You win an extra monster today!' : '') + '</p>' + week(s, log, today) + '<p class="sk-note">' + shields(s) + ' ' + shieldSay(s) + '</p>' +
    (s.next ? '<p class="sk-note">Next medal: <b>' + s.next.name + '</b>, ' + days(s.next.run - s.run) + ' to go. Your longest run is ' + days(s.best) + '.</p>' : '') +
    (o.link && !s.today ? '<p class="sk-go"><a class="sk-play" href="https://lichess.org/" target="_blank" rel="noopener">Play on Lichess</a><button type="button" class="sk-check" data-streak="check">I\'ve played!</button></p>' : '') + '</div></div>' +
    (fam ? '<div class="sk-fams">' + fam + '</div>' : '') +
    '<details class="sk-more"' + (o.open ? ' open' : '') + '><summary>🏅 Medals: ' + got + ' of ' + s.medals.length + (o.fresh.length ? ' <span class="sk-tag">' + o.fresh.length + ' new</span>' : '') + '</summary><div class="sk-medals">' + s.medals.map((m) => badge(m, isNew.has(m.id))).join('') + '</div>' +
    '<h3>Records</h3><div class="sk-recs">' + rec.map(([k, v]) => '<div><span>' + k + '</span><b>' + v + '</b></div>').join('') + '</div>' +
    '<h3>' + MONTH[mo] + ': ' + days(s.thisMonth) + ' played</h3><div class="sk-cal"><i>M</i><i>T</i><i>W</i><i>T</i><i>F</i><i>S</i><i>S</i>' + cells + '</div>' +
    '<p class="sk-note">A day counts when you finish one rapid or classical game of more than ' + o.short + ' moves, win or lose. A shield is used by itself when you miss a day.</p></details>';
}
