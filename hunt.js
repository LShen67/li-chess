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
  const ICONS = ['🔦', '👀', '🐾', '🏹', '👑', '🏆'];
  const stars = (n) => '<span class="stars" aria-label="' + n + ' of 3 stars">' + '<u>★</u>'.repeat(n) + '<i>' + '★'.repeat(3 - n) + '</i></span>';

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
    return { name: RANKS[k][1], icon: ICONS[k], next, share: next ? (n - RANKS[k][0]) / (next[0] - RANKS[k][0]) : 1 };
  }

  function draw() {
    clearTimeout(timer);
    if (page === 'fight') drawFight(); else if (page === 'album') drawAlbum(); else drawCave();
  }
  function top() {
    const r = rank(), n = total(), who = api.name();
    return '<div class="h-bar"><h1>' + (who ? esc(who) + '\u2019s' + ' ' : '') + 'Monster Hunt</h1><button class="h-small icon" type="button" data-hunt="sound" aria-pressed="' + sound() + '" aria-label="Sound and voice">' + (sound() ? '🔊' : '🔇') + '</button><button class="h-small" type="button" data-hunt="leave">Grown-ups</button></div>' +
      '<div class="h-rank"><div class="h-badge" aria-hidden="true">' + r.icon + '</div><div><b>' + r.name + '</b><span>' + (r.next ? (r.next[0] - n) + ' more to be a ' + r.next[1] : 'You are the best there is!') + '</span><div class="h-track"><i style="width:' + Math.round(r.share * 100) + '%"></i></div></div></div>';
  }
  const mid = (id, mood, text, button) => '<div class="h-mid">' + drawMonster(id, 'big', mood) + '<p>' + text + '</p>' + (button || '') + '</div>';
  const albumButton = () => (total() ? '<button class="h-btn sky" type="button" data-hunt="album">My monsters (' + total() + ')</button>' : '');
  function drawCave() {
    const { free, show } = three(), checked = api.games().filter((g) => api.analysis()[g.id]).length, unchecked = api.games().filter((g) => !api.analysis()[g.id] && g.moves.length >= 10).length;
    const more = (text) => '<button class="h-btn' + (text ? '' : ' sun') + '" type="button" data-hunt="search">' + (text || 'Find more') + '</button>';
    let h = top();
    if (api.busy()) h += '<div class="h-mid"><span class="h-look" aria-hidden="true">🔦</span><p id="huntStatus">Looking for monsters…</p></div>';
    else if (!api.games().length) h += mid('hello', '', 'Monsters hide in your own chess games! Ask a grown-up to load your games.', '<button class="h-btn" type="button" data-hunt="setup">Load my games</button>');
    else if (!checked) h += mid('hello', 'cheeky', 'Shhh! Monsters are hiding in your games. Let\'s find them!', more('Start looking!'));
    else if (!show.length) h += mid('hello', 'happy', (total() ? 'Wow! You caught them all!' : 'No monsters here. Well played!') + ' Play more games and new ones will move in.', '<div class="h-row">' + (unchecked ? more() : '') + albumButton() + '</div>');
    else {
      h += '<h2 class="h-title">Which cave do you dare to open?</h2><div class="h-caves">' + show.map((x) => '<button type="button" class="h-cave" data-pick="' + esc(x.id) + '"><span class="h-hole">' + drawMonster(x.id, x.size, '') + '</span><span class="h-sign">' + nameOf(x.id) + '<small>' + (x.size === 'legend' ? '👑 Legendary!' : 'v ' + esc(x.opp)) + '</small></span></button>').join('') + '</div>' +
        '<div class="h-row">' + (free.length > 3 ? '<button class="h-btn sun" type="button" data-hunt="swap">Other caves</button>' : unchecked ? more() : '') + albumButton() + '</div><p class="h-count">' + free.length + ' monster' + (free.length === 1 ? ' is' : 's are') + ' still hiding…</p>' + (free.length > 3 && unchecked && free.length < 10 ? '<div class="h-row">' + more() + '</div>' : '');
    }
    out.innerHTML = h;
  }
  function drawAlbum() {
    const list = Object.entries(caught).sort((a, b) => b[1].at - a[1].at), r = rank(), gap = r.next ? Math.min(r.next[0] - list.length, 6) : 0;
    out.innerHTML = top() + '<h2 class="h-title">My monsters</h2><div class="h-album">' + list.map(([id, x]) => '<button type="button" class="h-pet" data-pick="' + esc(id) + '">' + drawMonster(id, x.size, 'happy') + '<span>' + nameOf(id) + '</span>' + stars(x.stars) + '</button>').join('') + '<div class="h-pet none" aria-hidden="true">?</div>'.repeat(gap) + '</div><p class="h-count">Tap a monster to play again and win more stars.</p><div class="h-row"><button class="h-btn" type="button" data-hunt="cave">Back to the caves</button></div>';
  }

  /* ----- the hunt itself ----- */
  function begin(id) {
    const x = caught[id] ? { id, ...caught[id] } : all().find((y) => y.id === id);
    if (!x) return;
    fight = { x, again: !!caught[id], fen: x.fen, sel: null, targets: null, last: null, hint: null, hints: 0, misses: 0, done: false, wait: false, mood: '', say: rhyme(x.id, x.san), cls: '', fresh: true, party: false };
    page = 'fight';
    draw();
    fight.fresh = false;
    window.scrollTo(0, 0);
    voice(rhyme(x.id, spoken(x.san)));
  }
  function drawFight() {
    const f = fight, x = f.x, left = 3 - f.hints;
    out.innerHTML = '<div class="h-fight"><div class="h-foe"><div class="' + (f.fresh ? 'enter' : f.mood === 'cheeky' ? 'shake' : '') + '">' + drawMonster(x.id, x.size, f.mood) + '</div><div class="h-bubble ' + f.cls + '" aria-live="polite"><em>' + nameOf(x.id) + '</em><span id="huntSay">' + esc(f.say) + '</span></div></div>' +
      '<div class="board" id="huntBoard"></div>' +
      '<div class="h-row"><button class="h-btn sun" type="button" data-hunt="hint"' + (left < 1 || f.done ? ' disabled' : '') + '>🔦 ' + (left > 1 ? 'Clue' : left === 1 ? 'Show me' : 'Play it!') + '</button><button class="h-btn sky" type="button" data-hunt="cave">Run away</button></div>' +
      '<p class="h-help"><b>Find a better move to catch it!</b><br>You are ' + x.color + '. Your game v ' + esc(x.opp) + '.</p>' + (f.party ? party() : '') + '</div>';
    board();
  }
  function party() {
    const f = fight, x = f.x;
    return '<div class="h-party" role="dialog" aria-label="Caught"><div class="confetti" aria-hidden="true">' + Array.from({ length: 26 }, (_, i) => '<i style="--x:' + (i * 3.9) + '%;--d:-' + (i * 7 % 26) * 100 + 'ms;--c:' + ['#FFC93C', '#1FC7C1', '#FF9A73', '#FFFFFF', '#0FA3A8'][i % 5] + '"></i>').join('') + '</div>' +
      '<div class="h-win">' + drawMonster(x.id, x.size, 'happy') + '<h2>' + (f.again ? 'You did it again!' : 'Caught!') + '</h2>' + stars(f.stars) + '<p>' + esc(f.why) + '</p><p>' + (f.again ? nameOf(x.id) + ' is impressed.' : nameOf(x.id) + ' is yours!') + '</p>' + (f.up ? '<p class="up">New badge: ' + rank().icon + ' ' + f.up + '!</p>' : '') +
      '<div class="h-row"><button class="h-btn" type="button" data-hunt="cave">Hunt again!</button><button class="h-btn sky" type="button" data-hunt="album">My monsters</button></div></div></div>';
  }
  function board() { const f = fight; $('huntBoard').innerHTML = boardHtml(f.fen, f.x.color === 'black', f.sel, f.targets, f.last, f.hint); }
  function speak(text, cls, mood) { fight.say = text; fight.cls = cls || ''; fight.mood = mood || ''; drawFight(); }
  function clue() {
    const f = fight, b = f.x.best, c = new Chess(f.x.fen), p = c.get(b.slice(0, 2));
    if (f.wait) return;
    f.hints++; f.fen = f.x.fen; f.last = null; f.sel = null; f.targets = null;
    if (f.hints === 1) { f.hint = null; speak('Clue: use your ' + (PIECE[p.type] || 'king') + (f.x.mateMissed ? '. There is a checkmate coming!' : '.'), '', ''); }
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
    f.why = why(done, after); f.up = now !== before ? now : '';
    speak(f.why, 'ok', 'ouch');
    timer = setTimeout(() => {   // let him see his move on the board first
      if (fight !== f || page !== 'fight') return;
      f.party = true;
      drawFight();
      play('win');
      voice(f.why + ' You caught ' + nameOf(x.id) + '!' + (f.up ? ' You are now a ' + f.up + '!' : ''));
    }, 900);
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

  // The phone's own voice reads the rhymes, with moves in words ("bishop to D 5")
  const spoken = (san) => (/^O-O/.test(san) ? 'castles' : (PIECE[(san[0] || '').toLowerCase()] && /^[NBRQ]/.test(san) ? PIECE[san[0].toLowerCase()] : san[0] === 'K' ? 'king' : 'pawn') + (() => { const t = san.match(/([a-h])([1-8])(?!.*[a-h][1-8])/); return t ? ' to ' + t[1].toUpperCase() + ' ' + t[2] : ''; })());
  function voice(text) {
    if (!sound() || !window.speechSynthesis) return;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-GB'; u.pitch = 0.6; u.rate = 0.95;
      speechSynthesis.speak(u);
    } catch (e) { /* no voice here */ }
  }
  const hush = () => { try { speechSynthesis.cancel(); } catch (e) { /* none */ } };

  out.onclick = (e) => {
    const sq = e.target.closest('[data-sq]'), pick = e.target.closest('[data-pick]'), b = e.target.closest('[data-hunt]');
    if (sq) { tap(sq.getAttribute('data-sq')); return; }
    if (pick) { begin(pick.getAttribute('data-pick')); return; }
    if (!b) return;
    const what = b.getAttribute('data-hunt');
    if (what === 'sound') { store.set('sound', !sound()); if (sound()) play('win'); else hush(); draw(); }
    else if (what === 'leave') { hush(); page = 'cave'; fight = null; api.leave(); }
    else if (what === 'swap') { skip += 3; draw(); }
    else if (what === 'hint') clue();
    else if (what === 'search') { api.search(); draw(); }
    else if (what === 'setup') api.setup();
    else { hush(); page = what; fight = null; draw(); window.scrollTo(0, 0); }
  };
  return { draw: () => { if (page !== 'fight') draw(); }, progress: (did, n) => { const s = $('huntStatus'); if (s) s.textContent = 'Looking for monsters… ' + did + ' of ' + n + ' games'; } };
}
