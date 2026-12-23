// How many engines to run side by side. Positions (and games) are checked independently, so several engines each taking
// the next one is close to that many times faster, and needs no special page settings as a multi-threaded engine would.
export const cores = () => Math.max(1, navigator.hardwareConcurrency || 4);
export function crewSize(power, kind) {
  const n = cores(), want = power === 'gentle' ? 1 : power === 'half' ? Math.ceil(n / 2) : Math.max(1, n - 1);   // "fast" leaves one core for the screen
  if (kind !== 'full') return Math.min(want, 8);
  return Math.min(want, (navigator.deviceMemory || 4) >= 8 ? 3 : 2);   // each full engine needs its own few hundred MB
}
// Give each job to the next free engine. If an engine dies (a phone short of memory), its job goes to another; rejects
// only when none are left. work(engine, job) does one job; over() says whether to stop early.
export async function share(crew, count, work, over) {
  const again = [];
  let next = 0, alive = crew.slice(), lost = null;
  const one = async (eng) => {
    while (!over()) {
      const job = again.length ? again.pop() : next < count ? next++ : -1;
      if (job < 0) return;
      try { await Promise.race([work(eng, job), eng.died]); } catch (e) { again.push(job); lost = e; alive = alive.filter((x) => x !== eng); eng.w.terminate(); return; }
    }
  };
  do { await Promise.all(alive.map(one)); } while (again.length && alive.length && !over());
  if (again.length && !over()) throw lost;
  return alive;
}
