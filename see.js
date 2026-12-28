// Reading a chess diagram from a photo, on this device: where the board is, and what stands on each square. Three
// small networks, trained for this app on made-up pages (tools/see), do the looking; their numbers are in see.bin. Nothing here
// touches the page, so the tests can use it as it is. A picture is { g, w, h }: its greys (0-255) row by row.
export const KEYS = ' KQRBNPkqrbnp';   // what a square can hold, in the networks' order: nothing, White's pieces, Black's

/* ----- the networks ----- */
// see.bin: the length of a list, the list (JSON: name, shape, and for each output how much one step is worth), then the steps
export function unpack(buf) {
  const n = new DataView(buf).getUint32(0, true), list = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), out = {};
  let at = 4 + n;
  const real = (len) => { const a = new Float32Array(buf.slice(at, at + len * 4)); at += len * 4; return a; };
  for (const l of list) {
    const [o, ...rest] = l.shape, per = rest.reduce((a, b) => a * b, 1), scale = real(o), b = real(o), q = new Int8Array(buf, at, o * per), w = new Float32Array(o * per);
    at += o * per;
    for (let k = 0; k < o; k++) for (let i = 0; i < per; i++) w[k * per + i] = q[k * per + i] * scale[k];
    out[l.name] = { w, b, o, i: rest[0] };
  }
  return out;
}
// x: { d, c, h, w }: c layers of h x w numbers. A 3 x 3 filter over all of them, then nothing below zero
function conv(x, f, step) {
  const { c, h, w } = x, W = w + 2, H = Math.ceil(h / step), V = Math.ceil(w / step), pad = new Float32Array(c * W * (h + 2)), out = new Float32Array(f.o * H * V), size = W * (h + 2);
  for (let k = 0; k < c; k++) for (let y = 0; y < h; y++) pad.set(x.d.subarray((k * h + y) * w, (k * h + y + 1) * w), k * size + (y + 1) * W + 1);
  for (let o = 0; o < f.o; o++) {
    const to = out.subarray(o * H * V, (o + 1) * H * V);
    to.fill(f.b[o]);
    for (let k = 0; k < c; k++) {
      const z = (o * c + k) * 9, a = f.w[z], b = f.w[z + 1], d = f.w[z + 2], e = f.w[z + 3], g = f.w[z + 4], i = f.w[z + 5], j = f.w[z + 6], l = f.w[z + 7], m = f.w[z + 8];
      for (let y = 0; y < H; y++) {
        let p = k * size + y * step * W, q = p + W, r = q + W, t = y * V, p0 = pad[p], q0 = pad[q], r0 = pad[r], p1 = pad[p + 1], q1 = pad[q + 1], r1 = pad[r + 1];
        const end = t + V;   // what one place has fetched, the next one uses again: most of the waiting is for this line
        if (step === 1) for (; t < end; t++, p++, q++, r++) { const p2 = pad[p + 2], q2 = pad[q + 2], r2 = pad[r + 2]; to[t] += a * p0 + b * p1 + d * p2 + e * q0 + g * q1 + i * q2 + j * r0 + l * r1 + m * r2; p0 = p1; p1 = p2; q0 = q1; q1 = q2; r0 = r1; r1 = r2; }
        else for (; t < end; t++, p += 2, q += 2, r += 2) { const p2 = pad[p + 2], q2 = pad[q + 2], r2 = pad[r + 2]; to[t] += a * p0 + b * pad[p + 1] + d * p2 + e * q0 + g * pad[q + 1] + i * q2 + j * r0 + l * pad[r + 1] + m * r2; p0 = p2; q0 = q2; r0 = r2; }
      }
    }
    for (let t = 0; t < to.length; t++) if (to[t] < 0) to[t] = 0;
  }
  return { d: out, c: f.o, h: H, w: V };
}
function full(d, f, cut) {   // every number with every other; cut: nothing below zero
  const out = new Float32Array(f.o), n = d.length;
  for (let o = 0; o < f.o; o++) { let s = f.b[o]; for (let i = 0, z = o * n; i < n; i++) s += f.w[z + i] * d[i]; out[o] = cut && s < 0 ? 0 : s; }
  return out;
}
const chain = (x, net, names) => names.reduce((v, [name, step]) => conv(v, net[name], step), x);
function twice(x, y) {   // x at double the size, with y behind it
  const h = x.h * 2, w = x.w * 2, d = new Float32Array((x.c + y.c) * h * w);
  for (let k = 0; k < x.c; k++) for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) d[(k * h + r) * w + c] = x.d[(k * x.h + (r >> 1)) * x.w + (c >> 1)];
  d.set(y.d, x.c * h * w);
  return { d, c: x.c + y.c, h, w };
}

