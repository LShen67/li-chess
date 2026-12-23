// Sync between the family's devices, through a private GitHub repository (there is no server of our own). Each device
// holds a key that can reach only that repository. A round is: see what changed there, merge it with what is here, and
// send back anything it was missing. Merging only ever adds (the best stars, the deepest review), so two devices can be
// used at once, or offline, and nobody's progress is overwritten.
const API = 'https://api.github.com/repos/LShen67/li-chess-data/contents/', KEEP = 100;
export const KEY_PAGE = 'https://github.com/settings/personal-access-tokens/new?' + new URLSearchParams({ name: 'Li Chess sync', description: 'Lets Li Chess share progress between our devices', target_name: 'LShen67', expires_in: '366', contents: 'write' });

/* ----- merging: the same answer whichever device does it ----- */
const stable = (o) => (Array.isArray(o) ? '[' + o.map(stable).join(',') + ']' : o && typeof o === 'object' ? '{' + Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + stable(o[k])).join(',') + '}' : JSON.stringify(o ?? null));
function print(o) {   // a short fingerprint of some data
  const s = stable(o); let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36) + s.length.toString(36);
}
const later = (a, b) => (!a ? b : !b ? a : (a.at || 0) !== (b.at || 0) ? ((a.at || 0) > (b.at || 0) ? a : b) : stable(a) >= stable(b) ? a : b);
const union = (a, b, pick) => { const out = { ...(a || {}) }; for (const k of Object.keys(b || {})) out[k] = k in out ? pick(out[k], b[k]) : b[k]; return out; };
const first = (a, b) => (stable(a) >= stable(b) ? a : b);
export const mergeProgress = (a, b) => ({
  user: later(a.user, b.user) || null,
  solved: union(a.solved, b.solved, (x, y) => Math.min(x, y)),
  analysis: union(a.analysis, b.analysis, first),
  monsters: union(a.monsters, b.monsters, (x, y) => ({ ...first(x, y), stars: Math.max(x.stars || 0, y.stars || 0), at: Math.min(x.at || 8e15, y.at || 8e15) })),
});
export const mergeGames = (a, b) => later(a, b) || null;
export function mergeReviews(a, b) {
  const rank = (r) => [r.depth || 0, r.eng === 'full' ? 1 : 0, r.sum ? 1 : 0, r.at || 0];
  const items = union(a && a.items, b && b.items, (x, y) => { const p = rank(x), q = rank(y); for (let i = 0; i < p.length; i++) if (p[i] !== q[i]) return p[i] > q[i] ? x : y; return first(x, y); });
  const order = Object.keys(items).sort((x, y) => (items[y].at || 0) - (items[x].at || 0) || (x < y ? -1 : 1)).slice(0, KEEP);
  return { order, items: Object.fromEntries(order.map((id) => [id, items[id]])) };
}
export function mergePeople(a, b) {
  const gone = [...new Set([...(a.gone || []), ...(b.gone || [])])].sort(), by = {};
  for (const p of [...(a.list || []), ...(b.list || [])]) { const o = by[p.sid]; by[p.sid] = !o || (p.nameAt || 0) > (o.nameAt || 0) || ((p.nameAt || 0) === (o.nameAt || 0) && p.name > o.name) ? { sid: p.sid, name: p.name, nameAt: p.nameAt || 0 } : o; }
  return { gone, list: Object.values(by).filter((p) => !gone.includes(p.sid)).sort((x, y) => (x.sid < y.sid ? -1 : 1)) };
}

/* ----- talking to GitHub ----- */
class Trouble extends Error { constructor(text, kind) { super(text); this.kind = kind; } }
async function zip(text) { return new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()); }
async function unzip(buffer) { return new Response(new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'))).text(); }
const bytesOf = (text) => Uint8Array.from(atob(text.trim()), (c) => c.charCodeAt(0));
function b64(bytes) { let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768)); return btoa(s); }

