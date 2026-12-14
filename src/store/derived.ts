// Derived, read-only facts about the current configuration, shared by screens.
import { catalogue, measurementSets, settings } from '../data/catalogue';
import { checkOption } from '../logic/compatibility';
import { buttonsNeeded, fabricLevel, fabricNeeded, fitKeyOf, trimLevel } from '../logic/stock';
import type { Selection } from '../types';
import { useInventory } from './inventory';
import { stepKeys, useStudio } from './studio';
import { en } from '../i18n/en';

export function stepLabel(key: string, garmentTypeId?: Selection['garmentTypeId']): string {
  const gt = catalogue.garmentTypes.find((g) => g.id === (garmentTypeId ?? 'shirt'))!;
  return en.steps[key] ?? gt.steps.find((s) => s.key === key)?.label ?? key;
}

/** Why the customer can't continue from a step yet (undefined = good to go). */
export function blocker(step: string, sel: Selection, stock: ReturnType<typeof useInventory.getState>, measure?: Record<string, number>): string | undefined {
  const fit = fitKeyOf(catalogue, sel);
  const needM = fabricNeeded(settings, sel, fit);
  switch (step) {
    case 'garment': return sel.garmentTypeId ? undefined : 'Choose a garment';
    case 'style': return sel.styleId ? undefined : 'Choose a style';
    case 'fabric': return sel.fabricId ? undefined : 'Choose a fabric';
    case 'colour':
      if (!sel.colourId) return 'Choose a colour';
      return fabricLevel(stock.fabric[sel.colourId], needM) === 'out' ? en.pickColourFirst : undefined;
    case 'review': return undefined;
    case 'confirm': return undefined;
    case 'measure': {
      if (!sel.garmentTypeId) return 'Choose a garment';
      const left = measurementSets[sel.garmentTypeId].fields.filter((f) => !((measure?.[f.key] ?? 0) > 0)).length;
      return left ? en.measure.missing(left) : undefined;
    }
  }
  // An option step: every group in it must have a valid, in-stock pick.
  if (!sel.garmentTypeId) return 'Choose a garment';
  const groups = catalogue.optionGroups.filter((g) => g.garmentTypeId === sel.garmentTypeId && g.step === step);
  for (const g of groups) {
    const id = sel.options[g.key];
    if (!id) return `Choose ${g.label.toLowerCase()}`;
    const v = checkOption(catalogue, sel, id);
    if (!v.ok) return v.reason;
    const opt = catalogue.options.find((o) => o.id === id)!;
    if (opt.trimId && trimLevel(stock.trims[opt.trimId], buttonsNeeded(catalogue, sel)) === 'out') return en.buttonsOut;
    if (opt.fitKey && sel.colourId && fabricLevel(stock.fabric[sel.colourId], fabricNeeded(settings, sel, opt.fitKey)) === 'out') {
      return 'Not enough fabric for this fit';
    }
  }
  return undefined;
}

/** Hook: the step list, where we are, and what is complete. */
export function useProgress() {
  const { step, furthest, selection, measure } = useStudio();
  const stock = useInventory();
  const keys = stepKeys(selection.garmentTypeId);
  const index = keys.indexOf(step);
  const done = keys.map((k, i) => i < furthest && !blocker(k, selection, stock, measure.valuesCm) && k !== 'confirm');
  return { keys, index, furthest, done, blocked: blocker(step, selection, stock, measure.valuesCm) };
}
