// How long a review takes on this device, for a game of the player's usual length. A short timing the first time the
// Review tab opens gives a first estimate; every finished review then replaces it with what that setting really took.
import { cores, crewSize } from './crew.js';
// One engine's time for one position, against the standard engine's quick look (depth 12) = 1. Measured on positions from
// real games; 15 is the smart review (review.js).
const COST = { lite: { 12: 1, 15: 3.5, 16: 8.8, 20: 44, 24: 165 }, full: { 12: 1.6, 15: 6.4, 16: 17, 20: 70, 24: 210 } };
const TRY = ['r1bqkbnr/pp1ppppp/2n5/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', 'r2q1rk1/pp2bppp/2n1bn2/3p4/3N4/2N1B3/PPP1BPPP/R2Q1RK1 w - - 6 11', '2r2rk1/1b2qppp/p3pn2/1p6/3P4/P1NB4/1P2QPPP/2R2RK1 b - - 2 17', '8/5pk1/3p2p1/1p1Pp2p/1P2P3/5PP1/r4K1P/2R5 w - - 0 36'];
const EASIER = 0.36;   // an ordinary position, met right after the one before it, takes about this much of what those four take

// How strong a review is, whichever engine made it: the full engine counts as two and a half steps deeper (a rule of thumb).
// The strongest review of a game is the one that is kept, opened and synced.
export const KEEP = 400;   // reviews kept for each player, the newest ones: room for six months of games and more
export const reviewDay = (it) => (it.meta && it.meta.gid && it.meta.date) || new Date(it.at || 0).toISOString().slice(0, 10);   // the day of its game; for a pasted one, the day it was reviewed
export const strength = (r) => (r.depth || 0) + (r.eng === 'full' ? 2.5 : 0);
export function howLong(s) {
  if (s < 55) return Math.max(5, Math.round(s / 5) * 5) + ' s';
  if (s < 5400) return Math.max(1, Math.round(s / 60)) + ' min';
  return (s < 36000 ? Math.round(s / 360) / 10 : Math.round(s / 3600)) + ' hours';
}
// Asks an engine about one position after another, but not for ever. In a hopelessly won one it can get lost for minutes, long
// after it knows the answer, so none gets more than eight times what the others took (the slowest ordinary ones take four).
// over: says whether it has all been called off. usual: seconds for one at that depth, as far as this device knows; that goes
// for the first few, with more room, until there are others to compare with.
function patient(over, usual) {
  const seen = {}, FIRST = { 12: 8, 16: 60, 20: 240, 24: 600 };
  return async function ask(engine, fen, how, again) {
    const x = seen[how.depth] || (seen[how.depth] = { n: 0, s: 0 }), t = performance.now();
    const res = await engine.analyse(fen, { ...how, most: x.n >= 8 ? Math.max(1.5, 8 * x.s / x.n) : usual(how.depth) ? Math.max(3, 16 * usual(how.depth)) : FIRST[how.depth] });
    if (!again && !over() && res.lines[0] && res.lines[0].depth < how.depth - 4) return ask(engine, fen, how, true);   // cut far too short: the device was asleep meanwhile
    x.n++; x.s += (performance.now() - t) / 1000;
    return res;
  };
}
// Engines side by side get in each other's way: on four cores, two, three and four of them were each 1.2, 1.3 and 1.4 times
// slower than one alone, so four do the work of not quite three.
const crowd = (n) => 1 + 0.43 * ((Math.max(1, n) - 1) / Math.max(1, cores() - 1)) ** 0.7;
export function initPace({ Engine, store, games }) {
  const power = () => store.get('power', 'fast');
  function get() {   // { unit: a quick look, real: { engine and depth: what it really took }, many: { and over how many positions } }, in seconds for an engine working alone
    const p = store.get('pace', null) || {};
    if (p.alone || !(p.unit || p.real)) return p;
    if (p.unit) p.unit *= EASIER / crowd(crewSize(power(), 'lite'));   // saved before engines were known to slow each other down
    for (const k of Object.keys(p.real || {})) p.real[k] /= crowd(crewSize(power(), k.slice(0, 4)));
    p.alone = true;
    store.set('pace', p);
    return p;
  }
  let timing = null;
  const length = () => { const g = games().slice(0, 50); return g.length ? g.reduce((a, x) => a + x.moves.length, 0) / g.length : 80; };
  function per(kind, depth) {   // one engine's seconds for one position, or null if nothing is known yet
    const p = get(), real = p.real || {};
    if (real[kind + depth]) return real[kind + depth];
    const from = (k) => { const far = (d) => Math.abs(Math.log(COST[k][d] / COST[kind][depth])), [d] = Object.keys(COST[k]).filter((x) => real[k + x]).sort((a, b) => far(a) - far(b)); return d ? real[k + d] / COST[k][d] : 0; };   // from the depth nearest to it
    const unit = from(kind) || from(kind === 'full' ? 'lite' : 'full') || p.unit;
    return unit ? unit * COST[kind][depth] : null;
  }
  const takes = (kind, depth, positions, engines) => { const s = per(kind, depth); return s ? s * positions * crowd(engines) / engines : null; };   // seconds for that many positions, or null
  return {
    moves: () => Math.round(length() / 2),
    game: (kind, depth) => takes(kind, depth, length() + 1, crewSize(power(), kind)),
    takes,
    patient: (kind, over) => patient(over, (d) => (COST[kind][d] ? per(kind, d) * crowd(cores()) : 0)),
    learn(kind, depth, positions, seconds, engines) {   // engines: how many were at work, if not the usual number
      if (positions < 20 || !COST[kind][depth]) return;
      const p = get(), real = p.real || (p.real = {}), k = kind + depth, n = engines || crewSize(power(), kind), now = seconds * n / positions / crowd(n);
      const many = p.many || (p.many = {}), had = real[k] ? Math.min(many[k] || 1000, 5000) : 0;   // the more it has seen, the steadier; but it never stops learning
      real[k] = ((real[k] || 0) * had + now * positions) / (had + positions);
      many[k] = had + positions;
      store.set('pace', { ...p, alone: true });
    },
    async time() {   // a second or two of work, once per device
      if (timing || get().unit || get().real) return;
      timing = true;
      const team = Array.from({ length: crewSize(power(), 'lite') }, () => new Engine());
      try {
        await Promise.all(team.map((e) => e.ready));
        // Once round to warm up (a browser runs new code slowly at first), then once round against the clock
        const round = () => Promise.race([Promise.all(team.map(async (e, k) => { for (let i = 0; i < 4; i++) await e.analyse(TRY[(i + k) % 4], { depth: 12, multipv: 2 }); return true; })), new Promise((ok) => setTimeout(() => ok(false), 20000))]);
        await round();
        for (const e of team) e.w.postMessage('ucinewgame');   // and forget the answers
        const t0 = performance.now();
        if (await round()) store.set('pace', { ...get(), alone: true, unit: (performance.now() - t0) / 1000 / 4 / crowd(team.length) * EASIER });
      } catch (e) { /* no estimate, then */ }
      for (const e of team) e.w.terminate();
      timing = null;
    },
  };
}
