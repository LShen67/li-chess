// The rules, without a screen: labels, merging between devices, the streak, the limit. All games and players are made up.
// Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.location = { origin: 'http://x', pathname: '/', search: '', hash: '' };
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { Chess } = await import('../vendor/chess.js');
const { classify } = await import('../review.js');
const { mergeGames, mergeReviews } = await import('../sync.js');
const { KEEP } = await import('../pace.js');
const { walk, wakeNote, plus } = await import('../streak.js');
const { catchCard } = await import('../coach.js');
const DAY = 864e5, T = Date.UTC(2026, 11, 27, 12);

const label = (fen, san, cp) => {
  const c = new Chess(fen), move = c.move(san), s = fen.split(' ')[1] === 'w' ? 1 : -1;
  return classify({ fenBefore: fen, fenAfter: c.fen(), move, prev: null, before: { cp: cp * s }, after: { cp: cp * s }, second: { cp: (cp - 250) * s }, best: move.from + move.to, lines: [{ cp: cp * s, pv: [move.from + move.to] }, { cp: (cp - 250) * s, pv: ['a7a6'] }], book: false, legal: 30 }).kind;
};
test('a piece that was lost anyway is not a sacrifice, a piece that is offered is', () => {
  assert.notEqual(label('r2q4/1b1nrpkp/p2p1n2/3B4/Pp1PP3/2N3Q1/1PP3PP/R4RK1 b - - 0 20', 'Kh8', 20), 'brilliant');
  assert.equal(label('r1bqkb1r/pppp1ppp/2n5/4p2n/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', 'Bxf7+', 60), 'brilliant');
  // the knight on g5 is attacked by the pawn, and could go back: taking on f7 is a choice
  assert.equal(label('rnbqkb1r/pp2ppp1/2p2n1p/6N1/3P4/8/PPP2PPP/R1BQKBNR w KQkq - 0 7', 'Nxf7', 60), 'brilliant');
  // two famous games: the queen, and the bishop, are left to be taken though they could have moved away
  const last = (moves, cp) => { const c = new Chess(), all = moves.split(' '), san = all.pop(); all.forEach((m) => c.move(m)); return label(c.fen(), san, cp); };
  assert.equal(last('Nf3 Nf6 c4 g6 Nc3 Bg7 d4 O-O Bf4 d5 Qb3 dxc4 Qxc4 c6 e4 Nbd7 Rd1 Nb6 Qc5 Bg4 Bg5 Na4 Qa3 Nxc3 bxc3 Nxe4 Bxe7 Qb6 Bc4 Nxc3 Bc5 Rfe8+ Kf1 Be6', 60), 'brilliant');
});

test('games of an account that only one device can read are kept', () => {
  const g = (id, src, me, days) => ({ id, src, me, date: T - days * DAY });
  const a = { at: 10, games: [g('l2', 'Lichess', 'kidl', 0), g('c1', 'Chess.com', 'kid', 1), g('l1', 'Lichess', 'kidl', 2)] };
  const b = { at: 20, games: [g('c2', 'Chess.com', 'kid', 0.5), g('c1', 'Chess.com', 'kid', 1), g('l1', 'Lichess', 'kidl', 2)] };
  for (const m of [mergeGames(a, b), mergeGames(b, a)]) assert.deepEqual(m.games.map((x) => x.id), ['l2', 'c2', 'c1', 'l1']);
  const other = { at: 30, games: [g('n1', 'Chess.com', 'newkid', 3)] };
  assert.deepEqual(mergeGames(a, other).games.map((x) => x.id), ['n1'], 'another account: the old games go');
  assert.equal(mergeGames(null, null), null); assert.equal(mergeGames(a, null), a);
});

test('when there is no more room, the newest games keep their reviews', () => {
  const items = {}; for (let i = 0; i < KEEP + 30; i++) items['r' + i] = { at: T + i, depth: 15, sum: '', meta: { gid: 'r' + i, date: new Date(T - i * DAY).toISOString().slice(0, 10) }, tot: { w: { gems: [] }, b: { gems: [] } } };
  const m = mergeReviews({ order: Object.keys(items), items }, null);
  assert.equal(m.order.length, KEEP); assert.ok(m.items.r0 && !m.items['r' + (KEEP + 29)]);
});

test('a review whose moments were counted by the newer rules wins', () => {
  const it = (v, g) => ({ order: ['a'], items: { a: { at: 5, depth: 15, sum: 's', meta: {}, tot: { ...(v ? { v } : {}), w: { gems: g }, b: { gems: [] } } } } });
  for (const m of [mergeReviews(it(0, [[1, 'brilliant']]), it(2, [])), mergeReviews(it(2, []), it(0, [[1, 'brilliant']]))]) assert.equal(m.items.a.tot.v, 2);
});

