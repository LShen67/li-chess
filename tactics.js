// Why does a line win? It plays the engine's line through, finds the piece the line really wins, and works out why that piece
// couldn't be saved: that is the tactical target (targets.js). The rules were worked out on 120,000 puzzles from Lichess's open
// database and on engine lines like the app's own, and marked on others that were kept aside (see README.md).

/* ----- a small, fast board: 64 squares from a1 (0) to h8 (63); 1 to 6 is a white pawn, knight, bishop, rook, queen, king; black is negative ----- */
const V = [0, 1, 3, 3, 5, 9, 0], W = [0, 1, 3, 3, 5, 9, 100], WAYS = [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, -1], [1, -1], [-1, 1]];   // way ^ 1 is the opposite way
const RAY = [], HOP = [], STEP = [];   // from every square: the squares in each of the eight ways, a knight's hops, a king's steps
for (let s = 0; s < 64; s++) {
  const f = s & 7, r = s >> 3, on = (x, y) => x >= 0 && x < 8 && y >= 0 && y < 8, one = (list) => list.filter(([x, y]) => on(f + x, r + y)).map(([x, y]) => s + x + 8 * y);
  RAY.push(WAYS.map(([x, y]) => { const out = []; for (let k = 1; on(f + x * k, r + y * k); k++) out.push(s + k * (x + 8 * y)); return out; }));
  HOP.push(one([[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]])); STEP.push(one(WAYS));
}
const TYPE = { p: 1, n: 2, b: 3, r: 4, q: 5, k: 6 };
const sq = (t) => t.charCodeAt(0) - 97 + 8 * (t.charCodeAt(1) - 49);
function read(fen) {
  const [rows, turn, , ep] = fen.split(' '), b = new Int8Array(64);
  rows.split('/').forEach((row, i) => { let f = 0; for (const x of row) { if (x >= '1' && x <= '8') { f += +x; continue; } const t = TYPE[x.toLowerCase()]; b[8 * (7 - i) + f++] = x === x.toLowerCase() ? -t : t; } });
  return { b, c: turn === 'w' ? 1 : -1, ep: ep && ep !== '-' ? sq(ep) : -1 };
}
const slides = (t, w) => t === 5 || t === (w < 4 ? 4 : 3);
function attackers(b, s, c) {   // the squares of side c's pieces that hit square s
  const out = [], f = s & 7, p = s - 8 * c;
  if (p >= 0 && p < 64) { if (f > 0 && b[p - 1] === c) out.push(p - 1); if (f < 7 && b[p + 1] === c) out.push(p + 1); }
  for (const h of HOP[s]) if (b[h] === 2 * c) out.push(h);
  for (let w = 0; w < 8; w++) for (const t of RAY[s][w]) { const x = b[t] * c; if (!x) continue; if (x > 0 && slides(x, w)) out.push(t); break; }
  for (const h of STEP[s]) if (b[h] === 6 * c) out.push(h);
  return out;
}
const hit = (b, s, c) => attackers(b, s, c).length > 0, kingOf = (b, c) => b.indexOf(6 * c);
function tried(b, from, to, fn) {   // fn on the board with that move made
  const a = b[from], x = b[to];
  b[to] = Math.abs(a) === 1 && (to < 8 || to > 55) ? 5 * a : a; b[from] = 0;
  const out = fn(); b[from] = a; b[to] = x;
  return out;
}
// calm: the pieces already giving check, when we only want to know what an exchange is worth once that check is dealt with
const legal = (b, from, to, calm) => { const c = Math.sign(b[from]); return tried(b, from, to, () => { const k = kingOf(b, c); return k < 0 || (calm ? attackers(b, k, -c).every((x) => calm.includes(x)) : !hit(b, k, -c)); }); };
const takers = (b, s, c, calm) => attackers(b, s, c).filter((f) => legal(b, f, s, calm)).sort((x, y) => W[Math.abs(b[x])] - W[Math.abs(b[y])]);   // who can really take there, cheapest first
// What taking on `to` wins if both sides go on taking there while it pays: 3 for a clean knight, 0 for an even trade
function swap(b, from, to, calm) {
  const won = V[Math.abs(b[to])] + (Math.abs(b[from]) === 1 && (to < 8 || to > 55) ? 8 : 0), c = Math.sign(b[from]);
  return tried(b, from, to, () => { const [back] = takers(b, to, -c, calm); return won - (back == null ? 0 : Math.max(0, swap(b, back, to, calm))); });
}
function goes(b, s, ep) {   // where the piece on s can go, checks aside
  const a = b[s], c = Math.sign(a), t = a * c, out = [], f = s & 7;
  if (t === 1) {
    const one = s + 8 * c, r = s >> 3;
    if (one >= 0 && one < 64 && !b[one]) { out.push(one); if (r === (c > 0 ? 1 : 6) && !b[one + 8 * c]) out.push(one + 8 * c); }
    for (const d of [-1, 1]) if (f + d >= 0 && f + d < 8) { const x = one + d; if (x >= 0 && x < 64 && (b[x] * c < 0 || x === ep)) out.push(x); }
  } else if (t === 2 || t === 6) { for (const x of (t === 2 ? HOP : STEP)[s]) if (b[x] * c <= 0) out.push(x); } else for (let w = 0; w < 8; w++) if (slides(t, w)) for (const x of RAY[s][w]) { if (b[x] * c > 0) break; out.push(x); if (b[x]) break; }
  return out;
}
const runs = (b, s, ep = -1) => goes(b, s, ep).filter((to) => legal(b, s, to));
const stuck = (b, c, ep) => { for (let s = 0; s < 64; s++) if (b[s] * c > 0 && runs(b, s, ep).length) return false; return true; };
const mated = (b, c, ep = -1) => { const k = kingOf(b, c); return k >= 0 && hit(b, k, -c) && stuck(b, c, ep); };
const mateNext = (b, c) => { for (let s = 0; s < 64; s++) if (b[s] * c > 0) for (const to of runs(b, s)) if (tried(b, s, to, () => mated(b, -c))) return true; return false; };
function play(p, uci) {   // the position after a move, or null if there is nothing to move
  const from = sq(uci), to = sq(uci.slice(2)), a = p.b[from], c = p.c;
  if (!(a * c > 0) || p.b[to] * c > 0) return null;
  const b = p.b.slice(), t = a * c, m = { from, to, t, took: Math.abs(b[to]), at: to, up: 0 };
  if (t === 1 && to === p.ep && !m.took) { m.took = 1; m.at = to - 8 * c; b[m.at] = 0; }
  b[to] = a; b[from] = 0;
  if (t === 1 && (to < 8 || to > 55)) { const q = TYPE[uci[4]] || 5; b[to] = q * c; m.up = V[q] - 1; }
  if (t === 6 && Math.abs(to - from) === 2) { const right = to > from; b[right ? to - 1 : to + 1] = 4 * c; b[right ? to + 1 : to - 2] = 0; }
  return { m, p: { b, c: -c, ep: t === 1 && Math.abs(to - from) === 16 ? (from + to) / 2 : -1 } };
}

