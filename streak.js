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
export const RULES = 2;   // 2: medals are won only from the day the player first saw them, not for games long past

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
// Two devices: the fuller day, the earlier start, every medal already shown, and the medals won in single games (extra)
export function mergeStreak(a, b) {
  if (!a || !b) return a || b || null;
  const d = { ...a.days }; for (const [k, v] of Object.entries(b.days || {})) d[k] = Math.max(d[k] || 0, v);
  const days = Object.fromEntries(Object.entries(d).sort()), v = (x) => x.v || 1;
  if (v(a) !== v(b)) { const top = v(a) > v(b) ? a : b; return { v: v(top), days, from: top.from || null, seen: { ...(top.seen || {}) }, extra: { ...(top.extra || {}) } }; }   // kept under older rules: only its days still count
  const extra = { ...(a.extra || {}) }; for (const [id, day] of Object.entries(b.extra || {})) if (!extra[id] || day < extra[id]) extra[id] = day;   // the earlier day
  return { v: v(a), days, from: !a.from || !b.from ? a.from || b.from || null : a.from < b.from ? a.from : b.from, seen: { ...(b.seen || {}), ...(a.seen || {}) }, extra: Object.fromEntries(Object.entries(extra).sort()) };
}

const RUNS = [[1, 'bronze'], [2, 'bronze'], [3, 'bronze'], [7, 'silver'], [14, 'gold'], [30, 'gold'], [50, 'diamond'], [100, 'diamond']], GAMES = [[5, 'bronze'], [10, 'bronze'], [25, 'silver'], [50, 'silver'], [100, 'gold'], [200, 'gold'], [500, 'diamond']];
// Every medal: id, name, how it is won, the colour of its ring, whether it stays a surprise until won, and its own little
// monster: [colour, eyes, what is on its head, mouth]. chip: what the small disc says (a number, or a picture)
const LOOK = { run1: ['#FFD9A0', 2, 'tuft', 1], run2: ['#9FE3FF', 1, 'feelers', 2], games5: ['#C3F0A8', 2, 'ears', 0], games10: ['#FFB3C7', 3, 'feelers', 1], run3: ['#FF9A73', 1, 'ears', 0], run7: ['#63D8C4', 2, 'feelers', 0], run14: ['#B79CFF', 3, 'horns', 0], run30: ['#FF8AB8', 2, 'spikes', 1], run50: ['#8BD45A', 1, 'horns', 2], run100: ['#FFD24A', 2, 'crown', 0],
  record: ['#FF6B6B', 2, 'tuft', 1], week: ['#6FB7FF', 2, 'ears', 2], month10: ['#9BE8A8', 1, 'feelers', 1], month20: ['#D7A6FF', 3, 'spikes', 0],
  games25: ['#57C7E3', 2, 'tuft', 0], games50: ['#FFC08A', 2, 'horns', 1], games100: ['#A8E063', 3, 'ears', 2], games200: ['#FF9FD6', 1, 'spikes', 0], games500: ['#FFE27A', 3, 'crown', 1],
  double: ['#FFB86B', 2, 'feelers', 1], back: ['#B5E48C', 2, 'tuft', 2], weekend: ['#FF8FA3', 1, 'tuft', 0], shield: ['#8EC5FF', 2, 'horns', 0], tournament: ['#E0B3FF', 2, 'ears', 1],
  again: ['#FFA36B', 2, 'horns', 1], brave: ['#F7C948', 2, 'spikes', 0], long: ['#9AD0A0', 1, 'tuft', 2], team: ['#A7B8FF', 2, 'feelers', 0] };