test('a shield is only told on the day it is won', () => {
  const told = [];
  for (let n = 1; n <= 21; n++) { const log = {}, today = '2026-12-27'; for (let i = 0; i < n; i++) log[plus(today, -i)] = 1; if (/won a shield/.test(wakeNote(walk(log, today, plus(today, 1 - n)), [], false))) told.push(n); }
  assert.deepEqual(told, [5, 10]);
});

test('the catch rate stays after a long break', () => {
  const old = Array.from({ length: 30 }, (_, i) => ({ d: T - (120 + i) * DAY, by: 15, a: 80, x: 1, m: { fork: 1 }, f: { fork: 1 }, o: { pin: 1 } }));
  assert.ok(catchCard(old, T - 90 * DAY, 'recent', 0, 20)); assert.equal(catchCard([], T - 90 * DAY, 'recent', 0, 20), '');
});

const { parsePgn } = await import('../review.js');
const { videoOf } = await import('../videos.js');
const { story } = await import('../story.js');
test('pasted games: odd headers, signs and results', () => {
  const m = (t) => parsePgn(t), want = ['e4', 'e5', 'Nf3'];
  for (const t of ['[Event "The "big" one"]\n[White-Team "A"]\n\n1. e4 e5 2. Nf3 0-1', '[White "Ann"] [Black "Bob"]\n1. e4 += e5 2. Nf3 0–1', '1 e4 e5 2 Nf3 0-1', '1. e4 {[%clk 0:10:00]} (1. d4 d5) e5 +- 2. Nf3! $1 0-1']) assert.deepEqual([m(t).moves, m(t).headers.Result], [want, '0-1'], t);
  assert.equal(m('[Result "1-0"]\n1. e4 1-0').headers.Result, '1-0'); assert.equal(m('1. e4 e5 ½–½').headers.Result, '1/2-1/2');
  assert.deepEqual(m('1. e4 d5 2. exd5 e5 3. dxe6 e.p. fxe6').moves, ['e4', 'd5', 'exd5', 'e5', 'dxe6', 'fxe6']);
});
test('video links: YouTube in any form, and nothing else', () => {
  for (const t of ['https://www.youtube.com/watch?v=abcdefgh123', 'youtu.be/abcdefgh123', 'www.youtube.com/shorts/abcdefgh123', 'Look: https://m.youtube.com/watch?v=abcdefgh123&t=5', 'https://youtube.com/v/abcdefgh123']) assert.equal((videoOf(t) || {}).yt, 'abcdefgh123', t);
  for (const t of ['', 'https://example.com/watch?v=abcdefgh123', 'https://youtube.com.example.com/watch?v=abcdefgh123', 'https://www.youtube.com/playlist?list=PLabcdefgh', 'javascript:alert(1)//youtube.com/watch?v=abcdefgh123']) assert.equal(videoOf(t), null, t);
});
test('how a draw came about', () => {
  const c = new Chess(), fens = [c.fen()], played = [];
  for (const san of ['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1', 'Ng8']) { played.push(c.move(san)); fens.push(c.fen()); }
  const r = { played, fens, ev: fens.map(() => ({ cp: 0 })), info: [], cls: played.map(() => ({ kind: 'best', loss: 0 })), meta: { white: 'A', black: 'B', result: '1/2-1/2', how: 'agreed' } };
  assert.match(story(r, () => ''), /by repetition/);
});

