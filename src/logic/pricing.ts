// Pure pricing. price = style base + fabric add-on + Σ option add-ons + monogram.
import type { Catalogue, Selection, Settings } from '../types';

export interface PriceLine {
  label: string;
  detail?: string;
  amount: number;
}

export function priceLines(cat: Catalogue, settings: Settings, sel: Selection): PriceLine[] {
  const lines: PriceLine[] = [];
  const style = cat.styles.find((s) => s.id === sel.styleId);
  if (!style) return lines;
  lines.push({ label: style.name, detail: 'Base price', amount: style.basePrice });

  const fabric = cat.fabrics.find((f) => f.id === sel.fabricId);
  if (fabric) {
    const colour = cat.colours.find((c) => c.id === sel.colourId);
    lines.push({
      label: fabric.name,
      detail: colour?.name,
      amount: fabric.priceAddon[style.garmentTypeId] ?? 0,
    });
  }

  const groups = cat.optionGroups
    .filter((g) => g.garmentTypeId === style.garmentTypeId)
    .sort((a, b) => a.order - b.order);
  for (const g of groups) {
    const o = cat.options.find((x) => x.id === sel.options[g.key]);
    if (o) lines.push({ label: g.label, detail: o.name, amount: o.priceAddon });
  }

  if (sel.monogram?.text.trim()) {
    lines.push({ label: 'Monogram', detail: sel.monogram.text.trim().toUpperCase(), amount: settings.monogramPrice });
  }
  return lines;
}

export function totalPrice(cat: Catalogue, settings: Settings, sel: Selection): number {
  return priceLines(cat, settings, sel).reduce((sum, l) => sum + l.amount, 0);
}

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
export const formatINR = (n: number) => inr.format(n);

/** Signed add-on for option cards: "+₹500", "−₹500", "Included". */
export function formatAddon(n: number): string {
  if (n === 0) return 'Included';
  return (n > 0 ? '+' : '−') + inr.format(Math.abs(n));
}

export function estimatedDelivery(settings: Settings, from = new Date()): Date {
  const d = new Date(from);
  d.setDate(d.getDate() + settings.standardLeadDays);
  return d;
}
