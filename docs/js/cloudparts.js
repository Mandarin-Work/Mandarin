// How Mandarin's data is laid out on Drive (the family cloud model, claude/cloud-model.md): a small core file (state.json:
// settings, me, rules, CV, tombstones, edit times) and every record (rotas, corrections, postings, shift log, jobs, pay…) spread
// over 16 part files (part-00.json … part-15.json) by a hash of the record's collection and id. Logging a shift or fixing a day
// changes one part, so one small file is uploaded instead of every rota; a sync where another device changed one thing downloads
// one part. A state.json from before the split (everything inside it) is still read, and merges the same way. Pure (no network).
import { RECORD_MAPS } from './store.js';

export const PARTS = 16;                // never change without a migration
export const LAYOUT = 2;                // 1 = everything in state.json, 2 = core + parts
export const COLLS = ['rotas', ...Object.keys(RECORD_MAPS)];
export const partName = (i) => `part-${String(i).padStart(2, '0')}.json`;
export const isPart = (name) => /^part-\d\d\.json$/.test(name || '');
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
/** Which part a record lives in (stable forever). */
export const partOf = (coll, id) => hash(`${coll}:${id}`) % PARTS;
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const when = (coll, r) => coll === 'rotas' ? Date.parse(r?.importedAt || '') || 0 : Math.max(+r?.at || 0, +r?.at2 || 0);

/** A state → { core, parts: { 'part-00.json': {part, layout, data: {coll: {id: record}}}, … } } — all 16, empty ones included,
 *  so a part emptied by deletes is written empty rather than left holding stale records. */
export function split(state) {
  const rest = { ...(state || {}) }, parts = {};
  for (let i = 0; i < PARTS; i++) parts[partName(i)] = { part: i, layout: LAYOUT, data: {} };
  for (const coll of COLLS) {
    const m = rest[coll]; delete rest[coll];
    if (!isObj(m)) continue;
    for (const [id, r] of Object.entries(m)) ((parts[partName(partOf(coll, id))].data[coll] ||= {}))[id] = r;
  }
  return { core: { ...rest, layout: LAYOUT, parts: PARTS }, parts };
}
/** core (may be an old single state.json with everything inside) + any parts read → one state for the merge. Records from parts
 *  win over the same id in an old core when newer (the merge then goes record by record anyway). */
export function join(core, parts = {}) {
  const { layout, parts: _n, ...rest } = isObj(core) ? core : {};
  const out = { ...rest };
  for (const coll of COLLS) out[coll] = { ...(isObj(rest[coll]) ? rest[coll] : {}) };
  for (const p of Object.values(parts)) {
    if (!isObj(p) || !isObj(p.data)) continue;
    for (const coll of COLLS) for (const [id, r] of Object.entries(isObj(p.data[coll]) ? p.data[coll] : {})) if (!out[coll][id] || when(coll, r) >= when(coll, out[coll][id])) out[coll][id] = r;
  }
  return out;
}
/** How many records a state holds (for the mass-delete stop). */
export const recordCount = (s) => COLLS.reduce((n, c) => n + (isObj(s?.[c]) ? Object.keys(s[c]).length : 0), 0);
