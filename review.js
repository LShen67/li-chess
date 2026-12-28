// Game review: every move of one game checked by Stockfish on this device and given a label (brilliant, great, best,
// excellent, good, book, inaccuracy, mistake, miss, blunder), with an evaluation bar and graph, accuracy for both
// players, the engine's better move, and a deeper look at any position. The labels are this app's own rules (they are
// described on the page); the win-chance scale and the accuracy formula are the ones Lichess publishes.
import { playable } from './play.js';
import { Chess } from './vendor/chess.js';
import { haveFull, downloadFull, removeFull, startFull } from './engine-full.js';
import { crewSize, share } from './crew.js';
import { gameByLink } from './lichess.js';
import { story } from './story.js';
import { exchange, VAL } from './targets.js';
import { initPace, howLong, strength, KEEP, reviewDay } from './pace.js';

/* ---------------- Reading a PGN ---------------- */

// A tolerant reader: headers, the main line's moves, and the clock and evaluation notes after each move. Comments {…}
// may follow one another (Lichess writes two), variations (…) may nest and are skipped, and marks (!, ?, $1) are dropped.
export function parsePgn(text) {
  const headers = {};
  const tag = (_, k, v) => { headers[k] = v.replace(/\\(.)/g, '$1'); return ' '; };
  const body = String(text || '').replace(/\[(\w[\w-]*)\s+"((?:[^"\\\n]|\\.)*)"\s*\]/g, tag).replace(/^\s*\[(\w[\w-]*)\s+"(.*)"\s*\]\s*$/gm, tag);   // several on a line, or with quotes inside, too
  const moves = [], clocks = [];
  let depth = 0, i = 0;
  while (i < body.length) {
    const ch = body[i];
    if (ch === '{') {
      const end = body.indexOf('}', i), note = body.slice(i + 1, end < 0 ? body.length : end);
      const c = depth === 0 && moves.length && note.match(/%clk\s+(\d+):(\d+):(\d+(?:\.\d+)?)/);
      if (c) clocks[moves.length - 1] = +c[1] * 3600 + +c[2] * 60 + +c[3];
      i = end < 0 ? body.length : end + 1;
    } else if (ch === ';') { const end = body.indexOf('\n', i); i = end < 0 ? body.length : end + 1; }
    else if (ch === '(') { depth++; i++; }
    else if (ch === ')') { depth = Math.max(0, depth - 1); i++; }
    else if (/\s/.test(ch)) { i++; }
    else {
      let j = i;
      while (j < body.length && !/[\s{}()]/.test(body[j])) j++;
      let tok = body.slice(i, j);
      i = j;
      const end = tok.replace(/[–—]/g, '-').replace(/½/g, '1/2');
      if (depth === 0 && /^(1-0|0-1|1\/2-1\/2)$/.test(end) && !headers.Result) headers.Result = end;   // no header says it, but the moves do
      if (depth > 0 || /^\$\d+$/.test(tok) || /^(1-0|0-1|1\/2-1\/2|\*)$/.test(end) || /^(e\.p\.|N|\d+|[-+=\/±∓⩲⩱∞□]+)$/.test(tok)) continue;   // and signs such as += or e.p.
      tok = tok.replace(/^\d+\.+/, '').replace(/[!?]+$/, '');
      if (tok && !/^\.+$/.test(tok)) moves.push(tok.replace(/0-0-0/g, 'O-O-O').replace(/0-0/g, 'O-O'));
    }
  }
  return { headers, moves, clocks };
}

/* ---------------- The labels ---------------- */

export const KINDS = {
  brilliant: { label: 'Brilliant', sym: '!!', text: 'a brilliant move' },
  great: { label: 'Great', sym: '!', text: 'a great move' },
  best: { label: 'Best', sym: '★', text: 'the best move' },
  excellent: { label: 'Excellent', sym: '✓', text: 'an excellent move' },
  good: { label: 'Good', sym: '·', text: 'a good move' },
  book: { label: 'Book', sym: 'B', text: 'a book move' },
  forced: { label: 'Forced', sym: '→', text: 'the only legal move' },
  inaccuracy: { label: 'Inaccuracy', sym: '?!', text: 'an inaccuracy' },
  mistake: { label: 'Mistake', sym: '?', text: 'a mistake' },
  miss: { label: 'Miss', sym: '✗', text: 'a missed chance' },
  blunder: { label: 'Blunder', sym: '??', text: 'a blunder' },
};
export const LABELS = 2;   // raise this when the rules for the labels change: the totals kept with the reviews are then counted again. 2: a piece that was lost anyway is no sacrifice
const ORDER = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'forced', 'inaccuracy', 'mistake', 'miss', 'blunder'];
const KEY = { brilliant: 1, great: 1, inaccuracy: 0, mistake: 1, miss: 1, blunder: 1 };   // the moments worth stopping at

// Lichess's win-percentage scale (https://lichess.org/page/accuracy): the chance of winning, 0-100, for one side
export function winOf(e, side) {
  if (!e) return null;
  if (e.mate != null) { const m = side === 'w' ? e.mate : -e.mate; return m > 0 ? 100 : 0; }
  const cp = Math.max(-1000, Math.min(1000, side === 'w' ? e.cp : -e.cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}
const capCp = (e) => (e.mate != null ? (e.mate > 0 ? 1000 : -1000) : Math.max(-1000, Math.min(1000, e.cp)));

// The most material the side to move can win at once by capturing a piece (not a pawn)
function hanging(fen, skip = {}) {   // skip: { square: what could be won there already, before the move }
  const out = {};
  for (const m of new Chess(fen).moves({ verbose: true })) if (m.captured && m.captured !== 'p' && m.captured !== 'k') out[m.to] = Math.max(out[m.to] || 0, exchange(fen, m));
  for (const sq of Object.keys(out)) out[sq] -= skip[sq] || 0;
  return out;
}
// What a move offers: only what it puts at risk itself. A piece that was going to be lost anyway is no sacrifice
function offer(p) {
  const now = Object.values(hanging(p.fenAfter)), took = VAL[p.move.captured] || 0;
  if (Math.max(0, ...now) - took < 2) return 0;   // nothing much is on offer, whatever stood there before
  const f = p.fenBefore.split(' ');
  f[1] = f[1] === 'w' ? 'b' : 'w'; f[3] = '-';   // as if the other side were to move
  let was = {};
  try { was = hanging(f.join(' ')); } catch (e) { /* nothing to compare with */ }
  // The biggest piece left where it was attacked, though it could have been saved, is offered too, unless another was attacked as well
  const at = Object.keys(was).filter((s) => was[s] >= 2).sort((x, y) => was[y] - was[x]), free = (s) => new Chess(p.fenBefore).moves({ square: s, verbose: true }).some((m) => (hanging(m.after)[m.to] || 0) < 2);
  if (at.length && at[0] !== p.move.from && free(at[0])) was[at[0]] = at[1] ? was[at[1]] : 0;
  // The piece that moved: if it could have gone somewhere safe, giving it up was a choice
  const from = p.move.from, safe = () => new Chess(p.fenBefore).moves({ square: from, verbose: true }).some((m) => (hanging(m.after)[m.to] || 0) < 2), lost = was[from] && !safe() ? was[from] : 0;
  return Math.max(0, ...Object.values(hanging(p.fenAfter, { ...was, [p.move.to]: lost })));
}

// One move's label. p: { fenBefore, fenAfter, move (chess.js), prev (the move before), before, after (evaluations from
// White's side), lines (the engine's best lines before the move), inBook, prevKind, prevGave }
export function classify(p) {
  const side = p.move.color, uci = p.move.from + p.move.to + (p.move.promotion || '');
  const wb = winOf(p.lines[0] || p.before, side), wa = winOf(p.after, side);
  const isBest = !!(p.lines[0] && p.lines[0].pv[0] === uci);
  const loss = isBest ? 0 : Math.max(0, wb - wa);
  const second = p.lines[1] ? winOf(p.lines[1], side) : null;
  const out = { loss, wb, wa, isBest };
  const legal = new Chess(p.fenBefore).moves().length;
  if (new Chess(p.fenAfter).isCheckmate()) return { ...out, loss: 0, wa: 100, isBest: true, kind: legal === 1 ? 'forced' : 'best' };   // mate on the board
  if (p.inBook && loss < 10) return { ...out, kind: 'book' };
  if (legal === 1) return { ...out, kind: 'forced' };
  const recapture = !!(p.prev && p.prev.captured && p.move.captured && p.prev.to === p.move.to);
  if (isBest || loss <= 2) {
    // A piece offered: what the opponent can now win at once, less what this move took
    const without = isBest ? second : wb;   // how things stood without this move
    const offered = wa >= 45 && (without == null || without < 90) ? offer(p) - (VAL[p.move.captured] || 0) : 0;   // the slow part comes last
    if (offered >= 2) return { ...out, kind: 'brilliant', offered };
  }
  if (isBest) {
    const free = p.move.captured && exchange(p.fenBefore, p.move) >= 1;   // simply taking something is not "great"
    if (second != null && wb - second >= 10 && second < 75 && wb >= 45 && !recapture && !free) return { ...out, kind: 'great', second };
    return { ...out, kind: 'best' };
  }
  // A forced mate was there and is gone
  const hadMate = p.lines[0] && p.lines[0].mate != null && (side === 'w' ? p.lines[0].mate > 0 : p.lines[0].mate < 0);
  const stillMate = p.after.mate != null && (side === 'w' ? p.after.mate > 0 : p.after.mate < 0);
  let kind = loss < 0.5 ? 'best' : loss <= 2 ? 'excellent' : loss <= 5 ? 'good' : loss <= 10 ? 'inaccuracy' : loss <= 20 ? 'mistake' : 'blunder';
  // A miss: the opponent had just gone wrong, leaving a real advantage, and this move let it go (without ending up
  // worse off than before the opponent's slip, which would be a mistake of its own)
  if (loss > 10 && p.prevGave >= 10 && wb >= 60 && wa >= wb - p.prevGave - 5) kind = 'miss';
  if (hadMate && !stillMate && loss <= 10 && p.lines[0].mate * (side === 'w' ? 1 : -1) <= 5) kind = 'miss';
  return { ...out, kind, hadMate: hadMate && !stillMate };
}

// One move's accuracy, from its side's winning chances before and after
export const moveAcc = (before, after) => (after >= before ? 100 : Math.max(0, Math.min(100, 103.1668100711649 * Math.exp(-0.04354415386753951 * (before - after)) - 3.166924740191411 + 1)));
// Lichess's game accuracy: each move's accuracy from the drop in winning chances, then the mean of a
// volatility-weighted mean and a harmonic mean (lila, AccuracyPercent.scala). evals: White's side, one per position.
export function accuracy(evals) {
  const wp = evals.map((e) => winOf({ cp: capCp(e) }, 'w')), n = wp.length;
  if (n < 3) return null;
  const size = Math.max(2, Math.min(8, Math.floor((n - 1) / 10)));
  const windows = [];
  for (let k = 0; k < Math.min(size, n) - 2; k++) windows.push(wp.slice(0, size));
  for (let k = 0; k + size <= n; k++) windows.push(wp.slice(k, k + size));
  const sd = (a) => { const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) * (y - m), 0) / a.length); };
  const sides = { w: [], b: [] };
  for (let i = 0; i + 1 < n && i < windows.length; i++) {
    const white = i % 2 === 0, a = white ? moveAcc(wp[i], wp[i + 1]) : moveAcc(100 - wp[i], 100 - wp[i + 1]);
    sides[white ? 'w' : 'b'].push([a, Math.max(0.5, Math.min(12, sd(windows[i])))]);
  }
  const one = (list) => {
    if (!list.length) return null;
    const weighted = list.reduce((s, [a, w]) => s + a * w, 0) / list.reduce((s, [, w]) => s + w, 0);
    const harmonic = list.length / list.reduce((s, [a]) => s + 1 / Math.max(a, 1), 0);
    return (weighted + harmonic) / 2;
  };
  return { w: one(sides.w), b: one(sides.b) };
}

