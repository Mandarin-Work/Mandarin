// Every screen at five widths and in all three interfaces: no sideways scroll, nothing wider than the window, no page errors.
// Made-up data only (the hub fixture). Run: node test/wide.mjs
import { chromium, serve, sleep, checker } from './helpers.mjs';
const { server, url } = await serve(), browser = await chromium.launch(), { check, bad } = checker();
const hrs = (s, e, o) => ({ start: s, end: e, overnight: !!o, durationMin: o ? e + 1440 - s : e - s });
const legend = { D1: { code: 'D1', desc: 'Upper Village', hours: hrs(480, 1200) }, N1: { code: 'N1', desc: 'Upper Village', hours: hrs(1200, 480, 1) } };
const days = {}; for (let d = 1; d <= 30; d++) days[d] = d % 7 === 0 ? '' : d % 3 ? 'D1' : 'N1';
const gp = { id: 'gp-2026-11', unit: 'GP', unitKind: 'gp', year: 2026, month: 11, daysInMonth: 30, legend, people: [{ name: 'Dr Test Me', id: '1', days }, { name: 'Dr Ann Able', id: '2', days }, { name: 'Dr Bo Bright With A Very Long Name Indeed', id: '3', days }], importedAt: '2026-11-01T00:00:00Z' };
const seed = { app: 'mandarin', updatedAt: 1, me: { id: '1', name: 'Dr Test Me' }, rotas: { [gp.id]: gp }, migrated: { from: 'skipped', at: 1 }, settings: { custom: { preset: 'everything' } } };
for (const ui of ['paper', 'clean', 'arcade']) for (const width of [360, 768, 1280, 1700, 2560]) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block', timezoneId: 'Asia/Riyadh' });
  const p = await ctx.newPage(); const errors = []; p.on('pageerror', e => errors.push(e.message));
  await p.route(/fonts\.(googleapis|gstatic)\.com|accounts\.google\.com/, r => r.fulfill({ status: 200, body: '' }));
  await p.clock.install({ time: new Date('2026-11-16T09:30:00+03:00') });
  await p.addInitScript(([s, u]) => { localStorage.setItem('mandarin.state.v1', JSON.stringify(s)); localStorage.setItem('mandarin.ui', JSON.stringify({ ui: u, opus: 1 })); }, [seed, ui]);
  await p.goto(url); await p.waitForSelector('.view.active');
  const wide = [];
  for (const v of ['today', 'calendar', 'team', 'nurses', 'month', 'career', 'more']) {
    await p.evaluate((x) => document.querySelector(`[data-view=${x}]`)?.click() || document.querySelector('#btnMore')?.click(), v); await sleep(250);
    const over = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (over > 1) wide.push(`${v} +${over}px`);
  }
  check(!wide.length && !errors.length, `${ui} ${width}px: no sideways scroll ${wide.join(', ')} ${errors.join(' | ')}`);
  await ctx.close();
}
await browser.close(); server.close();
if (bad()) { console.log(`${bad()} FAILED`); process.exit(1); } else console.log('all passed');
