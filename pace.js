// How long a review takes on this device, for a game of the player's usual length. A short timing the first time the
// Review tab opens gives a first estimate; every finished review then replaces it with what that setting really took.
import { crewSize } from './crew.js';
// One engine's time for one position, against the standard engine's quick look (depth 12) = 1. Measured on positions from
// real games; 15 is the smart review (review.js).
const COST = { lite: { 12: 1, 15: 3.5, 16: 8.8, 20: 44, 24: 165 }, full: { 12: 1.6, 15: 4.5, 16: 14, 20: 62, 24: 190 } };
const TRY = ['r1bqkbnr/pp1ppppp/2n5/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', 'r2q1rk1/pp2bppp/2n1bn2/3p4/3N4/2N1B3/PPP1BPPP/R2Q1RK1 w - - 6 11', '2r2rk1/1b2qppp/p3pn2/1p6/3P4/P1NB4/1P2QPPP/2R2RK1 b - - 2 17', '8/5pk1/3p2p1/1p1Pp2p/1P2P3/5PP1/r4K1P/2R5 w - - 0 36'];

// How strong a review is, whichever engine made it: the full engine counts as two and a half steps deeper (a rule of thumb).
// The strongest review of a game is the one that is kept, opened and synced.
export const KEEP = 100;   // reviews kept for each player, the newest ones
export const strength = (r) => (r.depth || 0) + (r.eng === 'full' ? 2.5 : 0);
export function howLong(s) {
  if (s < 55) return Math.max(5, Math.round(s / 5) * 5) + ' s';
  if (s < 5400) return Math.max(1, Math.round(s / 60)) + ' min';
  return Math.round(s / 360) / 10 + ' hours';
}
export function initPace({ Engine, store, games }) {
  const power = () => store.get('power', 'fast'), get = () => store.get('pace', null) || {};
  let timing = null;
  const length = () => { const g = games().slice(0, 50); return g.length ? g.reduce((a, x) => a + x.moves.length, 0) / g.length : 80; };
  function per(kind, depth) {   // one engine's seconds for one position, or null if nothing is known yet
    const p = get(), real = p.real || {};
    if (real[kind + depth]) return real[kind + depth];
    const from = (k) => { const x = Object.keys(COST[k]).filter((d) => real[k + d]).map((d) => real[k + d] / COST[k][d]); return x.length ? x.reduce((a, b) => a + b, 0) / x.length : 0; };
    const unit = from(kind) || p.unit || from(kind === 'full' ? 'lite' : 'full');
    return unit ? unit * COST[kind][depth] : null;
  }
  return {
    moves: () => Math.round(length() / 2),
    game(kind, depth) { const s = per(kind, depth); return s ? s * (length() + 1) / crewSize(power(), kind) : null; },
    per,
    learn(kind, depth, positions, seconds, engines) {   // engines: how many were at work, if not the usual number
      if (positions < 20 || !COST[kind][depth]) return;
      const p = get(), real = p.real || (p.real = {}), k = kind + depth, now = seconds * (engines || crewSize(power(), kind)) / positions;
      real[k] = real[k] ? real[k] * 0.6 + now * 0.4 : now;
      store.set('pace', p);
    },
    async time() {   // a second or two of work, once per device
      if (timing || get().unit || get().real) return;
      timing = true;
      const team = Array.from({ length: crewSize(power(), 'lite') }, () => new Engine());
      try {
        await Promise.all(team.map((e) => e.ready));
        const t0 = performance.now(), all = await Promise.race([Promise.all(team.map(async (e, k) => { for (let i = 0; i < 4; i++) await e.analyse(TRY[(i + k) % 4], { depth: 12, multipv: 2 }); return true; })), new Promise((ok) => setTimeout(() => ok(false), 20000))]);
        if (all) store.set('pace', { ...get(), unit: (performance.now() - t0) / 1000 / 4 });
      } catch (e) { /* no estimate, then */ }
      for (const e of team) e.w.terminate();
      timing = null;
    },
  };
}
