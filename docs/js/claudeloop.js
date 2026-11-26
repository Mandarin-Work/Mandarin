// The weekly Claude loop for Opus (claude/claude-loop.md, Part 1 contract; Part 4 runbook). Opus writes a weekly packet into a
// `claude` folder inside its own Drive folder; a scheduled Claude run reads it on Friday and writes a review back; Opus checks the
// review field by field and shows it in Month. Reviews are text only: no action in them changes anything in Opus.
// Never in a packet: shift-log notes, payslips, contacts, colleagues' details beyond first names, tokens.
import { keyOf, addDays, startOfDay, fromKey } from './util.js';
import { myDay } from './model.js';
import * as L from './labor.js';
import * as SL from './shiftlog.js';
import * as SW from './swaplog.js';

export const APP = 'mandarin';
const VERSION_RE = /^\d+\.\d+\.\d+$/;
/** The Fri–Thu week containing `date` → { start, end } (YYYY-MM-DD). */
export function weekOf(date = new Date()) { const d = startOfDay(date), back = (d.getDay() + 2) % 7, start = addDays(d, -back); return { start: keyOf(start), end: keyOf(addDays(start, 6)) }; }

// ── a small error log for the packet's health section: 30 distinct errors, counted, with the version that threw them
const ERR_KEY = 'mandarin.errors';
export function logError(e, where = '', version = '') {
  try {
    const msg = String(e?.message || e || '').slice(0, 300); if (!msg) return;
    const list = JSON.parse(localStorage.getItem(ERR_KEY) || '[]'), k = `${where}|${msg}`, hit = list.find(x => x.k === k), now = new Date().toISOString();
    if (hit) { hit.n++; hit.last = now; hit.v = version; } else list.unshift({ k, at: now, last: now, n: 1, v: version, where: String(where).slice(0, 80), msg, stack: String(e?.stack || '').split('\n').slice(0, 4).join('\n').slice(0, 600) });
    localStorage.setItem(ERR_KEY, JSON.stringify(list.slice(0, 30)));
  } catch {}
}
export function errorLog() { try { return JSON.parse(localStorage.getItem(ERR_KEY) || '[]').map(({ k, ...x }) => x); } catch { return []; } }

const first = (n) => String(n || '').replace(/^Dr\.?\s*/i, '').split(/\s+/)[0] || '';
/** The week's packet (schema 1). `note`: the owner's own question for this week. */
export function buildPacket(s, now = new Date(), { version = '', note = '', final = false, lastReview = null } = {}) {
  const wk = weekOf(final ? addDays(now, -7) : now), days = [];
  for (let d = fromKey(wk.start); keyOf(d) <= wk.end; d = addDays(d, 1)) {
    const md = myDay(s, d), t = md.today, log = s.shiftLog?.[`${keyOf(d)}:gp`] || Object.entries(s.shiftLog || {}).find(([k]) => k.startsWith(keyOf(d)))?.[1];
    days.push({ date: keyOf(d), kind: t?.window ? 'work' : md.noHours ? 'work-no-hours' : md.info.mine?.shift.kind === 'leave' ? 'leave' : md.info.hasRota ? 'off' : 'unknown',
      code: t?.code || md.noHours?.code || '', type: t?.shift.type || '', hours: t?.shift.hours ? Math.round(t.shift.hours.durationMin / 6) / 10 : 0,
      site: t?.shift.site || '', with: (md.info.withMe || []).map(e => first(e.person.name)).filter(Boolean).slice(0, 6),
      rating: log?.rating || null, counts: log ? { seen: +log.seen || 0, transfers: +log.transfers || 0, referrals: +log.referrals || 0 } : null });
  }
  const next7 = []; for (let i = 1; i <= 7; i++) { const d = addDays(startOfDay(now), i), t = myDay(s, d).today; next7.push({ date: keyOf(d), code: t?.code || '', type: t?.shift.type || '', hours: t?.shift.hours ? Math.round(t.shift.hours.durationMin / 6) / 10 : 0 }); }
  const work = days.filter(d => d.kind === 'work'), hours = Math.round(work.reduce((n, d) => n + d.hours, 0) * 10) / 10;
  const y = fromKey(wk.end).getFullYear(), m = fromKey(wk.end).getMonth() + 1;
  let labour = []; try { labour = L.checkMonth(s, y, m, L.settings(s)).findings.filter(f => f.date >= wk.start && f.date <= wk.end).map(f => ({ level: f.level, date: f.date, text: String(f.text || f.msg || '').slice(0, 200) })); } catch {}
  const swaps = Object.entries(s.swaps || {}).filter(([k]) => k >= wk.start && k <= wk.end).map(([k, v]) => ({ date: k, kind: SW.kindOf(v) }));
  const rated = work.filter(d => d.rating), avg = rated.length ? Math.round(rated.reduce((n, d) => n + d.rating, 0) / rated.length * 10) / 10 : null;
  const questions = [];
  if (hours > 48) questions.push({ id: `hours:${wk.start}`, kind: 'hours', text: `${hours} h rostered this week, over 48.`, evidence: `${work.length} shifts` });
  const low = rated.filter(d => d.rating <= 2); if (low.length >= 2) questions.push({ id: `low:${wk.start}`, kind: 'mood', text: `${low.length} shifts rated 2 or lower.`, evidence: low.map(d => `${d.date} ${d.code} ${d.site}`).join('; ') });
  const nights = work.filter(d => d.type === 'N').length; if (nights >= 4) questions.push({ id: `nights:${wk.start}`, kind: 'nights', text: `${nights} nights this week.`, evidence: work.filter(d => d.type === 'N').map(d => d.date).join(', ') });
  if (String(note || '').trim()) questions.push({ id: `note:${wk.start}`, kind: 'note', text: String(note).trim().slice(0, 500) });
  return { schema: 1, app: APP, version, generatedAt: now.toISOString(), week: { ...wk, final: !!final }, wants: 'week',
    summary: { shifts: work.length, hours, nights, avgRating: avg, rated: rated.length, swaps: swaps.length, monthToDate: SL.monthAverage ? SL.monthAverage(s, now) : null },
    shifts: days, next7, swaps, labour, questions, health: { errors: errorLog().slice(0, 15), ua: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 160) : '' }, lastReview };
}