/* ----- what is going on in a position ----- */
const wayTo = (a, b) => { for (let w = 0; w < 8; w++) if (RAY[a][w].includes(b)) return w; return -1; };
const between = (a, x, b) => { const w = wayTo(a, b); return w >= 0 && RAY[a][w].includes(x) && RAY[x][w].includes(b); };
// Is the piece on s stuck in front of its king (sure), or of something worth more that would be lost?
function pinOf(b, s) {
  const c = Math.sign(b[s]);
  let soft = null;
  for (let w = 0; w < 8; w++) {
    const by = RAY[s][w].find((x) => b[x]), at = RAY[s][w ^ 1].find((x) => b[x]);
    if (by == null || at == null || b[by] * c > 0 || !slides(-b[by] * c, w) || b[at] * c <= 0) continue;
    const t = b[at] * c;
    if (t === 6) return { sure: true };
    if (W[t] > W[b[s] * c] && (V[t] > V[-b[by] * c] || !attackers(b, at, c).some((x) => x !== s))) soft = { sure: false };
  }
  return soft;
}
// What side c could win at once if it were its move: { square: how much }
function threats(b, c) {
  const out = {}, k = kingOf(b, -c), calm = k < 0 ? [] : attackers(b, k, c);
  for (let s = 0; s < 64; s++) if (b[s] * c < 0 && b[s] !== -6 * c) { let best = 0; for (const f of takers(b, s, c)) best = Math.max(best, swap(b, f, s, calm)); if (best >= 1) out[s] = best; }
  return out;
}
// Nowhere to go: every move of the piece on s loses it, or as good as
function caught(b, s) {
  const c = Math.sign(b[s]), t = V[b[s] * c];
  return runs(b, s).every((to) => { const got = V[Math.abs(b[to])]; return got < t && tried(b, s, to, () => takers(b, to, -c).some((f) => swap(b, f, to) - got >= 1)); });
}