const MEDALS = [
  ...RUNS.map(([n, tier]) => ({ id: 'run' + n, chip: String(n), name: n === 1 ? 'First day' : n + ' in a row', how: n === 1 ? 'Play a game today' : 'Play on ' + n + ' days in a row', tier, run: n })),
  { id: 'record', chip: '🚀', name: 'Record breaker', how: 'Beat your longest run', tier: 'gold' },
  { id: 'week', chip: '📅', name: 'Perfect week', how: 'Play every day from Monday to Sunday', tier: 'silver' },
  { id: 'month10', chip: '10', name: '10-day month', how: 'Play on 10 days in one month', tier: 'bronze' },
  { id: 'month20', chip: '20', name: '20-day month', how: 'Play on 20 days in one month', tier: 'gold' },
  ...GAMES.map(([n, tier]) => ({ id: 'games' + n, chip: String(n), name: n + ' games', how: 'Play ' + n + ' games', tier, games: n })),
  { id: 'double', chip: '✌️', name: 'Double day', how: 'Two games in one day', tier: 'bronze', secret: true },
  { id: 'back', chip: '🦘', name: 'Bounce back', how: 'Came back after a week away', tier: 'bronze', secret: true },
  { id: 'weekend', chip: '🎈', name: 'Weekend player', how: 'Played on Saturday and on Sunday', tier: 'bronze', secret: true },
  { id: 'shield', chip: '🛡️', name: 'Saved by a shield', how: 'A shield kept your run going', tier: 'silver', secret: true },
  { id: 'tournament', chip: '🏟️', name: 'Tournament player', how: 'Played in a tournament', tier: 'silver', secret: true },
  // for being brave: none of these asks for a win
  { id: 'again', chip: '💪', name: 'Back on the board', how: 'Played again after a tough game', tier: 'silver', secret: true },
  { id: 'brave', chip: '🦁', name: 'Brave game', how: 'Took on a stronger player', tier: 'silver', secret: true },
  { id: 'long', chip: '⏳', name: 'Fought to the end', how: 'Played a game of 40 moves or more', tier: 'bronze', secret: true },
  { id: 'team', chip: '🤝', name: 'Team day', how: 'Played on the same day as your family', tier: 'bronze', secret: true },
];
// The picture of a medal: a ring in its colour, its monster inside, and the disc. hidden: a surprise not yet won.
// Nothing in it is referred to by name, so the same medal can be on the page twice (the Report and the hunt).
const RING = { bronze: ['#F3B37C', '#C17A3A', '#7A4313'], silver: ['#EEF3F6', '#A9B8C2', '#566772'], gold: ['#FFE680', '#F2B92E', '#9A6400'], diamond: ['#C9F6FF', '#5CC8EE', '#17698C'], none: ['#D5DCE0', '#98A5AD', '#5B6870'] };
const FONT = 'font-family="ui-rounded, \'Arial Rounded MT Bold\', \'Fredoka\', system-ui, sans-serif" font-weight="800" text-anchor="middle"';
const eye = (x, y, r) => '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="#fff"/><circle cx="' + (x + 1) + '" cy="' + (y + 1) + '" r="' + r / 2 + '" fill="#1B2430"/><circle cx="' + (x - 1) + '" cy="' + (y - 2) + '" r="' + r / 5 + '" fill="#fff"/>';
const HEAD = {
  ears: (c) => '<path d="M42 44 L36 26 L50 38Z M78 44 L84 26 L70 38Z" fill="' + c + '"/>',
  feelers: (c) => '<path d="M46 42 L40 32 M74 42 L80 32" stroke="' + c + '" stroke-width="4" stroke-linecap="round"/><circle cx="40" cy="31" r="6" fill="' + c + '"/><circle cx="80" cy="31" r="6" fill="' + c + '"/>',
  horns: (c) => '<path d="M46 42 C40 34 40 26 46 20 C46 30 50 34 54 38Z M74 42 C80 34 80 26 74 20 C74 30 70 34 66 38Z" fill="' + c + '"/>',
  spikes: (c) => '<path d="M46 43 L49 27 L55 40Z M54 40 L60 22 L66 40Z M65 40 L71 27 L74 43Z" fill="' + c + '"/>',
  tuft: (c) => '<path d="M58 40 C52 32 54 24 62 19 C60 26 64 29 67 24 C71 31 68 38 62 40Z" fill="' + c + '"/>',
  crown: () => '<path d="M42 40 L40 21 L50 30 L60 17 L70 30 L80 21 L78 40Z" fill="#fff" stroke="#F2B92E" stroke-width="2" stroke-linejoin="round"/><circle cx="60" cy="29" r="3" fill="#E5484D"/>',
};
const MOUTH = ['<path d="M48 80 Q60 92 72 80" fill="none" stroke="#1B2430" stroke-width="3.5" stroke-linecap="round"/><path d="M55 84 l4 6 l4 -6Z" fill="#fff"/>',
  '<path d="M47 79 Q60 98 73 79Z" fill="#1B2430"/><path d="M54 88 Q60 84 66 88 Q60 94 54 88Z" fill="#FF7A8A"/>',
  '<path d="M48 80 Q60 92 72 80" fill="none" stroke="#1B2430" stroke-width="3.5" stroke-linecap="round"/><path d="M51 83 l3 5 l3 -5Z M63 83 l3 5 l3 -5Z" fill="#fff"/>'];
