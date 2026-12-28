// A puzzle from paper: a photo of a printed diagram becomes a position that Review can analyse. see.js does the looking;
// this is the screen around it. The photo never leaves the device, and isn't kept.
import { Chess } from './vendor/chess.js';
import { unpack, find, edged, closer, fit, read, fromBlack, marker, lay, even, stretched, outside } from './see.js';

const START = { K: 60, R: [56, 63], k: 4, r: [0, 7] };   // where kings and rooks begin, as seen from White's side
const NAMES = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };
export const nameOf = (i, black) => 'abcdefgh'[black ? 7 - (i & 7) : i & 7] + (black ? (i >> 3) + 1 : 8 - (i >> 3));
// The two tabs that say who moves first, here and beside the board in Review
export const turnTabs = (name) => '<div class="seg sc-turn" role="group" aria-label="Who moves first?"><button type="button" ' + name + '="w"><i></i>White moves first</button><button type="button" ' + name + '="b"><i class="b"></i>Black moves first</button></div>';
const picture = (p) => 'pieces/' + (p === p.toUpperCase() ? 'w' : 'b') + p.toUpperCase() + '.svg';

// cells: the 64 squares as in the picture, from its top left ('' or a letter as in a FEN); black: it is drawn from Black's side
export function fenOf(cells, black, turn) {
  const c = black ? cells.slice().reverse() : cells, rows = [];
  for (let r = 0; r < 8; r++) rows.push(c.slice(r * 8, r * 8 + 8).map((p) => p || '1').join('').replace(/1+/g, (m) => m.length));
  const may = (c[START.K] === 'K' ? (c[63] === 'R' ? 'K' : '') + (c[56] === 'R' ? 'Q' : '') : '') + (c[START.k] === 'k' ? (c[7] === 'r' ? 'k' : '') + (c[0] === 'r' ? 'q' : '') : '');   // as in any puzzle: castling is allowed when king and rook are still at home
  return rows.join('/') + ' ' + turn + ' ' + (may || '-') + ' - 0 1';
}
// What is wrong with a position, in words; '' when it can be analysed
export function wrong(cells, black, turn) {
  const n = (p) => cells.filter((c) => c === p).length;
  for (const [k, who] of [['K', 'White'], ['k', 'Black']]) if (n(k) !== 1) return who + (n(k) ? ' has ' + n(k) + ' kings. There can be only one.' : ' has no king yet. Tap its square and put it there.');
  const c = black ? cells.slice().reverse() : cells, edge = c.findIndex((p, i) => (p === 'P' || p === 'p') && (i < 8 || i > 55));
  if (edge >= 0) return 'There is a pawn on ' + nameOf(edge, false) + ', where a pawn can\'t be.';
  for (const [side, who] of [['PQRBN', 'White'], ['pqrbn', 'Black']]) {
    const [p, q, r, b, k] = [...side].map(n);
    if (p > 8 || p + Math.max(0, q - 1) + Math.max(0, r - 2) + Math.max(0, b - 2) + Math.max(0, k - 2) > 8) return who + ' has more pieces than there can be in a game.';
  }
  const g = new Chess(fenOf(cells, black, turn), { skipValidation: true }), other = turn === 'w' ? 'b' : 'w', at = nameOf(c.indexOf(other === 'w' ? 'K' : 'k'), false);
  if (g.isAttacked(at, turn) && g.isAttacked(nameOf(c.indexOf(turn === 'w' ? 'K' : 'k'), false), other)) return 'Both kings are in check, which can\'t happen: a piece must be on the wrong square.';   // whoever moves first
  if (g.isAttacked(at, turn)) return (other === 'w' ? 'White' : 'Black') + '\'s king is in check, so it must be ' + (other === 'w' ? 'White' : 'Black') + '\'s move.';
  if (!g.moves().length) return g.isCheck() ? 'This is already checkmate.' : 'This is already a draw: ' + (turn === 'w' ? 'White' : 'Black') + ' has no moves.';
  if (g.isInsufficientMaterial()) return 'This is already a draw: there aren\'t enough pieces for checkmate.';
  return '';
}
// Whose move is it? White's, unless a mark beside the diagram says otherwise. Never the side that could take the king
export function whoMoves(cells, black, mark) {
  const first = mark || 'w', second = first === 'w' ? 'b' : 'w', bad = (t) => /in check, so/.test(wrong(cells, black, t));
  return bad(first) && !bad(second) ? second : first;
}

