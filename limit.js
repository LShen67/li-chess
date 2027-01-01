// The hunt limit: after so many monsters in one go the caves close, and only a grown-up's password opens them again.
// The password itself is never kept, only a salted hash of it, which travels with the player's progress between devices.
const REST = 36e5;   // an hour without catching anything starts the count afresh (closed caves stay closed, though)
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
async function hash(password, salt) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 210000 }, key, 256));
}
export async function makeGuard(password, limit, first = true) {   // first: the day's game comes before the hunt
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  return { on: true, limit, two: true, first, salt, hash: await hash(password, salt), at: Date.now() };
}
export const matches = async (guard, password) => (await hash(password, guard.salt)) === guard.hash;

// A monster takes two puzzles now. A limit set when it took one is made a quarter smaller: 8 becomes 6, which is more puzzles all the same.
export const limitOf = (guard) => (guard.two ? guard.limit : Math.round(guard.limit * 0.75));

// Today's game first: with the limit on, the caves stay shut each day until a game has been played, unless a grown-up has
// opened them for that day (run.free is the day). A guard made before this existed has it on.
export const gameFirst = (guard) => !!(guard && guard.on && guard.first !== false);
export const asleep = (guard, run, played, today) => gameFirst(guard) && !played && !(run && run.free === today);
// run: { n, last, shut, open, free } = how many caught in this go and when the last was, when the caves last closed and last opened
export const closed = (guard, run) => !!(guard && guard.on && run && (run.shut || 0) > (run.open || 0));
export const soFar = (run, now = Date.now()) => (run && run.last > (run.open || 0) && now - run.last < REST ? run.n : 0);
export function caughtOne(guard, run, now = Date.now()) {
  const n = soFar(run, now) + 1;
  return { ...(run || {}), n, last: now, ...(guard && guard.on && n >= guard.limit ? { shut: now } : {}) };
}
// A golden monster found first time earns an extra one: the count goes back by one
export const bonus = (run, now = Date.now()) => ({ ...(run || {}), n: soFar(run, now) - 1, last: now });
export const opened = (run, now = Date.now(), today = null) => ({ ...run, n: 0, open: Math.max(now, (run.shut || 0) + 1), ...(today ? { free: today } : {}) });   // by a grown-up: for the rest of that day, game or no game
// Two devices: the caves closed on one are closed on the other, until they are opened on either
export function mergeRun(a, b) {
  if (!a && !b) return null;
  a = a || b; b = b || a;
  const x = (a.last || 0) !== (b.last || 0) ? ((a.last || 0) > (b.last || 0) ? a : b) : (a.n || 0) >= (b.n || 0) ? a : b;
  const free = (a.free || '') > (b.free || '') ? a.free : b.free;
  return { n: x.n || 0, last: x.last || 0, shut: Math.max(a.shut || 0, b.shut || 0), open: Math.max(a.open || 0, b.open || 0), ...(free ? { free } : {}) };
}