export function medalArt(m, hidden) {
  const t = RING[hidden ? 'none' : m.tier], [c, eyes, head, mouth] = hidden ? ['#B8C2C8', 0, '', 0] : LOOK[m.id], chip = m.chip, small = /^\d+$/.test(chip) ? (chip.length > 2 ? 13 : 17) : 16;
  const face = eyes === 1 ? eye(60, 58, 12) : eyes === 2 ? eye(49, 58, 9) + eye(71, 58, 9) : eyes === 3 ? eye(45, 60, 7) + eye(60, 52, 8) + eye(75, 60, 7) : '<text x="60" y="76" font-size="34" fill="#fff" ' + FONT + '>?</text>';
  return '<svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="48" fill="#0A4A54"/><circle cx="60" cy="52" r="30" fill="#12707A"/>' + (head ? HEAD[head](c) : '') +
    '<path d="M32 104 C28 68 38 38 60 38 C82 38 92 68 88 104Z" fill="' + c + '"/>' + face + (eyes ? MOUTH[mouth] : '') +
    '<circle cx="60" cy="60" r="51" fill="none" stroke="' + t[1] + '" stroke-width="10"/><circle cx="60" cy="60" r="55.2" fill="none" stroke="' + t[2] + '" stroke-width="1.6"/><circle cx="60" cy="60" r="51" fill="none" stroke="' + t[0] + '" stroke-width="3" stroke-dasharray="3 7" stroke-linecap="round"/>' +
    (hidden ? '' : '<circle cx="94" cy="94" r="19" fill="#fff"/><circle cx="94" cy="94" r="16" fill="' + t[1] + '"/><text x="94" y="' + (small === 13 ? 99 : 100) + '" font-size="' + small + '" fill="' + (m.tier === 'bronze' ? '#fff' : t[2]) + '" ' + FONT + '>' + chip + '</text>') + '</svg>';
}