/* ----- taking a look at part of a photo ----- */
// A view of n x n points; where(x, y) says which place in the photo each shows. fine: the places looked at in each point, across
// and down, so that small print doesn't turn to noise. Outside the photo there is only an even grey, after the paper of edged().
function view(pic, n, where, fine) {
  const out = new Float32Array(n * n), { g, w, h, edge = 0, paper } = pic, off = new Uint8Array(n * n);
  let sum = 0, count = 0;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let s = 0, k = 0;
    for (let v = 0; v < fine; v++) for (let u = 0; u < fine; u++) {
      const [px, py] = where(x + (u + 0.5) / fine, y + (v + 0.5) / fine), qx = px - 0.5, qy = py - 0.5;
      if (qx < -0.5 || qy < -0.5 || qx > w - 0.5 || qy > h - 0.5) { if (px > -edge && py > -edge && px < w + edge && py < h + edge) { s += paper; k++; } continue; }
      const x0 = Math.max(0, Math.min(w - 2, Math.floor(qx))), y0 = Math.max(0, Math.min(h - 2, Math.floor(qy))), fx = Math.max(0, Math.min(1, qx - x0)), fy = Math.max(0, Math.min(1, qy - y0)), i = y0 * w + x0;
      s += (g[i] * (1 - fx) + g[i + 1] * fx) * (1 - fy) + (g[i + w] * (1 - fx) + g[i + w + 1] * fx) * fy; k++;
    }
    if (k * 2 >= fine * fine) { out[y * n + x] = s / k; sum += s / k; count++; } else off[y * n + x] = 1;
  }
  const mean = sum / Math.max(1, count);
  let dev = 0;
  for (let i = 0; i < out.length; i++) { out[i] = off[i] ? 0 : out[i] - mean; dev += out[i] * out[i]; }
  dev = Math.sqrt(dev / out.length) + 4;
  for (let i = 0; i < out.length; i++) out[i] /= dev;
  return out;
}
// The same photo with a strip of paper around it. A board that fills a screenshot from side to side looks cut off without one
export const edged = (pic) => ({ ...pic, edge: Math.max(pic.w, pic.h) * 0.04, paper: pic.g.reduce((a, b) => Math.max(a, b), 0) });
// The way from the unit square to a four-sided shape (its corners from the top left, clockwise), as a camera sees it
export function lay(q) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q, sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3, dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2, den = dx1 * dy2 - dx2 * dy1 || 1e-9;
  const g = (sx * dy2 - dx2 * sy) / den, h = (dx1 * sy - sx * dy1) / den, a = x1 - x0 + g * x1, b = x3 - x0 + h * x3, d = y1 - y0 + g * y1, e = y3 - y0 + h * y3;
  return (u, v) => { const z = g * u + h * v + 1; return [(a * u + b * v + x0) / z, (d * u + e * v + y0) / z]; };
}
const wide = (q) => Math.max(...q.map((p, i) => Math.hypot(p[0] - q[(i + 1) % 4][0], p[1] - q[(i + 1) % 4][1])));
const middle = (q) => [0, 1].map((k) => q.reduce((s, p) => s + p[k], 0) / 4);