/* ----- the screen ----- */
export function initScan({ $, open, cover }) {   // cover(true): what else is on the page makes room; cover(false): it comes back
  const box = $('scBox');
  let nets = null, pic = null, colour = null, boards = [], quad = null, cells = [], unsure = [], black = false, turn = 'w', sel = -1, job = 0, photo = false, picking = 0, mark = null, chosen = false, missing = false;
  let opened = null;   // what was opened in Review, as it was then: another picture, or changes nobody asked to analyse, leave it alone
  const copy = (s) => ({ ...s, cells: s.cells.slice(), unsure: s.unsure.slice(), quad: s.quad.slice() });
  // The reader is fetched when the app opens, not when a picture comes: just back from the camera a phone may have no network for
  // a moment. If it isn't here by then, it is asked for again, a little longer apart each time.
  let coming = null;
  const rest = (ms) => new Promise((ok) => setTimeout(ok, ms));
  async function fetchNets() {
    let why = null;
    for (const wait of [0, 400, 800, 1500, 2500, 4000, 6000]) {
      await rest(wait);
      const stop = new AbortController(), parts = [], wake = () => { clearTimeout(late); late = setTimeout(() => stop.abort(), 20000); };
      let late = null;
      try {
        wake();
        const res = await fetch('see.bin', { signal: stop.signal });
        if (!res.ok) throw new Error('answer ' + res.status);
        for (const r = res.body.getReader();;) { const { done, value } = await r.read(); if (done) break; wake(); parts.push(value); }   // slow is fine, as long as something comes
        return (nets = unpack(await new Response(new Blob(parts)).arrayBuffer()));
      } catch (e) { why = e; } finally { clearTimeout(late); }
    }
    throw Object.assign(new Error((why && why.message) || 'no answer'), { reader: true });
  }
  const load = () => (nets ? Promise.resolve(nets) : coming || (coming = fetchNets().finally(() => { coming = null; })));
  const ready = () => { load().catch(() => {}); };   // nobody is waiting for it yet: a failure is told when somebody is
  const breathe = () => new Promise((ok) => setTimeout(ok, 30));   // so that the screen shows what is going on
  const shut = () => { job++; if (!box.hidden) cover(false); box.hidden = true; box.innerHTML = ''; pic = colour = null; };
  const again = '<label class="btn ghost sc-pick">Another picture<input type="file" accept="image/*" data-scan></label><button type="button" class="btn ghost" data-sc="close">Close</button>';
  function busy(text) { box.hidden = false; box.innerHTML = '<h3>Puzzle from paper</h3><p class="sc-busy" aria-live="polite">' + text + '</p>'; }
  function sorry(text, e) {   // e: what went wrong, in the browser's own words, so that a picture of the screen tells it
    box.hidden = false; box.innerHTML = '<h3>Puzzle from paper</h3><p style="margin:0 0 12px">' + text + '</p><div class="row">' + (pic ? '<button type="button" class="btn" data-sc="retry">Try again</button>' : '') + again + '</div>';
    if (e) { const p = document.createElement('p'); p.className = 'note'; p.textContent = 'Details: ' + e.message; box.append(p); }
  }
  const failed = (e) => { console.error(e); sorry(e.reader ? 'The reader (0.9 MB, needed once) couldn\'t be fetched. Check the connection, then tap Try again: your picture is still here.' : 'Something went wrong while reading the picture. Try again, or try another one.', e); };

  async function take(file) {
    if (!file) return;
    const mine = ++job;
    if (box.hidden) cover(true);
    pic = colour = null;
    busy('Opening the picture…');
    box.scrollIntoView({ block: 'nearest' });
    const url = URL.createObjectURL(file), img = new Image();
    try { img.src = url; await img.decode(); } catch (e) { if (mine === job) sorry('This file couldn\'t be opened as a picture. A photo or a screenshot (JPEG or PNG) works.'); return; } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
    if (mine !== job) return;
    const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight)), w = Math.max(2, Math.round(img.naturalWidth * k)), h = Math.max(2, Math.round(img.naturalHeight * k));
    const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true });
    c.width = w; c.height = h;
    x.fillStyle = '#fff'; x.fillRect(0, 0, w, h);   // a screenshot may be see-through
    x.imageSmoothingQuality = 'high';
    x.drawImage(img, 0, 0, w, h);
    const d = x.getImageData(0, 0, w, h).data, g = new Float32Array(w * h);
    for (let i = 0; i < g.length; i++) g[i] = d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114;
    colour = c; pic = { g, w, h }; boards = []; quad = null;
    await search(mine);
  }
  async function search(mine) {
    boards = []; quad = null;
    busy(nets ? 'Looking for the board…' : 'Fetching the reader…');
    try {
      const net = await load();
      if (mine !== job) return;
      busy('Looking for the board…');
      await breathe();
      if (mine !== job) return;
      for (const p of [pic, edged(pic)]) {   // the second time for a screenshot that the board fills from side to side
        const list = find(net, p);
        if (!boards.length) boards = list;
        await breathe();
        if (mine !== job) return;
        for (const b of list.slice(0, 3)) {   // the likeliest first; one that can't be read was perhaps no board
          busy('Reading the pieces…');
          await breathe();
          if (mine !== job) return;
          const near = closer(net, p, b.q), first = near && read(net, pic, near.q), got = first && first.trust >= 0.6 ? complete(net, first) : null;
          if (!got || got.cut || got.squares.filter((s) => s.piece).length < 2) continue;
          accept(got);
          return;
        }
      }
      quad = boards.length ? boards[0].q : null;
      frame('No whole board could be read. Put the four corners on the corners of the board, or take the picture again: from straight above, sharp and with enough light.');
    } catch (e) { if (mine === job) failed(e); }
  }
  // A photo that ends one row or column too early: the frame is made whole again, and what lies outside is left for the person
  // to fill in. cut: a part is missing, and it can't be worked out which
  function complete(net, got) {
    if (even(pic, got.q) >= 0.8) return got;
    const s = stretched(pic, got.q);
    if (!s) return got;
    if (s.e < 0.8) return { ...got, cut: true };
    const all = read(net, pic, s.q), out = outside(pic, all.q);
    return { ...all, missing: out.some(Boolean), squares: all.squares.map((x, i) => (out[i] ? { piece: '', sure: 0 } : x)) };
  }
  async function look(mine) {   // reads what is inside the frame, once it has been put in its place by hand
    busy('Reading the pieces…');
    await breathe();
    if (mine !== job) return;
    const net = await load();
    let got = read(net, pic, quad);
    if (got.trust < 0.97) { const other = read(net, pic, fit(net, pic, quad)); if (other.trust > got.trust) got = other; }   // fingers are not exact
    accept(complete(net, got));
  }
  function accept(got) {
    quad = got.q; missing = !!got.missing;
    cells = got.squares.map((s) => s.piece); unsure = got.squares.map((s) => s.sure < 0.8);
    black = fromBlack(got.squares);
    mark = marker(pic, quad); chosen = false;
    turn = whoMoves(cells, black, mark);
    sel = -1; photo = false;
    result();
  }

  /* the photo, with a frame that can be moved */
  function frame(text) {
    if (!quad) { const s = Math.min(pic.w, pic.h) * 0.8, x = (pic.w - s) / 2, y = (pic.h - s) / 2; quad = [[x, y], [x + s, y], [x + s, y + s], [x, y + s]]; }
    quad = quad.map(keepIn);   // a corner may lie outside the photo
    box.hidden = false;
    box.innerHTML = '<h3>Where is the board?</h3><p class="sub" style="margin:0 0 10px">' + text + '</p><div class="sc-photo" style="aspect-ratio:' + pic.w + '/' + pic.h + ';max-width:min(100%,calc(62vh*' + (pic.w / pic.h).toFixed(4) + '))"><svg viewBox="0 0 ' + pic.w + ' ' + pic.h + '" aria-hidden="true"><path class="sc-out"/><path class="sc-in"/></svg>' +
      quad.map((_, i) => '<button type="button" class="sc-dot" data-dot="' + i + '" aria-label="' + ['Top left', 'Top right', 'Bottom right', 'Bottom left'][i] + ' corner. Move it with the arrow keys."></button>').join('') + '<canvas class="sc-lens" width="240" height="240" hidden></canvas></div>' +
      '<div class="row" style="margin-top:12px"><button type="button" class="btn" data-sc="read">Read this board</button>' + again + '</div>';
    const p = box.querySelector('.sc-photo');
    p.prepend(colour); colour.className = 'sc-pic';
    place();
  }
  function place() {
    const s = (n) => n.map((q) => q.map((v) => v.toFixed(1)).join(',')).join(' L'), to = lay(quad), lines = [];
    for (let i = 0; i <= 8; i++) { lines.push([to(i / 8, 0), to(i / 8, 1)], [to(0, i / 8), to(1, i / 8)]); }
    box.querySelector('.sc-out').setAttribute('d', 'M0,0 H' + pic.w + ' V' + pic.h + ' H0 Z M' + s(quad) + ' Z');
    box.querySelector('.sc-in').setAttribute('d', lines.map((l) => 'M' + s(l)).join(' '));
    box.querySelectorAll('.sc-dot').forEach((b, i) => { b.style.left = quad[i][0] / pic.w * 100 + '%'; b.style.top = quad[i][1] / pic.h * 100 + '%'; });
  }
  let held = null;
  const spot = (e) => { const r = box.querySelector('.sc-photo').getBoundingClientRect(); return [(e.clientX - r.left) / r.width * pic.w, (e.clientY - r.top) / r.height * pic.h]; };
  function lens(i) {   // what is under the finger, larger
    const c = box.querySelector('.sc-lens'), x = c.getContext('2d'), [px, py] = quad[i], s = Math.max(pic.w, pic.h) / 14;
    c.hidden = false;
    c.classList.toggle('right', px < pic.w / 2);
    x.fillStyle = '#777'; x.fillRect(0, 0, 240, 240);
    x.drawImage(colour, px - s, py - s, s * 2, s * 2, 0, 0, 240, 240);
    x.strokeStyle = '#1E5BC6'; x.lineWidth = 3; x.beginPath(); x.moveTo(120, 70); x.lineTo(120, 170); x.moveTo(70, 120); x.lineTo(170, 120); x.stroke();
  }
  const keepIn = (p) => [Math.max(0, Math.min(pic.w, p[0])), Math.max(0, Math.min(pic.h, p[1]))];
  box.addEventListener('pointerdown', (e) => {
    const d = e.target.closest('[data-dot]');
    if (!d || !pic) return;
    const i = +d.getAttribute('data-dot'), p = spot(e);
    held = { i, id: e.pointerId, dx: quad[i][0] - p[0], dy: quad[i][1] - p[1] };
    try { d.setPointerCapture(e.pointerId); } catch (x) { /* it will do without */ }
    lens(i);
    e.preventDefault(); d.focus({ preventScroll: true });
  });
  box.addEventListener('pointermove', (e) => { if (!held || e.pointerId !== held.id) return; const p = spot(e); quad[held.i] = keepIn([p[0] + held.dx, p[1] + held.dy]); place(); lens(held.i); });
  for (const n of ['pointerup', 'pointercancel']) box.addEventListener(n, (e) => { if (!held || e.pointerId !== held.id) return; held = null; const c = box.querySelector('.sc-lens'); if (c) c.hidden = true; });
  box.addEventListener('keydown', (e) => {
    const d = e.target.closest('[data-dot]'), by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!d || !by) return;
    e.preventDefault(); e.stopPropagation();
    const i = +d.getAttribute('data-dot'), s = Math.max(pic.w, pic.h) / 400;
    quad[i] = keepIn([quad[i][0] + by[0] * s, quad[i][1] + by[1] * s]); place();
  });
  // A tap on another diagram of the page moves the frame there
  async function jump(p) {
    const within = (q) => q.every((a, i) => { const b = q[(i + 1) % 4]; return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) >= 0; });
    if (within(quad)) return;
    const hit = boards.find((b) => within(b.q)), net = await load();
    if (!hit || !pic) return;
    const got = closer(net, pic, hit.q);
    quad = got ? got.q : hit.q;
    if (box.querySelector('.sc-photo')) place();
  }

  /* what was read, to be checked and put right */
  function result() {
    box.hidden = false;
    const n = cells.filter(Boolean).length, odd = unsure.filter(Boolean).length;
    box.innerHTML = '<h3>Who moves first?</h3>' + turnTabs('data-turn') + '<p class="note" id="scWhy"></p><h3 style="margin-top:14px">Is this the position?</h3><p class="sub" style="margin:0 0 10px">' + n + ' pieces read. ' + (missing ? 'One row of the board isn\'t in the picture: its squares have an orange edge. Put in what stands there. ' : odd ? (odd === 1 ? 'One square wasn\'t clear: it has' : odd + ' squares weren\'t clear: they have') + ' an orange edge. ' : '') + 'Tap a square to change it.</p>' +
      '<div class="sc-two"><div class="sc-boardwrap"><div class="board" id="scBoard"></div><canvas id="scFlat" width="480" height="480" hidden></canvas></div><div class="sc-side"><div class="sc-pal" id="scPal"></div>' +
      '<div class="sc-ask"><span id="scSideName">At the bottom</span><div class="seg" role="group" aria-labelledby="scSideName"><button type="button" data-side="w">White\'s side</button><button type="button" data-side="b">Black\'s side</button></div></div>' +
      '<p id="scWrong" aria-live="polite" hidden></p><div class="row"><button type="button" class="btn" data-sc="go">Analyse this position</button><button type="button" class="btn ghost" data-sc="photo" aria-pressed="false">Show the photo</button></div>' +
      '<div class="row" style="margin-top:8px"><button type="button" class="btn ghost" data-sc="frame">Wrong board? Move the frame</button>' + again + '</div></div></div>';
    flat(); paint();
  }
  function flat() {   // the board in the photo, straightened, to hold against what was read
    const c = $('scFlat'), n = 480, x = c.getContext('2d'), out = x.createImageData(n, n), src = colour.getContext('2d').getImageData(0, 0, pic.w, pic.h).data, to = lay(quad);
    for (let v = 0; v < n; v++) for (let u = 0; u < n; u++) {
      const [px, py] = to((u + 0.5) / n, (v + 0.5) / n), i = (Math.max(0, Math.min(pic.h - 1, Math.floor(py))) * pic.w + Math.max(0, Math.min(pic.w - 1, Math.floor(px)))) * 4, o = (v * n + u) * 4;
      out.data[o] = src[i]; out.data[o + 1] = src[i + 1]; out.data[o + 2] = src[i + 2]; out.data[o + 3] = 255;
    }
    x.putImageData(out, 0, 0);
  }
  function paint() {
    const say = (p) => (p ? (p === p.toUpperCase() ? 'white ' : 'black ') + NAMES[p.toLowerCase()] : 'empty');
    $('scBoard').innerHTML = cells.map((p, i) => '<button type="button" class="sq' + (((i >> 3) + i) % 2 ? ' dk' : '') + (i === sel ? ' sel' : unsure[i] ? ' sc-odd' : '') + '" data-i="' + i + '" aria-label="' + nameOf(i, black) + ', ' + say(p) + (unsure[i] ? ', not certain' : '') + '">' + (p ? '<img src="' + picture(p) + '" alt="">' : '') +
      (i > 55 ? '<span class="co f">' + nameOf(i, black)[0] + '</span>' : '') + (i % 8 === 0 ? '<span class="co r">' + nameOf(i, black)[1] + '</span>' : '') + '</button>').join('');
    $('scPal').innerHTML = [...'KQRBNP', ...'kqrbnp'].map((p) => '<button type="button" data-put="' + p + '" aria-label="' + say(p) + '"' + (sel < 0 ? ' disabled' : cells[sel] === p ? ' class="on"' : '') + '><img src="' + picture(p) + '" alt=""></button>').join('') +
      '<button type="button" class="sc-none' + (sel >= 0 && !cells[sel] ? ' on' : '') + '" data-put=""' + (sel < 0 ? ' disabled' : '') + '>Empty</button>';
    for (const b of box.querySelectorAll('[data-turn]')) b.setAttribute('aria-pressed', b.getAttribute('data-turn') === turn);
    for (const b of box.querySelectorAll('[data-side]')) b.setAttribute('aria-pressed', (b.getAttribute('data-side') === 'b') === black);
    $('scWhy').textContent = chosen ? '' : mark === turn ? 'Read from the circle beside the board.' : wrong(cells, black, turn === 'w' ? 'b' : 'w').includes('in check, so') ? 'It can only be ' + (turn === 'w' ? 'White' : 'Black') + ': that king is in check.' : 'White, unless you choose Black.';
    $('scWhy').hidden = chosen;
    const why = wrong(cells, black, turn);
    $('scWrong').textContent = why; $('scWrong').hidden = !why;
    box.querySelector('[data-sc="go"]').disabled = !!why;
    $('scFlat').hidden = !photo;
    const b = box.querySelector('[data-sc="photo"]');
    b.setAttribute('aria-pressed', photo); b.textContent = photo ? 'Show the pieces' : 'Show the photo';
  }
  box.addEventListener('click', (e) => {
    const at = (name) => { const b = e.target.closest('[' + name + ']'); return b && b.getAttribute(name); }, act = at('data-sc'), sq = at('data-i'), put = at('data-put'), t = at('data-turn'), side = at('data-side');
    if (act === 'close') shut();
    else if (act === 'read') look(++job).catch(failed);
    else if (act === 'retry') search(++job);
    else if (act === 'frame') { frame('Drag the corners to the corners of the board' + (boards.length > 1 ? ', or tap another diagram.' : '.')); box.scrollIntoView(); }   // the button was far below: from there only the lower corners are in view
    else if (act === 'photo') { photo = !photo; paint(); }
    else if (act === 'go') { opened = copy({ cells, unsure, quad, black, turn, mark, chosen, boards, pic, colour, missing }); box.hidden = true; open(fenOf(cells, black, turn), black); }
    else if (sq != null) { sel = sel === +sq ? -1 : +sq; paint(); const b = box.querySelector('[data-i="' + sq + '"]'); if (b) b.focus({ preventScroll: true }); }
    else if (put != null && sel >= 0) { const was = sel; cells[sel] = put; unsure[sel] = false; sel = -1; if (!chosen) turn = whoMoves(cells, black, mark); paint(); const b = box.querySelector('[data-i="' + was + '"]'); if (b) b.focus({ preventScroll: true }); }
    else if (t) { turn = t; chosen = true; paint(); }
    else if (side) { const was = black; black = side === 'b'; if (was !== black) turn = whoMoves(cells, black, chosen ? turn : mark); paint(); }
    else if (e.target.closest('.sc-photo') && !e.target.closest('[data-dot]')) jump(spot(e));
  });
  // While the camera is open the app is in the background; it counts as scanning from the tap until a picture comes, or none does
  const picker = (e) => !!(e.target.matches && e.target.matches('input[data-scan]'));
  document.addEventListener('click', (e) => { if (picker(e)) { picking = Date.now(); ready(); } });
  document.addEventListener('cancel', (e) => { if (picker(e)) picking = 0; }, true);
  document.addEventListener('change', (e) => { if (picker(e)) { picking = 0; const f = e.target.files[0]; e.target.value = ''; take(f); } });
  // The other side to move, asked for beside the board in Review: { fen }, or { why } it can't be
  function other(t) {
    const why = wrong(opened.cells, opened.black, t);
    if (why) return { why };
    opened.turn = t; opened.chosen = true;
    return { fen: fenOf(opened.cells, opened.black, t) };
  }
  function back() {   // to the checking screen, with the position that is open in Review
    if (!opened) return;
    ({ cells, unsure, quad, black, turn, mark, chosen, boards, pic, colour, missing } = copy(opened));
    sel = -1;
    cover(true); result(); box.scrollIntoView({ block: 'nearest' });
  }
  return { take, ready, other, back, scanning: () => !box.hidden || Date.now() - picking < 3e5, hide: () => { job++; box.hidden = true; }, state: () => ({ cells, black, turn, quad, boards, unsure }) };
}