export const EVENTS = ['tournament', 'again', 'brave', 'long', 'team'];
export const HIGHER = 50, LONG = 80;   // "a stronger player" is rated this much higher; "a long game" has this many half-moves
// The first day of each medal that one game can win. games: { date, result, myRating, oppRating, moves, src }, from: the start
export function eventsOf(games, from) {
  const list = (games || []).filter((g) => g.date && dayKey(g.date) >= from).sort((a, b) => a.date - b.date), out = {}, first = (id, t) => { const d = dayKey(t); if (!out[id] || d < out[id]) out[id] = d; };
  list.forEach((g, i) => {
    if (g.src === 'Tournament') first('tournament', g.date);
    if (g.myRating && g.oppRating && g.oppRating - g.myRating >= HIGHER) first('brave', g.date);
    if (g.moves && g.moves.length >= LONG) first('long', g.date);
    const next = list[i + 1];
    if (g.result === 'loss' && next && dayKey(next.date) <= plus(dayKey(g.date), 1)) first('again', next.date);   // the same day or the next
  });
  return out;
}
// Two players: the days in a row on which both played (today can still come), the best such run, and who has played today
export function together(a, b, today) {
  const both = (d) => !!(a[d] && b[d]), keys = Object.keys(a || {}).filter((d) => d <= today && both(d)).sort();
  let run = 0, best = 0, cur = 0, prev = null;
  for (let d = both(today) ? today : plus(today, -1); both(d); d = plus(d, -1)) run++;
  for (const d of keys) { cur = prev && plus(prev, 1) === d ? cur + 1 : 1; if (cur > best) best = cur; prev = d; }
  return { run, best, both: both(today), mine: !!a[today], theirs: !!b[today], first: (from) => keys.find((d) => d >= from) || null };
}
// log: games on each day. today: its key. from: the day the player first saw this: shields and medals count from then,
// so nothing is handed out for games long past; the records look at every day. also: the day of each medal that comes
// from a single game or from the family: { tournament, again, brave, long, team }
export function walk(log, today, from, also = {}) {
  const keys = Object.keys(log || {}).filter((k) => log[k] > 0 && k <= today).sort(), won = {}, saved = [], month = {};
  const s = { mrun: 0, mgames: 0, run: 0, best: 0, bestEnd: null, base: 0, shields: 0, toShield: EVERY, saved, today: !!(log && log[today]), played: keys.length, games: 0, won, month, most: 0, mostDay: null, first: keys[0] || null };
  const win = (id, k) => { if (!won[id]) won[id] = k; };
  const since = {};   // days played in each month, from the start
  let last = null;
  for (let k = keys[0]; k && k <= today; k = plus(k, 1)) {
    const n = log[k] || 0;
    if (n) {
      s.run++; s.games += n;
      if (from && k >= from && s.run % EVERY === 0 && s.shields < HOLD) { s.shields++; s.newShield = k === today; }
      const m = k.slice(0, 7); month[m] = (month[m] || 0) + 1;
      if (n > s.most) { s.most = n; s.mostDay = k; }
      if (from && k >= from) {
        s.mrun++; s.mgames += n; since[m] = (since[m] || 0) + 1;
        for (const [r] of RUNS) if (s.mrun >= r) win('run' + r, k);
        for (const [g] of GAMES) if (s.mgames >= g) win('games' + g, k);
        if (since[m] >= 10) win('month10', k); if (since[m] >= 20) win('month20', k);
        if (n >= 2) win('double', k);
        if (last && last >= from && (at(k) - at(last)) / 864e5 > 7.5) win('back', k);
        if (weekday(k) === 6 && plus(k, -1) >= from && log[plus(k, -1)]) win('weekend', k);
        if (weekday(k) === 6 && plus(k, -6) >= from && [1, 2, 3, 4, 5, 6].every((i) => log[plus(k, -i)])) win('week', k);
        if (s.base >= 2 && s.run > s.base) win('record', k);
      }
      last = k;
    } else if (k !== today) {   // today can still be played
      if (s.shields > 0) { s.shields--; saved.push(k); win('shield', k); } else s.run = s.mrun = 0;
    }
    if (s.run > s.best) { s.best = s.run; s.bestEnd = k; }
    if (!from || k < from) s.base = s.best;
  }
  for (const id of EVENTS) if (also[id] && from && also[id] >= from) win(id, also[id]);
  s.toShield = EVERY - (s.run % EVERY);
  s.medals = MEDALS.map((m) => ({ ...m, got: won[m.id] || null, at: m.run ? Math.min(s.mrun, m.run) : m.games ? Math.min(s.mgames, m.games) : null, of: m.run || m.games || null }));
  s.next = s.medals.find((m) => m.run && !m.got) || null;
  s.got = s.medals.filter((m) => m.got).length;
  const top = Object.entries(month).sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? 1 : -1))[0];
  s.topMonth = top ? { key: top[0], n: top[1] } : null;
  s.thisMonth = month[today.slice(0, 7)] || 0;
  return s;
}

/* ----- how it looks ----- */
const badge = (m, fresh) => (m.got
  ? '<div class="sk-m' + (fresh ? ' new' : '') + '"><span class="sk-b">' + medalArt(m) + '</span><b>' + m.name + '</b>' + (m.secret ? '<small>' + m.how + '</small>' : '') + '<small>' + (fresh ? 'New! ' : '') + nice(m.got) + '</small></div>'
  : m.secret ? '<div class="sk-m locked"><span class="sk-b">' + medalArt(m, true) + '</span><b>Surprise</b><small>Keep playing to find it</small></div>'
    : '<div class="sk-m locked"><span class="sk-b">' + medalArt(m) + '</span><b>' + m.name + '</b><small>' + (m.id === 'record' ? 'Beat your longest run' : m.of ? m.at + ' of ' + m.of : m.how) + '</small></div>');