/* ----- a puzzle from paper ----- */
const S = await import('../scan.js'), V = await import('../see.js');
const cellsOf = (fen) => fen.split(' ')[0].replace(/\//g, '').replace(/\d/g, (n) => ' '.repeat(+n)).split('').map((c) => c.trim());

test('what was read becomes a position, from either side of the board', () => {
  const fen = 'r3k2r/pp3ppp/8/3q4/8/5N2/PPP2PPP/R3K2R w KQkq - 0 1', cells = cellsOf(fen);
  assert.equal(S.fenOf(cells, false, 'w'), fen);
  assert.equal(S.fenOf(cells.slice().reverse(), true, 'w'), fen);
  assert.equal(S.fenOf(cellsOf('4k3/8/8/8/8/8/8/4K2R'), false, 'b'), '4k3/8/8/8/8/8/8/4K2R b K - 0 1');
  assert.equal(S.nameOf(0, false), 'a8'); assert.equal(S.nameOf(0, true), 'h1'); assert.equal(S.nameOf(63, true), 'a8');
});

test('a position that can\'t be is not analysed, and says why', () => {
  const say = (fen, turn = 'w') => S.wrong(cellsOf(fen), false, turn);
  assert.equal(say('4k3/8/8/8/8/8/4P3/4K3'), '');
  assert.match(say('8/8/8/8/8/8/4P3/4K3'), /Black has no king/);
  assert.match(say('4k3/8/8/8/8/8/4P3/K3K3'), /White has 2 kings/);
  assert.match(say('4k2P/8/8/8/8/8/8/4K3'), /pawn on h8/);
  assert.match(say('4k3/8/8/8/8/8/4R3/4K3', 'w'), /Black's king is in check, so it must be Black's move/);
  assert.match(say('QQQk4/8/8/8/8/PPPPPPPP/8/4K3', 'b'), /White has more pieces/);
  assert.match(say('7k/6Q1/6K1/8/8/8/8/8', 'b'), /already checkmate/);
  assert.match(say('7k/5Q2/6K1/8/8/8/8/8', 'b'), /already a draw/);
  assert.match(say('8/8/8/3kK3/8/8/4P3/8', 'w'), /Both kings are in check/);   // not 'it must be Black's move', and then 'it must be White's'
  assert.match(say('8/8/8/3kK3/8/8/4P3/8', 'b'), /Both kings are in check/);
  assert.match(say('4k3/8/8/8/8/8/8/4K1N1', 'w'), /already a draw/);
});

test('whose move it is: White\'s unless a mark says otherwise, and never the side that could take a king', () => {
  const quiet = cellsOf('4k3/8/8/8/8/8/4P3/4K3'), check = cellsOf('4k3/8/8/8/8/8/4R3/4K3');
  assert.equal(S.whoMoves(quiet, false, null), 'w');
  assert.equal(S.whoMoves(quiet, true, null), 'w');
  assert.equal(S.whoMoves(quiet, false, 'b'), 'b');
  assert.equal(S.whoMoves(check, false, 'w'), 'b');
});

test('reading: one king each, no pawn on an edge row, and a diagram from Black\'s side is noticed', () => {
  const sure = (k, x = 0.98) => V.KEYS.split('').map((_, i) => (i === k ? x : (1 - x) / 12)), all = Array.from({ length: 64 }, () => sure(0));
  all[4] = sure(7); all[60] = sure(1); all[20] = sure(1, 0.6); all[2] = V.KEYS.split('').map((_, i) => (i === 12 ? 0.6 : i === 10 ? 0.3 : 0.01));
  const got = V.settle(all).map((s) => s.piece);
  assert.equal(got.filter((p) => p === 'K').length, 1); assert.equal(got[60], 'K'); assert.equal(got[2], 'b');
  const list = (fen) => cellsOf(fen).map((piece) => ({ piece }));
  assert.equal(V.fromBlack(list('r3k2r/pp3ppp/8/3q4/8/5N2/PPP2PPP/R3K2R')), false);
  assert.equal(V.fromBlack(list('r3k2r/pp3ppp/8/3q4/8/5N2/PPP2PPP/R3K2R').reverse()), true);
});

test('the circle beside a diagram: open or filled, by the first or last row; a hole in the page is none', () => {
  const Q = 30, at = (row, solid) => {   // a board of 240 points with its corner at 40, 40, and a circle to the right of that row
    const w = 360, g = new Float32Array(w * w).fill(230), cx = 40 + 8.9 * Q, cy = 40 + (row + 0.5) * Q;
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy); if (d < 8 && (solid || d > 6)) g[y * w + x] = 30; }
    return V.marker({ g, w, h: w }, [[40, 40], [280, 40], [280, 280], [40, 280]]);
  };
  assert.equal(at(7, false), 'w'); assert.equal(at(0, true), 'b'); assert.equal(at(3.5, true), null);
});

test('two puzzles to a monster: the limit, and what two devices make of it', async () => {
  const { limitOf, makeGuard, caughtOne, closed } = await import('../limit.js'), { mergeProgress } = await import('../sync.js');
  assert.deepEqual([5, 8, 10, 15, 20].map((limit) => limitOf({ limit })), [4, 6, 8, 11, 15]);   // limits from before
  const guard = await makeGuard('abcd', 6); assert.equal(limitOf(guard), 6);
  let run = null; for (let i = 0; i < 7; i++) { assert.equal(closed(guard, run), false); run = caughtOne({ ...guard, limit: limitOf(guard) + 1 }, run); } assert.equal(closed(guard, run), true);
  const one = { fen: 'x', stars: 3, at: 5, seen: 5, lvl: 0, due: 9 }, p = (m) => ({ monsters: m });
  // A monster on one device, only the second puzzle of another one on the other: it stays a monster, whoever merges
  for (const [a, b] of [[one, { ...one, part: 'z:1' }], [{ ...one, part: 'z:1' }, one]]) assert.equal('part' in mergeProgress(p({ 'g:3': a }), p({ 'g:3': b })).monsters['g:3'], false);
  assert.equal(mergeProgress(p({ 'g:3': { ...one, part: 'z:1' } }), p({})).monsters['g:3'].part, 'z:1');
});
