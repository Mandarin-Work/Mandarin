// The family cloud model (claude/cloud-model.md), tested like a saboteur would: core + 16 parts on Drive, only changed parts
// moving, two devices editing at once, a mass delete from another device, a hung connection, a damaged part, a Drive copy from
// before the split, a cut-off save on the device, and an edit closed before it reached Drive. Made-up data only.
// Run: node test/cloud.mjs
import { chromium, serve, sleep, checker } from './helpers.mjs';
import { createFakeGoogle } from './fake-google.mjs';

const { server, url } = await serve(), browser = await chromium.launch(), { check, bad } = checker();
const hrs = (s, e, o) => ({ start: s, end: e, overnight: !!o, durationMin: o ? e + 1440 - s : e - s });
const legend = { D: { code: 'D', hours: hrs(480, 1200) }, N: { code: 'N', hours: hrs(1200, 480, 1) }, D1: { code: 'D1', desc: 'Upper Village' } };
const days = {}; for (let d = 1; d <= 30; d++) days[d] = [5, 6, 12, 13, 19, 20, 26, 27].includes(d) ? '' : 'D1';
const gp = { id: 'gp-2026-11', unit: 'GP', unitKind: 'gp', year: 2026, month: 11, daysInMonth: 30, legend, people: [{ name: 'Dr Test Me', id: '1', days }, { name: 'Dr Ann Able', id: '2', days }], importedAt: '2026-11-01T00:00:00Z' };
const T0 = Date.parse('2026-11-10T10:00:00Z');
const slog = {}; for (let d = 1; d <= 30; d++) slog[`2026-11-${String(d).padStart(2, '0')}:gp`] = { rating: 1 + (d % 5), note: '', at: T0 + d };
const seed = { app: 'mandarin', updatedAt: T0 + 100, me: { id: '1', name: 'Dr Test Me' }, rotas: { [gp.id]: gp }, shiftLog: slog, swaps: { '2026-11-22': { code: '', with: 'Dr Ann Able', note: 'swap', at: T0 + 50 } }, migrated: { from: 'skipped', at: 1 }, google: { connected: true } };
const ME = ['My Apps', 'hub', 'mandarin'], part = (i) => `part-${String(i).padStart(2, '0')}.json`;

const g = createFakeGoogle();
g.path(ME);
async function device(label, { s = null } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block', timezoneId: 'Asia/Riyadh' });
  await g.attach(ctx);
  const p = await ctx.newPage(); p.errors = []; p.label = label;
  p.on('pageerror', e => p.errors.push(e.message));
  await p.route(/fonts\.(googleapis|gstatic)\.com/, r => r.fulfill({ status: 200, body: '' }));
  await p.clock.install({ time: new Date('2026-11-16T09:30:00+03:00') });
  await p.addInitScript(([st]) => {
    if (!localStorage.getItem('mandarin.google')) localStorage.setItem('mandarin.google', JSON.stringify({ access_token: 'tok', exp: Date.now() + 3600e3, email: 'tester@example.com' }));
    if (st && !localStorage.getItem('t.seeded')) { localStorage.setItem('mandarin.state.v1', JSON.stringify(st)); localStorage.setItem('t.seeded', '1'); }
  }, [s]);
  await p.goto(url); await p.waitForSelector('.view.active');
  return { ctx, p };
}
const until = async (p, fn, ms = 10000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await p.evaluate(fn).catch(() => false)) return true; await sleep(150); } return false; };
const sync = async (p) => { await until(p, () => !window.__mandarin.rt.syncing); await p.evaluate(() => window.__mandarin.refreshAll(true)); await until(p, () => !window.__mandarin.rt.syncing, 20000); await sleep(400); };
const st = (p) => p.evaluate(() => window.__mandarin.store.get());
const act = (p, fn, arg) => p.evaluate(([f, a]) => { const w = window.__mandarin; w.store.update(s => new Function('w', 's', 'a', `return (${f})(w, s, a)`)(w, s, a)); }, [fn.toString(), arg]);
const reset = () => { g.counts.up = 0; g.counts.down = 0; g.counts.upNames = []; g.counts.downNames = []; };
const ours = (l) => l.filter(n => n === 'state.json' || /^part-\d\d\.json$/.test(n));

