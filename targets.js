// The seven tactical targets: given a position and the engine's best line there, which target did it go for? (tactics.js finds out)
import { Chess } from './vendor/chess.js';
import { explain } from './tactics.js';

export const VERSION = 3;   // raised when the rules below change, so saved games are looked at again
export const TARGETS = {
  unprotected: { no: 1, name: 'Unprotected piece', many: 'unprotected pieces', what: 'Nothing was guarding it, so it was free to take.', tip: 'Before every move, look for pieces that nobody is guarding, yours and theirs.', clue: 'Something isn\'t being guarded!' },
  weak: { no: 2, name: 'Weakly protected piece', many: 'weakly protected pieces', what: 'It was guarded, but not well enough: there were more attackers, or its guard could be taken or called away.', tip: 'Count attackers and defenders. One more attacker than defenders wins the piece.', clue: 'Count the attackers and the defenders!' },
  king: { no: 3, name: 'King\'s danger zone', many: 'chances against the king', what: 'There was a checkmate, an attack, or a check or a threat of mate that won something.', tip: 'Look at every check first. The king is always the most important target.', clue: 'The king is in danger!' },
  pin: { no: 4, name: 'Pinned piece', many: 'pinned pieces', what: 'It was stuck: moving, or taking back, would have lost something more valuable behind it.', tip: 'Look along lines and diagonals: a piece stuck in front of its king or queen is a target.', clue: 'Something is stuck and can\'t move!' },
  fork: { no: 5, name: 'Forkable pieces', many: 'forks and double attacks', what: 'One move could attack two things at once.', tip: 'Look for one move that attacks two things at the same time, above all with your knights.', clue: 'One move can attack two things!' },
  lineup: { no: 6, name: 'Royal line-up', many: 'royal line-ups', what: 'Two big pieces stood in one line, so one attack hit both.', tip: 'When the king and queen are on one line, look for a bishop, rook or queen to attack them both.', clue: 'Two big pieces are standing in one line!' },
  trapped: { no: 7, name: 'Trapped piece', many: 'trapped pieces', what: 'It had no safe square to go to.', tip: 'Look for a piece with nowhere safe to go, then attack it.', clue: 'Something has nowhere to run!' },
};
export const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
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
// line: the engine's moves from this position, the best one first (just the best will do, but then less can be told). before:
// the move that led here (led, in tactics.js), as taking back what was just taken is no target. Gives { t, sq } or null.
export const aim = (fen, best, line, before) => (best ? explain(fen, line && line[0] === best ? line : [best], before) : null);
export const targetOf = (...all) => (aim(...all) || { t: null }).t;
