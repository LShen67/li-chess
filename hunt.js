// The monster hunt, for younger players: every real mistake in your own games hides a monster, and finding the better move
// catches it. Nothing is ever taken away: misses cost nothing, hints only change the stars, and a caught monster stays,
// with its position, even when its game is no longer loaded.
// A monster takes two puzzles: its own mistake, and then another one. Halfway is remembered, so running away costs nothing.
import { Chess } from './vendor/chess.js';
import { TARGETS } from './targets.js';
import { dangerOf, dangerId, askOf, trickOf } from './danger.js';
import { drawMonster, nameOf, typeOf, rhyme, SIZE } from './monster.js';

const RANKS = [[0, 'New hunter'], [3, 'Monster Spotter'], [10, 'Monster Tracker'], [25, 'Monster Hunter'], [50, 'Monster Master'], [100, 'Monster Legend']];
export const worth = (puzzles) => Math.ceil(puzzles / 2);   // how many monsters there are in so many puzzles
const PIECE = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen' };

export function initHunt(api) {
  const { $, esc, store, boardHtml } = api, out = $('huntOut');
  const caught = api.caught;
  let page = 'cave', skip = 0, fight = null, timer = null;
  const ICONS = ['🔦', '👀', '🐾', '🏹', '👑', '🏆'];
  const stars = (n) => '<span class="stars" aria-label="' + n + ' of 3 stars">' + '<u>★</u>'.repeat(n) + '<i>' + '★'.repeat(3 - n) + '</i></span>';

  // Whose games the monsters come from: his own, or somebody else's in the family (catching them helps with their mistakes too)
  let family = [], whose = '', arrived = 0;
  const mine = () => ({ name: '', games: api.games(), analysis: api.analysis() }), source = () => family.find((p) => p.name === whose) || mine();
  const meet = () => api.streak.family().then(() => api.family()).then((f) => { family = f; if (whose && !f.some((p) => p.name === whose)) whose = ''; if (page === 'cave' && document.body.classList.contains('hunting')) draw(); }).catch(() => {});
  // Every mistake worth hunting: a clearly better move was there, and the game wasn't already lost. One that gave the other
  // player a chance hides a trickster (gave, see danger.js): find its trick first, then go back and stop it.
  function all(from = source()) {
    const list = [];
    for (const g of api.recent(from.games)) for (const m of (from.analysis[g.id] || { mistakes: [] }).mistakes) {
      const gave = dangerOf(m);
      if (!gave && (!m.best || m.best === m.played || !(m.mateMissed || (m.kind !== 'inaccuracy' && m.before >= 35)))) continue;
      list.push({ id: gave ? dangerId(g.id, m.ply) : g.id + ':' + m.ply, ...(gave ? { gave } : {}), size: m.mateMissed ? 'legend' : m.kind === 'blunder' ? 'big' : 'small', piece: m.piece, fen: m.fen, best: m.best, played: m.played, san: m.san, before: m.before, mateMissed: m.mateMissed, ...(from.name ? { whose: from.name } : {}), t: m.t || null, color: g.color, opp: g.opp, date: g.date, lost: g.result === 'loss', move: Math.floor(m.ply / 2) + 1 });
    }
    return list;
  }
  // Three to choose from: lost games first, newest first, and different sizes where possible
  // This week's golden monsters: the puzzles of the weekly target. They come first, ask for thought, and pay for it.
  let plain = false;   // he chose the ordinary caves for now
  function goldenOnes() {
    const g = api.gold.now();
    if (!g || whose) return null;
    const here = all(mine()), list = g.ids.map((id) => here.find((x) => x.id === id) || (caught[id] ? { id, ...caught[id] } : null)).filter(Boolean).map((x) => ({ ...x, got: g.got[x.id] || null }));
    return list.length ? { ...g, list, left: list.filter((x) => !x.got).length } : null;
  }
  function three() {   // one of them a trickster, while there are any
    const free = all().filter((x) => !caught[x.id]).sort((a, b) => (b.lost - a.lost) || (b.date - a.date));
    if (!free.length) return { free, show: [] };
    const from = skip % free.length, line = [...free.slice(from), ...free.slice(0, from)], begun = halfway(), on = free.find((x) => begun[x.id]), show = on ? [on] : [];
    for (const x of line.filter((y) => y.gave).slice(0, 1)) if (!show.some((y) => y.gave)) show.push(x);
    for (const size of ['small', 'big', 'legend']) { const x = line.find((y) => y.size === size && !y.gave); if (x && show.length < 3 && !show.some((y) => y.size === size && !y.gave)) show.push(x); }
    for (const x of line) if (show.length < 3 && !show.includes(x)) show.push(x);
    return { free, show };
  }
  // The second puzzle of a monster is kept too, as a part of it (part: whose), and is no monster itself
  const total = () => Object.values(caught).filter((c) => !c.part).length;
  const halfway = () => store.get('halfway', {});
  // The second puzzle: the one it had before; or another mistake nobody has put right yet, not too long a one; or an old friend's
  function second(x) {
    const had = caught[x.id] && caught[caught[x.id].mate];
    if (had) return { id: caught[x.id].mate, ...had };
    const gold = api.gold.now(), keep = new Set(gold ? gold.ids.filter((id) => !gold.got[id]) : []), from = x.whose ? family.find((p) => p.name === x.whose) : mine();
    const free = from ? all(from).filter((y) => y.id !== x.id && !caught[y.id] && !keep.has(y.id)).sort((a, b) => (b.lost - a.lost) || (b.date - a.date)) : [];
    const old = Object.entries(caught).filter(([id, c]) => id !== x.id && !c.part).sort((a, b) => (a[1].seen || a[1].at) - (b[1].seen || b[1].at))[0];
    return free.find((y) => need(x) + need(y) <= 4) || free[0] || (old ? { id: old[0], ...old[1], old: true } : null);
  }
  // A caught monster slips out again after 3 days, then 10, 30 and 90 (spaced practice: a move found again later is a move
  // remembered). It still counts as caught, with its stars. After the fourth time it is a friend for good.
  const DAY = 864e5, GAPS = [3, 10, 30, 90], friend = (c) => (c.lvl || 0) >= GAPS.length, dueOf = (c) => (friend(c) ? Infinity : c.due || c.at + GAPS[0] * DAY);
  const isOut = (id) => !!caught[id] && !caught[id].part && dueOf(caught[id]) <= Date.now();
  const escaped = () => Object.keys(caught).filter(isOut).sort((a, b) => dueOf(caught[a]) - dueOf(caught[b])).map((id) => ({ id, ...caught[id], back: true }));
  const trophies = () => Object.entries(api.trophies).map(([id, t]) => ({ id, ...t })).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.move - a.move));
  function rank() {
    const n = total(); let k = 0;
    while (k + 1 < RANKS.length && n >= RANKS[k + 1][0]) k++;
    const next = RANKS[k + 1];
    return { name: RANKS[k][1], icon: ICONS[k], next, share: next ? (n - RANKS[k][0]) / (next[0] - RANKS[k][0]) : 1 };
  }

  function draw() {
    clearTimeout(timer);
    if (page === 'fight') drawFight(); else if (page === 'album') drawAlbum(); else if (page === 'shelf') drawShelf(); else if (page === 'trophy') drawTrophy(); else if (page === 'streak') drawStreak(); else if (page === 'wake') drawWake(); else if (page === 'videos') drawVideos(); else drawCave();
  }
  function top() {
    const r = rank(), n = total(), who = api.name();
    return '<div class="h-bar"><h1>' + (who ? esc(who) + '\u2019s' + ' ' : '') + 'Monster Hunt</h1><button class="h-small icon" type="button" data-hunt="sound" aria-pressed="' + sound() + '" aria-label="Sound">' + (sound() ? '🔊' : '🔇') + '</button><button class="h-small" type="button" data-hunt="leave">Grown-ups</button></div>' +
      '<div class="h-rank"><div class="h-badge" aria-hidden="true">' + r.icon + '</div><div><b>' + r.name + '</b><span>' + (r.next ? (r.next[0] - n) + ' more to be a ' + r.next[1] : 'You are the best there is!') + '</span><div class="h-track"><i style="width:' + Math.round(r.share * 100) + '%"></i></div></div></div>';
  }
  const mid = (id, mood, text, button) => '<div class="h-mid">' + drawMonster(id, 'big', mood) + '<p>' + text + '</p>' + (button || '') + '</div>';
  const lessons = () => (api.videos.count() ? '<button class="h-btn sky" type="button" data-hunt="videos">📺 Lessons' + (api.videos.left() ? ' (' + api.videos.left() + ' new)' : '') + '</button>' : '');
  function drawVideos() { out.innerHTML = top() + '<h2 class="h-title">Lessons to watch</h2><div class="hv-list">' + api.videos.page() + '</div><div class="h-row"><button class="h-btn" type="button" data-hunt="cave">Back to the caves</button></div>'; }
  const albumButton = () => lessons() + (total() ? '<button class="h-btn sky" type="button" data-hunt="album">My monsters (' + total() + ')</button>' : '') + (trophies().length ? '<button class="h-btn sky" type="button" data-hunt="shelf">🏆 Trophies (' + trophies().length + ')</button>' : '');
  // The caves are closed: enough hunting for one go, until a grown-up types the password
  let asking = false, wrong = '';
  const keyForm = () => '<form class="h-key" id="huntForm"><label for="huntKey">Grown-up\'s password</label><input id="huntKey" type="password" autocomplete="off" maxlength="40"><button class="h-btn" type="submit">Open the caves</button><span class="h-no" aria-live="polite">' + esc(wrong) + '</span></form>';
  function keyReady(typed) {   // the password opens the caves, and for the rest of the day they need no game first
    const form = $('huntForm');
    if (!form) return;
    $('huntKey').value = typed;
    form.onsubmit = async (e) => {
      e.preventDefault();
      const text = $('huntKey').value;
      form.querySelector('button').disabled = true;
      wrong = await api.limit.open(text);
      if ($('huntKey')) $('huntKey').value = '';
      asking = !!wrong;
      if (page === 'cave') { drawCave(); if (wrong) $('huntKey').focus(); }
    };
  }
  function drawClosed() {
    const typed = $('huntKey') ? $('huntKey').value : '';
    out.innerHTML = top() + api.streak.strip() + api.streak.today() + '<div class="h-mid">' + drawMonster('hello', 'big', 'happy') + '<p>Brilliant hunting! The monsters have gone to bed, and the caves are closed.</p>' + (asking ? keyForm()
      : '<button class="h-btn sun" type="button" data-hunt="ask">Ask a grown-up</button>') + '</div><div class="h-row">' + albumButton() + '</div>';
    keyReady(typed);
  }
  // The day's game is in: the monsters wake up, and what it won is shown. Once a day
  let woke = '';   // what the game won, kept while the page is up: the medals stop being new once shown
  function drawWake(first) {
    if (first) woke = api.wake.note();
    const three = all(mine()).filter((x) => !caught[x.id]).slice(0, 3), show = three.length ? three : [{ id: 'hello', size: 'big' }];
    out.innerHTML = top() + '<div class="h-mid h-wake"><div class="wk-sky" aria-hidden="true"><i>✨</i><i>⭐</i><i>✨</i><i>🌟</i><i>✨</i></div><div class="wk-mons">' + show.map((x) => drawMonster(x.id, x.size, 'happy')).join('') + '</div><h2>The monsters are awake!</h2><p>You played today\'s game. Well done!</p>' + woke +
      '<div class="h-row"><button class="h-btn" type="button" data-hunt="cave">Let\'s hunt!</button></div></div>';
    if (first) { api.wake.done(); play('win'); window.scrollTo(0, 0); }
  }
  // Today's game first: the monsters sleep until a game has been played today (the app looks for it by itself)
  function drawAsleep() {
    const typed = $('huntKey') ? $('huntKey').value : '';
    out.innerHTML = top() + api.streak.strip() + '<div class="h-mid h-sleep"><span class="h-zzz" aria-hidden="true">💤</span>' + drawMonster('hello', 'big', 'happy') + '<p>Shhh! The monsters are asleep.<br><b>Play one game today to wake them up!</b></p>' + (asking ? keyForm()
      : '<a class="h-btn" href="https://lichess.org/" target="_blank" rel="noopener">Play on Lichess</a>') + '<p class="h-count" id="huntStatus">' + (api.gate.looking() ? '🔦 Looking for your game…' : api.gate.blind() ? 'This device can\'t look for your games yet. Ask a grown-up to sign in to Lichess in the settings.' : 'Come back here after your game. I will find it by myself.') + '</p></div><div class="h-row">' + (asking ? '' : '<button class="h-btn sun" type="button" data-hunt="ask">Ask a grown-up</button>') + albumButton() + '</div>';
    keyReady(typed);
  }
  function who() {
    const pick = (n, text) => '<button type="button" class="h-who' + (whose === n ? ' on' : '') + '" data-whose="' + esc(n) + '" aria-pressed="' + (whose === n) + '">' + esc(text) + '</button>';
    return (family.length ? '<div class="h-whose" role="group" aria-label="Whose monsters">' + pick('', 'My games') + family.map((p) => pick(p.name, p.name + '\u2019s games')).join('') + '</div>' : '');
  }
  function goldCave(g) {
    const t = TARGETS[g.theme], earns = api.limit.left() != null;
    return '<h2 class="h-title">✨ This week\'s golden caves</h2><p class="h-gold"><b>Target ' + t.no + ': ' + t.name + '.</b> ' + (g.left ? 'Look first, then move. Get it right first time with no clues, and win ' + (earns ? 'an extra monster!' : 'a gold star!') : 'All caught! New golden caves open on Monday.') + '</p><div class="h-caves golden">' +
      g.list.map((x) => '<button type="button" class="h-cave' + (x.got ? ' got' : '') + '" data-golden="' + esc(x.id) + '"><span class="h-hole">' + drawMonster(x.id, x.size, x.got ? 'happy' : '') + '</span><span class="h-sign">' + nameOf(x.id) + '<small>' + (x.got ? (x.got.first ? '⭐ First time!' : '✓ Caught') : moves(need(x))) + '</small></span></button>').join('') + '</div>';
  }
  /* ----- one game a day: the run of days, the shields and the medals (streak.js, through the app) ----- */
  function drawStreak() {
    out.innerHTML = top() + '<h2 class="h-title">One game a day</h2><div class="h-streak">' + api.streak.page() + '</div><div class="h-row"><button class="h-btn" type="button" data-hunt="cave">Back to the caves</button></div>';
    api.streak.seen();
  }
  function drawCave() {
    if (api.limit.closed()) { drawClosed(); return; }
    if (api.gate.asleep()) { drawAsleep(); return; }
    if (api.wake.due() && document.body.classList.contains('hunting')) { page = 'wake'; drawWake(true); return; }   // only when it will be seen
    asking = false; wrong = '';
    const g = api.busy() ? null : goldenOnes();
    if (g && g.left && !plain) {
      out.innerHTML = top() + api.streak.strip() + api.streak.today() + who() + goldCave(g) + '<div class="h-row"><button class="h-btn sky" type="button" data-hunt="plain">Ordinary caves</button>' + albumButton() + '</div>' + (api.limit.left() != null ? '<p class="h-count">Golden monsters don\'t use up your hunt.<br>🌙 ' + api.limit.left() + ' more before bedtime</p>' : '');
      return;
    }
    const { free, show: fresh } = three(), out2 = escaped(), one = out2.length ? out2[Math.floor(skip / 3) % out2.length] : null, show = !one ? fresh : fresh.length ? [one, ...fresh.slice(0, 2)] : out2.slice(0, 3), checked = api.games().filter((g) => api.analysis()[g.id]).length, unchecked = api.recent(api.games()).filter((g) => !api.analysis()[g.id]).length;
    const begun = halfway(), hiding = worth(free.length), more = (text) => '<button class="h-btn' + (text ? '' : ' sun') + '" type="button" data-hunt="search">' + (text || 'Find more') + '</button>';
    let h = top() + api.streak.strip() + api.streak.today() + who() + (g ? '<button class="h-goldbar" type="button" data-hunt="' + (g.left ? 'golden' : 'shelf') + '">✨ ' + (g.left ? g.left + ' golden cave' + (g.left === 1 ? '' : 's') + ' waiting' : 'All the golden monsters caught this week!') + '</button>' : '') + (arrived ? '<p class="h-fresh">✨ ' + arrived + ' new monster' + (arrived === 1 ? '' : 's') + ' moved in from your latest games!</p>' : '');
    if (api.busy()) h += '<div class="h-mid"><span class="h-look" aria-hidden="true">🔦</span><p id="huntStatus">Looking for monsters…</p></div>';
    else if (!whose && !api.games().length && !show.length) h += mid('hello', '', 'Monsters hide in your own chess games! Ask a grown-up to load your games.', '<button class="h-btn" type="button" data-hunt="setup">Load my games</button>');
    else if (!whose && !checked && !show.length) h += mid('hello', 'cheeky', 'Shhh! Monsters are hiding in your games. Let\'s find them!', more('Start looking!'));
    else if (!show.length) h += mid('hello', 'happy', (total() ? 'Wow! You caught them all!' : 'No monsters here. Well played!') + ' Play more games and new ones will move in.', '<div class="h-row">' + (unchecked && !whose ? more() : '') + albumButton() + '</div>');
    else {
      h += '<h2 class="h-title">Which cave do you dare to open?</h2><div class="h-caves">' + show.map((x) => '<button type="button" class="h-cave" data-pick="' + esc(x.id) + '"><span class="h-hole">' + drawMonster(x.id, x.size, '') + '</span><span class="h-sign">' + nameOf(x.id) + '<small>' + (x.back ? '<b class="h-back">It\'s back!</b> ' : x.gave ? '<b class="h-back">Trickster!</b> ' : '') + (x.size === 'legend' ? '👑 ' : '') + (begun[x.id] ? '<b class="h-half">1 more puzzle!</b>' : '2 puzzles') + '</small></span></button>').join('') + '</div>' +
        '<div class="h-row">' + (free.length > 3 || out2.length > 1 ? '<button class="h-btn sun" type="button" data-hunt="swap">Other caves</button>' : unchecked && !whose ? more() : '') + albumButton() + '</div><p class="h-count">🐾 Two puzzles catch one monster.<br>' + hiding + ' monster' + (hiding === 1 ? ' is' : 's are') + ' still hiding' + (whose ? ' in ' + esc(whose) + '\u2019s games' : '') + '…' + (out2.length ? '<br>' + out2.length + (out2.length === 1 ? ' has' : ' have') + ' escaped and come back!' : '') + (api.limit.left() != null ? '<br>🌙 ' + api.limit.left() + ' more before bedtime' : '') + '</p>' + (free.length > 3 && unchecked && !whose && free.length < 10 ? '<div class="h-row">' + more() + '</div>' : '');
    }
    out.innerHTML = h;
  }
  function drawAlbum() {
    const list = Object.entries(caught).filter(([, x]) => !x.part).sort((a, b) => b[1].at - a[1].at), r = rank(), gap = r.next ? Math.min(r.next[0] - list.length, 6) : 0;
    out.innerHTML = top() + '<h2 class="h-title">My monsters</h2><div class="h-album">' + list.map(([id, x]) => '<button type="button" class="h-pet" data-pick="' + esc(id) + '">' + drawMonster(id, x.size, isOut(id) ? 'cheeky' : 'happy') + '<span>' + nameOf(id) + '</span>' + stars(x.stars) + (x.whose ? '<small>from ' + esc(x.whose) + '</small>' : '') + (isOut(id) ? '<small class="h-back">It escaped!</small>' : friend(x) ? '<small>💛 Friend for good</small>' : '') + '</button>').join('') + '<div class="h-pet none" aria-hidden="true">?</div>'.repeat(gap) + '</div><p class="h-count">Tap a monster to play again and win more stars. Some slip out after a while: catch one five times and it\'s your friend for good.</p><div class="h-row"><button class="h-btn" type="button" data-hunt="cave">Back to the caves</button></div>';
  }

  /* ----- the trophy shelf: his own brilliant and great moves ----- */
  let trophy = null;
  const cup = (kind, big) => '<svg class="cup' + (big ? ' big' : '') + '" viewBox="0 0 80 84" aria-hidden="true"><g fill="none" stroke="' + (kind === 'brilliant' ? '#D99A00' : '#8FA6AD') + '" stroke-width="6"><path d="M20 18H8c0 16 6 24 17 26M60 18h12c0 16-6 24-17 26"/></g><path d="M18 8h44v20c0 18-9 28-22 28S18 46 18 28z" fill="' + (kind === 'brilliant' ? '#FFC93C' : '#D5E3E6') + '"/><path d="M35 54h10v12H35z" fill="' + (kind === 'brilliant' ? '#D99A00' : '#8FA6AD') + '"/><rect x="22" y="65" width="36" height="12" rx="4" fill="' + (kind === 'brilliant' ? '#A86F00' : '#5F777E') + '"/><text x="40" y="38" text-anchor="middle" font-size="24" font-weight="700" fill="' + (kind === 'brilliant' ? '#5B3A00' : '#22424A') + '">' + (kind === 'brilliant' ? '!!' : '!') + '</text></svg>';
  const dated = (d) => { const m = /^(\d+)-(\d+)-(\d+)$/.exec(d); return m ? +m[3] + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m[2] - 1] + ' ' + m[1] : ''; };
  const TITLE = { brilliant: 'Brilliant', great: 'Great' };
  function drawShelf() {
    const crowns = api.gold.weeks(), list = trophies(), n = (k) => list.filter((t) => t.kind === k).length;
    out.innerHTML = top() + (crowns.length ? '<h2 class="h-title">My golden crowns</h2><div class="h-crowns">' + crowns.map(([w, x]) => '<div class="h-crown"><span aria-hidden="true">👑</span><b>' + TARGETS[x.theme].name + '</b><small>' + dated(w) + '</small></div>').join('') + '</div>' : '') + '<h2 class="h-title">My trophies</h2><p class="h-count">' + ['brilliant', 'great'].filter(n).map((k) => n(k) + ' ' + k + ' move' + (n(k) === 1 ? '' : 's')).join(' and ') + ', all played by you!</p><div class="h-shelf">' +
      list.map((t) => '<button type="button" class="h-cup" data-trophy="' + esc(t.id) + '">' + cup(t.kind) + '<b>' + esc(t.san) + '</b><small>' + TITLE[t.kind] + '</small></button>').join('') + '</div><p class="h-count">Tap a trophy to see your move again.</p><div class="h-row"><button class="h-btn" type="button" data-hunt="cave">Back to the caves</button></div>';
  }
  function showTrophy(id) {
    const t = trophies().find((x) => x.id === id);
    if (!t) return;
    clearTimeout(timer);
    trophy = { t, played: false }; page = 'trophy';
    drawTrophy();
    window.scrollTo(0, 0);
    timer = setTimeout(() => { if (page === 'trophy' && trophy && trophy.t === t) { trophy.played = true; drawTrophy(); play('move'); } }, 1100);
  }
  function drawTrophy() {
    const { t, played } = trophy, c = new Chess(t.fen), from = t.uci.slice(0, 2), to = t.uci.slice(2, 4);
    if (played) c.move({ from, to, promotion: t.uci[4] });
    out.innerHTML = '<div class="h-fight"><div class="h-foe"><div>' + cup(t.kind, true) + '</div><div class="h-bubble ok" aria-live="polite"><em>' + TITLE[t.kind] + ' move ' + (t.kind === 'brilliant' ? '!!' : '!') + '</em>' + (played ? 'You played <b>' + esc(t.san) + '</b>. ' + (t.kind === 'brilliant' ? 'You offered a piece, and it worked!' : 'It was the only good move, and you found it!') : 'Remember this one? Watch…') + '</div></div>' +
      '<div class="board" id="trophyBoard">' + boardHtml(c.fen(), t.color === 'black', null, null, played ? [from, to] : null, null) + '</div><p class="h-help">Move ' + t.move + (dated(t.date) ? '<br>' + dated(t.date) : '') + '</p>' +
      '<div class="h-row"><button class="h-btn sun" type="button" data-trophy="' + esc(t.id) + '">Watch again</button><button class="h-btn sky" type="button" data-hunt="shelf">My trophies</button></div></div>';
  }

  /* ----- the hunt itself ----- */
  const need = (x) => (x.gave ? 2 : { small: 1, legend: 3 }[x.size] || 2), moves = (n) => n + ' move' + (n === 1 ? '' : 's');   // the bigger the monster, the more good moves it takes
  const spoilt = new Set();   // golden monsters met before with a clue or a miss: running away doesn't make the next try the first
  const LOOK = 8000;   // golden caves: this long to look before the pieces can be touched
  function begin(id, golden) {
    arrived = 0;
    const x = caught[id] ? { id, ...caught[id] } : [mine(), ...family].flatMap((p) => all(p)).find((y) => y.id === id);
    if (!x) return;
    if (api.limit.closed() || api.gate.asleep()) { page = 'cave'; draw(); window.scrollTo(0, 0); return; }
    const mate = golden ? null : second(x), did = mate && halfway()[id];
    fight = { m: x, mate, part: did ? 2 : 1, again: !!caught[id], back: isOut(id), golden: !!golden, most: did ? did.most : 0, misses: did ? did.misses : 0, base: did ? did.need : 0, done: false, party: false };
    pose(did ? mate : x);
    window.scrollTo(0, 0);
  }
  // Puts a puzzle on the board: the monster's own, or the second one
  function pose(x) {
    const f = fight, golden = f.golden, two = f.part === 2;
    Object.assign(f, { x, fen: x.fen, sel: null, targets: null, last: null, hint: null, hints: 0, got: false, from: null, looking: false, ready: null, wait: false, mood: '', say: two && !x.gave ? 'Puzzle two! ' + (x.whose || 'You') + ' played ' + x.san + ' here. Find a better move and I am yours!' : golden ? 'Look first! ' + TARGETS[api.gold.now().theme].tip : f.back && !two ? 'Hee hee, I escaped! Do you still remember how to catch me?' : x.gave ? 'Hee hee! ' + (x.whose || 'You') + ' played ' + x.san + '. Now pretend to be me. ' + askOf(x.gave, 'I') : rhyme(x.id, x.san), cls: '', fresh: !two });
    const p = x.prev || api.before(x.id, x.whose ? (family.find((y) => y.name === x.whose) || { games: [] }).games : undefined);
    // The first move is the one missed in the game; for the bigger monsters the engine's best answer follows, and then the next
    f.goal = { fen: x.fen, best: x.best, played: x.played, before: x.before, mateMissed: x.mateMissed, t: x.t }; if (x.gave) f.goal = { ...x.gave }; f.step = 1; f.need = need(x);
    const c = new Chess(x.fen);
    if (f.need > 1 && !x.gave) try { c.move({ from: x.best.slice(0, 2), to: x.best.slice(2, 4), promotion: x.best[4] }); f.ready = { fen: c.fen(), next: api.follow(x.color, c.fen()).catch(() => null) }; } catch (e) { /* worked out when it is needed */ }
    if (p) { x.prev = p; f.from = [p.from, p.to]; f.fen = p.fen; f.wait = true; }
    if (x.gave) { f.from = [x.played.slice(0, 2), x.played.slice(2, 4)]; f.fen = x.fen; f.wait = true; }   // it starts with the player's own move
    if (golden) { f.looking = true; f.wait = true; setTimeout(() => { if (fight !== f || page !== 'fight') return; f.looking = false; if (f.fen === x.fen) f.wait = false; speak('Now it\'s your turn. What did you see?', '', ''); }, LOOK + (p ? 900 : 0)); }
    page = 'fight';
    draw();
    fight.fresh = false;
    if (p || x.gave) timer = setTimeout(() => { if (fight === f && page === 'fight') { f.fen = f.goal.fen; f.last = f.from; f.wait = !!f.looking; board(); play('move'); } }, x.gave ? 1500 : 900);
  }
  function drawFight() {
    const f = fight, x = f.x, m = f.m, left = 3 - f.hints, past = f.part === 2 || f.halved;
    out.innerHTML = '<div class="h-fight"><div class="h-foe"><div class="' + (f.fresh ? 'enter' : f.mood === 'cheeky' ? 'shake' : '') + '">' + drawMonster(m.id, m.size, f.mood) + '</div><div class="h-bubble ' + f.cls + '" aria-live="polite"><em>' + nameOf(m.id) + '</em><span id="huntSay">' + esc(f.say) + '</span></div></div>' +
      (f.mate ? '<div class="h-pair" role="img" aria-label="Puzzle ' + f.part + ' of 2"><i class="' + (past ? 'did' : 'now') + '">' + (past ? '✓ ' : '') + 'Puzzle 1</i><i class="' + (f.done ? 'did' : f.part === 2 ? 'now' : '') + '">' + (f.done ? '✓ ' : '') + 'Puzzle 2</i></div>' : '') +
      (f.looking ? '<div class="h-look2"><span>👀 Look first…</span><i></i></div>' : '') + (f.need > 1 ? '<div class="h-steps" role="img" aria-label="Move ' + f.step + ' of ' + f.need + '">' + Array.from({ length: f.need }, (_, k) => { const did = f.done || k + 1 < f.step || (f.got && k + 1 === f.step); return '<i class="' + (did ? 'did' : k + 1 === f.step ? 'now' : '') + '">' + (did ? '✓' : k + 1) + '</i>'; }).join('') + '</div>' : '') + '<div class="board" id="huntBoard"></div>' +
      '<div class="h-row"><button class="h-btn sun" type="button" data-hunt="hint"' + (left < 1 || f.done ? ' disabled' : '') + '>🔦 ' + (left > 1 ? 'Clue' : left === 1 ? 'Show me' : 'Play it!') + '</button><button class="h-btn sky" type="button" data-hunt="cave">Run away</button></div>' +
      '<p class="h-help">' + (f.goal.danger ? (x.whose ? esc(x.whose) : 'You') + ' just played <b>' + esc(x.san) + '</b> (marked on the board).<br>' : f.step > 1 && !x.gave ? 'The monster just played <b>' + esc(f.goal.reply.san) + '</b> (marked on the board).<br>' : x.prev ? esc(x.opp) + ' just played <b>' + esc(x.prev.san) + '</b> (marked on the board).<br>' : '') + '<b>' + (f.goal.danger ? 'Be the monster! ' + askOf(f.goal, 'it') : x.gave ? 'Find a safer move!' : f.need === 1 ? 'Find a better move' + (f.mate && f.part === 1 ? '!' : ' to catch it!') : f.step === 1 ? 'Find a better move!' : f.step < f.need ? 'Now find your next move!' : f.mate && f.part === 1 ? 'One more good move!' : 'One more good move to catch it!') + '</b><br>' + (f.goal.danger ? 'The monster is ' + (x.color === 'white' ? 'black' : 'white') : 'You are ' + x.color) + '. ' + (x.whose ? esc(x.whose) + '\u2019s' : 'Your') + ' game v ' + esc(x.opp) + '.</p>' + (f.party ? party() : '') + '</div>';
    board();
  }
  function party() {
    const f = fight, x = f.m;
    return '<div class="h-party" role="dialog" aria-label="Caught"><div class="confetti" aria-hidden="true">' + Array.from({ length: 26 }, (_, i) => '<i style="--x:' + (i * 3.9) + '%;--d:-' + (i * 7 % 26) * 100 + 'ms;--c:' + ['#FFC93C', '#1FC7C1', '#FF9A73', '#FFFFFF', '#0FA3A8'][i % 5] + '"></i>').join('') + '</div>' +
      '<div class="h-win">' + drawMonster(x.id, x.size, 'happy') + '<h2>' + (f.golden ? (f.first ? '⭐ First time!' : 'Golden catch!') : f.back ? 'Caught again!' : f.again ? 'You did it again!' : 'Caught!') + '</h2>' + stars(f.stars) + '<p>' + esc(f.why) + '</p><p>' + (f.back ? (friend(caught[x.id]) ? nameOf(x.id) + ' is your friend for good! 💛' : 'It won\'t get out again for a while.') : f.again ? nameOf(x.id) + ' is impressed.' : nameOf(x.id) + ' is yours!') + '</p>' + (f.golden ? '<p class="up gold">' + (!f.gold ? '👑 That\'s all of them! You win the ' + TARGETS[api.gold.now().theme].name + ' crown!' : f.first && api.limit.left() != null ? '+1 extra monster for thinking first!' : 'Golden caves left: ' + f.gold) + '</p>' : '') + (x.t || x.gave ? '<p class="tg">🎯 Target ' + TARGETS[x.t || x.gave.t].no + ': ' + TARGETS[x.t || x.gave.t].name + '</p>' : '') + (x.gave ? '<p>Before you move, ask: what can they take now?</p>' : '') + (f.up ? '<p class="up">New badge: ' + rank().icon + ' ' + f.up + '!</p>' : '') +
      (api.limit.closed() ? '<p>🌙 That was the last one for now!</p>' : '') + '<div class="h-row"><button class="h-btn" type="button" data-hunt="cave">' + (api.limit.closed() ? 'All done!' : 'Hunt again!') + '</button><button class="h-btn sky" type="button" data-hunt="album">My monsters</button></div></div></div>';
  }
  function board() { const f = fight; $('huntBoard').innerHTML = boardHtml(f.fen, f.x.color === 'black', f.sel, f.targets, f.last, f.hint); }
  function speak(text, cls, mood) { fight.say = text; fight.cls = cls || ''; fight.mood = mood || ''; drawFight(); }
  function clue() {
    const f = fight, g = f.goal, b = g.best, c = new Chess(g.fen), p = c.get(b.slice(0, 2));
    if (f.wait) return;
    if (f.golden) spoilt.add(f.x.id);
    f.hints++; f.most = Math.max(f.most, f.hints); f.fen = g.fen; f.last = f.from || null; f.sel = null; f.targets = null;
    if (f.hints === 1) { f.hint = null; speak('Clue: ' + (g.t && !g.mateMissed ? TARGETS[g.t].clue + ' U' : 'u') + 'se ' + (g.danger ? 'my ' : 'your ') + (PIECE[p.type] || 'king') + (g.mateMissed ? '. There is a checkmate coming!' : '.'), '', ''); }
    else if (f.hints === 2) { f.hint = [b.slice(0, 2)]; speak('Clue: it\'s this one! Where should it go?', '', ''); }
    else { f.hint = [b.slice(0, 2), b.slice(2, 4)]; speak('It goes here. Now you play it!', '', ''); }
  }
  // Why the move is good, in a few words
  function why(done, fenAfter) {
    const c = new Chess(fenAfter);
    if (c.isCheckmate()) return 'Checkmate!';
    if (fight.x.gave && !done.captured) return 'Much safer! You stopped my trick.';
    if (fight.goal.mateMissed) return 'That leads to checkmate!';
    if (done.captured && done.captured !== 'p') return 'You take the ' + PIECE[done.captured] + '!';
    if (c.inCheck()) return 'Check! That keeps them busy.';
    return ['That\'s a strong move!', 'Well spotted!', 'Much better!'][fight.x.id.length % 3];
  }
  async function tap(sq) {
    const f = fight;
    if (f.done || f.wait) return;
    const c = new Chess(f.fen);
    if (f.sel && f.targets && f.targets[sq]) {
      const mv = f.targets[sq], x = f.x, g = f.goal, promo = mv.promotion ? (g.best.slice(0, 4) === mv.from + mv.to && g.best[4] ? g.best[4] : 'q') : undefined;
      const done = c.move({ from: mv.from, to: mv.to, promotion: promo }), uci = done.from + done.to + (done.promotion || ''), after = c.fen();
      f.fen = after; f.sel = null; f.targets = null; f.last = [done.from, done.to]; f.hint = null; f.wait = true;
      board();
      let good = uci === g.best, close = false;
      if (!good && uci !== g.played) {
        $('huntSay').textContent = 'Hmm, let me think…';
        let lost = false;
        try { const r = await api.judge(g, x.color, after); good = r.ok; close = !!r.close; } catch (e) { lost = true; }
        if (fight !== f || page !== 'fight') return;   // left meanwhile
        if (lost) { f.fen = g.fen; f.last = f.from || null; f.wait = false; speak('I couldn\'t check that move. Try again!', '', ''); return; }   // no engine: not a miss
      }
      if (good) return g.danger ? stopIt(done) : f.step < f.need ? answer(done, after) : win(done, after);
      f.misses++; if (f.golden) spoilt.add(x.id);
      play('miss');
      speak(g.danger ? (close ? 'Ooh, nice! But I have something even better. Look again!' : ['Nope, my trick is sneakier than that!', 'Hee hee, not that one! Look again.', 'Not my trick! Which move would hurt?'][f.misses % 3]) : uci === g.played ? (x.whose ? 'Ha! That\'s what ' + x.whose + ' played! Try something better!' : 'Ha! That\'s what you played last time. Try something new!') : ['Nope, not that one! Try again.', 'Hee hee, missed me! Have another go.', 'Close! But I\'m still here.'][f.misses % 3], 'no', 'cheeky');
      timer = setTimeout(() => { if (fight === f && page === 'fight' && !f.done) { f.fen = g.fen; f.last = f.from || null; f.wait = false; f.mood = ''; drawFight(); } }, 1500);
      return;
    }
    const p = c.get(sq);
    if (p && p.color === c.turn()) { f.sel = sq; f.targets = {}; for (const m of c.moves({ square: sq, verbose: true })) f.targets[m.to] = m; } else { f.sel = null; f.targets = null; }
    board();
  }
  function stopIt(done) {   // the trick is found: back to before the move that allowed it, for a safer one
    const f = fight, x = f.x;
    f.wait = true; f.got = true;
    speak('Grr, you found my trick! I can ' + trickOf(f.goal, done) + '. Now go back and stop me!', 'ok', 'ouch');
    play('move');
    timer = setTimeout(() => {
      if (fight !== f || page !== 'fight') return;
      f.goal = { fen: x.fen, best: x.best, played: x.played, before: x.before, mateMissed: x.mateMissed, t: null }; f.step++; f.got = false; f.hints = 0; f.hint = null; f.sel = null; f.targets = null;
      f.from = x.prev ? [x.prev.from, x.prev.to] : null; f.fen = x.fen; f.last = f.from; f.wait = false;
      speak('We\'re back in time! ' + (x.whose || 'You') + ' played ' + x.san + ' here. What is safer?', '', '');
      play('move');
    }, 2600);
  }
  async function answer(done, after) {   // a good move, but not the last one needed: the monster plays back
    const f = fight, x = f.x, here = () => fight === f && page === 'fight', said = why(done, after);
    f.wait = true;
    const wait = new Promise((ok) => { timer = setTimeout(ok, 1600); }), coming = f.ready && f.ready.fen === after ? f.ready.next : api.follow(x.color, after).catch(() => null);
    if (new Chess(after).isGameOver()) return win(done, after);
    f.got = true;
    speak('Ouch! ' + said + ' But I\'m still here… my turn!', 'ok', 'ouch');
    play('move');
    const next = await coming;
    if (!here()) return;
    if (!next) return win(done, after);   // nothing left to find: the one move was enough
    await wait;
    if (!here()) return;
    f.goal = { ...next, played: null }; f.step++; f.got = false; f.hints = 0; f.hint = null; f.sel = null; f.targets = null;
    f.from = [next.reply.from, next.reply.to]; f.fen = next.fen; f.last = f.from; f.wait = false;
    speak(['Ha! I play ', 'Take that! ', 'Grrr! I play '][(x.id.length + f.step) % 3] + next.reply.san + '. What will you do now?', '', '');
    play('move');
  }
  // The first of its two puzzles is right: that is kept, and the second one comes at once
  function halve(done, after) {
    const f = fight, kept = halfway();
    kept[f.m.id] = { most: f.most, misses: f.misses, need: f.need };
    store.set('halfway', kept);
    if (!f.x.whose) api.solved(f.x.id);
    f.base = f.need; f.got = true; f.halved = true; f.wait = true;
    speak(why(done, after) + ' One down! One more puzzle and I\'m yours!', 'ok', 'ouch');
    play('win');
    clearTimeout(timer);
    timer = setTimeout(() => { if (fight !== f || page !== 'fight') return; f.part = 2; f.halved = false; pose(f.mate); }, 2600);
  }
  function win(done, after) {
    if (fight.mate && fight.part === 1) { halve(done, after); return; }
    const f = fight, x = f.m, y = f.part === 2 ? f.mate : null, before = rank().name, had = caught[x.id];
    f.done = true; f.wait = false;
    f.stars = f.most >= 2 ? 1 : f.most === 1 || f.misses > f.need + f.base ? 2 : 3;
    const { id, again, back, old, part, ...keep } = x, t = Date.now(), struggled = f.most >= 2;   // the clues showed him which piece, or more: see it again soon
    let lvl = had ? had.lvl || 0 : 0, due = had && !friend(had) ? dueOf(had) : t + GAPS[0] * DAY;
    if (f.back) { if (!struggled) lvl++; due = lvl >= GAPS.length ? 0 : t + (struggled ? GAPS[0] : GAPS[lvl]) * DAY; }
    caught[id] = { ...keep, stars: Math.max(f.stars, had ? had.stars : 0), at: had ? had.at : t, lvl, due, seen: f.back || !had ? t : had.seen || had.at };
    if (y && !y.old) { const { id: its, ...rest } = y; caught[its] = { ...rest, part: id, stars: f.stars, at: rest.at || t, lvl: 0, due: 0, seen: t }; caught[id].mate = its; }
    const kept = halfway(); if (kept[id]) { delete kept[id]; store.set('halfway', kept); }
    store.set('monsters', caught);
    f.first = f.golden && !f.most && !f.misses && !spoilt.has(id);
    if (f.golden) f.gold = api.gold.won(id, f.first); else api.limit.count();   // golden ones don't use up the hunt
    for (const z of [x, y]) if (z && !z.whose) api.solved(z.id);
    const now = rank().name;
    f.why = why(done, after); f.up = now !== before ? now : '';
    speak(f.why, 'ok', 'ouch');
    clearTimeout(timer);
    timer = setTimeout(() => {   // let him see his move on the board first
      if (fight !== f || page !== 'fight') return;
      f.party = true;
      drawFight();
      play('win');
    }, 900);
  }

  /* ----- sound: a few soft notes, made here ----- */
  let audio = null;
  const sound = () => store.get('sound', true) !== false;
  function play(what) {
    if (!sound()) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      const notes = what === 'win' ? [523, 659, 784, 1047] : what === 'move' ? [392] : [262, 208];
      notes.forEach((hz, i) => {
        const o = audio.createOscillator(), v = audio.createGain(), t = audio.currentTime + i * 0.11;
        o.type = what === 'win' ? 'triangle' : 'sine'; o.frequency.value = hz;
        v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(0.12, t + 0.02); v.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
        o.connect(v).connect(audio.destination); o.start(t); o.stop(t + 0.25);
      });
    } catch (e) { /* no sound here */ }
  }

  out.onclick = (e) => {
    const sq = e.target.closest('[data-sq]'), pick = e.target.closest('[data-pick]'), won = e.target.closest('[data-trophy]'), gold = e.target.closest('[data-golden]'), who = e.target.closest('[data-whose]'), b = e.target.closest('[data-hunt]');
    if (who) { whose = who.getAttribute('data-whose'); skip = 0; draw(); return; }
    if (gold) { const id = gold.getAttribute('data-golden'), g = goldenOnes(), x = g && g.list.find((y) => y.id === id); begin(id, !!x && !x.got); return; }
    if (won) { showTrophy(won.getAttribute('data-trophy')); return; }
    const vid = e.target.closest('[data-video]');
    if (vid) { api.videos.seen(vid.getAttribute('data-video')); return; }
    if (sq) { if (page === 'fight') tap(sq.getAttribute('data-sq')); return; }
    if (pick) { begin(pick.getAttribute('data-pick')); return; }
    if (!b) return;
    const what = b.getAttribute('data-hunt');
    if (what === 'sound') { store.set('sound', !sound()); if (sound()) play('win'); draw(); }
    else if (what === 'leave') { page = 'cave'; fight = null; api.leave(); }
    else if (what === 'ask') { asking = true; wrong = ''; draw(); $('huntKey').focus(); }
    else if (what === 'plain') { plain = true; draw(); }
    else if (what === 'golden') { plain = false; draw(); window.scrollTo(0, 0); }
    else if (what === 'swap') { skip += 3; draw(); }
    else if (what === 'hint') clue();
    else if (what === 'search') { api.search(); draw(); }
    else if (what === 'setup') api.setup();
    else { clearTimeout(timer); page = what; fight = trophy = null; draw(); window.scrollTo(0, 0); }
  };
  meet();
  window.huntNow = () => (page === 'fight' ? { monster: fight.m.id, puzzle: fight.x.id, best: fight.goal.best, wait: fight.wait } : null);   // for the tests
  return { of: (ids) => { const list = all(mine()).filter((x) => ids.some((g) => x.id.startsWith(g + ':'))); return { all: worth(list.length), left: worth(list.filter((x) => !caught[x.id]).length) }; },   // the monsters of these games: how many, and how many still hiding
    golden: () => { if (page === 'cave' && document.body.classList.contains('hunting')) draw(); }, family: meet, hiding: () => all(mine()).filter((x) => !caught[x.id]).map((x) => x.id.replace(/:o(\d+)$/, ':$1')), news: (n) => { arrived = worth(n); if (page === 'cave') draw(); }, playing: () => page === 'fight', draw: () => { if (page !== 'fight' && !(document.activeElement && document.activeElement.id === 'huntKey' && (api.limit.closed() || api.gate.asleep()))) draw(); }, progress: (did, n) => { const s = $('huntStatus'); if (s) s.textContent = 'Looking for monsters… ' + did + ' of ' + n + ' games'; } };
}