/* ----- where is the board? ----- */
const N = 192, G = 24;
// Looks at a square part of the photo: the boards that are whole in it, the surest first
function look(net, pic, x0, y0, size) {
  const k = size / N, d = view(pic, N, (x, y) => [x0 + x * k, y0 + y * k], Math.max(1, Math.min(8, Math.ceil(k * 1.2))));
  const a = chain({ d, c: 1, h: N, w: N }, net, [['a0', 2], ['a1', 2], ['a2', 1], ['a3', 2], ['a4', 1]]), b = chain(a, net, [['b0', 2], ['b1', 1]]), c = chain(b, net, [['c0', 2], ['c1', 1], ['c2', 1]]);
  const e = chain(twice(chain(twice(c, b), net, [['d', 1]]), a), net, [['e', 1]]), f = net.h, out = [], at = new Float32Array(9 * G * G);
  for (let o = 0; o < 9; o++) for (let i = 0; i < G * G; i++) { let s = f.b[o]; for (let z = 0; z < f.i; z++) s += f.w[o * f.i + z] * e.d[z * G * G + i]; at[o * G * G + i] = s; }
  const cells = [...Array(G * G).keys()].map((i) => ({ i, p: 1 / (1 + Math.exp(-at[i])) })).filter((z) => z.p > 0.3).sort((m, n) => n.p - m.p);
  for (const { i, p } of cells) {
    const cx = (i % G + 0.5) / G, cy = (Math.floor(i / G) + 0.5) / G, q = [0, 1, 2, 3].map((z) => [x0 + size * (cx + at[(1 + 2 * z) * G * G + i]), y0 + size * (cy + at[(2 + 2 * z) * G * G + i])]);
    const same = out.find((o) => { const m = middle(o.q), n = middle(q); return Math.hypot(m[0] - n[0], m[1] - n[1]) < wide(o.q) * 0.5; });
    if (!same) out.push({ q, p, all: [[q, p]] }); else if (p > same.p * 0.7) same.all.push([q, p]);   // every place in the middle of a board has its own idea of the corners: take them together
  }
  for (const o of out) { const s = o.all.reduce((z, [, p]) => z + p, 0); o.q = o.q.map((_, i) => [0, 1].map((j) => o.all.reduce((z, [q, p]) => z + q[i][j] * p, 0) / s)); delete o.all; }
  return out;
}
// The same board again, from close by: { q, p }, or null if it isn't one after all
export function closer(net, pic, q) {
  const xs = q.map((p) => p[0]), ys = q.map((p) => p[1]), size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) * 1.3, cx = (Math.max(...xs) + Math.min(...xs)) / 2, cy = (Math.max(...ys) + Math.min(...ys)) / 2;
  const m = middle(q), near = look(net, pic, cx - size / 2, cy - size / 2, size).filter((o) => { const n = middle(o.q); return o.p > 0.4 && Math.hypot(m[0] - n[0], m[1] - n[1]) < wide(q) * 0.3; })[0];
  if (!near) return null;
  const to = fit(net, pic, near.q);
  if (pic.edge && to.some(([x, y]) => Math.max(-x, -y, x - pic.w, y - pic.h) > wide(to) / 40)) return null;   // it ends outside the photo: that board is cut off
  return { q: to, p: near.p };
}
// A rough frame, put exactly on the board: laid out flat, a network says how far off each corner is, and once more with the better one
const ROOM = 1.5, F = 128;   // squares of paper to see around it, and points across
export function fit(net, pic, q) {
  for (let n = 0; n < 3; n++) {
    const to = lay(q), all = 8 + 2 * ROOM, d = view(pic, F, (x, y) => to((x / F * all - ROOM) / 8, (y / F * all - ROOM) / 8), Math.max(1, Math.min(8, Math.ceil(wide(q) / 8 * all / F))));
    const o = full(full(chain({ d, c: 1, h: F, w: F }, net, [['g0', 2], ['g1', 2], ['g2', 1], ['g3', 2], ['g4', 1], ['g5', 2], ['g6', 1]]).d, net.ga, true), net.gb);
    const next = [[0, 0], [8, 0], [8, 8], [0, 8]].map(([x, y], i) => to((x + o[i * 2]) / 8, (y + o[i * 2 + 1]) / 8));
    if (next.some((p) => !p.every(Number.isFinite))) return q;
    q = next;
  }
  return q;
}
// Every whole board in the photo, the one that was meant (large, and in the middle) first
export function find(net, pic) {
  const size = Math.max(pic.w, pic.h) + 2 * (pic.edge || 0), x0 = (pic.w - size) / 2, y0 = (pic.h - size) / 2;
  const worth = (o) => { const m = middle(o.q); return o.p * wide(o.q) / size * (1.2 - Math.hypot(m[0] - pic.w / 2, m[1] - pic.h / 2) / size); };
  let list = look(net, pic, x0, y0, size);
  if (!list.some((o) => o.p > 0.5)) {   // perhaps they are small, or the page is long: look at parts of it
    const s = Math.min(pic.w, pic.h), spots = [0, 0.5, 1].map((t) => [(pic.w - s) * t, (pic.h - s) * t, s]);
    for (const [x, y, z] of spots) for (const o of look(net, pic, x, y, z)) if (!list.some((l) => { const m = middle(l.q), n = middle(o.q); return Math.hypot(m[0] - n[0], m[1] - n[1]) < wide(l.q) * 0.5; })) list.push(o);
  }
  return list.sort((a, b) => worth(b) - worth(a));
}

