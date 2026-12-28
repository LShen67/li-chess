// A game in one or two sentences, written from the engine's results (no AI service): who won and how, then what decided
// it. r is a finished review: played (chess.js moves), ev (evaluations), cls (labels), info (engine lines), meta.
import { winOf } from './review.js';
import { Chess } from './vendor/chess.js';

const KIND = { blunder: 'a blunder', mistake: 'a mistake', miss: 'a missed chance', inaccuracy: 'an inaccuracy' };
const HOW = { mate: () => ' by checkmate', resign: () => ' by resignation', time: () => ' on time', abandon: () => ' when the other player left' };
const DRAW = { agreed: ' by agreement', repetition: ' by repetition', stalemate: ' by stalemate', material: ' with too few pieces left to win', '50 moves': ' by the 50-move rule' };

// Lichess says only "draw", whichever kind it was, so the board has the last word
function drawn(r, how) {
  const c = new Chess(r.fens[r.fens.length - 1]), key = (f) => f.split(' ').slice(0, 4).join(' ');
  if (c.isStalemate()) return 'stalemate';
  if (c.isInsufficientMaterial()) return 'material';
  if (how !== 'agreed') return how;
  if (r.fens.filter((f) => key(f) === key(c.fen())).length >= 3) return 'repetition';
  return +c.fen().split(' ')[4] >= 100 ? '50 moves' : how;
}

export function story(r, bestSan) {   // bestSan(i): the better move at move i, in ordinary notation
  const n = r.played.length, name = { w: r.meta.white || 'White', b: r.meta.black || 'Black' }, side = { w: 'White', b: 'Black' };
  if (!n || r.ev.slice(0, n + 1).some((e) => !e)) return '';
  const win = (s) => r.ev.map((e) => winOf(e, s)), moves = Math.ceil(n / 2), moveOf = (ply) => Math.max(1, Math.ceil(ply / 2));
  const pct = (x) => Math.round(x) + '%';
  const mated = /#$/.test(r.played[n - 1].san), res = r.meta.result;
  const won = mated ? r.played[n - 1].color : res === '1-0' ? 'w' : res === '0-1' ? 'b' : null, how = mated ? 'mate' : r.meta.how;
  const op = r.opening && r.opening !== 'Unknown' ? ', in the ' + r.opening : '';
  const tell = (i) => { const b = r.cls[i].isBest ? '' : bestSan(i); return Math.floor(i / 2) + 1 + (i % 2 ? '…' : '. ') + r.played[i].san + ' (' + (KIND[r.cls[i].kind] || 'a slip') + (b ? '; ' + b + ' was better' : '') + ')'; };
  const biggest = (s, from, to) => { let k = -1; for (let i = from; i < to; i++) if (r.played[i].color === s && r.cls[i] && r.cls[i].loss >= 8 && (k < 0 || r.cls[i].loss > r.cls[k].loss)) k = i; return k; };
  // how often the clear advantage (65% or more) changed sides
  let lead = '', swings = 0;
  for (const x of win('w')) { const now = x >= 65 ? 'w' : x <= 35 ? 'b' : ''; if (now && now !== lead) { if (lead) swings++; lead = now; } }
  const peak = (s, upTo) => { const a = win(s); let p = 0; for (let k = 0; k <= upTo; k++) if (a[k] > a[p]) p = k; return { ply: p, x: a[p] }; };

  if (!won) {
    const first = (res === '1/2-1/2' ? name.w + ' and ' + name.b + ' drew in ' + moves + (moves === 1 ? ' move' : ' moves') + (DRAW[drawn(r, how)] || '') : name.w + ' v ' + name.b + ', ' + moves + (moves === 1 ? ' move' : ' moves')) + op + '. ';
    const a = peak('w', n), b = peak('b', n), s = a.x >= b.x ? 'w' : 'b', top = s === 'w' ? a : b;
    if (top.x < 70) return first + 'Neither side was ever clearly winning.';
    if (win(s)[n] >= 70) return first + side[s] + ' was still winning at the end (' + pct(win(s)[n]) + ').';
    const k = biggest(s, top.ply, n);
    return first + side[s] + ' was winning at move ' + moveOf(top.ply) + ' (' + pct(top.x) + ')' + (k >= 0 ? ', but ' + tell(k) + ' let it slip.' : res === '1/2-1/2' ? ' but let it slip gradually.' : '.');
  }
  const lost = won === 'w' ? 'b' : 'w', W = name[won], L = name[lost], mine = win(won), end = mine[n];
  const first = W + ' (' + side[won] + ') beat ' + L + ' in ' + moves + (moves === 1 ? ' move' : ' moves') + (HOW[how] ? HOW[how]() : '') + op + '. ';
  if (end < 40) return first + side[lost] + ' had the better position at the end' + (how === 'time' ? ' but ran out of time.' : '.');
  if (end < 60) return first + 'It was still about level ' + (how === 'time' ? 'when time ran out.' : 'at the end.');
  // the winner is in charge for good after this position; the loser's move that did it, or their biggest slip after it
  let hold = 0;
  for (let k = 0; k <= n; k++) if (mine[k] < 60) hold = k;
  let k = hold < n && r.played[hold].color === lost && r.cls[hold].loss >= 8 ? hold : biggest(lost, hold, n);
  const best = peak(lost, hold);
  if (swings >= 3) return first + 'The advantage changed hands ' + swings + ' times' + (k >= 0 ? ' before ' + tell(k) + ' settled it.' : ' before ' + side[won] + ' took over.');
  if (best.x >= 75) return first + side[lost] + ' was winning at move ' + moveOf(best.ply) + ' (' + pct(best.x) + '), but ' +
    (k < 0 ? side[won] + ' fought back.' : mine[k] <= 35 ? tell(k) + ' turned it around.' : 'let that go, and ' + tell(k) + ' decided it.');
  if (k < 0) return first + side[won] + ' built up the win gradually, with no single big mistake by ' + side[lost] + '.';
  return first + (Math.min(...mine) >= 42 ? side[won] + ' was never in trouble, and ' : 'It was close until ') + tell(k) + (Math.min(...mine) >= 42 ? ' decided it.' : '.');
}