/* ----- why the line wins ----- */
// The move that led to a position, from the position before it: where it went, and what it took
export function led(fen, uci) { const x = fen && uci ? play(read(fen), uci) : null; return x ? { to: x.m.to, took: x.m.took } : null; }
// Is a move no more than taking back, for something worth as much? was, now: the move before, and this one (led)
export const takesBack = (was, now) => !!(was && now && was.took && now.took && was.to === now.to && V[was.took] >= V[now.took]);
// line: the engine's moves from this position, ours first. before: the move that led here, { to: square, took: piece }, if known.
// Gives { t: the target, sq: the square of the piece it was about }, or null when it isn't one of the seven, or isn't clear.
export function explain(fen, line, before) {
  const P = [read(fen)], M = [], me = P[0].c, foe = -me;   // P[i] is the position before ply i. Ours are the even ones.
  for (const u of line) { const x = play(P[P.length - 1], u); if (!x) break; M.push(x.m); P.push(x.p); }
  if (!M.length) return null;
  const n = M.length, end = P[n], hisKing = (i) => kingOf(P[i].b, foe);
  if (end.c === foe && mated(end.b, foe, end.ep)) return { t: 'king', sq: hisKing(n) };

  // Who is who: every piece is known by the square it started on. A pawn that promotes on the way still counts as a pawn.
  const ID = [Array.from({ length: 64 }, (_, s) => s)], grown = new Set();
  M.forEach((m, i) => { const d = ID[i].slice(); m.id = d[m.from]; m.lost = m.took ? d[m.at] : null; if (m.up) grown.add(m.id); m.worth = m.took ? (grown.has(m.lost) ? 1 : V[m.took]) : 0; d[m.at] = -1; d[m.to] = d[m.from]; d[m.from] = -1; ID.push(d); });
  const spot = (i, id) => ID[i].findIndex((x, s) => x === id && P[i].b[s]);   // where that piece stood before ply i

  // Takings on one square, one after the other, belong together. x: the first piece we won there
  const chains = [], won = [];
  let sum = 0;   // won: what the line has won after each reply
  M.forEach((m, i) => {
    const ours = i % 2 === 0, last = chains[chains.length - 1], gain = ours ? m.worth : -m.worth;
    sum += gain;
    if (!ours) won.push(sum);
    if (!m.took) return;
    if (last && last.end === i - 1 && last.at === m.to) { last.end = i; last.net += gain; if (ours && last.x == null) { last.x = m.lost; last.type = m.took; } } else chains.push({ i, end: i, at: m.to, net: gain, x: ours ? m.lost : null, type: ours ? m.took : 0 });
  });
  if (end.c === foe) {   // it stops on our move: allow for what can be taken back
    const back = threats(end.b, foe), most = Math.max(0, ...Object.values(back)), last = chains[chains.length - 1];
    won.push(sum - most);
    if (last && last.end === n - 1) last.net -= Math.min(most, back[last.at] || 0);
  }
  // Taking back what was just taken wins nothing by itself. A second threat made by that very move still counts.
  const back = takesBack(before, M[0]);
  const debt = before && before.took ? Math.min(V[before.took], threats(P[0].b, me)[before.to] || 0) : 0;
  for (const k of chains) if (debt && k.x === before.to) k.net -= debt;

  // The piece that has just moved to `to` hits two things that matter by itself, from a square where it can't simply be taken
  const pair = (a, to) => {
    const v = W[Math.abs(a[to])];
    if (takers(a, to, foe).some((f) => swap(a, f, to) >= 1)) return false;
    let two = 0;
    for (let x = 0; x < 64; x++) if (a[x] * foe >= 2 && attackers(a, x, me).includes(to) && (W[a[x] * foe] > v || (!attackers(a, x, foe).length && !attackers(a, to, foe).includes(x)))) two++;
    return two >= 2;
  };
  const double = (i) => M[i].t !== 6 && pair(P[i + 1].b, M[i].to);
  const checks = (i) => attackers(P[i + 1].b, hisKing(i + 1), me);
  // An attack on the king: check after check, or threats of mate, with the pieces still there to do it; or a sacrifice right beside him
  const attack = () => {
    if (P[0].b.filter((x) => Math.abs(x) >= 2 && Math.abs(x) <= 5).length < 5) return null;
    let force = 0;
    for (let i = 0; i < Math.min(n, 7); i += 2) if (checks(i).length || mateNext(P[i + 1].b, me)) force++;
    const m = M[0], a = P[1].b, beside = STEP[hisKing(0)].includes(m.to) && m.took && checks(0).length;
    return force >= 3 || (beside && (force >= 2 || takers(a, m.to, foe).some((f) => swap(a, f, m.to) - m.worth >= 1))) ? { t: 'king', sq: hisKing(0) } : null;
  };
  // Does our move at ply i leave the other side no time: a check, a taking, a threat of mate or against the piece we are after,
  // or (not too far ahead) against any piece?
  const forcing = (i, k) => {
    const a = P[i + 1].b;
    if (M[i].took || checks(i).length) return true;
    const p = threats(P[i].b, me), t = threats(a, me);
    return t[spot(i + 1, k.x)] >= 2 || (k.i <= 4 && Object.keys(t).some((x) => t[x] >= 2 && !(p[x] >= t[x]))) || mateNext(a, me);
  };

  // The piece it is about: worth the most, and the sooner the better, above all if we can simply take it. It must stay won for
  // the next replies, or be worth two pawns or more (the far end of a line is guesswork), and every move on the way there must
  // force the reply. Once we have promoted, it is the new queen that wins things.
  const crown = M.findIndex((m, i) => i % 2 === 0 && m.up);
  const key = chains.filter((k) => k.net >= 1 && k.x != null && (crown < 0 || k.end <= crown))
    .map((k) => ({ ...k, w: k.net * 0.7 ** (k.i >> 1) * (k.i || swap(P[0].b, M[0].from, M[0].to) < 1 ? 1 : 1.7), firm: Math.min(...won.slice(k.end >> 1, (k.end >> 1) + 2)) - debt >= 1 }))
    .filter((k) => k.firm || (k.net >= 2 && k.i <= 4)).sort((x, y) => y.w - x.w)
    .find((k) => { if (back && k.i !== 2) return false; for (let i = 0; i <= k.i - 2; i += 2) if (!forcing(i, k)) return false; return true; });
  if (!key) return double(0) ? { t: 'fork', sq: M[0].to } : back ? null : attack();
  let loose = false;   // a loose explanation gives way to a real attack
  const found = reason();
  return (key.i > 2 && (!found || loose) && attack()) || found;

  function reason() {
    const X = key.x, piece = key.type >= 2 && !grown.has(X), late = key.i > 2;
    // Did it only work because a pinned piece couldn't take ours?
    const held = [...new Set([0, key.i < 2 ? 0 : key.i % 2 ? key.i - 1 : key.i - 2])].some((i) => {
      const b = P[i + 1].b, s = M[i].to, ours = V[Math.abs(b[s])];
      if (Math.abs(b[s]) === 6 || takers(b, s, foe).some((f) => swap(b, f, s) >= 1)) return false;
      return attackers(b, s, foe).some((f) => { const pin = !legal(b, f, s) && pinOf(b, f); return pin && pin.sure && (ours > V[Math.abs(b[f])] || !hit(b, s, me)); });
    });
    // How far to trust a rule. ANY: also when only a pawn falls. NEAR: a pawn only if it falls soon. Without either: pieces
    // only, as a pawn is not what "piece" means here. What doesn't pass is nothing, unless there is an attack on the king.
    const ANY = 2, NEAR = 1;
    const say = (t, s, trust = 0) => (!piece && !held && trust < (late ? ANY : NEAR) ? attack() : { t: held ? 'pin' : t, sq: s });
    const bare = (b, s) => (attackers(b, s, foe).length ? 'weak' : 'unprotected');
    // Does our move at ply i attack that square anew, by itself or by stepping out of the way?
    const anew = (i, s) => { const m = M[i], b = attackers(P[i].b, s, me); return attackers(P[i + 1].b, s, me).some((x) => (x === m.to ? !b.includes(m.from) : !b.includes(x))); };
    const others = (i, s) => { const p = threats(P[i].b, me), a = threats(P[i + 1].b, me); return Math.max(0, ...Object.keys(a).filter((x) => +x !== s && !(p[x] >= 1)).map((x) => a[x])); };
    // Try every reply: can the piece on s be saved, and at what cost? Nothing saves it: trapped. Saving it always loses
    // something else: two threats at once. Or it walks into mate. If there is a good answer: null.
    const defence = (i, s) => {
      const { b, ep } = P[i + 1];
      let mates = 0, costs = 0;
      for (let f = 0; f < 64; f++) if (b[f] * foe > 0) for (const to of runs(b, f, ep)) {
        const got = V[Math.abs(b[to])], r = tried(b, f, to, () => { const t = threats(b, me); return (t[f === s ? to : s] || 0) - got >= 2 ? 'lost' : mateNext(b, me) ? 'mate' : Math.max(0, ...Object.values(t)) - got >= 2 ? 'cost' : 'fine'; });
        if (r === 'fine') return null;
        if (r === 'mate') mates++; else if (r === 'cost') costs++;
      }
      return !(mates + costs) ? (piece ? 'trapped' : null) : mates >= costs ? 'king' : 'fork';
    };

    // An even trade that he can't complete: whatever takes back on s, we then have a fork, or mate, or something its guard has left
    const refused = (b, s, can) => {
      let forks = 0;
      for (const f of can) {
        const then = tried(b, f, s, () => {
          if (mateNext(b, me) || Object.values(threats(b, me)).some((x) => x >= 2)) return 'left';
          for (let x = 0; x < 64; x++) if (b[x] * me > 0 && b[x] * me < 6) for (const to of runs(b, x)) if (tried(b, x, to, () => pair(b, to))) return 'fork';
          return null;
        });
        if (!then) return null;
        if (then === 'fork') forks++;
      }
      return 2 * forks > can.length ? 'fork' : 'weak';
    };
    // Since when could it be taken? j: our move that made it so
    const from = key.i % 2 ? key.i - 1 : key.i - 2;
    let j = from, chased = false;
    if (key.i % 2 === 0) while (j >= 0 && threats(P[j].b, me)[spot(j, X)] >= 1) { if (M[j + 1].id === X) chased = true; j -= 2; }
    if (j < 0) {   // from the start
      const s = spot(0, X), b = P[0].b, m = M[0], a = P[1].b;
      if (!piece && double(0)) return say('fork', s, ANY);
      if (key.i) {   // but something else came first: a second threat, or just the right order
        const at = spot(from + 1, X);
        if (anew(from, at) && (checks(from).length || others(from, at) >= Math.min(3, key.net))) return say('fork', s, ANY);
        loose = true;
        return say(bare(b, s), s);
      }
      const guards = attackers(a, s, foe), can = guards.filter((g) => legal(a, g, s));
      if (!guards.length) return say('unprotected', s);
      if (!can.length) {
        if (checks(0).some((x) => x !== m.to)) return say('fork', s);   // discovered check
        return say(guards.some((g) => Math.abs(a[g]) !== 6) ? 'pin' : 'weak', s, NEAR);   // its guard is pinned; or only the king guards it
      }
      if (swap(b, m.from, m.to) >= 1) return say('weak', s);   // more attackers than defenders, or worth more than what takes it
      if (can.every((g) => pinOf(a, g))) return say('pin', s);
      if (checks(0).length || double(0)) return say('fork', s);
      const why = refused(a, s, can);
      return why ? say(why, s, why === 'fork' ? NEAR : 0) : attack();
    }

    const a = P[j + 1].b, s = spot(j + 1, X), reply = M[j + 1], mv = M[j], check = checks(j), apart = check.some((x) => x !== mv.to);
    if (chased) return check.length ? say('king', s) : piece ? say('trapped', s) : null;
    if (threats(a, me)[s] >= 1) {   // our move attacks it. Why couldn't it be saved?
      const pin = pinOf(a, s), t = a[s] * foe;
      if (pin && pin.sure && t === 5) return say('lineup', s, ANY);   // the queen in front of her king
      if (check.length) return piece ? say('fork', s) : double(j) || (M[key.i].id === mv.id && check.includes(mv.to)) ? say('fork', s, ANY) : say('king', s);
      if (mv.took && attackers(P[j].b, s, foe).includes(mv.at) && attackers(P[j].b, s, me).some((x) => x !== mv.from)) return say('weak', s, NEAR);   // we took its guard
      const other = others(j, s), enough = Math.min(2, key.net);
      if (Math.max(other, mv.worth) >= enough) return say('fork', s, other >= enough ? ANY : 0);
      const w = attackers(a, s, me).includes(mv.to) ? wayTo(mv.to, s) : -1, rear = w >= 0 && slides(Math.abs(a[mv.to]), w) ? RAY[s][w].find((y) => a[y]) : null;
      if (rear != null && W[t] >= 5 && a[rear] * foe >= 2 && W[a[rear] * foe] <= W[t] && (V[a[rear] * foe] > V[Math.abs(a[mv.to])] || attackers(a, rear, foe).every((g) => g === s))) return say('lineup', s, NEAR);   // one behind the other
      if (pin) return say('pin', s, pin.sure ? NEAR : 0);
      if (piece && caught(a, s)) return say('trapped', s);
      if (mateNext(a, me)) return say('fork', s, NEAR);
      if (double(j)) return say('fork', s, ANY);
      if (attackers(a, s, me).some((x) => between(x, mv.from, s))) return say('fork', s);   // discovered attack
      const no = defence(j, s);
      if (no) return say(no, s);
      loose = true;
      return !late && key.firm && bare(a, s) === 'unprotected' && anew(j, s) ? say('unprotected', s) : attack();
    }
    if (key.i % 2 === 0) {   // it could only be taken after the reply
      const by = M[key.i].from;
      if (reply.id !== X && between(by, reply.from, key.at)) {   // the one in front left the line
        if (between(by, mv.from, key.at)) return say('fork', s, NEAR);   // and so did ours: a discovered attack
        return W[reply.t] > W[key.type] ? say('lineup', s, NEAR) : say('pin', s);
      }
      if (between(by, mv.from, key.at)) return say('fork', s, NEAR);
      if (reply.id === X) return check.length ? say(double(j) ? 'fork' : 'king', s) : mateNext(a, me) ? say('king', s) : null;
      if (attackers(a, s, foe).includes(reply.from)) return say('weak', s, NEAR);   // its guard was called away
      if (check.length) return say(apart || double(j) ? 'fork' : 'king', s);
      if (mateNext(a, me)) return say('king', s);
      loose = true;
      return !late && key.firm ? say(bare(a, s), s) : attack();
    }
    // it took one of ours, and was taken itself
    if (check.length) return say(apart || double(j) ? 'fork' : 'king', s);
    return mateNext(a, me) ? say('king', s) : attack();
  }
}