/* ----- what stands on it? ----- */
const SQ = 25.6, EDGE = 3.2, W = 211, S = 32;
// The chances of each thing on each of the 64 squares, row by row from the top left of the diagram
export function squares(net, pic, q) {
  const to = lay(q), k = wide(q) / (8 * SQ), v = view(pic, W, (x, y) => to((x - 0.5 - EDGE) / (8 * SQ), (y - 0.5 - EDGE) / (8 * SQ)), Math.max(1, Math.min(6, Math.ceil(k)))), seen = [];
  const cut = [...Array(8).keys()].map((i) => Math.round(i * SQ));
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    const d = new Float32Array(S * S);
    for (let y = 0; y < S; y++) d.set(v.subarray((cut[r] + y) * W + cut[c], (cut[r] + y) * W + cut[c] + S), y * S);
    seen.push(full(chain({ d, c: 1, h: S, w: S }, net, [['f0', 1], ['f1', 2], ['f2', 1], ['f3', 2], ['f4', 1], ['f5', 2]]).d, net.fa, true));
  }
  const n = seen[0].length, mean = new Float32Array(n), most = new Float32Array(n).fill(-1e9);
  for (const s of seen) for (let i = 0; i < n; i++) { mean[i] += s[i] / 64; if (s[i] > most[i]) most[i] = s[i]; }
  return seen.map((s) => {
    const all = new Float32Array(n * 3);
    all.set(s); all.set(mean, n); all.set(most, n * 2);
    const o = full(full(all, net.fb, true), net.fc), top = Math.max(...o), e = Array.from(o, (x) => Math.exp(x - top)), sum = e.reduce((a, b) => a + b, 0);
    return e.map((x) => x / sum);
  });
}
// From chances to pieces, by what every position has: one king each, and no pawns on the first and last rows
export function settle(chances) {
  const p = chances.map((c, i) => c.map((x, k) => ((k === 6 || k === 12) && (i < 8 || i > 55) ? x * 1e-3 : x))), best = p.map((c) => c.indexOf(Math.max(...c)));
  for (const king of [1, 7]) {
    const have = best.map((k, i) => (k === king ? i : -1)).filter((i) => i >= 0).sort((a, b) => p[b][king] - p[a][king]);
    for (const i of have.slice(1)) best[i] = p[i].map((x, k) => (k === king ? -1 : x)).reduce((m, x, k, a) => (x > a[m] ? k : m), 0);
    if (!have.length) {
      const i = p.map((c, z) => [c[king] / (best[z] === 8 - king ? 1e9 : c[best[z]]), z]).sort((a, b) => b[0] - a[0])[0];
      if (i[0] > 0.02) best[i[1]] = king;   // otherwise there is none, and the person will have to say
    }
  }
  return best.map((k, i) => ({ piece: KEYS[k].trim(), sure: chances[i][k] }));
}
const trust = (list) => list.reduce((s, x) => s + Math.log(x.sure + 1e-6), 0) / Math.max(1, list.length);
// Reads the board inside q. A photo may lie on its side: if its pieces aren't clear, it is tried the other ways up. It is
// the pieces that count: empty squares look sure from any side, and on a board with four pieces there are sixty of them
export function read(net, pic, q) {
  let best = null;
  for (const turn of [0, 1, 3, 2]) {
    const z = q.map((_, i) => q[(i + turn) % 4]), list = settle(squares(net, pic, z)), t = trust(list);
    if (!best || t > best.t) best = { q: z, list, t };
    if (trust(list.filter((x) => x.piece)) > -0.1) break;
  }
  return { q: best.q, trust: Math.exp(best.t), squares: best.list };
}
// Do light and dark squares take turns in this frame, as they should? 1: everywhere; near 0: it isn't 8 by 8, so a row is missing.
// Looks at the corners of the squares, where pieces seldom reach; squares outside the photo don't count
export function even(pic, q) {
  const to = lay(q), { g, w, h } = pic, m = [];
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    let s = 0, n = 0;
    for (const v0 of [0.14, 0.86]) for (const u0 of [0.14, 0.86]) for (let j = -2; j < 3; j++) for (let i = -2; i < 3; i++) {
      const [x, y] = to((c + u0 + i * 0.035) / 8, (r + v0 + j * 0.035) / 8), a = Math.floor(x), b = Math.floor(y);
      if (a >= 0 && b >= 0 && a < w && b < h) { s += g[b * w + a]; n++; }
    }
    m.push(n > 60 ? s / n : null);
  }
  let sum = 0, all = 0;
  for (let i = 0; i < 64; i++) for (const k of [i % 8 < 7 ? i + 1 : -1, i < 56 ? i + 8 : -1]) if (k > 0 && m[i] != null && m[k] != null) { const d = (m[i] - m[k]) * (((i >> 3) + i) % 2 ? -1 : 1); sum += d; all += Math.abs(d); }
  return all ? Math.abs(sum) / all : 0;
}
// A frame around seven rows or columns, because the photo ends there: the frame of the whole board, with one of them outside
export function stretched(pic, q) {
  const to = lay(q), s = wide(q) / 8, off = (a, b) => Math.min(...[a, b].map(([x, y]) => Math.min(x, y, pic.w - x, pic.h - y))) < s * 0.6, k = 8 / 7, out = [];
  for (const [a, b, u0, v0, u1, v1] of [[0, 1, 0, 1 - k, 1, 1], [1, 2, 0, 0, k, 1], [2, 3, 0, 0, 1, k], [3, 0, 1 - k, 0, 1, 1]]) if (off(q[a], q[b])) { const z = [to(u0, v0), to(u1, v0), to(u1, v1), to(u0, v1)], e = even(pic, z); if (z.every((p) => p.every(Number.isFinite))) out.push({ q: z, e }); }
  return out.sort((a, b) => b.e - a.e)[0] || null;
}
// Which squares of a frame lie outside the photo
export const outside = (pic, q) => { const to = lay(q); return Array.from({ length: 64 }, (_, i) => { const [x, y] = to(((i & 7) + 0.5) / 8, ((i >> 3) + 0.5) / 8); return x < 0 || y < 0 || x >= pic.w || y >= pic.h; }); };
// Is the diagram drawn from Black's side? White's pawns stand nearer to White's edge of the board than Black's do
export function fromBlack(list) {
  const rows = (k) => list.map((s, i) => (s.piece === k ? i >> 3 : -1)).filter((r) => r >= 0), mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  let score = 0;
  if (rows('P').length && rows('p').length) score += (mean(rows('p')) - mean(rows('P'))) * Math.min(3, Math.min(rows('P').length, rows('p').length));
  if (rows('K').length && rows('k').length) score += (rows('k')[0] - rows('K')[0]) * 0.4;
  return score > 1.5;
}
// A circle beside the diagram says whose move it is, as in many workbooks: an open one White's ('w'), a filled one Black's ('b').
// It stands next to the first or the last row; one further up or down the side is more likely a hole for a ring binder
export function marker(pic, q) {
  const to = lay(q), { g, w, h } = pic, P = 14;   // points to a square
  const at = (x, y) => { const [px, py] = to(x / 8, y / 8), i = Math.floor(px), j = Math.floor(py); return i < 0 || j < 0 || i >= w || j >= h ? -1 : g[j * w + i]; };   // x, y in squares from the top left corner
  const around = Array.from({ length: 16 }, (_, k) => [Math.cos(k * Math.PI / 8), Math.sin(k * Math.PI / 8)]);
  // How much darker every part of a ring is than all that lies around it (0-1); steps: where to look for its line, in radii
  const ring = (cx, cy, r, steps) => {
    let dark = 0, out = 1e9, light = 1e9, deep = 0;
    for (const [c, s] of around) {
      const o = Math.min(at(cx + c * r * 1.5, cy + s * r * 1.5), at(cx + c * r * 1.7, cy + s * r * 1.7));
      if (o < 60) return null;   // off the photo, or no paper there
      out = Math.min(out, o);
      let e = 1e9;
      for (const f of steps) e = Math.min(e, at(cx + c * r * f, cy + s * r * f));
      dark = Math.max(dark, e);
      if (dark >= out * 0.88) return null;
      const n = at(cx + c * r * 0.5, cy + s * r * 0.5);
      light = Math.min(light, n); deep = Math.max(deep, n);
    }
    const mid = at(cx, cy), open = Math.min(light, mid) > dark + (out - dark) * 0.5, full = Math.max(deep, mid) < dark + (out - dark) * 0.35;
    return open || full ? { gap: (out - dark) / out, side: open ? 'w' : 'b', cx, cy, r } : null;
  };
  const rough = [], better = (a, b) => (b && (!a || b.gap > a.gap) ? b : a);
  for (const [x0, x1] of [[8.3, 10.6], [-2.6, -0.3]]) for (let cy = -0.5; cy <= 8.5; cy += 1 / P) if (cy < 1.4 || cy > 6.6) for (let cx = x0; cx <= x1; cx += 1 / P) for (let r = 0.16; r <= 0.44; r += 0.04) { const o = ring(cx, cy, r, [0.8, 0.9, 1, 1.1, 1.2]); if (o) rough.push(o); }
  rough.sort((a, b) => b.gap - a.gap);
  let best = null;
  for (const c of rough.slice(0, 24)) for (let dy = -0.06; dy < 0.07; dy += 0.02) for (let dx = -0.06; dx < 0.07; dx += 0.02) for (let dr = -0.04; dr < 0.05; dr += 0.01) best = better(best, ring(c.cx + dx, c.cy + dy, c.r + dr, [0.93, 1, 1.07]));   // a nought isn't round enough for this
  return best && best.gap > 0.2 ? best.side : null;
}