// The smart review: every position is checked quickly, then only the turning points are looked at closely. SMART is how it
// is stored among the depths: better than a quick review (12), not quite a deep one (16).
export const SMART = 15, QUICK_LOOK = { depth: 12 }, CLOSE_LOOK = { depth: 16 };
// The positions worth that closer look, given a game's labels so far: those either side of a move that cost something, or
// that may have been the only good one, or a sacrifice
export function turningPoints({ played, info, cls, bookTo }) {
  const need = new Set();
  cls.forEach((c, i) => {
    if (!c || i + 1 <= bookTo || c.kind === 'forced') return;
    const l = info[i].lines, side = played[i].color, gap = l[1] ? winOf(l[0], side) - winOf(l[1], side) : 0;
    if (c.loss >= 6 || c.hadMate || ['brilliant', 'great', 'miss', 'mistake', 'blunder'].includes(c.kind) || (c.isBest && gap >= 7 && c.wb >= 40 && winOf(l[1], side) < 80)) { need.add(i); need.add(i + 1); }
  });
  return [...need].filter((i) => info[i] && info[i].lines.length).sort((a, b) => a - b);
}

// Accuracy in colour. The bands suit the players this was made for: they average about 81, so an ordinary game is green, 85
// is decent and 90 amazing. Below that the colours stay soft: a hard game is no telling-off.
export const BANDS = [[90, 'amazing', '90+ amazing'], [85, 'decent', '85+ decent'], [80, 'average', '80+ average'], [70, 'below', '70+ a bit below'], [60, 'tricky', '60+ tricky'], [0, 'tough', 'under 60 tough game']];
export const accBand = (a) => BANDS.find(([from]) => Math.round(a) >= from)[1];

/* ---------------- The page ---------------- */

