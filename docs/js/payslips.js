// Payslip tracker (pure). state.payslips['YYYY-MM'] = {basic, housing, transport, other, overtime, deductions, net, paidOn, note, at}.
// Each month is checked against the contract (current job) and the overtime the rota implies (labor.js checkMonth), so a
// short or late salary, or overtime that was worked but not paid, shows up as a plain sentence. Stays in your own Drive only.
import { currentJob, total, jobList, westernDigits, moneyError } from './career.js';
export { westernDigits, moneyError };
import { checkMonth } from './labor.js';

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const money = (v) => { const n = Math.round((+westernDigits(v).replace(/[, ]/g, '') || 0) * 100) / 100; return Number.isFinite(n) && n >= 0 && n < 1e7 ? n : 0; };
const FIELDS = ['basic', 'housing', 'transport', 'other', 'overtime', 'deductions', 'net'];
export const LABELS = { basic: 'Basic', housing: 'Housing', transport: 'Transport', other: 'Other allowances', overtime: 'Overtime paid', deductions: 'Deductions (GOSI, absences…)', net: 'Net received' };

export function cleanSlip(month, x) {
  const out = { month, at: Date.now() };
  for (const f of FIELDS) out[f] = money(x[f]);
  out.paidOn = /^\d{4}-\d\d-\d\d$/.test(x.paidOn || '') ? x.paidOn : '';
  out.note = String(x.note || '').slice(0, 200);
  return out;
}
export function slipErrors(month, x) {
  const e = {};
  if (!MONTH.test(month)) e.month = 'Pick a month';
  for (const k of FIELDS) { const m = moneyError(x[k]); if (m) e[k] = m; }
  if (!(money(x.net) > 0)) e.net = 'Net pay above 0';
  const gross = money(x.basic) + money(x.housing) + money(x.transport) + money(x.other) + money(x.overtime);
  if (!e.net && gross && money(x.net) > gross * 1.05) e.net = 'Net is more than the gross: check the numbers';
  return e;
}
export const saveSlip = (s, month, x) => ({ ...s, payslips: { ...(s.payslips || {}), [month]: cleanSlip(month, x) } });
export function deleteSlip(s, month) { const m = { ...(s.payslips || {}) }; delete m[month]; return { ...s, payslips: m, deleted: { ...(s.deleted || {}), [`pay:${month}`]: Date.now() } }; }
export const slipList = (s) => Object.values(s.payslips || {}).sort((a, b) => b.month.localeCompare(a.month));

/** A payslip against the contract and the rota. → {gross, expected, otExpected, otHours, lines:[{level, msg}]} */
/** The job that covers a month: the one whose dates include it (a payslip from before a move or a pay rise is not checked against the new contract: T4-05). */
export function jobForMonth(s, month) {
  const first = `${month}-01`, last = `${month}-31`;
  const covers = (j) => (!j.start || j.start <= last) && !((j.left || (j.status !== 'current' ? j.end : '')) && (j.left || j.end) < first);
  return jobList(s).find(j => j.status === 'current' && j.start && covers(j)) || jobList(s).find(j => j.start && covers(j)) || (!jobList(s).some(j => j.start) ? currentJob(s) : null);
}
export function checkSlip(s, slip) {
  const job = jobForMonth(s, slip.month), gross = Math.round((slip.basic + slip.housing + slip.transport + slip.other + slip.overtime) * 100) / 100, lines = [];
  const [y, m] = slip.month.split('-').map(Number);
  let otExpected = null, otHours = 0;
  try { const lab = checkMonth(s, y, m); otHours = lab.totals.overtimeH || 0; otExpected = lab.totals.otPay; } catch {}
  if (job) {
    const fixed = total(job), paidFixed = slip.basic + slip.housing + slip.transport + slip.other;
    if (job.basic && slip.basic && slip.basic < job.basic - 1) lines.push({ level: 'warn', msg: `Basic ${slip.basic} is ${Math.round(job.basic - slip.basic)} less than the contract's ${job.basic}` });
    if (fixed && paidFixed && paidFixed < fixed - 1) lines.push({ level: 'warn', msg: `Fixed pay ${paidFixed} is below the contract package of ${fixed}` });
  }
  const expectNet = Math.round((gross - (slip.deductions || 0)) * 100) / 100;
  if (slip.net && gross && Math.abs(slip.net - expectNet) > 1) lines.push({ level: slip.net < expectNet ? 'warn' : 'info', msg: `Net ${slip.net} ${slip.net < expectNet ? 'is' : 'is more than'} ${Math.abs(Math.round(expectNet - slip.net))} ${slip.net < expectNet ? 'less than' : ''} gross minus deductions (${expectNet})`.replace('  ', ' ') });
  if (otExpected && otHours >= 1) {
    if (!slip.overtime) lines.push({ level: 'warn', msg: `The rota has ${otHours}h of overtime for this month (≈ ${otExpected}) but no overtime was paid` });
    else if (slip.overtime < otExpected * 0.9) lines.push({ level: 'info', msg: `Overtime paid ${slip.overtime}; the rota suggests ≈ ${otExpected} for ${otHours}h (often paid a month later)` });
  }
  if (slip.paidOn) { const due = `${new Date(y, m, 7).getFullYear()}-${String(new Date(y, m, 7).getMonth() + 1).padStart(2, '0')}-07`; if (slip.paidOn > due) lines.push({ level: 'info', msg: `Paid on ${slip.paidOn}, more than a week after the month ended` }); }
  if (!lines.length) lines.push({ level: 'ok', msg: job ? `Matches your contract${job.employer ? ` with ${job.employer}` : ''}` : jobList(s).length ? 'No job in Career covers this month' : 'Add your current job in Career to check payslips against it' });
  return { gross, otExpected, otHours, lines };
}
/** The last 12 payslips: net per month, average, and the months still missing since the current job started. */
export function slipSummary(s, now = new Date()) {
  const list = slipList(s).slice(0, 12), job = currentJob(s), missing = [];
  if (job?.start) {
    for (let i = 1; i <= 12; i++) { const d = new Date(now.getFullYear(), now.getMonth() - i, 1), k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; if (k < job.start.slice(0, 7)) break; if (!s.payslips?.[k]) missing.push(k); }
  }
  const avg = list.length ? Math.round(list.reduce((t, x) => t + x.net, 0) / list.length) : 0;
  return { list, avg, missing: missing.slice(0, 6) };
}