export function initSync(api) {
  const KEY = 'chesscoach.sync';
  let st = {};
  try { st = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { st = {}; }
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* private mode */ } };
  let going = null, timer = null, status = st.key ? 'idle' : 'off', words = '', lastTry = 0;
  const set = (s, w) => { status = s; words = w || ''; api.show(); };

  async function call(path, options = {}) {
    let r;
    try { r = await fetch(API + path, { cache: 'no-store', ...options, headers: { Authorization: 'Bearer ' + st.key, Accept: 'application/vnd.github+json', ...(options.headers || {}) } }); } catch (e) { throw new Trouble('No connection just now. It will sync by itself later.', 'offline'); }
    if (r.status === 401) throw new Trouble('The key has expired or was removed. Make a new one to carry on.', 'key');
    if (r.status === 409 || (r.status === 422 && options.method)) throw new Trouble('Another device was saving too', 'again');
    if (r.status === 429 || (r.status === 403 && r.headers.get('x-ratelimit-remaining') === '0')) throw new Trouble('GitHub asked us to slow down. It will sync by itself later.', 'offline');
    if (r.status === 403 || r.status === 404) throw new Trouble(options.method ? 'The key can read the saved progress but not change it. Make one with Contents set to "Read and write".' : 'The key can\'t reach li-chess-data. When making it, choose "Only select repositories" and pick li-chess-data.', 'key');
    if (!r.ok) throw new Trouble('GitHub answered ' + r.status + '. It will try again later.', 'offline');
    return r;
  }
  async function file(shas, name, read, merge, write, empty) {
    const seen = (st.files || (st.files = {}))[name] || {}, here = await read(), mark = print(here), there = shas[name];
    let all = here, send;
    if (there && there !== seen.sha) {
      const remote = JSON.parse(await unzip(bytesOf(await (await call(name, { headers: { Accept: 'application/vnd.github.raw+json' } })).text())));
      all = merge(here, remote);
      if (print(all) !== mark) await write(all);
      send = print(all) !== print(remote);
    } else send = there ? mark !== seen.mark : !empty(here);
    let sha = there;
    if (send) {
      const r = await call(name, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: 'Sync', content: btoa(b64(await zip(stable(all)))), ...(there ? { sha: there } : {}) }) });
      sha = (await r.json()).content.sha;
    }
    if (sha) { st.files[name] = { sha, mark: print(all) }; keep(); }
  }
  async function round() {
    const shas = {};
    for (const f of await (await call('?t=' + Date.now())).json()) shas[f.name] = f.sha;
    // A device joining the others may already know somebody by the same name: that is the same person
    const joining = !!shas['people.txt'] && !st.joined, plain = (n) => n.trim().toLowerCase();
    const meet = (a, b) => mergePeople(!joining ? a : { ...a, list: a.list.map((p) => {
      const twin = b.list.find((r) => r.sid === p.sid) || (/^player 1$/i.test(p.name) ? null : b.list.find((r) => plain(r.name) === plain(p.name)));
      if (twin && twin.sid !== p.sid) api.adopt(p.sid, twin.sid);
      return twin ? { ...p, sid: twin.sid } : p;
    }) }, b);
    await file(shas, 'people.txt', () => api.people(joining), meet, api.setPeople, () => false);
    st.joined = true; keep();
    if (api.moved()) return 'moved';   // the player on screen was replaced or removed: the page reopens
    for (const { id, sid } of api.everyone()) {
      await file(shas, sid + '.progress.txt', () => api.progress(id), mergeProgress, (x) => api.setProgress(id, x, mergeProgress), (x) => !x.user && !Object.keys(x.monsters).length && !Object.keys(x.analysis).length);
      await file(shas, sid + '.games.txt', () => api.games(id), mergeGames, (x) => api.setGames(id, x, mergeGames), (x) => !x);
      await file(shas, sid + '.reviews.txt', () => api.reviews(id), mergeReviews, (x) => api.setReviews(id, x, mergeReviews), (x) => !x.order.length);
    }
    return 'done';
  }
  async function now() {
    if (!st.key) return false;
    if (going) return going;
    clearTimeout(timer); timer = null;
    lastTry = Date.now();
    going = (async () => {
      set('busy');
      try {
        let end;
        for (let go = 0; ; go++) { try { end = await round(); break; } catch (e) { if (e.kind !== 'again' || go > 3) throw e; await new Promise((ok) => setTimeout(ok, 400 + Math.random() * 900)); } }
        st.last = Date.now(); keep();
        set('idle');
        if (end === 'moved') location.reload();
        return true;
      } catch (e) {
        if (!e.kind) console.error(e);
        set(e.kind === 'offline' || e.kind === 'again' ? 'waiting' : 'trouble', e.kind === 'again' ? 'Another device is saving. It will try again shortly.' : e.kind ? e.message : 'Something went wrong while syncing. It will try again later.');
        if (e.kind !== 'key') soon(60000);
        return false;
      } finally { going = null; }
    })();
    return going;
  }
  function soon(wait = 6000) {   // something changed here: send it in a moment, with whatever else changes meanwhile
    if (!st.key || timer) return;
    timer = setTimeout(() => { timer = null; now(); }, Math.max(wait, 20000 - (Date.now() - lastTry)));
  }
  if (typeof window !== 'undefined') {
    document.addEventListener('visibilitychange', () => { if (!st.key) return; if (document.hidden) { if (timer) now(); } else if (Date.now() - lastTry > 20000) now(); });
    window.addEventListener('online', () => { if (st.key) now(); });
    setInterval(() => { if (st.key && !document.hidden && status !== 'trouble' && Date.now() - lastTry > 150000) now(); }, 30000);
  }
  return {
    now, soon, on: () => !!st.key, status: () => ({ status, words, last: st.last }), key: () => st.key,
    supported: () => typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined',
    async connect(key) { st = { key: key.trim() }; keep(); const ok = await now(); if (!ok && status === 'trouble') { const w = words; st = {}; keep(); set('off', w); } return ok; },
    leave() { st = {}; keep(); clearTimeout(timer); timer = null; set('off'); },
  };
}
