// The seven tactical targets: given a position and the engine's best move there, which target did that move go for?
// Worked out from the board itself, and checked against the line the engine expects, so a label means something was won.
import { Chess } from './vendor/chess.js';

export const VERSION = 1;   // raised when the rules below change, so saved games are looked at again
export const TARGETS = {
  unprotected: { no: 1, name: 'Unprotected piece', many: 'unprotected pieces', what: 'Nothing was guarding it, so it was free to take.', tip: 'Before every move, look for pieces that nobody is guarding, yours and theirs.', clue: 'Something isn\'t being guarded!' },
  weak: { no: 2, name: 'Weakly protected piece', many: 'weakly protected pieces', what: 'It was guarded, but not well enough: taking it, or attacking it once more, won something.', tip: 'Count attackers and defenders. One more attacker than defenders wins the piece.', clue: 'Count the attackers and the defenders!' },
  king: { no: 3, name: 'King\'s danger zone', many: 'chances against the king', what: 'There was a checkmate, or a check that won something.', tip: 'Look at every check first. The king is always the most important target.', clue: 'The king is in danger!' },
  pin: { no: 4, name: 'Pinned piece', many: 'pinned pieces', what: 'It couldn\'t move away safely, with something more valuable behind it.', tip: 'Look along lines and diagonals: a piece stuck in front of its king or queen is a target.', clue: 'Something is stuck and can\'t move!' },
  fork: { no: 5, name: 'Forkable pieces', many: 'forks and double attacks', what: 'One move could attack two things at once.', tip: 'Look for one move that attacks two things at the same time, above all with your knights.', clue: 'One move can attack two things!' },
  lineup: { no: 6, name: 'Royal line-up', many: 'royal line-ups', what: 'The king or queen stood in line with another piece, so one attack hit both.', tip: 'When the king and queen are on one line, look for a bishop, rook or queen to attack them both.', clue: 'Two big pieces are standing in one line!' },
  trapped: { no: 7, name: 'Trapped piece', many: 'trapped pieces', what: 'It had no safe square to go to.', tip: 'Look for a piece with nowhere safe to go, then attack it.', clue: 'Something has nowhere to run!' },
};
export const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const WORTH = { ...VAL, k: 100 }, RAYS = { b: [[1, 1], [1, -1], [-1, 1], [-1, -1]], r: [[1, 0], [-1, 0], [0, 1], [0, -1]] };
RAYS.q = [...RAYS.b, ...RAYS.r];
const other = (c) => (c === 'w' ? 'b' : 'w');

// What the side to move wins by capturing with `mv`, if both sides then keep capturing on that square while it pays
// (least valuable piece first). In pawns: 3 for a clean knight, 0 for an even trade.
export function exchange(fen, mv, limit = 8) {
  const c = new Chess(fen);
  let done;
  try { done = c.move(mv); } catch (e) { return 0; }
  const won = VAL[done.captured] || 0;
  if (!limit) return won;
  const back = c.moves({ verbose: true }).filter((m) => m.to === done.to && m.captured).sort((a, b) => VAL[a.piece] - VAL[b.piece])[0];
  return won - (back ? Math.max(0, exchange(c.fen(), back, limit - 1)) : 0);
}
const step = (uci) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
const material = (c, me) => c.board().flat().reduce((s, p) => s + (p ? (p.color === me ? VAL[p.type] : -VAL[p.type]) : 0), 0);
function withTurn(c, side) {   // the same position with the other side to move, or null if that can't be
  if (c.turn() === side) return c;
  if (c.inCheck()) return null;
  const f = c.fen().split(' ');
  f[1] = side; f[3] = '-';
  try { return new Chess(f.join(' ')); } catch (e) { return null; }
}
// Along each line from a bishop, rook or queen: the first two enemy pieces with nothing of ours in the way
function lines(c, sq, piece) {
  const out = [], f = sq.charCodeAt(0) - 97, r = +sq[1];
  for (const [dx, dy] of RAYS[piece.type] || []) {
    const met = [];
    for (let x = f + dx, y = r + dy; x >= 0 && x < 8 && y >= 1 && y <= 8 && met.length < 2; x += dx, y += dy) {
      const s = String.fromCharCode(97 + x) + y, p = c.get(s);
      if (!p) continue;
      if (p.color === piece.color) break;
      met.push({ sq: s, type: p.type });
    }
    if (met.length) out.push(met);
  }
  return out;
}
const pinnedIn = (c, me) => {   // enemy pieces pinned by any of our line pieces to something more valuable: square -> true
  const out = {};
  for (const p of c.board().flat()) if (p && p.color === me && RAYS[p.type]) for (const [a, b] of lines(c, p.square, p)) if (b && a.type !== 'k' && (a.type !== 'p' || b.type === 'k') && WORTH[b.type] > WORTH[a.type] && (b.type === 'k' || VAL[b.type] > VAL[p.type] || !c.attackers(b.sq, other(me)).length)) out[a.sq] = true;
  return out;
};