console.log('the Drive layout');
const A = await device('phone', { s: seed });
await sync(A.p); await sync(A.p);
const core = g.readJsonAt(ME, 'state.json');
check(core && core.layout === 2 && !core.rotas && !core.shiftLog, 'state.json is a small core with no records in it');
let inParts = 0; for (let i = 0; i < 16; i++) { const d = g.readJsonAt(ME, part(i))?.data || {}; inParts += Object.keys(d.shiftLog || {}).length + Object.keys(d.rotas || {}).length; }
check(inParts === 31, `every record sits in exactly one part (${inParts} of 31)`);

console.log('only what changed moves');
reset();
await act(A.p, (w, s) => ({ ...s, shiftLog: { ...s.shiftLog, '2026-11-03:gp': { ...s.shiftLog['2026-11-03:gp'], note: 'busy', at: Date.now() } } }));
await sleep(3200); await until(A.p, () => !window.__mandarin.rt.saveDirty, 10000);
const up = ours(g.counts.upNames);
check(up.length >= 1 && up.filter(n => n !== 'state.json').length === 1, `one edit uploads one part (+ the core at most): ${up.join(', ')}`);
const B = await device('tablet');
await sync(B.p); await sync(B.p);
check((await st(B.p)).shiftLog?.['2026-11-03:gp']?.note === 'busy', 'a new device gets everything');
reset(); await sync(B.p);
check(ours(g.counts.downNames).length === 0 && ours(g.counts.upNames).length === 0, `a sync with nothing new moves no data (down ${g.counts.downNames.length}, up ${g.counts.upNames.length})`);
reset();
await act(A.p, (w, s) => ({ ...s, shiftLog: { ...s.shiftLog, '2026-11-04:gp': { ...s.shiftLog['2026-11-04:gp'], note: 'calm', at: Date.now() } } }));
await sleep(3200); await until(A.p, () => !window.__mandarin.rt.saveDirty, 10000); reset();
await sync(B.p);
check(ours(g.counts.downNames).filter(n => n !== 'state.json').length === 1, `the other device downloads one part: ${ours(g.counts.downNames).join(', ')}`);

console.log('two devices editing at once');
await act(A.p, (w, s) => ({ ...s, shiftLog: { ...s.shiftLog, '2026-11-07:gp': { ...s.shiftLog['2026-11-07:gp'], note: 'from A', at: Date.now() } } }));
await act(B.p, (w, s) => ({ ...s, shiftLog: { ...s.shiftLog, '2026-11-08:gp': { ...s.shiftLog['2026-11-08:gp'], note: 'from B', at: Date.now() } } }));
await sleep(3500); await sync(A.p); await sync(B.p); await sync(A.p);
const a1 = await st(A.p), b1 = await st(B.p);
check(a1.shiftLog['2026-11-07:gp'].note === 'from A' && a1.shiftLog['2026-11-08:gp'].note === 'from B' && b1.shiftLog['2026-11-07:gp'].note === 'from A', 'both keep both edits');

console.log('a mass delete on another device');
await act(B.p, (w, s) => { const keep = Object.fromEntries(Object.entries(s.shiftLog).slice(0, 2)), deleted = { ...s.deleted }; for (const k of Object.keys(s.shiftLog)) if (!(k in keep)) deleted[`slog:${k}`] = Date.now(); return { ...s, shiftLog: keep, deleted }; });
await sleep(3500); await until(B.p, () => !window.__mandarin.rt.saveDirty, 10000);
await A.p.evaluate(() => { window.__mandarin.refreshAll(true); });   // not awaited: the sync waits on the question
check(await until(A.p, () => /removed \d+ items/.test(document.querySelector('.sheet h2')?.textContent || '')), 'the phone asks before removing them');
check(await until(A.p, () => true) && [...g.files.values()].some(f => /before-mass-delete/.test(f.name)), 'a Drive copy exists first');
await A.p.click('.sheet button:has-text("Bring them back")');
await until(A.p, () => !window.__mandarin.rt.syncing, 20000); await sleep(3500); await sync(A.p); await sync(B.p);
check(Object.keys((await st(A.p)).shiftLog).length >= 30 && Object.keys((await st(B.p)).shiftLog).length >= 30, 'Bring them back restores on both devices');

