// The monster hunt, for younger players: every real mistake in your own games hides a monster, and finding the better move
// catches it. Nothing is ever taken away: misses cost nothing, hints only change the stars, and a caught monster stays,
// with its position, even when its game is no longer loaded.
import { Chess } from './vendor/chess.js';
import { drawMonster, nameOf, typeOf, rhyme, SIZE } from './monster.js';

const RANKS = [[0, 'New hunter'], [3, 'Monster Spotter'], [10, 'Monster Tracker'], [25, 'Monster Hunter'], [50, 'Monster Master'], [100, 'Monster Legend']];
const PIECE = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen' };

export function initHunt(api) {
  const { $, esc, store, boardHtml } = api, out = $('huntOut');
  const caught = store.get('monsters', {});
  let page = 'cave', skip = 0, fight = null, timer = null;
  const stars = (n) => '<span class="stars" aria-label="' + n + ' of 3 stars">' + '★'.repeat(n) + '<i>' + '★'.repeat(3 - n) + '</i></span>';

  // Every mistake worth hunting: a clearly better move was there, and the game wasn't already lost
  function all() {
    const list = [];
    for (const g of api.games()) for (const m of (api.analysis()[g.id] || { mistakes: [] }).mistakes) {
      if (!m.best || m.best === m.played || !(m.mateMissed || (m.kind !== 'inaccuracy' && m.before >= 35))) continue;
      list.push({ id: g.id + ':' + m.ply, size: m.mateMissed ? 'legend' : m.kind === 'blunder' ? 'big' : 'small', piece: m.piece, fen: m.fen, best: m.best, played: m.played, san: m.san, before: m.before, mateMissed: m.mateMissed, color: g.color, opp: g.opp, date: g.date, lost: g.result === 'loss', move: Math.floor(m.ply / 2) + 1 });
    }
    return list;
  }
  // Three to choose from: lost games first, newest first, and different sizes where possible
  function three() {
    const free = all().filter((x) => !caught[x.id]).sort((a, b) => (b.lost - a.lost) || (b.date - a.date));
    if (!free.length) return { free, show: [] };
    const from = skip % free.length, line = [...free.slice(from), ...free.slice(0, from)], show = [];
    for (const size of ['small', 'big', 'legend']) { const x = line.find((y) => y.size === size); if (x) show.push(x); }
    for (const x of line) if (show.length < 3 && !show.includes(x)) show.push(x);
    return { free, show };
  }
  const total = () => Object.keys(caught).length;
  function rank() {
    const n = total(); let k = 0;
    while (k + 1 < RANKS.length && n >= RANKS[k + 1][0]) k++;
    const next = RANKS[k + 1];
    return { name: RANKS[k][1], next, share: next ? (n - RANKS[k][0]) / (next[0] - RANKS[k][0]) : 1 };
  }

  function draw() {
    clearTimeout(timer);
    if (page === 'fight') drawFight(); else if (page === 'album') drawAlbum(); else drawCave();
  }
  function top() {
    const r = rank(), n = total();
    return '<div class="card hunt-top"><div><b class="hunt-rank">' + r.name + '</b><span class="note" style="display:block;margin:2px 0 6px">' + n + ' monster' + (n === 1 ? '' : 's') + ' caught' + (r.next ? ' · ' + (r.next[0] - n) + ' more to become a ' + r.next[1] : '') + '</span><div class="progress" style="margin:0"><i style="width:' + Math.round(r.share * 100) + '%"></i></div></div>' +
      '<div class="row">' + (n ? '<button class="btn ghost" type="button" data-hunt="' + (page === 'album' ? 'cave' : 'album') + '">' + (page === 'album' ? 'Back to the cave' : 'My monsters') + '</button>' : '') + '<button class="btn ghost" type="button" data-hunt="sound" aria-pressed="' + sound() + '" aria-label="Sound">' + (sound() ? '🔊' : '🔇') + '</button></div></div>';
  }
  function drawCave() {
    const { free, show } = three(), checked = api.games().filter((g) => api.analysis()[g.id]).length, unchecked = api.games().filter((g) => !api.analysis()[g.id] && g.moves.length >= 10).length;
    let h = top();
    if (api.busy()) h += '<div class="card hunt-mid"><p class="hunt-say" id="huntStatus">Searching your games for monsters…</p></div>';
    else if (!api.games().length) h += '<div class="card hunt-mid">' + drawMonster('hello', 'big', '') + '<p class="hunt-say">Monsters hide in your own games. Ask a grown-up to load your games first.</p><button class="btn" type="button" data-hunt="setup">Load my games</button></div>';
    else if (!checked) h += '<div class="card hunt-mid">' + drawMonster('hello', 'big', 'cheeky') + '<p class="hunt-say">Monsters are hiding in your games. Let\'s go and find them!</p><button class="btn" type="button" data-hunt="search">Search my games</button></div>';
    else if (!show.length) h += '<div class="card hunt-mid">' + drawMonster('hello', 'big', 'happy') + '<p class="hunt-say">' + (total() ? 'Wow, the cave is empty! You caught them all.' : 'No monsters in these games. Well played!') + ' Play some more games and new ones will move in.</p>' + (unchecked ? '<button class="btn" type="button" data-hunt="search">Search more games</button>' : '') + '</div>';
    else {
      h += '<h2 class="hunt-h">Which one will you hunt?</h2><div class="hunt-three">' + show.map((x) => '<button type="button" class="card hunt-pick" data-pick="' + esc(x.id) + '">' + drawMonster(x.id, x.size, '') + '<b>' + nameOf(x.id) + '</b><span>' + SIZE[x.size] + ' ' + typeOf(x.piece) + '</span><span class="note">hiding in your game v ' + esc(x.opp) + '</span></button>').join('') + '</div>' +
        '<div class="row" style="justify-content:center;margin-top:12px">' + (free.length > 3 ? '<button class="btn ghost" type="button" data-hunt="swap">Show me others</button>' : '') + '<span class="note" style="margin:0">' + free.length + ' still hiding</span>' + (unchecked ? '<button class="btn ghost" type="button" data-hunt="search">Search more games</button>' : '') + '</div>';
    }
    out.innerHTML = h;
  }
  function drawAlbum() {
    const list = Object.entries(caught).sort((a, b) => b[1].at - a[1].at), kinds = {};
    for (const [, x] of list) kinds[typeOf(x.piece)] = (kinds[typeOf(x.piece)] || 0) + 1;
    out.innerHTML = top() + '<h2 class="hunt-h">My monsters</h2><p class="note" style="text-align:center">' + Object.entries(kinds).sort((a, b) => b[1] - a[1]).map(([k, v]) => v + ' ' + k + (v === 1 ? '' : 's')).join(' · ') + '</p>' +
      '<div class="hunt-album">' + list.map(([id, x]) => '<button type="button" class="card hunt-pick" data-pick="' + esc(id) + '">' + drawMonster(id, x.size, 'happy') + '<b>' + nameOf(id) + '</b>' + stars(x.stars) + '<span class="note">game v ' + esc(x.opp) + '</span></button>').join('') + '</div><p class="note" style="text-align:center">Tap a monster to play it again and win more stars.</p>';
  }

  /* ----- the hunt itself ----- */
  function begin(id) {
    const x = caught[id] ? { id, ...caught[id] } : all().find((y) => y.id === id);
    if (!x) return;
    fight = { x, again: !!caught[id], fen: x.fen, sel: null, targets: null, last: null, hint: null, hints: 0, misses: 0, done: false, wait: false, mood: '', say: rhyme(x.id, x.san), cls: '' };
    page = 'fight';
    draw();
    $('huntOut').scrollIntoView({ block: 'start' });
  }
  function drawFight() {
    const f = fight, x = f.x;
    out.innerHTML = '<div class="hunt-fight"><div class="card hunt-foe"><div class="hunt-mon' + (f.done ? ' pop' : f.mood === 'cheeky' ? ' shake' : '') + '">' + drawMonster(x.id, x.size, f.mood) + '</div><div><b>' + nameOf(x.id) + '</b> <span class="note">' + SIZE[x.size] + ' ' + typeOf(x.piece) + '</span><p class="hunt-say ' + f.cls + '" id="huntSay" aria-live="polite">' + esc(f.say) + '</p>' + (f.done ? '<p style="margin:4px 0 0">' + stars(f.stars) + '</p>' : '') + '</div></div>' +
      '<div class="board" id="huntBoard"></div>' +
      '<div class="row hunt-ctl">' + (f.done ? '<button class="btn" type="button" data-hunt="cave">Hunt another</button><button class="btn ghost" type="button" data-hunt="album">My monsters</button>'
        : '<button class="btn" type="button" data-hunt="hint"' + (f.hints > 2 ? ' disabled' : '') + '>' + (['Give me a clue', 'Another clue', 'Show me the move'][f.hints] || 'Now play it!') + '</button><button class="btn ghost" type="button" data-hunt="cave">Back</button>') + '</div>' +
      '<p class="note" style="text-align:center">' + (f.done ? '' : '<b>Find a better move to catch it!</b> ') + 'You are <b>' + x.color + '</b>, move ' + x.move + ' of your game v ' + esc(x.opp) + '. Tap a piece, then where it should go.</p>' + (f.done ? '<div class="confetti" aria-hidden="true">' + Array.from({ length: 24 }, (_, i) => '<i style="--x:' + (i * 4.2) + '%;--d:' + (i % 6) * 90 + 'ms;--c:' + ['#FFC93C', '#7C5CFF', '#2FB98A', '#F25C9A', '#3E9BF0'][i % 5] + '"></i>').join('') + '</div>' : '') + '</div>';
    board();
  }
  function board() { const f = fight; $('huntBoard').innerHTML = boardHtml(f.fen, f.x.color === 'black', f.sel, f.targets, f.last, f.hint); }
  function speak(text, cls, mood) { fight.say = text; fight.cls = cls || ''; fight.mood = mood || ''; drawFight(); }
  function clue() {
    const f = fight, b = f.x.best, c = new Chess(f.x.fen), p = c.get(b.slice(0, 2));
    if (f.wait) return;
    f.hints++; f.fen = f.x.fen; f.last = null; f.sel = null; f.targets = null;
    if (f.hints === 1) { f.hint = null; speak('Clue: look at your ' + (PIECE[p.type] || 'king') + (f.x.mateMissed ? '. There is a checkmate coming!' : '.'), '', ''); }
    else if (f.hints === 2) { f.hint = [b.slice(0, 2)]; speak('Clue: it\'s this one! Where should it go?', '', ''); }
    else { f.hint = [b.slice(0, 2), b.slice(2, 4)]; speak('It goes here. Now you play it!', '', ''); }
  }
  // Why the move is good, in a few words
  function why(done, fenAfter) {
    const c = new Chess(fenAfter);
    if (c.isCheckmate()) return 'Checkmate!';
    if (fight.x.mateMissed) return 'That leads to checkmate!';
    if (done.captured && done.captured !== 'p') return 'You take the ' + PIECE[done.captured] + '!';
    if (c.inCheck()) return 'Check! That keeps them busy.';
    return ['That\'s a strong move!', 'Well spotted!', 'Much better!'][fight.x.id.length % 3];
  }
  async function tap(sq) {
    const f = fight;
    if (f.done || f.wait) return;
    const c = new Chess(f.fen);
    if (f.sel && f.targets && f.targets[sq]) {
      const mv = f.targets[sq], x = f.x, promo = mv.promotion ? (x.best.slice(0, 4) === mv.from + mv.to && x.best[4] ? x.best[4] : 'q') : undefined;
      const done = c.move({ from: mv.from, to: mv.to, promotion: promo }), uci = done.from + done.to + (done.promotion || ''), after = c.fen();
      f.fen = after; f.sel = null; f.targets = null; f.last = [done.from, done.to]; f.hint = null; f.wait = true;
      board();
      let good = uci === x.best;
      if (!good && uci !== x.played) {
        $('huntSay').textContent = 'Hmm, let me think…';
        try { good = (await api.judge(x, x.color, after)).ok; } catch (e) { good = false; }
        if (fight !== f || page !== 'fight') return;   // left meanwhile
      }
      if (good) return win(done, after);
      f.misses++;
      play('miss');
      speak(uci === x.played ? 'Ha! That\'s what you played last time. Try something new!' : ['Nope, not that one! Try again.', 'Hee hee, missed me! Have another go.', 'Close! But I\'m still here.'][f.misses % 3], 'no', 'cheeky');
      timer = setTimeout(() => { if (fight === f && page === 'fight' && !f.done) { f.fen = x.fen; f.last = null; f.wait = false; f.mood = ''; drawFight(); } }, 1500);
      return;
    }
    const p = c.get(sq);
    if (p && p.color === c.turn()) { f.sel = sq; f.targets = {}; for (const m of c.moves({ square: sq, verbose: true })) f.targets[m.to] = m; } else { f.sel = null; f.targets = null; }
    board();
  }
  function win(done, after) {
    const f = fight, x = f.x, before = rank().name, had = caught[x.id];
    f.done = true; f.wait = false;
    f.stars = f.hints >= 2 ? 1 : f.hints === 1 || f.misses > 1 ? 2 : 3;
    const { id, again, ...keep } = x;
    caught[id] = { ...keep, stars: Math.max(f.stars, had ? had.stars : 0), at: had ? had.at : Date.now() };
    store.set('monsters', caught);
    api.solved(id);
    const now = rank().name;
    play('win');
    speak(why(done, after) + ' ' + (had ? nameOf(id) + ' is impressed.' : 'You caught ' + nameOf(id) + '!') + (now !== before ? ' You are now a ' + now + '!' : ''), 'ok', 'happy');
  }

  /* ----- sound: a few soft notes, made here ----- */
  let audio = null;
  const sound = () => store.get('sound', true) !== false;
  function play(what) {
    if (!sound()) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      const notes = what === 'win' ? [523, 659, 784, 1047] : [262, 208];
      notes.forEach((hz, i) => {
        const o = audio.createOscillator(), v = audio.createGain(), t = audio.currentTime + i * 0.11;
        o.type = what === 'win' ? 'triangle' : 'sine'; o.frequency.value = hz;
        v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(0.12, t + 0.02); v.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
        o.connect(v).connect(audio.destination); o.start(t); o.stop(t + 0.25);
      });
    } catch (e) { /* no sound here */ }
  }

  out.onclick = (e) => {
    const sq = e.target.closest('[data-sq]'), pick = e.target.closest('[data-pick]'), b = e.target.closest('[data-hunt]');
    if (sq) { tap(sq.getAttribute('data-sq')); return; }
    if (pick) { begin(pick.getAttribute('data-pick')); return; }
    if (!b) return;
    const what = b.getAttribute('data-hunt');
    if (what === 'sound') { store.set('sound', !sound()); play('win'); draw(); }
    else if (what === 'swap') { skip += 3; draw(); }
    else if (what === 'hint') clue();
    else if (what === 'search') { api.search(); draw(); }
    else if (what === 'setup') api.setup();
    else { page = what; fight = null; draw(); }
  };
  return { draw: () => { if (page !== 'fight') draw(); }, progress: (did, n) => { const s = $('huntStatus'); if (s) s.textContent = 'Searching your games for monsters… ' + did + ' of ' + n; } };
}
