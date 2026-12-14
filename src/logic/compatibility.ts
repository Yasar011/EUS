// Pure compatibility rules. No React, no storage: unit tested.
//
// Rules a style or option can declare:
//  - incompatibleWith: ids that can never be combined with it (checked both ways)
//  - requires: ids it needs. Ids are grouped by their option group; for each group,
//    the current pick in that group must be one of the listed ids (or still empty).
//    Also checked both ways: an earlier pick that "requires" something in this
//    group disables every option here that it doesn't list.
//
// Only choices made EARLIER in the flow (style first, then option groups in step
// order) can disable a candidate. Later choices never lock earlier ones: changing
// an earlier choice instead resets the later ones that no longer fit (revalidate).
import type { Catalogue, Selection } from '../types';
import { makeLookup, type Choice, type Lookup } from './catalogueLookup';

export interface Verdict {
  ok: boolean;
  reason?: string;
}

/** groupKey -> picked id, including the style under the key "style". */
export function picks(sel: Selection): Record<string, string> {
  const p: Record<string, string> = { ...sel.options };
  if (sel.styleId) p.style = sel.styleId;
  return p;
}

function requiredByGroup(ids: string[] | undefined, lk: Lookup): Map<string, string[]> {
  const m = new Map<string, string[]>();
  for (const id of ids ?? []) {
    const c = lk.choice(id);
    if (!c) continue;
    m.set(c.groupKey, [...(m.get(c.groupKey) ?? []), id]);
  }
  return m;
}

const names = (ids: string[], lk: Lookup) => ids.map((i) => lk.choice(i)?.name ?? i).join(' or ');

export function checkChoice(candidate: Choice, current: Record<string, string>, lk: Lookup): Verdict {
  for (const [groupKey, pickedId] of Object.entries(current)) {
    if (groupKey === candidate.groupKey) continue;
    const picked = lk.choice(pickedId);
    if (!picked || picked.rank >= candidate.rank) continue;

    if (candidate.incompatibleWith?.includes(pickedId) || picked.incompatibleWith?.includes(candidate.id)) {
      return { ok: false, reason: `Not available with ${picked.name}` };
    }
    // What the picked choice needs from the candidate's group.
    const needs = requiredByGroup(picked.requires, lk).get(candidate.groupKey);
    if (needs && !needs.includes(candidate.id)) {
      return { ok: false, reason: `${picked.name} needs ${names(needs, lk)}` };
    }
  }
  // What the candidate needs from groups that are already picked.
  for (const [groupKey, needs] of requiredByGroup(candidate.requires, lk)) {
    const pickedId = current[groupKey];
    const picked = pickedId ? lk.choice(pickedId) : undefined;
    if (picked && picked.rank < candidate.rank && !needs.includes(pickedId)) {
      return { ok: false, reason: `Needs ${names(needs, lk)}` };
    }
  }
  return { ok: true };
}

export function checkOption(cat: Catalogue, sel: Selection, optionId: string): Verdict {
  const lk = makeLookup(cat);
  const c = lk.choice(optionId);
  if (!c) return { ok: false, reason: 'Unknown option' };
  return checkChoice(c, picks(sel), lk);
}

export interface Revalidated {
  selection: Selection;
  /** Names of choices that had to be reset. */
  reset: string[];
}

/**
 * After `changedKey` changes, drop any other pick that is no longer allowed.
 * A dropped pick falls back to the style's default when that default is allowed.
 */
export function revalidate(cat: Catalogue, sel: Selection, changedKey: string): Revalidated {
  const lk = makeLookup(cat);
  const style = lk.style(sel.styleId);
  const options = { ...sel.options };
  const reset: string[] = [];
  const order = sel.garmentTypeId ? lk.groupsFor(sel.garmentTypeId).map((g) => g.key) : Object.keys(options);

  for (const key of order) {
    if (key === changedKey || !options[key]) continue;
    const current = picks({ ...sel, options });
    const rest = { ...current };
    delete rest[key];
    const c = lk.choice(options[key]);
    if (c && checkChoice(c, rest, lk).ok) continue;

    reset.push(c?.name ?? options[key]);
    const fallback = style?.defaults[key];
    const fb = fallback ? lk.choice(fallback) : undefined;
    if (fb && fb.id !== options[key] && checkChoice(fb, rest, lk).ok) options[key] = fb.id;
    else {
      // Pick the first allowed option in the group, or leave it empty.
      const g = lk.groupsFor(sel.garmentTypeId!).find((x) => x.key === key);
      const first = g && lk.optionsIn(g.id).map((o) => lk.choice(o.id)!).find((o) => checkChoice(o, rest, lk).ok);
      if (first) options[key] = first.id;
      else delete options[key];
    }
  }
  return { selection: { ...sel, options }, reset };
}

/** Apply a style: set its defaults, keeping earlier picks only where still valid. */
export function applyStyle(cat: Catalogue, sel: Selection, styleId: string): Selection {
  const lk = makeLookup(cat);
  const style = lk.style(styleId);
  if (!style) return sel;
  return revalidate(cat, { ...sel, styleId, options: { ...style.defaults } }, 'style').selection;
}