// ── the review: outside input, checked field by field and cut to the contract's limits
const str = (v, n) => typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, n) : '';
const lines = (a, n, len) => Array.isArray(a) ? a.map(x => str(x, len)).filter(Boolean).slice(0, n) : [];
const secs = (a, n, nl, len) => Array.isArray(a) ? a.filter(x => x && typeof x === 'object').map(x => ({ title: str(x.title, 80), lines: lines(x.lines, nl, len) })).filter(x => x.title || x.lines.length).slice(0, n) : [];
const STATUS = new Set(['followed', 'not-followed', 'worked', 'did-not-work', 'too-early']);
/** JSON text or object → a clean review, or null when it isn't one for this app. */
export function parseReview(raw) {
  let r = raw; if (typeof raw === 'string') { if (raw.length > 200000) return null; try { r = JSON.parse(raw); } catch { return null; } }
  if (!r || typeof r !== 'object' || r.app !== APP || r.schema !== 1) return null;
  const start = /^\d{4}-\d\d-\d\d$/.test(r.week?.start || '') ? r.week.start : null; if (!start) return null;
  const score = Number.isFinite(+r.score?.value) ? { value: Math.max(0, Math.min(100, Math.round(+r.score.value))), why: str(r.score.why, 240) } : null;
  return { schema: 1, app: APP, kind: r.kind === 'month' ? 'month' : 'week', week: { start, end: /^\d{4}-\d\d-\d\d$/.test(r.week?.end || '') ? r.week.end : '' }, writtenAt: str(r.writtenAt, 40),
    headline: str(r.headline, 240), score, sections: secs(r.sections, 6, 8, 320), focus: lines(r.focus, 3, 320),
    followUps: Array.isArray(r.followUps) ? r.followUps.filter(x => x && typeof x === 'object').map(x => ({ text: str(x.text, 320), status: STATUS.has(x.status) ? x.status : '' })).filter(x => x.text).slice(0, 8) : [],
    answers: Array.isArray(r.answers) ? r.answers.filter(x => x && typeof x === 'object').map(x => ({ q: str(x.q, 80), text: str(x.text, 600) })).filter(x => x.text).slice(0, 14) : [],
    full: secs(r.full, 10, 14, 320), shipped: Array.isArray(r.shipped) ? r.shipped.filter(x => VERSION_RE.test(x?.version || '')).map(x => ({ version: x.version, what: str(x.what, 240) })).slice(0, 6) : [],
    needsYou: lines(r.needsYou, 6, 320) };
}
