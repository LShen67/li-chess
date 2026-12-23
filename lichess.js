// Lichess, from a web page: a player's list of games is only given to callers that name themselves (which a web page
// can't do) or are signed in, so this offers Lichess's own sign-in (OAuth with PKCE, no registration or password here:
// https://lichess.org/api#section/Authentication). It asks for no permissions at all: the token can only read what is
// public. It is kept on this device and can be withdrawn with "Sign out". One game by its link needs no sign-in.
const HOST = 'https://lichess.org', CLIENT = 'lshen67.github.io/li-chess';
const HERE = location.origin + location.pathname.replace(/index\.html$/, '');
const mem = { get(k) { try { return JSON.parse(localStorage.getItem('chesscoach.' + k)); } catch (e) { return null; } }, set(k, v) { try { if (v == null) localStorage.removeItem('chesscoach.' + k); else localStorage.setItem('chesscoach.' + k, JSON.stringify(v)); } catch (e) { /* private mode */ } } };
const b64 = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export class NeedsSignIn extends Error {}
export const signedIn = () => !!(mem.get('lichess') || {}).token;
export const signedInAs = () => (mem.get('lichess') || {}).name || '';

export async function signIn(then) {   // off to lichess.org; `then` is what to carry on with afterwards
  const verifier = b64(crypto.getRandomValues(new Uint8Array(48))), state = b64(crypto.getRandomValues(new Uint8Array(16)));
  const challenge = b64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  mem.set('signin', { verifier, state, then: then || null, at: Date.now() });
  location.href = HOST + '/oauth?' + new URLSearchParams({ response_type: 'code', client_id: CLIENT, redirect_uri: HERE, code_challenge_method: 'S256', code_challenge: challenge, state });
}
// Back from lichess.org: swap the code for a token. Returns null (an ordinary visit) or { ok, then, why }
export async function finishSignIn() {
  const q = new URLSearchParams(location.search), was = mem.get('signin');
  if (!q.get('state') || (!q.get('code') && !q.get('error'))) return null;
  history.replaceState(null, '', HERE);
  mem.set('signin', null);
  if (!was || was.state !== q.get('state')) return { ok: false, why: 'That sign-in didn\'t start here, so it was ignored. Please try again.' };
  if (q.get('error')) return { ok: false, why: 'Lichess sign-in was cancelled.' };
  try {
    const r = await fetch(HOST + '/api/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'authorization_code', code: q.get('code'), code_verifier: was.verifier, redirect_uri: HERE, client_id: CLIENT }) });
    const t = await r.json();
    if (!r.ok || !t.access_token) return { ok: false, why: 'Lichess didn\'t complete the sign-in (' + (t.error_description || t.error || r.status) + ').' };
    let name = '';
    try { name = (await (await fetch(HOST + '/api/account', { headers: { Authorization: 'Bearer ' + t.access_token } })).json()).username || ''; } catch (e) { /* only for showing */ }
    mem.set('lichess', { token: t.access_token, name });
    return { ok: true, then: was.then };
  } catch (e) { return { ok: false, why: 'Couldn\'t reach Lichess to finish signing in. Please try again.' }; }
}
export async function signOut() {
  const t = (mem.get('lichess') || {}).token;
  mem.set('lichess', null);
  if (t) try { await fetch(HOST + '/api/token', { method: 'DELETE', headers: { Authorization: 'Bearer ' + t } }); } catch (e) { /* forgotten here either way */ }
}

export async function playerGames(user, max, speeds) {
  const t = (mem.get('lichess') || {}).token, headers = { Accept: 'application/x-ndjson' };
  if (t) headers.Authorization = 'Bearer ' + t;
  const r = await fetch(HOST + '/api/games/user/' + encodeURIComponent(user) + '?max=' + max + '&moves=true&clocks=true&evals=true&opening=true&perfType=' + (speeds || ['ultraBullet', 'bullet', 'blitz', 'rapid', 'classical', 'correspondence']).join(','), { headers });   // naming the speeds also leaves out variants
  if (r.status === 401) { mem.set('lichess', null); throw new NeedsSignIn('Your Lichess sign-in has expired. Sign in again to load games.'); }
  if (r.status === 404) {
    const known = await fetch(HOST + '/api/user/' + encodeURIComponent(user)).then((x) => x.status).catch(() => 0);
    if (known === 404) throw new Error('Lichess has no player called "' + user + '"');
    if (!t) throw new NeedsSignIn('Lichess now only gives game lists to people who are signed in. Any Lichess account will do: it doesn\'t have to be ' + user + '\'s.');
    throw new Error('Lichess refused to give ' + user + '\'s games, even signed in. Please try again later');
  }
  if (r.status === 429) throw new Error('Lichess asked us to slow down; try again in a minute');
  if (!r.ok) throw new Error('Lichess answered ' + r.status + '; try again later');
  return r;
}

// "https://lichess.org/HS0aAAzd/black#20" -> the game's PGN; null if the text isn't just a Lichess link
export async function gameByLink(text) {
  const m = /^(?:https?:\/\/)?(?:www\.)?lichess\.org\/(?:game\/)?(?:export\/)?([A-Za-z0-9]{8})(?:[A-Za-z0-9]{4})?(?:[\/?#]\S*)?$/.exec(text.trim());
  if (!m) return null;
  const r = await fetch(HOST + '/game/export/' + m[1] + '?clocks=true&evals=false&opening=true', { headers: { Accept: 'application/x-chess-pgn' } });
  if (r.status === 404) throw new Error('Lichess has no game at that link.');
  if (!r.ok) throw new Error('Lichess answered ' + r.status + '; try again later.');
  return r.text();
}