function look(fen, best, rest) {
  const c = new Chess(fen), me = c.turn(), foe = other(me), pinsBefore = pinnedIn(c, me);
  let m;
  try { m = c.move(step(best)); } catch (e) { return null; }
  if (c.isCheckmate()) return 'king';
  // What the engine expects to come of it
  const after = c.fen(), line = new Chess(after), took = {}, start = material(new Chess(fen), me);
  let known = rest.length >= 1, mate = false, gain = material(line, me) - start, least = null;
  const was = {}, home = (sq) => was[sq] || sq;   // where a piece stood just after our move, however it has moved since
  let given = false;
  for (let i = 0; i < rest.length; i++) {
    let x;
    try { x = line.move(step(rest[i])); } catch (e) { break; }
    if (x.color === foe) { const h = home(x.from); delete was[x.from]; was[x.to] = h; if (!i && x.to === m.to) given = true; } else if (x.captured) { took[home(x.to)] = i + 2; delete was[x.to]; }
    if (line.isCheckmate()) mate = line.turn() === foe;
    if (x.color === foe) { gain = material(line, me) - start; if (i <= 4) least = least == null ? gain : Math.max(least, gain); }   // after the reply, so nothing is left half taken
  }
  if (line.turn() === foe && !mate && known) {   // the line stops on our move: allow for whatever can be taken back
    const back = line.moves({ verbose: true }).filter((x) => x.captured).reduce((a, x) => Math.max(a, exchange(line.fen(), x)), 0);
    gain = material(line, me) - start - back;
  }
  const wins = mate || (known ? Math.max(gain, least == null ? -99 : least) >= 1 : null);
  if (wins === false) return null;
  const moved = c.get(m.to), guards = m.captured ? c.attackers(m.to, foe) : [], recapture = m.captured && c.moves({ verbose: true }).some((x) => x.to === m.to && x.captured);
  // Taking something: was it unguarded, guarded only by a pinned piece, or outnumbered?
  if (m.captured) {
    if (!guards.length) { if (VAL[m.captured] >= 3 || wins !== null) return 'unprotected'; }
    else if (!recapture && guards.some((s) => c.get(s).type !== 'k')) return 'pin';
    else if (pinsBefore[m.to] && exchange(fen, m) >= 1) return 'pin';
  }
  // Two on one line: king or queen in front of (or behind) something
  const mine = RAYS[moved.type] ? lines(c, m.to, moved) : [];
  for (const [a, b] of mine) if (b && a.type + b.type === 'qk' && moved.type !== 'q') return 'lineup';   // the queen can't leave the line at all
  for (const [a, b] of mine) if (b && ((a.type === 'k' && VAL[b.type] >= 3) || (a.type === 'q' && (b.type === 'k' || (VAL[b.type] >= 3 && moved.type !== 'q'))))) if (wins === null || took[a.sq] || took[b.sq] || given) return 'lineup';
  // Two at once: each worth more than the attacker, or unguarded, or the king, or a square to give mate on
  const foes = c.board().flat().filter((p) => p && p.color === foe), hit = foes.filter((p) => c.attackers(p.square, me).includes(m.to) && (p.type === 'k' || VAL[p.type] > VAL[moved.type] || (VAL[p.type] >= (moved.type === 'n' || moved.type === 'p' ? 3 : 1) && !c.attackers(p.square, foe).length)));
  const again = withTurn(c, me), threat = again && !c.inCheck() && again.moves({ verbose: true }).some((x) => { if (x.from !== m.to) return false; again.move(x); const yes = again.isCheckmate(); again.undo(); return yes; });
  if (hit.length + (threat ? 1 : 0) >= 2 && (wins === null || mate || given || hit.some((p) => took[p.square]))) return 'fork';
  // A pin made, or a pinned piece attacked once more
  const pinsAfter = pinnedIn(c, me);
  for (const s of Object.keys(pinsAfter)) if ((!pinsBefore[s] || c.attackers(s, me).includes(m.to)) && s !== m.to && (wins === null ? c.attackers(s, me).length > c.attackers(s, foe).length : took[s])) return 'pin';
  // Attacked, with nowhere safe to go
  if (again) for (const p of foes) {
    if (VAL[p.type] < 3 || (known && !took[p.square] && !Object.keys(took).length)) continue;
    const cap = again.moves({ verbose: true }).filter((x) => x.to === p.square).some((x) => exchange(again.fen(), x) >= 1);
    if (!cap || !c.attackers(p.square, me).length) continue;
    const runs = c.moves({ square: p.square, verbose: true }), safe = runs.some((x) => { const n = new Chess(after); n.move(x); return !n.moves({ verbose: true }).some((y) => y.to === x.to && exchange(n.fen(), y) - (VAL[x.captured] || 0) >= 1); });
    if (!safe && (wins === null || took[p.square] || runs.some((x) => took[x.to]))) return 'trapped';
  }
  if (m.captured && guards.length && exchange(fen, m) >= 1) return new Chess(fen).attackers(m.to, me).length > new Chess(fen).attackers(m.to, foe).length || VAL[m.captured] > VAL[m.piece] ? 'weak' : null;
  // One more attacker than defenders
  for (const p of foes) if (known && took[p.square] && c.attackers(p.square, me).includes(m.to) && c.attackers(p.square, foe).length && c.attackers(p.square, me).length > c.attackers(p.square, foe).length) return 'weak';
  if (mate) return 'king';
  if (c.inCheck() && wins && (m.captured || given || Object.values(took).some((n) => n <= 3))) return 'check';   // it wins something, though not by any of the above on this very move
  return null;
}
// line: the engine's moves from this position, the best one first (just the best will do, but then less can be told)
export function targetOf(fen, best, line) {
  if (!best) return null;
  const moves = line && line[0] === best ? line : [best], c = new Chess(fen), steps = [];
  for (const u of moves) { steps.push(c.fen()); try { c.move(step(u)); } catch (e) { steps.pop(); break; } }
  if (!steps.length) return null;
  if (c.isCheckmate() && steps.length % 2) return 'king';   // it all ends in mate
  // The first move may only prepare the target: a check, or a sacrifice, and then the fork. Then the whole line, from the
  // very start, must have won something: taking back what was just lost is no target.
  const me = new Chess(fen).turn(), start = material(new Chess(fen), me);
  let end = material(c, me);
  if (c.turn() !== me) end -= c.moves({ verbose: true }).filter((x) => x.captured).reduce((a, x) => Math.max(a, exchange(c.fen(), x)), 0);
  let check = null, plain = null;
  for (let i = 0; i < Math.min(steps.length, 5); i += 2) {
    if (i && end - start < 1) break;
    const got = look(steps[i], moves[i], moves.slice(i + 1, steps.length));
    if (got === 'check') check = 'king';
    else if (got && (!i || !['unprotected', 'weak'].includes(got))) return got;
    else if (got && !plain && moves[i - 1].slice(2, 4) !== moves[i].slice(2, 4)) plain = got;
  }
  return check || plain;
}
