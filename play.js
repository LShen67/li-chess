// Moving the pieces on a board: drag one, or tap it and then a square. It only marks the squares that are there and says
// which move was made; the page draws the board.
import { Chess } from './vendor/chess.js';

// now(): the position on the board, or null when nothing may be moved. onMove(move): from chess.js; a pawn that gets to the end
// asks first what it becomes. Call the function it returns after each drawing of the board; its close() takes that question away.
export function playable(el, now, onMove) {
  let sel = null, targets = {}, drag = null, fen = null, ask = null;
  const at = (sq) => el.querySelector('[data-sq="' + sq + '"]'), under = (e) => { const x = document.elementFromPoint(e.clientX, e.clientY), b = x && el.contains(x) && x.closest('[data-sq]'); return b ? b.getAttribute('data-sq') : null; };
  const own = (sq) => { const p = fen && sq && new Chess(fen).get(sq); return !!p && p.color === fen.split(' ')[1]; };
  function mark() {
    for (const x of el.querySelectorAll('.sel, .dot, .cap')) x.classList.remove('sel', 'dot', 'cap');
    if (!sel || !at(sel)) return;
    at(sel).classList.add('sel');
    for (const sq of Object.keys(targets)) at(sq).classList.add(at(sq).querySelector('img') ? 'cap' : 'dot');
  }
  function pick(sq) {
    sel = sq; targets = {};
    if (sq) for (const m of new Chess(fen).moves({ square: sq, verbose: true })) (targets[m.to] || (targets[m.to] = [])).push(m);
    mark();
  }
  const shut = () => { if (ask) ask.remove(); ask = null; };
  function play(sq) {
    const list = targets[sq], to = (p) => list.find((m) => m.promotion === p);
    pick(null);
    if (list.length === 1) { onMove(list[0]); return; }
    shut();
    ask = document.createElement('div');
    ask.className = 'promo'; ask.setAttribute('role', 'group'); ask.setAttribute('aria-label', 'What does the pawn become?');
    ask.innerHTML = [['q', 'Queen'], ['r', 'Rook'], ['b', 'Bishop'], ['n', 'Knight']].map(([p, name]) => '<button type="button" data-p="' + p + '" aria-label="' + name + '"><img src="pieces/' + list[0].color + p.toUpperCase() + '.svg" alt=""></button>').join('') + '<button type="button" class="promo-no" aria-label="Cancel">✕</button>';
    ask.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; const p = b.getAttribute('data-p'); shut(); if (p) onMove(to(p)); };
    ask.onkeydown = (e) => { if (e.key === 'Escape') { shut(); const x = at(sq); if (x) x.focus({ preventScroll: true }); } };
    el.parentNode.append(ask);
    ask.firstChild.focus({ preventScroll: true });
  }
  function tap(sq) { if (!sq) pick(null); else if (sel && targets[sq]) play(sq); else pick(own(sq) && sq !== sel ? sq : null); }
  const image = () => drag && at(drag.from) && at(drag.from).querySelector('img');
  const drop = () => { const i = image(); if (i) { i.style.transform = ''; i.style.position = ''; i.style.zIndex = ''; } drag = null; };
  el.addEventListener('pointerdown', (e) => {
    if (!fen || (e.pointerType === 'mouse' && e.button)) return;
    shut();
    const sq = under(e);
    if (!own(sq) || (sel && targets[sq])) return;   // a tap on a square is dealt with when it is let go
    drag = { from: sq, x: e.clientX, y: e.clientY, was: sel === sq, moved: false, id: e.pointerId };
    pick(sq);
    try { el.setPointerCapture(e.pointerId); } catch (x) { /* it will do without */ }
  });
  el.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 6) return;
    drag.moved = true;
    const i = image();
    if (i) { i.style.position = 'relative'; i.style.zIndex = 5; i.style.transform = 'translate(' + dx + 'px,' + dy + 'px) scale(1.15)'; }
  });
  el.addEventListener('pointerup', (e) => {
    if (!fen) return;
    if (!drag) { if (e.pointerType !== 'mouse' || !e.button) tap(under(e)); return; }
    if (e.pointerId !== drag.id) return;
    const d = drag, sq = under(e);
    drop();
    if (d.moved) { if (targets[sq]) play(sq); else if (sq !== d.from) pick(null); }
    else if (d.was) pick(null);
  });
  el.addEventListener('pointercancel', () => { if (drag) { drop(); pick(null); } });
  el.addEventListener('click', (e) => { const b = e.detail === 0 && fen && e.target.closest('[data-sq]'); if (b) tap(b.getAttribute('data-sq')); });   // from the keyboard
  function drawn() {
    const f = now();
    if (f !== fen) { shut(); drop(); fen = f; sel = null; targets = {}; }   // a piece on its way goes back: the board may not have been drawn anew
    for (const b of el.querySelectorAll('[data-sq]')) b.classList.toggle('mv', own(b.getAttribute('data-sq')));
    mark();
  }
  drawn.close = shut;
  return drawn;
}
