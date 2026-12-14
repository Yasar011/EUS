// Pure stock rules: what can be sold right now.
import type { Catalogue, Colour, FabricStock, FitKey, Selection, Settings, StockLevel, TrimStock } from '../types';

export function fitKeyOf(cat: Catalogue, sel: Selection): FitKey {
  const o = cat.options.find((x) => x.id === sel.options.fit);
  return o?.fitKey ?? 'regular';
}

/** Metres of fabric one garment needs for the chosen (or default regular) fit. */
export function fabricNeeded(settings: Settings, sel: Selection, fit: FitKey): number {
  if (!sel.garmentTypeId) return 0;
  return settings.fabricConsumption[sel.garmentTypeId][fit];
}

export function fabricLevel(stock: FabricStock | undefined, neededM: number): StockLevel {
  if (!stock || stock.availableM < neededM) return 'out';
  if (stock.availableM - neededM < stock.lowStockM) return 'low';
  return 'in';
}

/** Total buttons the garment uses: style closure + every picked option that adds some. */
export function buttonsNeeded(cat: Catalogue, sel: Selection): number {
  const style = cat.styles.find((s) => s.id === sel.styleId);
  let n = style?.buttons ?? 0;
  for (const id of Object.values(sel.options)) n += cat.options.find((o) => o.id === id)?.buttons ?? 0;
  return n;
}

export function trimLevel(stock: TrimStock | undefined, needed: number): StockLevel {
  if (!stock || stock.available < needed) return 'out';
  if (stock.available - needed < stock.lowStock) return 'low';
  return 'in';
}

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Perceptual-ish colour distance (weighted RGB, "redmean"). */
export function colourDistance(a: string, b: string): number {
  const [r1, g1, b1] = rgb(a);
  const [r2, g2, b2] = rgb(b);
  const rm = (r1 + r2) / 2;
  const dr = r1 - r2, dg = g1 - g2, db = b1 - b2;
  return Math.sqrt((2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db);
}

/**
 * Up to `n` in-stock colours closest to `target`, among fabrics allowed for the garment.
 * Same-fabric colours win ties so the customer changes as little as possible.
 */
export function similarInStock(
  cat: Catalogue,
  target: Colour,
  allowedFabricIds: string[],
  stock: Record<string, FabricStock>,
  neededM: number,
  n = 3,
): Colour[] {
  return cat.colours
    .filter((c) => c.id !== target.id && c.active && allowedFabricIds.includes(c.fabricId))
    .filter((c) => fabricLevel(stock[c.id], neededM) !== 'out')
    .map((c) => ({ c, d: colourDistance(c.hex, target.hex) + (c.fabricId === target.fabricId ? 0 : 25) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, n)
    .map((x) => x.c);
}
