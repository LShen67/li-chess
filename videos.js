// Lessons to watch: videos a grown-up has picked for the player, kept with the player's progress and shared between devices.
// Only YouTube links are taken, so nothing else can be slipped in front of a child.
export function videoOf(text) {   // a link as pasted -> { id, yt, url }, or null when it isn't a YouTube video
  try {
    const t = (String(text).match(/\S*youtu\S+/i) || [''])[0], u = new URL(/^https?:/i.test(t) ? t : 'https://' + t), h = u.hostname.replace(/^(www|m|music)\./, '');
    if (!/^https?:$/.test(u.protocol)) return null;
    const yt = h === 'youtu.be' ? u.pathname.slice(1).split('/')[0] : h === 'youtube.com' || h === 'youtube-nocookie.com' ? u.searchParams.get('v') || (u.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]+)/) || [])[1] : null;
    return yt && /^[\w-]{6,20}$/.test(yt) ? { id: 'yt:' + yt, yt, url: 'https://www.youtube.com/watch?v=' + yt } : null;
  } catch (e) { return null; }
}
// Its title and channel, as YouTube gives them (nothing about the player is sent)
export async function titleOf(url) {
  const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent(url));
  if (r.status === 400 || r.status === 404) throw new Error('YouTube has no such video');
  if (!r.ok) return { title: '', by: '' };   // it is there, but YouTube won't say more: one that may not be shown on other sites, for example
  const j = await r.json();
  return { title: String(j.title || '').slice(0, 140), by: String(j.author_name || '').slice(0, 60) };
}
// videos: { id: { url, title, by, at, seen, gone } }. at: when it was last changed; seen: when it was watched; gone: taken off the list
export const listOf = (videos) => Object.entries(videos || {}).filter(([, v]) => v && !v.gone && videoOf(v.url)).map(([id, v]) => ({ id, ...v, yt: videoOf(v.url).yt })).sort((a, b) => (!!a.seen - !!b.seen) || (a.added || a.at) - (b.added || b.at));
export function mergeVideos(a, b) {   // the later change of each wins, on any device
  const out = { ...(a || {}) };
  for (const [id, v] of Object.entries(b || {})) { const x = out[id]; out[id] = !x || (v.at || 0) > (x.at || 0) || ((v.at || 0) === (x.at || 0) && JSON.stringify(v) > JSON.stringify(x)) ? v : x; }
  return out;
}
const thumb = (v) => '<img src="https://i.ytimg.com/vi/' + v.yt + '/mqdefault.jpg" alt="" loading="lazy" width="160" height="90">';
// On the Report: the list, with a way to add and take away
export function videoCard(videos, esc, say) {
  const list = listOf(videos), left = list.filter((v) => !v.seen).length;
  const row = (v) => '<div class="vd-r' + (v.seen ? ' seen' : '') + '"><a class="vd-t" href="' + esc(v.url) + '" target="_blank" rel="noopener">' + thumb(v) + '</a><div class="vd-n"><a href="' + esc(v.url) + '" target="_blank" rel="noopener"><b>' + esc(v.title || 'YouTube video') + '</b></a><span class="note">' + (v.by ? esc(v.by) + ' · ' : '') + (v.seen ? 'watched' : 'to watch') + '</span></div>' +
    '<div class="vd-b"><button type="button" class="btn ghost" data-vseen="' + esc(v.id) + '">' + (v.seen ? 'Not watched' : 'Watched') + '</button><button type="button" class="btn ghost" data-vdel="' + esc(v.id) + '" aria-label="Take off the list: ' + esc(v.title || 'video') + '">Remove</button></div></div>';
  const add = '<form class="vd-add" id="vdForm"><label>Add a YouTube lesson<input id="vdUrl" type="text" autocapitalize="off" inputmode="url" autocomplete="off" placeholder="Paste a YouTube link"></label><button class="btn" type="submit">Add</button></form><p class="note" id="vdSay" aria-live="polite">' + esc(say || '') + '</p>';
  return list.length ? '<h2>Lessons to watch</h2><div class="card videos"><p class="tr-say">' + (left ? left + ' to watch' : 'All watched') + '. They also appear in the Monster Hunt.</p>' + list.map(row).join('') + '<details class="more"' + (say ? ' open' : '') + '><summary>Add another</summary>' + add + '</details></div>'
    : '<details class="more vd-none"' + (say ? ' open' : '') + '><summary>Lessons to watch: add a video</summary><div class="card videos">' + add + '</div></details>';
}
// In the hunt: big, for small fingers
export function videoPage(videos, esc) {
  const list = listOf(videos);
  return list.map((v) => '<div class="hv' + (v.seen ? ' seen' : '') + '"><a href="' + esc(v.url) + '" target="_blank" rel="noopener">' + thumb(v) + '</a><b>' + esc(v.title || 'YouTube video') + '</b>' + (v.by ? '<small>' + esc(v.by) + '</small>' : '') +
    '<div class="h-row"><a class="h-btn" href="' + esc(v.url) + '" target="_blank" rel="noopener">▶ Watch</a><button type="button" class="h-btn sky" data-video="' + esc(v.id) + '">' + (v.seen ? '✓ Watched' : 'I watched it') + '</button></div></div>').join('') || '<p class="h-count">No lessons yet.</p>';
}
