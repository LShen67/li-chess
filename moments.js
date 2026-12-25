// When mistakes happen. For each game: how many of the player's moves came in each of a few situations, and how many of
// those were mistakes or blunders. It is kept with the game's small record (history.js), so it adds up over any games.
// The situations are the ones that stood out when a year of games was studied; see the README.
import { winOf } from './review.js';

const USUAL = [0, 1, 2, 5, 10, 15, 20, 30, 40, 60, 180];
// The seconds added for each move: as the site says, or worked out from the clock, which never gains more than that in a move.
// A couple of odd jumps are let go: time given by the opponent, or an arbiter putting the clock right.
function addedOf(g) {
  if (g.inc != null) return g.inc;
  const gains = [];
  for (let i = 2; i < g.moves.length; i++) if (g.clocks[i] != null && g.clocks[i - 2] != null) gains.push(g.clocks[i] - g.clocks[i - 2]);
  const spare = Math.max(2, gains.length * 0.03);
  return USUAL.find((s) => gains.filter((x) => x > s + 0.6).length <= spare) ?? USUAL[USUAL.length - 1];
}

// g: the game (colour, clocks). r: its review with every move labelled (fens, played, cls, info, ev, bookTo). by: how strong
// that review was. Gives { by, n, e, b, one, unb, slip, own, low, clk, mate }: moves counted, mistakes and blunders among
// them, blunders alone; the same three numbers for each situation (clk: the moves with a clock reading); and how often a
// mistake let in a forced mate.
export function momentsOf(g, r, by) {
  const me = g.color[0], inc = g.clocks ? (g.inc ?? addedOf(g)) : 0, z = () => [0, 0, 0];
  const s = { by, n: 0, e: 0, b: 0, one: z(), unb: z(), slip: z(), own: z(), low: z(), clk: z(), mate: 0 };
  for (let i = 8; i < r.played.length; i++) {   // from move 5, outside the book, with a choice of moves and something still to lose
    const c = r.cls[i];
    if (r.played[i].color !== me || !c || i + 1 <= r.bookTo || c.kind === 'forced' || c.wb < 20) continue;
    const err = c.loss > 10, bl = c.loss > 20, add = (k) => { s[k][0]++; if (err) s[k][1]++; if (bl) s[k][2]++; }, l = r.info[i].lines, was = (k) => r.cls[i - k] && r.cls[i - k].loss > 10;
    s.n++; if (err) s.e++; if (bl) s.b++;
    if (l[1] && winOf(l[0], me) - winOf(l[1], me) >= 10) add('one');   // the second-best move is far worse
    if ((c.wb < 40) || (c.wb >= 60 && c.wb < 80)) add('unb');   // one side clearly better, nothing settled
    if (was(1)) add('slip');   // the opponent's last move was a mistake
    if (was(2) || was(4) || was(6)) add('own');   // one of the player's own last three was
    if (g.clocks && g.clocks[i] != null && g.clocks[i - 2] != null && g.clocks[i - 2] - g.clocks[i] + inc > -2) { add('clk'); if (g.clocks[i - 2] < 120) add('low'); }
    if (err && r.ev[i + 1] && r.ev[i + 1].mate != null && (r.ev[i + 1].mate > 0) !== (me === 'w')) s.mate++;
  }
  return s;
}

const ROWS = [
  ['one', 'Only one good move', 'A key moment. Slow down and compare two moves.'],
  ['unb', 'Somebody is clearly ahead, but it isn\'t over', 'These games turn quickly. Stay careful.'],
  ['slip', 'Straight after the other player\'s mistake', 'Ask: what did that move let me do?'],
  ['own', 'Just after your own mistake', 'Take a breath, then look at the board afresh.'],
  ['low', 'Under 2 minutes on the clock', 'Keep some time for the end.'],
];
const FEW = 20;   // moves in a situation before its rate is worth showing
// records: see history.js. last: how many of the latest games, or 'all'
export function momentsCard(records, last) {
  const have = records.filter((r) => r.s).sort((a, b) => b.d - a.d), n = have.length;
  if (n < 5) return '';
  const sizes = [30, 50, 100].filter((x) => x < n), pick = last !== 'all' && sizes.includes(+last) ? +last : 'all', use = pick === 'all' ? have : have.slice(0, pick);
  const sum = (f) => use.reduce((t, r) => t + (f(r.s) || 0), 0), N = sum((s) => s.n), E = sum((s) => s.e), pc = (a, b) => (b ? Math.round(100 * a / b) + '%' : '–');
  if (!N) return '';
  const rows = ROWS.map(([k, name, tip]) => { const all = k === 'low' ? [sum((s) => s.clk[0]), sum((s) => s.clk[1])] : [N, E], a = [sum((s) => s[k][0]), sum((s) => s[k][1])], b = [all[0] - a[0], all[1] - a[1]]; return { k, name, tip, a, b, ra: a[0] ? a[1] / a[0] : 0, rb: b[0] ? b[1] / b[0] : 0, ok: a[0] >= FEW && b[0] >= FEW }; });
  const top = Math.max(0.2, ...rows.filter((x) => x.ok).flatMap((x) => [x.ra, x.rb])), w = (v) => Math.max(1.5, 100 * v / top).toFixed(1), mate = sum((s) => s.mate);
  const seg = '<div class="seg" role="group" aria-label="Which games">' + [...sizes.map((x) => [x, 'Last ' + x]), ['all', 'All ' + n]].map(([v, t]) => '<button type="button" data-mom="' + v + '" aria-pressed="' + (v === pick) + '">' + t + '</button>').join('') + '</div>';
  const row = (x) => '<div class="mo-r"><div class="mo-n"><b>' + x.name + '</b><span class="note">' + x.tip + '</span></div>' + (x.ok ? '<div class="mo-b" role="img" aria-label="' + x.name + ': ' + pc(x.a[1], x.a[0]) + ' of these moves were mistakes, against ' + pc(x.b[1], x.b[0]) + ' of other moves"><span><u><i class="on" style="width:' + w(x.ra) + '%"></i></u><b>' + pc(x.a[1], x.a[0]) + '</b><small>' + x.a[1] + ' of ' + x.a[0] + ' moves</small></span><span><u><i style="width:' + w(x.rb) + '%"></i></u><b>' + pc(x.b[1], x.b[0]) + '</b><small>other moves</small></span></div>' : '<div class="mo-b"><span class="note">Not enough of these moves yet.</span></div>') + '</div>';
  return '<h2>When mistakes happen</h2><div class="card moments">' + seg + '<p class="tr-say">In ' + (pick === 'all' ? 'all ' + n + ' games' : 'your last ' + use.length + ' games') + ', <b>' + pc(E, N) + '</b> of your moves were mistakes or blunders (' + E + ' of ' + N + '). Here is how often at five moments, each against your other moves:</p>' + rows.map(row).join('') +
    (mate ? '<p class="mo-k">You also walked into a forced checkmate <b>' + mate + ' time' + (mate === 1 ? '' : 's') + '</b>. Check your king before every move.</p>' : '') +
    '<p class="note">A mistake or blunder is a move that lost more than 10 points of winning chances. Moves count from move 5, while there was a choice and the game wasn\'t yet lost. A moment can belong to more than one row. Games checked more deeply show more mistakes, so compare the two bars in a row, not one button with another.</p></div>';
}