// This week, Monday to Sunday: played, saved by a shield, today, or still to come
function week(s, log, today) {
  const mon = plus(today, -weekday(today));
  return '<div class="sk-week" role="img" aria-label="This week">' + ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((c, i) => { const k = plus(mon, i), cls = log[k] ? 'on' : s.saved.includes(k) ? 'saved' : k > today ? 'later' : k === today ? '' : 'off'; return '<span class="' + cls + (k === today ? ' now' : '') + '"><i>' + (log[k] ? '✓' : s.saved.includes(k) ? '🛡️' : '') + '</i>' + c + '</span>'; }).join('') + '</div>';
}
const say = (s) => (s.today ? (s.run > 1 ? 'Today\'s game is done. That\'s ' + days(s.run) + ' in a row!' : 'Today\'s game is done. Play tomorrow to start a run!')
  : !s.got ? 'Play one game today to win your first medal!'
  : s.run ? 'Play one game today to make it ' + days(s.run + 1) + ' in a row.' : 'Play one game today to start a new run.');
const shields = (s) => '<span class="sk-sh" title="Shields">' + Array.from({ length: HOLD }, (_, i) => '<i class="' + (i < s.shields ? 'on' : '') + '">🛡️</i>').join('') + '</span>';
const shieldSay = (s) => (s.shields >= HOLD ? 'You have both shields. A shield saves your run if you miss a day.' : (s.shields ? 'You have ' + s.shields + ' shield. ' : 'A shield saves your run if you miss a day. ') + (s.run ? 'Next shield in ' + days(s.toShield) + '.' : 'Win one with ' + EVERY + ' days in a row.'));
// The small strip for the hunt: the run, today, and any new medal
export function streakStrip(s, log, today, fresh, extra, nudge) {
  return '<button type="button" class="sk-strip' + (s.today ? ' done' : '') + '" data-hunt="streak"><span class="sk-fire" aria-hidden="true">' + (s.run ? '🔥' : '✨') + '</span><span class="sk-n"><b>' + s.run + '</b> ' + (s.run === 1 ? 'day' : 'days') + ' in a row</span>' + shields(s) +
    '<span class="sk-say">' + (fresh.length ? '🏅 New medal: ' + fresh[0].name + '! Tap to see.' : say(s) + (extra ? ' You win an extra monster today!' : '') + (nudge ? ' ' + nudge : '')) + '</span>' + week(s, log, today) + '</button>';
}
// What is said when the day's game has just come in: the run, any new medal with its monster, a new shield
export function wakeNote(s, fresh, extra) {
  return '<p class="wk-run"><span aria-hidden="true">🔥</span> <b>' + days(s.run) + ' in a row!</b></p>' +
    (fresh.length ? '<div class="wk-medals">' + fresh.map((m) => '<div class="wk-m"><span class="sk-b">' + medalArt(m) + '</span><b>New medal!</b><span>' + m.name + '</span></div>').join('') + '</div>' : '') +
    (s.newShield ? '<p>🛡️ You won a shield! It saves your run if you miss a day.</p>' : '') + (extra ? '<p>🎁 One extra monster for you today!</p>' : '');
}
// The whole page: the run, this week, shields, medals, records, the month, and the family
// o: { fresh: medals not yet shown, family: [{ name, s }], open: whether the cabinet starts open, link: whether to offer Lichess }
export function streakPage(s, log, today, o, esc) {
  const got = s.medals.filter((m) => m.got).length, isNew = new Set(o.fresh.map((m) => m.id)), d = at(today), y = d.getFullYear(), mo = d.getMonth(), first = (new Date(y, mo, 1).getDay() + 6) % 7, len = new Date(y, mo + 1, 0).getDate();
  const cells = Array.from({ length: first }, () => '<span></span>').concat(Array.from({ length: len }, (_, i) => { const k = y + '-' + pad(mo + 1) + '-' + pad(i + 1); return '<span class="' + (log[k] ? 'on' : s.saved.includes(k) ? 'saved' : '') + (k === today ? ' now' : '') + '">' + (i + 1) + '</span>'; })).join('');
  const rec = [['Longest run', s.best ? days(s.best) + (s.bestEnd ? ' <small>to ' + nice(s.bestEnd) + '</small>' : '') : '–'], ['Most days in a month', s.topMonth ? s.topMonth.n + ' <small>' + MONTH[+s.topMonth.key.slice(5) - 1] + ' ' + s.topMonth.key.slice(0, 4) + '</small>' : '–'], ['Most games in a day', s.most ? s.most + ' <small>' + nice(s.mostDay) + '</small>' : '–'], ['Days played', String(s.played)], ['Games played', String(s.games)]];
  const fam = (o.family || []).map((f) => { const t = f.together, n = esc(f.name);
    return '<div class="sk-fam"><b>' + n + '</b><span>' + (f.s.run ? '🔥 ' + days(f.s.run) + ' in a row' : 'No run yet') + '</span><span>' + (f.s.today ? '✓ played today' : 'not yet today') + '</span><span>best ' + f.s.best + '</span>' +
      (t ? '<p class="sk-team">🤝 <b>Together: ' + days(t.run) + ' in a row</b>' + (t.best ? ' <span>(best ' + t.best + ')</span>' : '') + '. ' + (t.both ? 'You have both played today!' : t.theirs ? n + ' has played today. Your turn!' : t.mine ? 'You have played. Now it\'s ' + n + '\'s turn!' : 'It grows on every day you both play.') + '</p>' : '') + '</div>'; }).join('');
  return '<div class="sk-top' + (s.today ? ' done' : '') + '"><div class="sk-big"><span class="sk-fire" aria-hidden="true">' + (s.run ? '🔥' : '✨') + '</span><b>' + s.run + '</b><span>' + (s.run === 1 ? 'day' : 'days') + ' in a row</span></div>' +
    '<div class="sk-side"><p class="sk-say">' + say(s) + (o.extra ? ' You win an extra monster today!' : '') + '</p>' + week(s, log, today) + '<p class="sk-note">' + shields(s) + ' ' + shieldSay(s) + '</p>' +
    (s.next ? '<p class="sk-note">Next medal: <b>' + s.next.name + '</b>. ' + (s.next.run - s.mrun > 1 ? days(s.next.run - s.mrun) + ' to go.' : s.today ? 'Play tomorrow to win it!' : 'Play today to win it!') + ' Your longest run is ' + days(s.best) + '.</p>' : '') +
    (o.link && !s.today ? '<p class="sk-go"><a class="sk-play" href="https://lichess.org/" target="_blank" rel="noopener">Play on Lichess</a></p>' : '') + '</div></div>' +
    (fam ? '<div class="sk-fams">' + fam + '</div>' : '') +
    '<details class="sk-more"' + (o.open ? ' open' : '') + '><summary>🏅 Medals: ' + got + ' of ' + s.medals.length + (o.fresh.length ? ' <span class="sk-tag">' + o.fresh.length + ' new</span>' : '') + '</summary><div class="sk-medals">' + s.medals.map((m) => badge(m, isNew.has(m.id))).join('') + '</div>' +
    '<h3>Records</h3><div class="sk-recs">' + rec.map(([k, v]) => '<div><span>' + k + '</span><b>' + v + '</b></div>').join('') + '</div>' +
    '<h3>' + MONTH[mo] + ': ' + days(s.thisMonth) + ' played</h3><div class="sk-cal"><i>M</i><i>T</i><i>W</i><i>T</i><i>F</i><i>S</i><i>S</i>' + cells + '</div>' +
    '<p class="sk-note">A day counts when you finish one rapid or classical game of more than ' + o.short + ' moves, win or lose. A shield is used by itself when you miss a day. Medals and shields count from ' + nice(o.from) + '; the records look at every game.</p></details>';
}
