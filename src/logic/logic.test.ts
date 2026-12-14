import { describe, expect, it } from 'vitest';
import { catalogue as cat, settings } from '../data/catalogue';
import { initialFabricStock } from '../data/inventory';
import type { Selection } from '../types';
import { applyStyle, checkOption, revalidate } from './compatibility';
import { formatAddon, formatINR, priceLines, totalPrice } from './pricing';
import { buttonsNeeded, fabricLevel, similarInStock } from './stock';

const base = (garmentTypeId: Selection['garmentTypeId'], styleId: string): Selection =>
  applyStyle(cat, { garmentTypeId, options: {} }, styleId);

describe('catalogue integrity', () => {
  it('has 10 styles and every style default is a real, allowed option', () => {
    expect(cat.styles).toHaveLength(10);
    for (const s of cat.styles) {
      const sel = base(s.garmentTypeId, s.id);
      for (const [key, id] of Object.entries(s.defaults)) {
        expect(cat.options.some((o) => o.id === id), `${s.id}.${key}`).toBe(true);
        expect(sel.options[key], `${s.id} default ${key} survives validation`).toBe(id);
      }
    }
  });

  it('every option group of a garment has a step on that garment', () => {
    for (const g of cat.optionGroups) {
      const gt = cat.garmentTypes.find((x) => x.id === g.garmentTypeId)!;
      expect(gt.steps.map((s) => s.key)).toContain(g.step);
    }
  });
});

describe('compatibility', () => {
  it('French cuff needs a full sleeve', () => {
    const sel = base('shirt', 'shirt-cutaway');
    const half = { ...sel, options: { ...sel.options, sleeve: 'shirt-sleeve-half' } };
    const v = checkOption(cat, half, 'shirt-cuff-french');
    expect(v.ok).toBe(false);
    expect(v.reason).toMatch(/Full sleeve/);
    expect(checkOption(cat, sel, 'shirt-cuff-french').ok).toBe(true);
  });

  it('switching to half sleeve resets the cuff to the hemmed sleeve', () => {
    const sel = base('shirt', 'shirt-cutaway');
    const r = revalidate(cat, { ...sel, options: { ...sel.options, sleeve: 'shirt-sleeve-half' } }, 'sleeve');
    expect(r.selection.options.cuff).toBe('shirt-cuff-none');
    expect(r.reset).toEqual(['Curved cuff']);
  });

  it('a style can lock the closure (Double Breasted Rover only allows 6×2)', () => {
    const sel = base('jacket', 'jacket-rover-db');
    expect(checkOption(cat, sel, 'jacket-closure-sb2')).toEqual({ ok: false, reason: 'Double Breasted Rover Jacket needs Double breasted, 6×2' });
    expect(checkOption(cat, sel, 'jacket-closure-db6').ok).toBe(true);
  });

  it('band collar is not allowed with a 2-button lapel jacket', () => {
    const sel = base('jacket', 'jacket-nomad');
    expect(checkOption(cat, sel, 'jacket-lapel-band').ok).toBe(false);
    expect(checkOption(cat, sel, 'jacket-lapel-peak').ok).toBe(true);
  });

  it('incompatibleWith: an earlier pick disables, a later pick is reset (double pleat vs slim fit)', () => {
    const sel = base('trouser', 'trouser-worko');
    const dbl = { ...sel, options: { ...sel.options, pleats: 'trouser-pleat-double' } };
    expect(checkOption(cat, dbl, 'trouser-fit-slim').ok).toBe(false);
    // Fit comes later, so a slim fit never blocks choosing double pleats...
    const slim = { ...sel, options: { ...sel.options, fit: 'trouser-fit-slim' } };
    expect(checkOption(cat, slim, 'trouser-pleat-double').ok).toBe(true);
    // ...instead the fit is reset.
    const r = revalidate(cat, { ...slim, options: { ...slim.options, pleats: 'trouser-pleat-double' } }, 'pleats');
    expect(r.selection.options.fit).toBe('trouser-fit-regular');
    expect(r.reset).toEqual(['Slim']);
  });

  it('a later choice never locks an earlier one (French cuff does not block half sleeve)', () => {
    const sel = base('shirt', 'shirt-cutaway');
    const french = { ...sel, options: { ...sel.options, cuff: 'shirt-cuff-french' } };
    expect(checkOption(cat, french, 'shirt-sleeve-half').ok).toBe(true);
  });

  it('changing style keeps nothing invalid', () => {
    const sel = base('jacket', 'jacket-nomad');
    const next = applyStyle(cat, sel, 'jacket-chore');
    expect(next.options.closure).toBe('jacket-closure-sb5');
    expect(next.options.lapel).toBe('jacket-lapel-band');
  });
});

describe('pricing', () => {
  it('base + fabric + options + monogram', () => {
    const sel: Selection = {
      ...base('shirt', 'shirt-cutaway'),
      fabricId: 'f-linen',
      colourId: 'linen-sand',
      monogram: { text: 'ab', thread: 'navy' },
    };
    sel.options.cuff = 'shirt-cuff-french'; // +800
    sel.options.buttons = 'shirt-btn-horn'; // +600
    expect(totalPrice(cat, settings, sel)).toBe(12000 + 3000 + 800 + 600 + 500);
    expect(priceLines(cat, settings, sel).at(-1)).toEqual({ label: 'Monogram', detail: 'AB', amount: 500 });
  });

  it('formats rupees the Indian way', () => {
    expect(formatINR(154000)).toBe('₹1,54,000');
    expect(formatAddon(0)).toBe('Included');
    expect(formatAddon(-500)).toBe('−₹500');
  });
});

describe('stock', () => {
  it('levels: out below consumption, low under threshold', () => {
    expect(fabricLevel({ availableM: 1.9, reservedM: 0, lowStockM: 5 }, 2.4)).toBe('out');
    expect(fabricLevel({ availableM: 1.9, reservedM: 0, lowStockM: 5 }, 1.3)).toBe('low');
    expect(fabricLevel({ availableM: 22, reservedM: 0, lowStockM: 5 }, 1.6)).toBe('in');
    expect(fabricLevel(undefined, 1)).toBe('out');
  });

  it('counts buttons from style and options', () => {
    const sel = base('shirt', 'shirt-buttondown'); // collar 2 + cuff 2 + placket 7
    expect(buttonsNeeded(cat, sel)).toBe(11);
    const jacket = base('jacket', 'jacket-nomad'); // sleeves 8 + closure 2
    expect(buttonsNeeded(cat, jacket)).toBe(10);
  });

  it('suggests 3 in-stock colours, never the out-of-stock one', () => {
    const stock = initialFabricStock();
    const out = cat.colours.find((c) => stock[c.id].availableM === 0)!;
    const s = similarInStock(cat, out, cat.fabrics.map((f) => f.id), stock, 1.6);
    expect(s).toHaveLength(3);
    for (const c of s) expect(stock[c.id].availableM).toBeGreaterThanOrEqual(1.6);
    expect(s.map((c) => c.id)).not.toContain(out.id);
  });
});
