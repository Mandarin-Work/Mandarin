// Your choices for how Opus looks and behaves — synced with your state (settings.custom), unlike the per-device interface.
// Pure: defaults, sanitising and small getters. The Customise sheet in Settings edits it.
export const TABS = [['today', 'Today'], ['calendar', 'Calendar'], ['team', 'Team'], ['nurses', 'Nurses'], ['month', 'Month'], ['career', 'Career']];
export const WORK_SEGS = [];
export const TODAY_CARDS = ['Schedule update', 'Proposals', 'Briefing', 'Shift log', 'Tomorrow’s team', 'Tonight', 'Shift board', 'Nurses', 'Contract dates', 'Licences', 'On call', 'Calendar'];
export const BRIEF_LINES = [['shift', 'Your shift'], ['team', 'Who you work with'], ['nurses', 'Nurses with you'], ['hours', 'Week hours vs 48h'], ['contract', 'Contract and licence dates']];
export const DEFAULTS = {
  start: 'today',                 // tab Opus opens on
  tabs: { hidden: [], order: TABS.map(t => t[0]) },
  today: { hidden: [], pinned: [], top: 1 },   // pinned cards always open at the top; `top` = how many ranked cards stay open (calm Today: 1)
  brief: { off: [] },
};
const arr = (v, ok) => Array.isArray(v) ? [...new Set(v.filter(x => ok.includes(x)))] : [];
const num = (v, lo, hi, d) => Number.isFinite(+v) && v !== '' && v !== null ? Math.max(lo, Math.min(hi, Math.round(+v))) : d;
const ids = (l) => l.map(x => Array.isArray(x) ? x[0] : x);
/** Clean, complete settings — never trust what came from storage or another device. */
export function custom(s) {
  const c = s?.settings?.custom || {}, t = c.tabs || {};
  const order = [...arr(t.order, ids(TABS)), ...ids(TABS).filter(x => !(t.order || []).includes(x))];
  const hidden = arr(t.hidden, ids(TABS)).filter(x => x !== 'today');   // Today can't be hidden: it's home
  const out = {
    start: ids(TABS).includes(c.start) && !hidden.includes(c.start) ? c.start : 'today',
    tabs: { hidden, order },
    today: { hidden: arr(c.today?.hidden, TODAY_CARDS), pinned: arr(c.today?.pinned, TODAY_CARDS), top: num(c.today?.top, 0, 12, 1) },
    brief: { off: arr(c.brief?.off, ids(BRIEF_LINES)) },
    ...(['simple', 'recommended', 'everything'].includes(c.preset) ? { preset: c.preset } : {}),
  };
  return out;
}
/** Change one part: returns the new state (patch is merged one level deep). */
export function setCustom(s, part, patch) { const cur = custom(s); return { ...s, settings: { ...s.settings, custom: { ...cur, [part]: typeof patch === 'object' && !Array.isArray(patch) ? { ...cur[part], ...patch } : patch } } }; }
export const toggleIn = (list, id) => list.includes(id) ? list.filter(x => x !== id) : [...list, id];
export function move(list, id, dir) { const i = list.indexOf(id), j = i + dir; if (i < 0 || j < 0 || j >= list.length) return list; const l = [...list]; [l[i], l[j]] = [l[j], l[i]]; return l; }
export const visibleTabs = (s) => { const c = custom(s); return c.tabs.order.filter(t => !c.tabs.hidden.includes(t)); };
export const briefOn = (s, id) => !custom(s).brief.off.includes(id);

// ── simple by default, a toolbox for the rest (Autolime 1.3.0): presets switch whole tabs and Today cards on or off.
// Someone who only needs their shifts gets Simple; the owner, who uses everything, keeps Everything.
export const PRESETS = {
  simple: { label: 'Simple', says: 'Today, Calendar, Team and Month. Nurses and Career are hidden.', tabs: ['nurses', 'career'], cards: ['Nurses', 'Contract dates', 'Licences', 'On call', 'Schedule update'] },
  recommended: { label: 'Recommended', says: 'Every tab, with the quieter Today cards hidden.', tabs: [], cards: ['Contract dates', 'On call'] },
  everything: { label: 'Everything', says: 'Every tab and every card.', tabs: [], cards: [] },
};
export function applyPreset(s, name) {
  const p = PRESETS[name] || PRESETS.everything, c = custom(s);
  return { ...s, settings: { ...s.settings, custom: { ...c, preset: name, tabs: { ...c.tabs, hidden: p.tabs }, today: { ...c.today, hidden: p.cards } } } };
}
export function presetOf(s) { const n = s?.settings?.custom?.preset; return PRESETS[n] ? n : null; }
