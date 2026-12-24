// "What can they take now?": puzzles from the chances a player gave away. First be the other player and find what the move
// allowed; then go back to before it, and find a safer one.
import { Chess } from './vendor/chess.js';
const PIECE = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen' };
const put = (c, uci) => c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });

// m: a mistake (app.js), with o, the target it left, and r, the reply that goes for it. The first of the two things to find,
// or null when the mistake gave nothing away, or the reply is a quiet one that didn't stand out: too vague for a puzzle. The second is the mistake itself: a better move than the one played.
export function dangerOf(m) {
  if (!m.o || !m.r || !m.best || m.best === m.played) return null;
  try {
    const c = new Chess(m.fen);
    put(c, m.played);
    const fen = c.fen(), done = put(c, m.r);
    if (m.many && !done.captured && !c.inCheck()) return null;
    return { fen, best: m.r, san: done.san, takes: done.captured || null, before: 100 - m.after, t: m.o, danger: true };
  } catch (e) { return null; }
}
export const dangerId = (game, ply) => game + ':o' + ply;   // its own name, as the same moment may have been an ordinary puzzle before
export const plyOf = (id) => { const m = /^(.*):o?(\d+)$/.exec(id); return m ? { game: m[1], ply: +m[2] } : null; };
// The question, as asked by the app ("they") or by the monster itself ("I")
export const askOf = (d, who) => (d.takes ? 'What can ' + who + ' take now?' : d.t === 'king' ? 'How can ' + who + ' go for your king?' : 'What can ' + who + ' attack now?');
// What the move just found does, to follow "They could" or "I can"
export const trickOf = (d, done) => (done.captured ? 'take your ' + PIECE[done.captured] : done.from + done.to !== d.best.slice(0, 4) ? 'win something' : d.t === 'king' ? 'go for your king' : d.t === 'fork' ? 'attack two things at once' : d.t === 'trapped' ? 'trap your piece' : 'win something');