export function initReview(api) {
  const { $, esc, Engine, stayAwake, boardHtml, endEval, idb, store } = api;
  const root = $('tab-review');
  if (!root) return;
  let R = null;            // the game on screen
  let T = null;            // moves being tried out on it: a copy of the game up to there, with those moves on the end
  let arrows = true;       // on in a game, unless they were turned off in one; a position on its own has its own say
  const view = () => T || R;
  const pace = initPace(api);
  let engine = null, run = 0, deep = null, BOOK = null, crew = [], batch = null;
  const wanted = () => (store.get('engine', 'lite') === 'full' ? 'full' : 'lite');
  // The engine this device has chosen; if the full one won't run here, say so and go back to the built-in one
  let starting = null;   // a full one takes seconds to start: whoever asks meanwhile gets the same one
  const getEngine = () => starting || (starting = findEngine().finally(() => { starting = null; }));
  async function findEngine() {
    const kind = wanted();
    if (engine && engine.kind === kind) return engine;
    if (engine) { engine.w.terminate(); engine = null; }
    let e = null;
    if (kind === 'full') {
      const was = $('rvStatus').textContent, bar = $('rvBar').style.width, wait = 'Starting the full engine…';
      status(wait, 0);
      try { e = await startFull(Engine); } catch (err) {
        store.set('engine', 'lite');
        engineBox((await haveFull()) ? 'This device couldn\'t run the full engine, so the standard one is being used.' : 'The full engine is no longer stored on this device, so the standard one is being used.');
      }
      if ($('rvStatus').textContent.endsWith(wait)) { $('rvStatus').textContent = was; $('rvBar').style.width = bar; }   // nobody else would say that it has started
    }
    if (!e) { e = new Engine(); e.kind = 'lite'; } else e.kind = 'full';
    engine = e;
    return e;
  }
  // The engines for one review: the usual one, plus helpers that are closed when it ends
  async function hire(jobs, quick) {
    if (quick && wanted() === 'full') return Array.from({ length: Math.min(jobs, crewSize(store.get('power', 'fast'), 'lite')) }, () => { const e = new Engine(); e.kind = 'lite'; return e; });   // the quick look doesn't need the full engine
    const first = await getEngine(), n = Math.min(jobs, crewSize(store.get('power', 'fast'), first.kind));
    const more = await Promise.all(Array.from({ length: n - 1 }, async () => {
      try { const e = first.kind === 'full' ? await startFull(Engine) : new Engine(); e.kind = first.kind; return e; } catch (err) { return null; }   // not enough memory for another: carry on with fewer
    }));
    return [first, ...more.filter(Boolean)];
  }
  function dismiss(list) { for (const e of list) if (e !== engine) e.w.terminate(); }
  const fmt = (e) => (!e ? '' : Math.abs(e.cp) >= 100000 ? '#' : e.mate != null ? (e.mate > 0 ? 'M' : '−M') + Math.abs(e.mate) : (e.cp > 0 ? '+' : e.cp < 0 ? '−' : '') + (Math.abs(e.cp) / 100).toFixed(Math.abs(e.cp) >= 1000 ? 0 : 1));
  const clock = (s) => (s == null ? '' : (s >= 3600 ? Math.floor(s / 3600) + ':' + String(Math.floor(s % 3600 / 60)).padStart(2, '0') : Math.floor(s / 60)) + ':' + String(Math.floor(s % 60)).padStart(2, '0'));
  const moveNo = (i) => { const k = i + (R && R.odd ? 1 : 0); return Math.floor(k / 2) + 1 + (k % 2 ? '…' : '.'); };   // odd: a position with Black to move first
  const badge = (k, big) => '<span class="rv-k k-' + k + (big ? ' big' : '') + '" title="' + KINDS[k].label + '">' + KINDS[k].sym + '</span>';
  // The engine's line in ordinary notation
  function sanLine(fen, pv, max) {
    const c = new Chess(fen), out = [];
    for (const u of (pv || []).slice(0, max || 8)) {
      let m;
      try { m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); } catch (e) { break; }
      out.push((m.color === 'w' ? c.moveNumber() - (c.turn() === 'w' ? 1 : 0) + '. ' : out.length ? '' : (c.moveNumber() - 1) + '… ') + m.san);
    }
    return out.join(' ');
  }

  // Build the game from a list of moves; returns null (with a message) if a move can't be played
  function build(moves, meta, clocks) {
    const c = new Chess(), fens = [c.fen()], played = [];
    for (const san of moves) {
      let m;
      try { m = c.move(san); } catch (e) { m = null; }
      if (!m) return { error: 'Move ' + moveNo(played.length) + ' ' + san + ' can\'t be played in this position. Is the game complete and standard chess?' };
      played.push(m);
      fens.push(c.fen());
    }
    if (!played.length) return { error: 'No moves found. Paste the whole PGN, including the moves.' };
    const key = (c) => c.split(' ').slice(0, 4).join(' ');
    let bookTo = 0, opening = '';
    if (BOOK) for (let i = 1; i < fens.length; i++) { if (BOOK[key(fens[i])]) { bookTo = i; opening = BOOK[key(fens[i])]; } else if (i > bookTo + 2) break; }
    return { meta, fens, played, clocks: clocks || [], bookTo, opening: opening || meta.opening || '', ev: new Array(fens.length).fill(null),
      info: new Array(fens.length).fill(null), cls: new Array(played.length).fill(null), ply: 0, flip: meta.me === 'b', arrow: true, depth: 0, done: false };
  }
  const idOf = (r) => { let h = 0; const s = r.played.map((m) => m.san).join(' '); for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return 'g' + (h >>> 0).toString(36) + r.played.length; };

  function label(i, r = R) {   // label move i once the positions either side of it are known
    if (!r.ev[i] || !r.ev[i + 1] || !r.info[i]) return;
    const prev = i ? r.cls[i - 1] : null;
    r.cls[i] = classify({ fenBefore: r.fens[i], fenAfter: r.fens[i + 1], move: r.played[i], prev: i ? r.played[i - 1] : null, before: r.ev[i], after: r.ev[i + 1],
      lines: r.info[i].lines, inBook: i + 1 <= r.bookTo, prevGave: prev ? prev.loss : 0 });
  }

  async function analyse(depth) {
    const mine = ++run, r = R, over = () => mine !== run, smart = depth === SMART, began = Date.now();
    stopDeep();
    r.depth = depth; r.done = r.first = false;
    $('rvStop').hidden = false;
    stayAwake(true);
    // Check these positions, several at a time; false if stopped
    const pass = async (list, how, say, from, to, quick) => {
      status(say + '…', from);
      const total = list.length, team = crew = await hire(total, quick);
      if (over()) { dismiss(team); return false; }
      r.eng = team[0].kind;
      const t0 = Date.now(), ask = pace.patient(r.eng, over);
      let did = 0, searched = 0, alive = team;
      try {
        alive = await share(team, total, async (eng, k) => {
          const i = list[k], end = endEval(r.fens[i]);
          if (end) { r.ev[i] = end; r.info[i] = { lines: [], depth: how.depth }; }   // checkmate or a draw on the board: nothing to search
          else {
            const res = await ask(eng, r.fens[i], { ...how, multipv: 2 });
            if (over()) return;
            const top = res.lines[0] || { cp: 0, pv: [] };
            r.ev[i] = top.mate != null ? { mate: top.mate } : { cp: top.cp };
            r.info[i] = { depth: how.depth, lines: res.lines.map((l) => ({ ...(l.mate != null ? { mate: l.mate } : { cp: l.cp }), pv: l.pv.slice(0, 12) })) };
            searched++;
          }
          did++;
          if (i) label(i - 1);
          if (i < r.played.length) label(i);
          const left = (Date.now() - t0) / did * (total - did) / 1000;
status(say + (searched > team.length * 2 && left > 2 ? ': about ' + howLong(left) + ' left' : '…'), from + (to - from) * did / total);
          if (r === R) draw(true);
        }, over);
      } catch (e) {
        dismiss(team);
        if (team.includes(engine)) { engine.w.terminate(); engine = null; }
        if (over()) return false;
        r.failed = true;
        run++;
        $('rvStop').hidden = true;
        stayAwake(false);
        status('The engine stopped unexpectedly' + (r.eng === 'full' ? ': this device may be short of memory for the full one. Try the standard engine.' : '. Try again, or choose a gentler speed.'));
        return false;
      }
      if (over()) { dismiss(team); return false; }
      if (team.includes(engine) && !alive.includes(engine)) engine = alive[0];   // the usual one was lost: keep one that wasn't
      dismiss(team);
      for (let i = 0; i < r.played.length; i++) label(i);   // a miss depends on the move before, so label in order once more
      return true;
    };
    const all = r.fens.map((_, i) => i);
    if (!smart) { if (!(await pass(all, { depth }, 'Checking the game', 0, 1))) return; }
    else {
      if (!(await pass(all, QUICK_LOOK, 'Quick check', 0, 0.3, true))) return;
      r.first = true;   // there is a whole review to read already
      if (r === R) draw();
      const close = new Set();
      for (let round = 0; round < 3; round++) {   // a closer look can turn up another turning point next to it
        const list = turningPoints(r).filter((i) => !close.has(i));
        if (!list.length) break;
        if (!(await pass(list, CLOSE_LOOK, 'Ready to read. Looking closer at the turning points', round ? 0.95 : 0.3, round ? 1 : 0.95))) return;
        list.forEach((i) => close.add(i));
      }
      r.eng = wanted();
    }
    r.done = true;
    $('rvStop').hidden = true;
    stayAwake(false);
    const took = (Date.now() - began) / 1000;
    pace.learn(r.eng, depth, r.fens.length, took);
    offers();
    status('Checked in ' + howLong(took) + ' ' + how(r) + '.', 1);
    r.saved = await save(r);
    if (!r.saved) status('Checked, but this device had no room to save it.', 1);
    else if (r.old) status('Checked. It isn\'t kept in the list: the newest ' + KEEP + ' games are, and this one is older.', 1);
    if (r === R) draw();
  }
  const how = (r) => (r.depth === SMART ? 'with a smart review' : 'at depth ' + r.depth) + (r.eng === 'full' ? (r.depth === SMART ? ' and' : ' with') + ' the full engine' : '');
  function stopReview() {   // leave what has been checked on screen; nothing is saved
    if (!R || R.done) return;
    run++;
    for (const e of crew) e.stop();
    $('rvStop').hidden = true;
    stayAwake(false);
    status(R.first ? 'Stopped during the closer look. The quick check is still here to read, but isn\'t saved.' : 'Stopped before the end, so this review isn\'t saved.');
  }
  function status(text, share) { if (api.said) api.said((batch ? batch.say : '') + text, share); $('rvStatus').textContent = (batch ? batch.say : '') + text; if (share != null) $('rvBar').style.width = Math.round(share * 100) + '%'; }

  const bestAt = (r, i) => { const l = r.info[i] && r.info[i].lines[0]; return l && l.pv && l.pv.length ? sanLine(r.fens[i], l.pv, 1).replace(/^\d+(\.|…) /, '') : ''; };
  const tale = (r) => { try { return story(r, (i) => bestAt(r, i)); } catch (e) { return ''; } };   // the game in a sentence or two
  // Each side's accuracy, brilliant and great moves and blunders, kept with the review for the list of recent games
  function totals(r) {
    const acc = r.ev.every(Boolean) ? accuracy(r.ev) : null, n = (side, kind) => r.cls.filter((c, i) => c && c.kind === kind && r.played[i].color === side).length;
    const one = (side) => ({ acc: acc && acc[side] != null ? Math.round(acc[side]) : null, brilliant: n(side, 'brilliant'), great: n(side, 'great'), blunder: n(side, 'blunder'),
      gems: r.cls.flatMap((c, i) => (c && r.played[i].color === side && (c.kind === 'brilliant' || c.kind === 'great') ? [[i, c.kind]] : [])) });
    return { v: LABELS, w: one('w'), b: one('b') };
  }
  // Reviews saved before there were summaries and totals, or labelled by older rules, get theirs, quietly, once
  async function writeTales() {
    const all = await idb.get('reviews'), todo = all ? all.order.filter((id) => all.items[id].sum == null || !all.items[id].tot || (all.items[id].tot.v || 0) < LABELS) : [];
    if (!todo.length || batch || (R && !R.done)) return;
    let done = {}, n = 0;
    const put = () => { const some = done; done = {}; return idb.update('reviews', (now) => {   // it may have changed meanwhile
      if (!now) return now;
      for (const id of Object.keys(some)) if (now.items[id] && now.items[id].at === all.items[id].at) Object.assign(now.items[id], some[id]);
      return now;
    }); };
    for (const id of todo) {
      const it = all.items[id], t = it.tot;
      if (it.sum && !/ by agreement/.test(it.sum) && t && t.w && t.w.gems && !t.w.brilliant && !t.b.brilliant) { done[id] = { tot: { ...t, v: LABELS } }; continue; }   // the new rule only ever takes a brilliant move away
      if (++n % 20 === 0) await put();   // so a page closed half way doesn't start all over again
      const r = await prepare(it.moves, it.meta, it.clocks);
      if (r.error) { done[id] = { sum: '', tot: { v: LABELS, w: { great: 0, gems: [] }, b: { great: 0, gems: [] } } }; continue; }
      r.ev = it.ev; r.info = it.info;
      for (let i = 0; i < r.played.length; i++) label(i, r);
      done[id] = { sum: tale(r) || it.sum || '', tot: totals(r) };
      await new Promise((ok) => setTimeout(ok, 0));   // let the screen breathe
    }
    await put();
    recent();
  }
  const item = (r) => ({ at: Date.now(), meta: r.meta, moves: r.played.map((m) => m.san), clocks: r.clocks, depth: r.depth, eng: r.eng, sum: tale(r), tot: totals(r), ev: r.ev, info: r.info });
  function keep(old, id, it) {   // the saved reviews with this one among them, unless a stronger one is there already (the full engine may have given way to the standard one)
    const all = old || { order: [], items: {} };
    if (all.items[id] && strength(all.items[id]) > strength(it)) return all;
    all.items[id] = it;
    all.order = [id, ...all.order.filter((x) => x !== id)];
    if (all.order.length > KEEP) { const day = Object.fromEntries(all.order.map((x) => [x, reviewDay(all.items[x])])), stay = new Set(all.order.slice().sort((x, y) => (day[x] < day[y] ? 1 : day[x] > day[y] ? -1 : 0)).slice(0, KEEP)); all.order = all.order.filter((x) => stay.has(x)); }   // the newest games stay, not the latest reviewed
    for (const k of Object.keys(all.items)) if (!all.order.includes(k)) delete all.items[k];
    return all;
  }
  async function save(r) {   // true if it is safely on this device
    const id = idOf(r), it = item(r), ok = await idb.update('reviews', (all) => keep(all, id, it));
    r.old = !!(ok && ok.items && !ok.items[id]);
    recent();
    return !!ok;
  }
  async function recent() {
    const all = (await idb.get('reviews')) || { order: [], items: {} };
    const chip = (id) => {
      const m = all.items[id].meta;
      return '<button type="button" class="rv-chip" data-open="' + id + '"><b>' + esc((m.white || 'White') + ' v ' + (m.black || 'Black')) + (m.date ? ' · ' + esc(m.date) : '') + '</b>' + (all.items[id].sum ? '<span>' + esc(all.items[id].sum) + '</span>' : '') + '</button>';
    };
    const shown = all.order.filter((id) => all.items[id].moves.length > 20 || !all.items[id].meta.gid);   // not the ones over within 10 moves, unless pasted in on purpose
    const when = (id) => all.items[id].meta.date || new Date(all.items[id].at).toISOString().slice(0, 10), list = shown.slice().sort((a, b) => (when(a) < when(b) ? 1 : when(a) > when(b) ? -1 : 0));   // latest game first
    const rest = list.slice(6);
    $('rvRecent').innerHTML = shown.length ? '<h3>Saved reviews (' + shown.length + ')</h3><div class="row">' + list.slice(0, 6).map(chip).join('') + '</div>' +
      (rest.length ? '<details><summary>Show the other ' + rest.length + '</summary><div class="row">' + rest.map(chip).join('') + '</div></details>' : '') : '';
    fillPick(all);
    api.saved(all);
  }
  // Finds the saved review of a loaded game: by its id, or by its moves for one that was pasted in
  function finder(all) {
    const ids = {}, lines = {};
    for (const id of all.order) { const it = all.items[id]; if (it.meta.gid) ids[it.meta.gid] = ids[it.meta.gid] || id; const k = it.moves.join(' '); lines[k] = lines[k] || id; }
    return (g) => ids[g.id] || lines[g.moves.join(' ')];
  }
  async function openGame(g, at) {   // its saved review, or a new one; at: the position to show, counted in half-moves
    const all = (await idb.get('reviews')) || { order: [], items: {} }, id = finder(all)(g);
    if (id) await open(id); else await fromGame(g);
    if (at != null && R && R.played.map((m) => m.san).join(' ') === g.moves.join(' ')) go(at);   // not if another game is still on the page
  }
  async function open(id) {
    const all = (await idb.get('reviews')) || { items: {} }, it = all.items[id];
    if (!it) return;
    const r = await prepare(it.moves, it.meta, it.clocks);   // with the opening names, or book moves would lose their label
    if (r.error) return;
    r.ev = it.ev; r.info = it.info; r.depth = it.depth; r.eng = it.eng; r.done = true;
    show(r);
    for (let i = 0; i < r.played.length; i++) label(i);
    status('Checked on ' + new Date(it.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ' ' + how(r) + '.', 1);
    draw();
  }

  const scanning = () => !!(api.scanning && api.scanning());   // a puzzle is being read from paper (scan.js): its screen has the page
  function show(r, byItself) {   // byItself: one of several reviews in a row, which nobody asked to see
    leaveTry();
    if (R && !R.done) for (const e of crew) e.stop();   // a review still running gives way to this one
    batch = null;
    run++;
    $('rvStop').hidden = true;
    stayAwake(false);
    leaveDeep();
    if (!r.alone) r.arrow = arrows;
    R = r;
    if (!byItself && api.shown) api.shown();
    $('rvOut').hidden = !!byItself && !$('scBox').hidden;   // not for a camera that is only open: it may close without a picture, and nothing would bring this back
    $('rvSetup').classList.add('folded');
    draw();
  }
  const ALONE = 'A position on its own. Nothing here is saved.';
  // A position without a game, such as one read from paper (scan.js): moves can be tried on it; nothing of it is saved
  // It opens without arrows, for whoever wants to find the move alone. With them, the best moves are shown straight away, and get
  // better while the engine looks deeper
  function openPosition(fen, flip, arrow = false) {
    $('rvTurnWhy').hidden = true;
    show({ meta: { white: 'White', black: 'Black' }, fens: [fen], played: [], clocks: [], bookTo: -1, opening: '', ev: [null], info: [null], cls: [], ply: 0, flip: !!flip, arrow, depth: 0, done: true, alone: true, odd: fen.split(' ')[1] === 'b' });
    $('rvStop').hidden = true;
    status(ALONE, 0);
    bestNow();
  }
  $('rvTurn').onclick = (e) => {   // who moves first in it
    const b = e.target.closest('[data-first]'), t = b && b.getAttribute('data-first');
    if (!t || !R || !R.alone || (t === 'b') === R.odd) return;
    const to = api.other(t);
    if (to.why) { $('rvTurnWhy').textContent = to.why; $('rvTurnWhy').hidden = false; return; }
    openPosition(to.fen, R.flip, R.arrow);
  };
  async function prepare(moves, meta, clocks) {
    if (!BOOK) { try { BOOK = await (await fetch('vendor/openings.json')).json(); } catch (e) { BOOK = {}; } }
    return build(moves, meta, clocks);
  }
  const good = (it, depth) => !!it && strength(it) >= strength({ depth, eng: wanted() });   // already done at least this well
  async function engineReady(auto) {
    if (wanted() !== 'full' || (await haveFull())) return true;
    if (api.laptop || auto) { store.set('engine', 'lite'); return true; }   // it is gone from the browser's storage, or there is a newer one: the small engine does the work until it is back (lab.js)
    status('Download the full engine first, or choose the standard one.', 0);
    return false;
  }
  async function start(moves, meta, clocks) {
    const r = await prepare(moves, meta, clocks);
    if (r.error) { status(r.error, 0); return; }
    const depth = +$('rvDepth').value;
    if (!(await engineReady())) return;
    const all = (await idb.get('reviews')) || { items: {} };
    if (good(all.items[idOf(r)], depth)) { await open(idOf(r)); return; }
    show(r);
    analyse(depth);
  }
  // Several games one after another, each saved as it finishes: start it, leave the phone charging, read them later
  async function reviewMany() {
    const n = +$('rvMany').value, depth = +$('rvDepth').value;
    if (!(await engineReady())) return;
    $('rvManyGo').disabled = true;
    const all = (await idb.get('reviews')) || { items: {} }, todo = [];
    for (const g of api.games().slice(0, n)) {
      const a = argsOf(g), r = await prepare(...a);
      if (!r.error && r.played.length > 1 && !good(all.items[idOf(r)], depth)) todo.push(r);
    }
    $('rvManyGo').disabled = false;
    if (!todo.length) { status('Those games are already reviewed and saved.', 1); return; }
    await runAll(todo, depth, 'tap Review them all to carry on');
  }
  // Saved reviews that were only a quick check, and doing those again as smart ones
  const quickOnes = (all) => all.order.filter((id) => { const it = all.items[id]; return it.depth < SMART && (it.moves.length > 20 || !it.meta.gid); });
  async function upgrade() {
    if (batch || (R && !R.done && !$('rvStop').hidden)) return;   // something is being reviewed already: the page shows it
    if (!(await engineReady())) return;
    const all = (await idb.get('reviews')) || { order: [], items: {} }, todo = [];
    for (const id of quickOnes(all)) { const it = all.items[id], r = await prepare(it.moves, it.meta, it.clocks); if (!r.error) todo.push(r); }
    if (todo.length) await runAll(todo, SMART, 'tap Upgrade on the Report tab to carry on');
  }
  async function reviewGames(list) {   // smart reviews of these games, for Check new games; returns how many were done
    if (!(await engineReady(true))) return 0;
    const todo = [];
    for (const g of list) { const r = await prepare(...argsOf(g)); if (!r.error && r.played.length > 1) todo.push(r); }
    const paper = R && R.alone ? R : null, line = paper && T;
    if (!todo.length || (paper && !scanning() && root.classList.contains('on'))) return 0;   // a position from paper is in use: the games wait for the next check
    const n = (await runAll(todo, SMART, 'tap Check new games to carry on')) || 0;
    if (paper && todo.includes(R)) { const said = !R.failed; show(paper, true); if (line) { T = line; draw(); if (!T.cls[T.ply - 1]) judgeTry(T, T.ply - 1); } if (said) status(ALONE, 0); bestNow(); }   // nobody asked to see those games: the position comes back, with the moves that were being tried on it
    return n;
  }
  async function runAll(todo, depth, again) {
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* optional */ }   // ask the browser not to clear them
    const mine = {}, size = todo.reduce((t, r) => t + r.fens.length, 0), t0 = Date.now();
    let did = 0, saved = 0, last = null;
    for (const r of todo) {
      if (last && batch !== mine) break;   // something else was opened while that one was being saved
      const left = did ? (Date.now() - t0) / did * (size - did) / 60000 : 0;
      last = r;
      show(r, true);
      batch = mine;
      batch.say = 'Game ' + (saved + 1) + ' of ' + todo.length + (left >= 1 ? ' (about ' + (left >= 90 ? (left / 60).toFixed(1) + ' hours' : Math.round(left) + ' min') + ' for the rest)' : '') + ': ';
      await analyse(depth);
      if (!r.done || !r.saved) break;   // stopped, another game opened, or no room left
      did += r.fens.length;
      saved++;
    }
    if (batch !== mine) return saved;
    batch = null;
    draw();   // moves can be tried on the last one now
    if (last.failed) { $('rvStatus').textContent += ' ' + saved + ' of ' + todo.length + ' games are saved.'; return saved; }
    if (R !== last) return saved;   // another game was opened meanwhile: leave its own message
    const games = (k) => k + ' game' + (k === 1 ? '' : 's');
    status(saved === todo.length ? games(saved) + ' reviewed and saved on this device. Read them any time from the list above, even offline.'
      : last.done ? 'This device ran out of room after ' + games(saved) + '; those are saved.' : 'Stopped. ' + games(saved) + ' of ' + todo.length + ' saved; ' + again + '.', saved / todo.length);
    if (!scanning()) $('rvSetup').classList.remove('folded');
    return saved;
  }
  async function fromPgn() {
    let text = $('rvPgn').value.trim();
    if (!text) { status('Paste a game first: the PGN text from Lichess or Chess.com.', 0); return; }
    try {
      if (/lichess\.org\//.test(text) && !/\s/.test(text)) { status('Fetching the game from Lichess…', 0); text = (await gameByLink(text)) || text; }
    } catch (e) { status(e instanceof TypeError ? 'Lichess didn\'t return that game. Check the link, and your connection.' : e.message, 0); return; }
    const p = parsePgn(text), h = p.headers, four = (f) => f.trim().split(/\s+/).slice(0, 4).join(' ');
    if (h.FEN && four(h.FEN) !== four(new Chess().fen())) { status('This game starts from a set-up position. Only games from the usual starting position can be reviewed.', 0); return; }
    const user = store.get('user', {}) || {};
    const mine = [user.li, user.cc].join(' ').split(/[\s,;]+/).filter(Boolean).map((x) => x.toLowerCase());
    const me = mine.includes((h.Black || '').toLowerCase()) ? 'b' : 'w';
    start(p.moves, { white: h.White || 'White', black: h.Black || 'Black', whiteElo: h.WhiteElo || '', blackElo: h.BlackElo || '', result: h.Result || '',
      date: (h.UTCDate || h.Date || '').replace(/\./g, '-').replace(/-\?\?/g, ''), opening: h.Opening || '', how: /time/i.test(h.Termination || '') ? 'time' : '', me }, p.clocks);
  }
  function argsOf(g, whose) {
    const user = whose || store.get('user', {}) || {}, name = g.me || String((g.src === 'Lichess' ? user.li : user.cc) || 'You').split(/[\s,;]+/)[0], w = g.color === 'white';
    return [g.moves, { white: w ? name : g.opp, black: w ? g.opp : name, whiteElo: w ? g.myRating : g.oppRating, blackElo: w ? g.oppRating : g.myRating,
      result: g.result === 'draw' ? '1/2-1/2' : (g.result === 'win') === w ? '1-0' : '0-1', date: new Date(g.date).toISOString().slice(0, 10), opening: g.openingFull || '', how: g.how, me: w ? 'w' : 'b', gid: g.id }, g.clocks || []];
  }
  const fromGame = (g) => start(...argsOf(g));

  /* ----- the three best moves ----- */
  // A review keeps the best two moves of each position (a third in every one would make it half as slow again). The third is
  // found when a position is looked at, by a small engine of its own, so saved reviews have it too.
  let scout = null, scouting = false, scoutTimer = null;
  function three(r, i) {   // the moves worth an arrow at move i: [{ uci, san, line, drop }], best first; drop is in points of winning chances
    const own = r.info[i] ? r.info[i].lines : [], seen = new Set(own.map((l) => l.pv[0])), side = r.fens[i].split(' ')[1];
    const list = [...own, ...((r.more && r.more[i]) || []).filter((l) => !seen.has(l.pv[0]))].filter((l) => l.pv && l.pv.length).slice(0, 3), top = winOf(list[0], side);
    // One colour; the thickness says how good the move is, as on Lichess: 12 for the best, down to about 2 for one 20 points weaker
    // (in 64ths of a square). Each is also clearly thinner than the one before, so equal moves still show their order.
    let w = 0;
    return list.map((l, k) => {
      const drop = Math.max(0, top - winOf(l, side));
      w = k ? Math.max(k === 1 ? 3.4 : 2.2, Math.min(w * 0.72, 12 - drop / 2)) : 13;
      return { uci: l.pv[0], san: sanLine(r.fens[i], l.pv, 1).replace(/^\d+(\.|…) /, ''), line: l, drop, w };
    });
  }
  const lacking = (r, i) => i >= 0 && i < r.played.length && r.info[i] && r.info[i].lines.length && !(r.more && r.more[i]) && r.info[i].lines.length < Math.min(3, new Chess(r.fens[i]).moves().length);
  function findThird() {
    clearTimeout(scoutTimer);
    scoutTimer = setTimeout(async () => {
      const r = view();
      if (scouting || !r || !R.done || batch || !root.classList.contains('on')) return;
      const i = [r.ply - 1, r.ply].find((k) => lacking(r, k));   // this move, then the next one so it is ready
      if (i == null) return;
      scouting = true;
      try {
        if (!scout) scout = new Engine();
        const res = await Promise.race([scout.analyse(r.fens[i], { depth: 12, multipv: 3, most: 8 }), scout.died]);
        (r.more || (r.more = {}))[i] = res.lines.map((l) => ({ ...(l.mate != null ? { mate: l.mate } : { cp: l.cp }), pv: l.pv.slice(0, 12) }));
        if (r === view() && i === r.ply - 1) draw();
      } catch (e) { (r.more || (r.more = {}))[i] = []; if (scout) scout.w.terminate(); scout = null; }   // two arrows will do
      scouting = false;
      findThird();
    }, 120);
  }

  /* ----- drawing ----- */
  let drawTimer = null, onBoard = '';
  function draw(soon) {
    if (soon) { if (!drawTimer) drawTimer = setTimeout(() => { drawTimer = null; draw(); }, 250); return; }
    if (!R) return;
    const r = view(), i = r.ply - 1, mv = i >= 0 ? r.played[i] : null, c = i >= 0 ? r.cls[i] : null, ev = r.alone && r.shown == null ? null : r.ev[r.ply];   // no hint from the bar while the best moves are hidden
    // board, badge and arrows. The board is left alone when only the arrows change: a piece may be on its way, or a square chosen with the keyboard
    const now = [r.fens[r.ply], r.flip, mv && mv.from + mv.to, c && c.kind].join(), same = now === onBoard, on = $('rvBoard').contains(document.activeElement) && document.activeElement.getAttribute('data-sq');
    onBoard = now;
    if (!same) $('rvBoard').innerHTML = boardHtml(r.fens[r.ply], r.flip, null, null, mv ? [mv.from, mv.to] : null, null);
    if (!same && mv && c) { const sq = $('rvBoard').querySelector('[data-sq="' + mv.to + '"]'); if (sq) sq.insertAdjacentHTML('beforeend', '<span class="rv-badge rv-k k-' + c.kind + '">' + KINDS[c.kind].sym + '</span>'); }
    if (!same && on) $('rvBoard').querySelector('[data-sq="' + on + '"]').focus({ preventScroll: true });   // from the keyboard: stay on that square
    const xy = (sq) => { const f = 'abcdefgh'.indexOf(sq[0]), rk = +sq[1] - 1; return [(r.flip ? 7 - f : f) * 10 + 5, (r.flip ? rk : 7 - rk) * 10 + 5]; };
    let lines = '', heads = '';
    const drawn = new Set();
    const at = c ? i : R.alone && r.shown === r.ply ? r.ply : -1;   // a position on its own shows the best moves in it, once they are asked for
    if (r.arrow && at >= 0) three(r, at).forEach((m, k) => {
      const way = m.uci.slice(0, 4), [x1, y1] = xy(way.slice(0, 2)), [x2, y2] = xy(way.slice(2, 4)), d = Math.hypot(x2 - x1, y2 - y1) || 1, w = m.w / 6.4, head = 2.2 + w * 1.9, end = 1 - head / 2 / d;
      if (drawn.has(way)) return;   // the same step, promoting to something else
      drawn.add(way);
      heads += '<marker id="rvHead' + k + '" viewBox="0 0 10 10" refX="5" refY="5" markerUnits="userSpaceOnUse" markerWidth="' + head.toFixed(2) + '" markerHeight="' + head.toFixed(2) + '" orient="auto"><path d="M0,0 L10,5 L0,10 z"/></marker>';
      lines = '<line stroke-width="' + w.toFixed(2) + '" x1="' + x1 + '" y1="' + y1 + '" x2="' + (x1 + (x2 - x1) * end).toFixed(2) + '" y2="' + (y1 + (y2 - y1) * end).toFixed(2) + '" marker-end="url(#rvHead' + k + ')"/>' + lines;   // the best on top
    });
    movable();
    const ab = $('rvCtl').querySelector('[data-act=arrow]');
    ab.setAttribute('aria-pressed', r.arrow); ab.textContent = !R.alone ? 'Arrows' : r.arrow ? 'Hide arrows' : 'Show arrows';
    $('rvArrows').innerHTML = '<defs>' + heads + '</defs>' + lines;
    findThird();
    // evaluation bar: White's share from the bottom (or the top when the board is turned)
    const w = ev ? winOf(ev, 'w') : 50;
    $('rvEval').style.setProperty('--w', w + '%');
    $('rvEval').classList.toggle('flip', r.flip);
    $('rvEvalText').textContent = ev ? fmt(ev) : '';
    $('rvEvalText').className = w >= 50 ? 'w' : 'b';
    // players and clocks
    const lastClock = (side) => { for (let k = r.ply - 1; k >= 0; k--) if (r.played[k].color === side && r.clocks[k] != null) return clock(r.clocks[k]); return ''; };
    const player = (side) => '<b>' + esc(side === 'w' ? r.meta.white : r.meta.black) + '</b>' + ((side === 'w' ? r.meta.whiteElo : r.meta.blackElo) ? ' <span class="note">(' + esc(side === 'w' ? r.meta.whiteElo : r.meta.blackElo) + ')</span>' : '') +
      '<span class="rv-clock">' + lastClock(side) + '</span>';
    $('rvTop').innerHTML = player(r.flip ? 'w' : 'b');
    $('rvBottom').innerHTML = player(r.flip ? 'b' : 'w');
    const t = !R.alone && (R.done || R.first) ? tale(R) : '';
    $('rvStory').hidden = !t;
    $('rvStory').textContent = t;
    drawTry(); drawCoach();
    $('scMore').hidden = $('scBack').hidden = $('rvTurn').hidden = !R.alone;
    if (R.alone) for (const b of $('rvTurn').querySelectorAll('[data-first]')) b.setAttribute('aria-pressed', (b.getAttribute('data-first') === 'b') === R.odd);
    $('rvOut').classList.toggle('alone', !!R.alone);   // a position on its own has no graph, no table and no list of moves
    if (!R.alone) { drawGraph(); drawSummary(); drawMoves(); }
    $('rvDeepBox').hidden = !R.done;
    if (!deep) $('rvDeepGo').textContent = deepName();
  }

  const secret = () => !!(T && R.alone && !R.arrow);
  function drawCoach() {
    const r = view(), i = r.ply - 1, el = $('rvCoach');
    if (i < 0 && r.alone) { el.innerHTML = '<h3>' + (r.odd ? 'Black' : 'White') + ' to move</h3><p class="sub" style="margin:0">' + (r.arrow ? 'The arrows are the best moves: the thicker, the better. They can still change while the engine looks deeper.' : 'Find the best move: play it on the board. If you are stuck, tap Show arrows.') + '</p>'; return; }
    if (i < 0) {
      el.innerHTML = '<h3>' + esc(r.opening || 'Start of the game') + '</h3><p class="sub" style="margin:0">' + (R.done ? 'Step through with the arrows, or tap a move, a point on the graph or a number in the table.' : 'Stockfish is checking each move. You can step through while it works.') + '</p>';
      return;
    }
    const mv = r.played[i], c = r.cls[i], name = moveNo(i) + ' ' + mv.san;
    if (!c) { el.innerHTML = '<h3>' + esc(name) + '</h3><p class="sub" style="margin:0">' + (T ? 'The engine is thinking…' : 'Not checked yet…') + '</p>'; return; }
    const k = KINDS[c.kind], best = r.info[i].lines[0], bestSan = best ? sanLine(r.fens[i], best.pv, 1).replace(/^\d+(\.|…) /, '') : '';
    const pts = Math.round(c.loss);
    let say;
    if (c.kind === 'brilliant') say = 'A piece is offered, and it is ' + (c.isBest ? 'the engine\'s top move' : 'as good as the engine\'s top move') + '.';
    else if (c.kind === 'great') say = 'The only move that works: the next best would have cost about ' + Math.round(c.wb - c.second) + ' points of winning chances.';
    else if (c.kind === 'best') say = c.isBest ? 'The engine\'s top move.' : 'As good as the engine\'s top move, ' + bestSan + '.';
    else if (c.kind === 'book') say = 'A known opening move' + (r.opening ? ': ' + r.opening : '') + '.';
    else if (c.kind === 'forced') say = 'There was nothing else to play.';
    else if (c.kind === 'excellent' || c.kind === 'good') say = 'Fine. The engine slightly prefers ' + bestSan + '.';
    else if (c.kind === 'miss') say = c.hadMate && pts <= 10 ? 'There was a forced mate, starting with ' + bestSan + '.' : 'The other side had just gone wrong, and ' + bestSan + ' would have punished it. This let about ' + pts + ' points of winning chances go.';
    else say = bestSan + ' was better. This cost about ' + pts + ' points of winning chances' + (r.ev[i + 1].mate != null && ((mv.color === 'w') === (r.ev[i + 1].mate < 0)) ? ', and it allows mate in ' + Math.abs(r.ev[i + 1].mate) : '') + '.';
    if (secret()) {   // whoever looks for the move alone hears how good theirs was, not what it should have been
      const fine = c.isBest || ['brilliant', 'great', 'best', 'forced'].includes(c.kind);
      el.innerHTML = '<div class="rv-head">' + badge(c.kind, true) + '<div><b>' + esc(name) + '</b> is ' + k.text + '</div></div><p style="margin:8px 0 0">' + (i > T.base ? '' : fine ? 'You found it!' : ['excellent', 'good'].includes(c.kind) ? 'That works too, but there is something a little better. ' : 'There is something better. Take it back and try again. ') + (i === T.base && fine ? '' : 'Tap Show arrows to see the best moves.') + '</p>';
      return;
    }
    const line = best && !c.isBest && c.kind !== 'book' ? '<p class="rv-line"><b>Better:</b> ' + esc(sanLine(r.fens[i], best.pv, 8)) + ' <span class="note">(' + fmt(best) + ')</span></p>' : '';
    const follow = r.info[i + 1] && r.info[i + 1].lines[0] && (T || c.isBest || c.kind === 'book') ? '<p class="rv-line"><b>' + (T ? 'Likely reply:' : 'Then:') + '</b> ' + esc(sanLine(r.fens[i + 1], r.info[i + 1].lines[0].pv, 6)) + '</p>' : '';
    const list = three(r, i), did = mv.from + mv.to + (mv.promotion || '');
    const options = list.length > 1 ? '<div class="rv-three"><b>Best moves here</b>' + list.map((m) => '<span class="rv-opt"><i style="height:' + Math.max(2, Math.round(m.w * 0.75)) + 'px"></i><b>' + esc(m.san) + '</b> ' + fmt(m.line) + (m.uci === did ? ' <em>played</em>' : '') + (m.drop > 10 ? ' <em>much weaker</em>' : '') + '</span>').join('') + '</div>' : '';
    el.innerHTML = '<div class="rv-head">' + badge(c.kind, true) + '<div><b>' + esc(name) + '</b> is ' + k.text + '<span class="note" style="display:block;margin:0">' + fmt(r.ev[i]) + ' → ' + fmt(r.ev[i + 1]) +
      ' · winning chances ' + Math.round(c.wb) + '% → ' + Math.round(c.wa) + '%</span></div></div><p style="margin:8px 0 0">' + esc(say) + '</p>' + line + follow + options;
  }

  function drawSummary() {
    const r = R, counts = { w: {}, b: {} };
    r.cls.forEach((c, i) => { if (c) counts[r.played[i].color][c.kind] = (counts[r.played[i].color][c.kind] || 0) + 1; });
    const acc = (r.done || r.first) && r.ev.every(Boolean) ? accuracy(r.ev) : null;
    const tint = (a) => (a == null ? '…' : '<span class="ac ac-' + accBand(a) + '">' + a.toFixed(1) + '%</span>');
    const cell = (side, k) => (counts[side][k] ? '<button type="button" class="rv-count" data-next="' + side + k + '">' + counts[side][k] + '</button>' : '<span class="note">0</span>');
    $('rvSummary').innerHTML = '<table class="rv-sum"><tr><th></th><th class="num">' + esc(r.meta.white) + '</th><th class="num">' + esc(r.meta.black) + '</th></tr>' +
      '<tr class="acc"><td>Accuracy</td><td class="num">' + tint(acc && acc.w) + '</td><td class="num">' + tint(acc && acc.b) + '</td></tr>' +
      ORDER.filter((k) => counts.w[k] || counts.b[k] || !['forced', 'book', 'brilliant', 'great', 'miss'].includes(k)).map((k) => '<tr><td>' + badge(k) + ' ' + KINDS[k].label + '</td><td class="num">' + cell('w', k) + '</td><td class="num">' + cell('b', k) + '</td></tr>').join('') + '</table>' +
      '<p class="note">Tap a number to step through those moves. ' + (r.depth ? 'Stockfish' + (r.eng === 'full' ? ', full engine' : '') + (r.depth === SMART ? ', smart review.' : ', depth ' + r.depth + '.') : '') + '</p>';
  }

  function drawMoves() {
    const r = R;
    let h = '';
    for (let i = 0; i < r.played.length; i += 2) {
      const cellOf = (k) => (k < r.played.length ? '<td><button type="button" class="rv-mv' + (k + 1 === r.ply ? ' on' : '') + '" data-ply="' + (k + 1) + '">' + esc(r.played[k].san) +
        (r.cls[k] && !['best', 'excellent', 'good', 'book', 'forced'].includes(r.cls[k].kind) ? badge(r.cls[k].kind) : '') + '</button></td>' : '<td></td>');
      h += '<tr><td class="note">' + (i / 2 + 1) + '.</td>' + cellOf(i) + cellOf(i + 1) + '</tr>';
    }
    $('rvMoves').innerHTML = '<table>' + h + '</table>';
    const on = $('rvMoves').querySelector('.on');
    if (on) { const box = $('rvMoves'), top = on.offsetTop - box.offsetTop; if (top < box.scrollTop + 30 || top > box.scrollTop + box.clientHeight - 50) box.scrollTop = top - box.clientHeight / 2; }
  }

  // White's winning chances after each move: one line, a marker on each key moment, a cursor on the current move
  let graphWide = 0;
  function drawGraph() {
    if (!$('rvGraph').clientWidth) { $('rvGraph').innerHTML = ''; graphWide = 0; return; }   // out of sight, so its width isn't known: it is drawn when it comes into view
    const r = R, el = $('rvGraph'), W = Math.max(200, graphWide = el.clientWidth), H = 120, n = r.fens.length - 1;
    const x = (p) => 6 + (W - 12) * p / Math.max(1, n), y = (w) => 6 + (H - 12) * (1 - w / 100);
    let pts = '', last = 0;
    for (let p = 0; p <= n && r.ev[p]; p++) { pts += (p ? ' L' : 'M') + x(p).toFixed(1) + ',' + y(winOf(r.ev[p], 'w')).toFixed(1); last = p; }
    let marks = '';
    r.cls.forEach((c, i) => { if (c && KEY[c.kind] != null && c.kind !== 'inaccuracy') marks += '<circle class="k-' + c.kind + '" cx="' + x(i + 1).toFixed(1) + '" cy="' + y(winOf(r.ev[i + 1], 'w')).toFixed(1) + '" r="4.5"/>'; });
    el.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="White\'s winning chances after each move">' +
      '<rect class="bk" x="6" y="6" width="' + (W - 12) + '" height="' + (H - 12) + '" rx="4"/>' +
      (pts ? '<path class="wh" d="' + pts + ' L' + x(last).toFixed(1) + ',' + (H - 6) + ' L6,' + (H - 6) + ' Z"/><path class="ln" d="' + pts + '"/>' : '') +
      '<line class="mid" x1="6" x2="' + (W - 6) + '" y1="' + y(50) + '" y2="' + y(50) + '"/>' + marks +
      '<line class="cur" x1="' + x(r.ply) + '" x2="' + x(r.ply) + '" y1="4" y2="' + (H - 4) + '"/><line class="hov" id="rvHov" y1="4" y2="' + (H - 4) + '" hidden/></svg><div class="rv-tip" id="rvTip" hidden></div>';
    el._x = (px) => Math.max(0, Math.min(n, Math.round((px - 6) / Math.max(1, W - 12) * n)));
    el._at = x;
  }
  function hover(e) {
    const el = $('rvGraph'), r = R;
    if (!r || !el._x) return;
    const box = el.getBoundingClientRect(), p = el._x(e.clientX - box.left), hov = $('rvHov'), tip = $('rvTip');
    if (!hov || !r.ev[p]) return;
    hov.removeAttribute('hidden'); hov.setAttribute('x1', el._at(p)); hov.setAttribute('x2', el._at(p));
    const c = p ? r.cls[p - 1] : null;
    tip.hidden = false;
    tip.innerHTML = (p ? '<b>' + esc(moveNo(p - 1) + ' ' + r.played[p - 1].san) + '</b>' : '<b>Start</b>') + ' ' + fmt(r.ev[p]) + (c ? '<br>' + badge(c.kind) + ' ' + KINDS[c.kind].label : '');
    tip.style.left = Math.max(0, Math.min(box.width - 130, el._at(p) - 60)) + 'px';
    return p;
  }

  /* ----- trying out other moves ----- */
  // Judged as a smart review does it: a quick look at the new position, then a closer one at both sides of the move
  let tryRun = 0, tryBusy = false, tryQuick = Promise.resolve(), tryNote = '';
  const movable = playable($('rvBoard'), () => (R && R.done && !batch && !endEval(view().fens[view().ply]) ? view().fens[view().ply] : null), (m) => tryMove(m));
  function leaveTry() {
    tryRun++;
    if (tryBusy && engine) engine.stop();
    tryBusy = false; T = null; tryNote = '';
  }
  function tryMove(m) {
    const p = view().ply, now = R.played[p];
    if ((!T || p === T.base) && now && now.from === m.from && now.to === m.to && (now.promotion || '') === (m.promotion || '')) { go(p + 1); return; }   // the move from the game: that one has been checked
    leaveDeep();
    const from = view(), cut = (a, n) => a.slice(0, n), c = new Chess(from.fens[p]), mv = c.move(m.san), base = T ? T.base : p;
    leaveTry();
    T = { meta: R.meta, flip: R.flip, arrow: R.arrow, opening: R.opening, base, more: {}, bookTo: Math.min(from.bookTo, p), clocks: cut(R.clocks, base), ply: p + 1,
      fens: [...cut(from.fens, p + 1), c.fen()], played: [...cut(from.played, p), mv], ev: [...cut(from.ev, p + 1), null], info: [...cut(from.info, p + 1), null], cls: [...cut(from.cls, p), null] };
    if (BOOK && T.bookTo === p && BOOK[c.fen().split(' ').slice(0, 4).join(' ')]) T.bookTo = p + 1;
    draw();
    judgeTry(T, p);
  }
  async function judgeTry(t, i) {
    const mine = ++tryRun, over = () => mine !== tryRun || t !== T;
    const look = async (k, how, most) => {
      const end = endEval(t.fens[k]);
      if (end) { t.ev[k] = end; t.info[k] = { lines: [], depth: 99 }; return; }
      const eng = await getEngine();
      if (over()) return;
      tryBusy = true;
      const res = await Promise.race([eng.analyse(t.fens[k], { ...how, multipv: 2, most }), eng.died]);
      if (over()) return;
      tryBusy = false;
      const top = res.lines[0] || { cp: 0, pv: [] };
      t.ev[k] = top.mate != null ? { mate: top.mate } : { cp: top.cp };
      t.info[k] = { depth: how.depth, lines: res.lines.map((l) => ({ ...(l.mate != null ? { mate: l.mate } : { cp: l.cp }), pv: l.pv.slice(0, 12) })) };
    };
    const tell = (note) => { if (over()) return; label(i, t); tryNote = note; draw(); };
    try {
      tryQuick = (async () => { if (!t.info[i] || t.info[i].depth < QUICK_LOOK.depth) await look(i, QUICK_LOOK, 8); if (!over()) await look(i + 1, QUICK_LOOK, 8); })();
      await tryQuick;
      tell('Looking closer…');
      for (const k of [i, i + 1]) if (!over() && t.info[k].depth < CLOSE_LOOK.depth) await look(k, CLOSE_LOOK, 20);
      tell('');
    } catch (e) {
      if (engine) { engine.w.terminate(); engine = null; }
      tryBusy = false;
      if (!over()) { tryNote = 'The engine stopped. Take the move back and try again.'; draw(); }
    }
  }
  function drawTry() {
    const el = $('rvTry'), t = T;
    el.hidden = !R.done || !!batch;
    if (el.hidden) return;
    if (!t) { el.innerHTML = '<p class="note" style="margin:0">' + (R.alone ? 'Move a piece, for either side, and the engine tells you what it thinks.' : 'Want to try something else? Move a piece, and the engine tells you what it thinks.') + '</p>'; return; }
    const i = t.ply - 1, c = i >= t.base ? t.cls[i] : null, name = i >= t.base ? moveNo(i) + ' ' + t.played[i].san : '', c2 = new Chess(t.fens[t.ply]), next = t.info[t.ply] && t.info[t.ply].lines[0];
    const over = c2.isCheckmate() ? ' Checkmate!' : c2.isGameOver() ? ' The game would be a draw.' : '';
    const mine = secret() && !c2.isGameOver() && (t.ply - t.base) % 2 === 0;   // without arrows, whoever looks for the moves finds each of their own
    const bare = (k, l) => sanLine(t.fens[k], l.pv, 1).replace(/^\d+(\.|…) /, ''), was = c && c.loss > 5 && !secret() && t.info[i].lines[0], more = c ? (was ? ' ' + esc(bare(i, was)) + ' was better.' : '') + (next && next.pv.length && !mine ? ' Likely reply: ' + esc(bare(t.ply, next)) + '.' : '') : '';
    const line = t.played.slice(t.base).map((m, k) => { const n = t.base + k; return '<button type="button" class="rv-mv' + (n + 1 === t.ply ? ' on' : '') + '" data-try="' + (n + 1) + '">' + (k && (n + (R.odd ? 1 : 0)) % 2 ? '' : moveNo(n) + ' ') + esc(m.san) + (t.cls[n] ? badge(t.cls[n].kind) : '') + '</button>'; }).join('');
    el.innerHTML = '<div class="rv-say" aria-live="polite">' + (name ? (c ? badge(c.kind, true) : '') + '<span><b>' + esc(name) + '</b>' + (c ? ' is ' + KINDS[c.kind].text + '.' + over + more : tryNote ? '' : ': the engine is thinking…') + (tryNote ? ' <span class="note">' + tryNote + '</span>' : '') + '</span>' : '<span>Back where you started trying.</span>') + '</div>' +
      '<div class="rv-line2">' + line + '</div><div class="row"><button type="button" class="btn ghost" data-act2="undo">Take back</button><button type="button" class="btn ghost" data-act2="reply"' + (next && next.pv.length && !mine ? '' : ' disabled') + '>' + (mine ? 'Your move' : 'Play best ' + (i >= t.base ? 'reply' : 'move')) + '</button><button type="button" class="btn" data-act2="leave">Back to the ' + (R.alone ? 'position' : 'game') + '</button></div>';
  }
  $('rvTry').onclick = (e) => {
    const b = e.target.closest('[data-act2]'), at = e.target.closest('[data-try]');
    if (!T) return;
    if (at) { step(+at.getAttribute('data-try')); return; }
    const what = b && b.getAttribute('data-act2'), t = T;
    if (what === 'leave') go(t.base);
    else if (what === 'reply') { const u = t.info[t.ply].lines[0].pv[0], m = new Chess(t.fens[t.ply]).moves({ verbose: true }).find((x) => x.from + x.to + (x.promotion || '') === u); if (m) tryMove(m); }
    else if (what === 'undo') {
      if (t.ply - 1 <= t.base) { go(t.base); return; }
      const n = t.ply - 1;
      leaveTry(); T = t; t.ply = n;
      for (const k of ['played', 'cls']) t[k].length = n;
      for (const k of ['fens', 'ev', 'info']) t[k].length = n + 1;
      leaveDeep(); draw();
      if (!t.cls[n - 1]) judgeTry(t, n - 1);
    }
  };
  function step(p) {   // through the moves being tried, and out of them at the start
    if (!T || p < T.base || (R.alone && p === T.base)) { go(p); return; }   // a position on its own is its own start: back to it, as Take back does
    leaveDeep();
    T.ply = Math.min(T.fens.length - 1, p);
    draw();
  }
  function go(p) {
    if (!R || (R.alone && !T)) return;   // a position on its own has nowhere to go
    leaveTry();
    leaveDeep();
    R.ply = Math.max(0, Math.min(R.fens.length - 1, p));
    draw();
    bestNow();   // back at a position on its own: on with it
  }

  /* ----- a deeper look at the position on the board ----- */
  const deepName = () => (R && R.alone && !T && R.shown == null ? 'Show the best moves' : 'Look deeper at this position');
  function stopDeep() {
    if (deep) { deep = null; if (engine) engine.stop(); if (peeking && scout) scout.stop(); }
    if ($('rvDeepGo')) { $('rvDeepGo').textContent = deepName(); }
  }
  function leaveDeep() { stopDeep(); movable.close(); $('rvDeep').innerHTML = ''; }   // another position comes on the board: what was said is not about that one
  // For a position on its own (openPosition): the small engine has its first arrows in a moment, while a big one may take seconds
  // just to start; then this device's own engine looks deeper, for a minute at most unless it is asked to go on
  function bestNow() { if (R && R.alone && !T && R.arrow && !deep && !$('rvOut').hidden && root.classList.contains('on') && !endEval(R.fens[0])) lookDeeper(true); }
  let peeking = false;
  async function firstLook(r, show, over) {
    try {
      if (!scout) scout = new Engine();
      await Promise.race([scout.chain, scout.died]);
      if (over()) return;   // it was for a position that has gone already
      peeking = true;
      await Promise.race([scout.analyse(r.fens[0], { depth: 12, multipv: 3, most: 3, onInfo: (lines, d) => { if (d >= 5) show(lines, d); } }), scout.died]);
    } catch (e) { if (scout) scout.w.terminate(); scout = null; }   // the other engine will do
    peeking = false;
  }
  async function lookDeeper(byItself) {
    if (deep) { stopDeep(); return; }
    const r = view(), fen = r.fens[r.ply], mine = deep = {};
    if (endEval(fen)) { $('rvDeep').innerHTML = '<p class="note">The game is over in this position.</p>'; deep = null; return; }
    $('rvDeepGo').textContent = 'Stop';
    const alone = r.alone && r === R, list = (lines, d) => { $('rvDeep').innerHTML = '<p class="note" style="margin:0 0 6px">Depth ' + d + ', the three best moves</p>' + lines.map((l) => '<p class="rv-line"><b class="rv-ev">' + fmt(l) + '</b> ' + esc(sanLine(fen, l.pv, 10)) + '</p>').join(''); };
    const showLines = (lines, d) => {
      if (deep !== mine || (alone && r.info[0] && d < r.info[0].depth)) return;   // what is shown already came from a deeper look
      if (alone) {
        const first = r.shown == null;
        r.shown = 0; r.info[0] = { depth: d, lines: lines.map((l) => ({ ...(l.mate != null ? { mate: l.mate } : { cp: l.cp }), pv: l.pv.slice(0, 12) })) }; r.ev[0] = lines[0].mate != null ? { mate: lines[0].mate } : { cp: lines[0].cp };
        draw(!first);
      }
      list(lines, d);
    };
    if (alone && r.info[0]) { r.shown = 0; list(r.info[0].lines, r.info[0].depth); draw(); }   // looked at before: go on from there
    if (alone && wanted() === 'full' && !(engine && engine.kind === 'full')) firstLook(r, showLines, () => deep !== mine);
    if (T) { try { await tryQuick; } catch (e) { /* said already */ } if (deep !== mine) return; if (tryBusy) { tryRun++; engine.stop(); tryBusy = false; tryNote = ''; drawTry(); } }   // this takes the place of the closer look
    const eng = await getEngine(), lost = () => { if (engine === eng) { eng.w.terminate(); engine = null; } if (deep === mine) { stopDeep(); $('rvDeep').innerHTML = '<p class="note">The engine stopped. Try again.</p>'; } };
    try { await Promise.race([eng.chain, eng.died]); } catch (e) { lost(); return; }   // a stop is only heard once a search has begun, so wait until it can begin at once
    if (deep !== mine) return;
    try { await Promise.race([eng.analyse(fen, { depth: 30, multipv: 3, most: byItself ? 60 : 0, onInfo: (lines, d) => { if (d >= (alone ? 5 : 8)) showLines(lines, d); } }), eng.died]); } catch (e) { lost(); return; }
    if (deep === mine) { deep = null; $('rvDeepGo').textContent = deepName(); }
  }

  /* ----- how long each choice takes here, for a game of the usual length ----- */
  const NAMES = [[SMART, 'Smart (recommended)'], [12, 'Quick'], [16, 'Deep'], [20, 'Deepest'], [24, 'Maximum']];
  function offers() {
    const kind = wanted(), d = $('rvDepth'), m = $('rvMany'), at = d.value, now = m.value, say = (s, n) => (s ? ' · about ' + howLong(s * n) : '');
    d.innerHTML = NAMES.map(([v, name]) => '<option value="' + v + '">' + name + say(pace.game(kind, v), 1) + '</option>').join('');
    d.value = at;
    m.innerHTML = [5, 10, 20, 50].map((n) => '<option value="' + n + '">My last ' + n + say(pace.game(kind, +d.value), n) + '</option>').join('');
    m.value = now;
    $('rvTimes').textContent = 'Times are for your average game (' + pace.moves() + ' moves) on this device, and get more accurate as you review.';
  }
  $('rvDepth').onchange = offers;
  document.addEventListener('change', (e) => { if (e.target.classList.contains('power')) offers(); });

  /* ----- which engine ----- */
  let loading = null;
  async function engineBox(message) {
    const kind = wanted(), stored = await haveFull();
    if (api.laptop) { $('rvEngine').closest('label').hidden = true; $('rvEngineBox').hidden = true; return; }   // a laptop always uses the full engine (lab.js fetches it)
    $('rvEngine').value = kind;
    if (kind === 'full' && !stored) $('rvAdv').open = true;
    $('rvEngineBox').hidden = kind === 'lite' && !stored && !message;
    $('rvEngineGet').hidden = kind !== 'full' || stored;
    $('rvEngineGet').textContent = loading ? 'Cancel' : 'Download 99 MB';
    $('rvEngineDrop').hidden = !stored || !!loading;
    if (!loading || message) $('rvEngineText').textContent = message || (stored ? 'The full engine is stored on this device (99 MB).' : 'The full engine is a one-time 99 MB download, kept on this device. Best on Wi-Fi.');
  }
  $('rvEngine').onchange = () => { store.set('engine', $('rvEngine').value); engineBox(); offers(); };
  $('rvEngineGet').onclick = async () => {
    if (loading) { loading.abort(); return; }
    const mine = loading = new AbortController();
    let said = '';
    engineBox('Downloading… 0%');
    try {
      await downloadFull((x) => { $('rvEngineText').textContent = x < 1 ? 'Downloading… ' + Math.floor(x * 100) + '%' : 'Checking the file…'; }, mine.signal);
    } catch (e) { said = mine.signal.aborted ? 'Download cancelled.' : e instanceof TypeError ? 'The download was interrupted. Check the connection and try again.' : e.message; }
    loading = null;
    engineBox(said);
  };
  $('rvEngineDrop').onclick = async () => {
    await removeFull();
    store.set('engine', 'lite');
    offers();
    engineBox('Removed. The standard engine will be used.');
  };
  engineBox();
  $('rvStop').onclick = stopReview;

  /* ----- wiring ----- */
  $('rvGo').onclick = fromPgn;
  $('rvManyGo').onclick = reviewMany;
  $('rvPick').onchange = () => { const g = api.games()[+$('rvPick').value]; if (g) { $('rvPick').value = ''; fromGame(g); } };
  $('rvAgain').onclick = () => { $('rvSetup').classList.remove('folded'); $('rvPgn').focus(); };
  $('rvRecent').onclick = (e) => { const b = e.target.closest('[data-open]'); if (b) open(b.getAttribute('data-open')); };
  $('rvCtl').onclick = (e) => {
    const b = e.target.closest('[data-act]');
    if (!b || !R) return;
    const a = b.getAttribute('data-act');
    if (a === 'first') go(0); else if (a === 'prev') step(view().ply - 1); else if (a === 'next') step(view().ply + 1); else if (a === 'last') step(view().fens.length - 1);
    else if (a === 'flip') { R.flip = !R.flip; if (T) T.flip = R.flip; draw(); }
    else if (a === 'arrow') { R.arrow = !R.arrow; if (T) T.arrow = R.arrow; if (R.alone) { if (!T) { stopDeep(); if (!R.arrow) $('rvDeep').innerHTML = ''; } if (!R.arrow) R.shown = null; } else arrows = R.arrow; draw(); bestNow(); }
    else if (a === 'key') { for (let k = R.ply; k < R.played.length; k++) if (R.cls[k] && KEY[R.cls[k].kind]) { go(k + 1); return; } for (let k = 0; k < R.ply - 1; k++) if (R.cls[k] && KEY[R.cls[k].kind]) { go(k + 1); return; } }
  };
  $('rvMoves').onclick = (e) => { const b = e.target.closest('[data-ply]'); if (b) go(+b.getAttribute('data-ply')); };
  $('rvSummary').onclick = (e) => {
    const b = e.target.closest('[data-next]');
    if (!b || !R) return;
    const side = b.getAttribute('data-next')[0], kind = b.getAttribute('data-next').slice(1), n = R.played.length;
    for (let s = 0; s < n; s++) { const k = (R.ply + s) % n; if (R.played[k].color === side && R.cls[k] && R.cls[k].kind === kind) { go(k + 1); return; } }
  };
  $('rvGraph').addEventListener('mousemove', hover);
  $('rvGraph').addEventListener('mouseleave', () => { if ($('rvHov')) $('rvHov').setAttribute('hidden', ''); if ($('rvTip')) $('rvTip').hidden = true; });
  $('rvGraph').addEventListener('click', (e) => { const p = hover(e); if (p != null) go(p); });
  $('rvDeepGo').onclick = () => { if (R && R.alone && !T && !deep) { R.arrow = true; draw(); } lookDeeper(); };   // asked for, so the arrows come back too
  document.addEventListener('keydown', (e) => {
    if (!R || $('rvOut').hidden || !root.classList.contains('on') || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    const to = { ArrowLeft: view().ply - 1, ArrowRight: view().ply + 1, Home: 0, End: view().fens.length - 1 }[e.key];
    if (to != null) { e.preventDefault(); step(to); }
  });
  let resizeTimer = null;
  const fits = () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { if (R && !R.alone && $('rvGraph').clientWidth && $('rvGraph').clientWidth !== graphWide) drawGraph(); }, 60); };   // another width, or in view again: after settings, another tab, a turned phone
  if (window.ResizeObserver) new ResizeObserver(fits).observe($('rvGraph')); else window.addEventListener('resize', fits);

  // the picker of loaded games, refreshed whenever the games change or the tab opens
  async function fillPick(known) {
    const list = api.games().slice(0, 60), all = known && known.items ? known : (await idb.get('reviews')) || { items: {} };
    const seen = new Set(Object.values(all.items).map((x) => x.meta.gid).filter(Boolean));
    $('rvPickWrap').hidden = $('rvManyWrap').hidden = !list.length;
    $('rvPick').innerHTML = '<option value="">Choose one of your recent games…</option>' + list.map((g, i) => '<option value="' + i + '">' + (seen.has(g.id) ? '✓ ' : '') + new Date(g.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ' · ' + g.result + ' as ' + g.color + ' v ' + esc(api.short(g)) + ' · ' + esc(g.opening) + '</option>').join('');
  }
  recent().then(() => setTimeout(writeTales, 1500));
  const kit = { prepare, argsOf, label, item, keep, idOf, finder, endEval, pace, turningPoints };   // for the laptop analysis (lab.js)
  return { kit, fillPick, shown: () => { fillPick(); offers(); if (R && !R.alone) drawGraph(); else pace.time().then(offers); bestNow(); }, state: () => R, tried: () => T && { ...T, busy: tryBusy, note: tryNote }, openGame, openPosition, pause: stopDeep, resume: () => { if (R && !R.alone) drawGraph(); bestNow(); }, finder, reviewGames, stop: stopReview, quickOnes, upgrade, upgradeTime: (n) => { const t = pace.game(wanted(), SMART); return t ? howLong(t * n) : ''; }, refresh: () => recent().then(writeTales), busy: () => !!batch || !$('rvStop').hidden, parsePgn };
}