console.log('a dead connection');
g.faults.hang = 1;
const t0 = Date.now(); await A.p.evaluate(() => { window.__mandarin.refreshAll(true); });
const freed = await until(A.p, () => !window.__mandarin.rt.syncing, 70000);
check(freed, `syncing never freezes (${Math.round((Date.now() - t0) / 1000)} s)`);
g.faults.hang = 0; await sync(A.p);
check(!(await A.p.evaluate(() => window.__mandarin.rt.syncing)), 'it recovers');

console.log('a damaged part on Drive');
const dmg = [...g.files.values()].find(f => f.name === part(3) && !f.trashed);
if (dmg) { dmg.content = '{"part":3,"data":{"shiftLog":{"2026-11-'; dmg.appProperties = { ...(dmg.appProperties || {}), rev: 'other-device', h: 'x' }; g.touch(dmg); }   // another device's write, cut off
await sync(A.p);
check([...g.files.values()].some(f => /^part-03\.damaged-/.test(f.name)), 'the damaged part is set aside, never overwritten');
await sync(A.p);
check(!!g.readJsonAt(ME, part(3))?.data, 'a good copy is written again');

console.log('a Drive copy from before the split (one big state.json)');
{
  const g2 = createFakeGoogle(), dir = g2.path(ME);
  g2.put('state.json', dir, { ...seed, updatedAt: T0 + 200 });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', timezoneId: 'Asia/Riyadh' }); await g2.attach(ctx);
  const p = await ctx.newPage(); await p.clock.install({ time: new Date('2026-11-16T09:30:00+03:00') });
  await p.addInitScript(() => localStorage.setItem('mandarin.google', JSON.stringify({ access_token: 'tok', exp: Date.now() + 3600e3, email: 'tester@example.com' })));
  await p.goto(url); await p.waitForSelector('.view.active'); await sync(p); await sleep(3200); await sync(p);
  check(Object.keys((await st(p)).shiftLog || {}).length === 30, 'it is read in full');
  check(g2.readJsonAt(ME, 'state.json')?.layout === 2 && !!g2.readJsonAt(ME, part(0)), 'and rewritten as core + parts');
  await ctx.close();
}

console.log('an edit, then the app is closed before it reaches Drive');
await A.p.evaluate(() => localStorage.setItem('mandarin.dirty', '1'));
const flag = await A.p.evaluate(() => { localStorage.setItem('mandarin.dirty', '1'); return localStorage.getItem('mandarin.dirty'); });
g.faults.offline = true;   // the next start must not get to save before we look
await A.p.reload(); await A.p.waitForSelector('.view.active');
check(flag === '1' && await A.p.evaluate(() => window.__mandarin.rt.saveDirty), 'the next start knows a change is still waiting');
g.faults.offline = false;

console.log('a save cut off on the device');
await A.p.evaluate(() => localStorage.setItem('mandarin.state.v1', '{"app":"mandarin","rotas":{"gp-2026-'));
await A.p.reload(); await A.p.waitForSelector('.view.active'); await sleep(400);
check(Object.keys((await st(A.p)).shiftLog || {}).length >= 30, 'the IndexedDB copy brings everything back');

for (const d of [A, B]) check(!d.p.errors.length, `${d.p.label}: no page errors ${d.p.errors.join(' | ')}`);
await browser.close(); server.close();
if (bad()) { console.log(`${bad()} FAILED`); process.exit(1); } else console.log('all passed');