// ───────── reading a payslip PDF on the device (Calamansi 1.2.0 / Autolime pdftext.js): only the numbers the app keeps
const PAT = {
  basic: /\b(basic( salary| pay)?)\b|الراتب الأساسي|الأساسي/i,
  housing: /\bhousing\b|بدل السكن|السكن/i,
  transport: /\btransport(ation)?\b|بدل النقل|المواصلات|النقل/i,
  overtime: /\bover ?time\b|\bo\.?t\.?\b|العمل الإضافي|إضافي/i,
  deductions: /\btotal deductions?\b|\bdeductions?\b|إجمالي الاستقطاعات|الاستقطاعات|الخصومات/i,
  net: /\bnet( pay| salary| amount)?\b|صافي/i,
  gross: /\bgross\b|\btotal (earnings|allowances|pay)\b|إجمالي الراتب|إجمالي المستحقات/i,
};
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const amountsIn = (line) => [...westernDigits(line).matchAll(/(?<![\d.])(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?(?![\d])/g)].map(m => +(m[1].replace(/,/g, '') + (m[2] ? '.' + m[2] : ''))).filter(n => n >= 1 && n < 1e7);
/** Text of a payslip → { month?, basic?, housing?, transport?, other?, overtime?, deductions?, net?, found: [fields] }. The last
 *  amount on a matching line is taken (the column of this month); a line naming two things is skipped rather than guessed. */
export function parsePayslip(text) {
  const out = { found: [] }, lines = String(text || '').split(/\n+/).map(l => l.trim()).filter(Boolean);
  for (const line of lines) {
    const hits = Object.entries(PAT).filter(([, re]) => re.test(line)).map(([k]) => k);
    const k = hits.length === 1 ? hits[0] : hits.includes('net') && hits.length === 2 && hits.includes('deductions') ? null : hits.find(x => x === 'gross' || x === 'net') || null;
    if (!k || out[k] != null) continue;
    const nums = amountsIn(line); if (!nums.length) continue;
    out[k] = nums[nums.length - 1]; out.found.push(k);
  }
  if (out.gross != null) { const known = ['basic', 'housing', 'transport', 'overtime'].reduce((n, f) => n + (out[f] || 0), 0); const o = Math.round((out.gross - known) * 100) / 100; if (o > 0 && known > 0) { out.other = o; out.found.push('other'); } }
  delete out.gross; out.found = out.found.filter(k => k !== 'gross');
  const t = westernDigits(text).toLowerCase();
  const m1 = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s\-/,]+(20\d\d)\b/.exec(t), m2 = /\b(0?[1-9]|1[0-2])[/\-.](20\d\d)\b/.exec(t);
  if (m1) out.month = `${m1[2]}-${String(MONTHS.indexOf(m1[1]) + 1).padStart(2, '0')}`; else if (m2) out.month = `${m2[2]}-${String(+m2[1]).padStart(2, '0')}`;
  return out;
}
