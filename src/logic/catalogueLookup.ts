import type { Catalogue, GarmentTypeId, Option, OptionGroup, Style } from '../types';

/** Anything the compatibility rules can talk about: a style or an option. */
export interface Choice {
  id: string;
  name: string;
  groupKey: string;
  /** Position in the flow: the style is -1, then option groups in step order. */
  rank: number;
  requires?: string[];
  incompatibleWith?: string[];
}

export function makeLookup(cat: Catalogue) {
  const groupById = new Map(cat.optionGroups.map((g) => [g.id, g]));
  const choices = new Map<string, Choice>();
  for (const s of cat.styles) {
    choices.set(s.id, { id: s.id, name: s.name, groupKey: 'style', rank: -1, requires: s.requires, incompatibleWith: s.incompatibleWith });
  }
  for (const o of cat.options) {
    const g = groupById.get(o.groupId)!;
    choices.set(o.id, { id: o.id, name: o.name, groupKey: g.key, rank: g.order, requires: o.requires, incompatibleWith: o.incompatibleWith });
  }
  return {
    choice: (id: string) => choices.get(id),
    group: (id: string) => groupById.get(id),
    style: (id?: string): Style | undefined => cat.styles.find((s) => s.id === id),
    option: (id?: string): Option | undefined => cat.options.find((o) => o.id === id),
    groupsFor: (g: GarmentTypeId): OptionGroup[] =>
      cat.optionGroups.filter((x) => x.garmentTypeId === g).sort((a, b) => a.order - b.order),
    optionsIn: (groupId: string): Option[] => cat.options.filter((o) => o.groupId === groupId && o.active),
  };
}

export type Lookup = ReturnType<typeof makeLookup>;
