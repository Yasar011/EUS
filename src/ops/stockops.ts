// Stores logic, as professional inventory systems do it: goods received against
// purchase orders with inspection and fabric rolls, weighted-average cost,
// reorder suggestions, stock counts, returns, ABC classes and stock ageing.
// Pure functions returning database writes.
import type { Grn, GrnLine, PoLine, PurchaseOrder, Roll, StockItem, StoreLocation, StockMove, Supplier } from './model';

const r2 = (n: number) => Math.round(n * 100) / 100;
const pad = (n: number) => String(n).padStart(4, '0');
export const docId = (prefix: 'PO' | 'GRN' | 'CNT' | 'R', n: number) => `${prefix}-${pad(n)}`;

/** New average cost after receiving: (old qty x old cost + new qty x new cost) / total. */
export function weightedCost(qty: number, cost: number, inQty: number, inCost: number): number {
  const total = Math.max(0, qty) + inQty;
  return total > 0 ? r2((Math.max(0, qty) * cost + inQty * inCost) / total) : inCost;
}

export const poTotal = (lines: PoLine[]) => r2(lines.reduce((s, l) => s + l.qty * l.unitCost, 0));
export const freeQty = (i: StockItem) => r2(i.qty - i.reserved);

/**
 * Post a goods received note: accepted quantity goes into stock at weighted
 * cost, rejected quantity is logged and not stocked, each fabric roll is
 * recorded, and the purchase order is marked part or fully received.
 */
export function grnPatch(
  items: Record<string, StockItem>, grn: Omit<Grn, 'total'>, po: PurchaseOrder | undefined, rollStart: number, keyOf: () => string,
): { patch: Record<string, unknown>; total: number; rollsUsed: number } {
  const patch: Record<string, unknown> = {};
  let total = 0;
  let rollN = rollStart;
  const at = grn.at;
  const sums: Record<string, { qty: number; cost: number }> = {};
  grn.lines.forEach((l) => {
    const accepted = Math.max(0, r2(l.qty - l.rejected));
    total += accepted * l.unitCost;
    const prev = sums[l.code] ?? { qty: items[l.code]?.qty ?? 0, cost: items[l.code]?.costPrice ?? l.unitCost };
    sums[l.code] = { qty: r2(prev.qty + accepted), cost: weightedCost(prev.qty, prev.cost, accepted, l.unitCost) };
    if (accepted > 0) patch[`stock/moves/${keyOf()}`] = { code: l.code, type: 'receive', qty: accepted, ref: grn.id, by: grn.by, at, note: `${grn.supplierName}${grn.invoice ? ` · invoice ${grn.invoice}` : ''}` } satisfies StockMove;
    if (l.rejected > 0) patch[`stock/moves/${keyOf()}`] = { code: l.code, type: 'reject', qty: 0, ref: grn.id, by: grn.by, at, reason: `${l.rejected} ${l.unit} failed inspection, returned to supplier` } satisfies StockMove;
    (l.rolls ?? []).filter((r) => r.pass !== false).forEach((r) => {
      const id = docId('R', ++rollN);
      patch[`stock/rolls/${l.code}/${id}`] = {
        id, code: l.code, rollNo: r.rollNo, length: r.length, remaining: r.length, grnId: grn.id, receivedAt: at,
        ...(r.shade ? { shade: r.shade } : {}), ...(r.width ? { width: r.width } : {}), ...(r.points !== undefined ? { points: r.points } : {}),
        ...(items[l.code]?.location ? { location: items[l.code].location } : {}),
      } satisfies Roll;
    });
  });
  Object.entries(sums).forEach(([code, v]) => {
    patch[`stock/items/${code}/qty`] = v.qty;
    patch[`stock/items/${code}/costPrice`] = v.cost;
  });
  if (po) {
    const lines = po.lines.map((pl) => {
      const got = grn.lines.filter((g) => g.code === pl.code).reduce((s, g) => s + Math.max(0, g.qty - g.rejected), 0);
      return { ...pl, received: r2(pl.received + got) };
    });
    patch[`stock/pos/${po.id}/lines`] = lines;
    patch[`stock/pos/${po.id}/status`] = lines.every((l) => l.received >= l.qty - 1e-9) ? 'received' : 'part';
  }
  patch[`stock/grns/${grn.id}`] = { ...grn, total: r2(total) };
  return { patch, total: r2(total), rollsUsed: rollN - rollStart };
}

/** Lines still to come on an order. */
export const poOpenLines = (po: PurchaseOrder): GrnLine[] => po.lines
  .filter((l) => l.received < l.qty - 1e-9)
  .map((l) => ({ code: l.code, name: l.name, unit: l.unit, qty: r2(l.qty - l.received), rejected: 0, unitCost: l.unitCost, inspection: 'not-checked' }));

/** What is already ordered and not yet received, per item. */
export function onOrder(pos: PurchaseOrder[]): Record<string, number> {
  const out: Record<string, number> = {};
  pos.filter((p) => p.status === 'sent' || p.status === 'part' || p.status === 'draft').forEach((p) => p.lines.forEach((l) => {
    out[l.code] = r2((out[l.code] ?? 0) + Math.max(0, l.qty - l.received));
  }));
  return out;
}

export interface Suggestion { item: StockItem; free: number; ordered: number; suggest: number }

/**
 * Items at or below their reorder point, with how much to order to get back to
 * the maximum level (three times the reorder point when no maximum is set),
 * after what is already on order. Grouped by supplier.
 */
export function reorderSuggestions(items: StockItem[], pos: PurchaseOrder[], suppliers: Supplier[]): { supplier: Supplier | null; name: string; lines: Suggestion[] }[] {
  const ordered = onOrder(pos);
  const lines: Suggestion[] = items
    .map((item) => ({ item, free: freeQty(item), ordered: ordered[item.code] ?? 0 }))
    .filter((x) => x.free + x.ordered <= x.item.reorderAt)
    .map((x) => {
      const max = x.item.maxLevel ?? Math.max(x.item.reorderAt * 3, x.item.unit === 'm' ? 20 : 10);
      const raw = max - x.free - x.ordered;
      const suggest = x.item.unit === 'm' ? Math.ceil(raw) : Math.ceil(raw);
      return { ...x, suggest: Math.max(1, suggest) };
    });
  const groups: Record<string, Suggestion[]> = {};
  lines.forEach((l) => { const k = l.item.supplier ?? 'No supplier'; (groups[k] ??= []).push(l); });
  return Object.entries(groups).map(([name, ls]) => ({ supplier: suppliers.find((s) => s.name === name) ?? null, name, lines: ls }));
}

/** A count: each difference becomes an adjustment with the reason. */
export function countPatch(items: Record<string, StockItem>, counted: Record<string, number>, ref: string, by: string, at: string, keyOf: () => string): { patch: Record<string, unknown>; lines: { code: string; name: string; system: number; counted: number; variance: number }[] } {
  const patch: Record<string, unknown> = {};
  const lines = Object.entries(counted).map(([code, c]) => {
    const i = items[code];
    const variance = r2(c - i.qty);
    if (variance !== 0) {
      patch[`stock/items/${code}/qty`] = r2(c);
      patch[`stock/moves/${keyOf()}`] = { code, type: 'adjust', qty: variance, ref, by, at, reason: 'Stock count' } satisfies StockMove;
    }
    return { code, name: i.name, system: i.qty, counted: r2(c), variance };
  });
  return { patch, lines };
}

/** Material coming back from the floor (left over or not needed). */
export function returnPatch(item: StockItem, qty: number, by: string, at: string, reason: string, jobId?: string): { patch: Record<string, unknown>; move: StockMove } | { error: string } {
  if (!(qty > 0)) return { error: 'Enter how much came back.' };
  return {
    patch: { [`stock/items/${item.code}/qty`]: r2(item.qty + qty) },
    move: { code: item.code, type: 'return', qty: r2(qty), unitCost: item.costPrice, by, at, reason, ...(jobId ? { jobId } : {}) },
  };
}

/** ABC classes: A = the items making the first 80% of stock value, B the next 15%, C the rest. */
export function abc(items: StockItem[]): Record<string, 'A' | 'B' | 'C'> {
  const sorted = [...items].sort((a, b) => b.qty * b.costPrice - a.qty * a.costPrice);
  const total = sorted.reduce((s, i) => s + Math.max(0, i.qty) * i.costPrice, 0) || 1;
  let run = 0;
  const out: Record<string, 'A' | 'B' | 'C'> = {};
  sorted.forEach((i) => {
    const before = run / total;
    run += Math.max(0, i.qty) * i.costPrice;
    out[i.code] = before < 0.8 ? 'A' : before < 0.95 ? 'B' : 'C';
  });
  return out;
}

/** Days since each item last moved, and the value in each age band. */
export function ageing(items: StockItem[], moves: StockMove[], now: Date) {
  const last: Record<string, number> = {};
  moves.forEach((m) => { const t = new Date(m.at).getTime(); if (!last[m.code] || t > last[m.code]) last[m.code] = t; });
  const bands = { '0–30 days': 0, '31–90 days': 0, '91–180 days': 0, 'Over 180 days': 0 };
  const days: Record<string, number> = {};
  items.forEach((i) => {
    const d = Math.floor((now.getTime() - (last[i.code] ?? new Date(i.createdAt).getTime())) / 86400000);
    days[i.code] = d;
    const v = Math.max(0, i.qty) * i.costPrice;
    if (d <= 30) bands['0–30 days'] += v; else if (d <= 90) bands['31–90 days'] += v; else if (d <= 180) bands['91–180 days'] += v; else bands['Over 180 days'] += v;
  });
  return { days, bands };
}

// ── Store locations ─────────────────────────────────────────────

/** A short code from a place name: "Rack F1" -> L-F1, "Button cabinet" -> L-BC. */
export function locationCode(name: string, taken: Set<string> = new Set()): string {
  const words = name.trim().toUpperCase().split(/\s+/).filter(Boolean);
  const tag = words.find((w) => /\d/.test(w)) ?? words.map((w) => w[0]).join('');
  const base = `L-${tag.replace(/[^A-Z0-9-]/g, '') || 'X'}`;
  let code = base;
  for (let n = 2; taken.has(code); n++) code = `${base}-${n}`;
  return code;
}

const KIND_WORDS: [RegExp, StoreLocation['kind']][] = [[/rack/i, 'rack'], [/shelf/i, 'shelf'], [/box/i, 'box'], [/cabinet|almirah/i, 'cabinet'], [/bin/i, 'bin'], [/table/i, 'table']];
export const kindFromName = (name: string): StoreLocation['kind'] => KIND_WORDS.find(([r]) => r.test(name))?.[1] ?? 'shelf';

/** Locations for the free-text places already written on items, and each item's new code. */
export function locationsFromItems(items: StockItem[], existing: Record<string, StoreLocation>, by: string, at: string): { locations: StoreLocation[]; itemCodes: Record<string, string> } {
  const taken = new Set(Object.keys(existing));
  const byName = new Map(Object.values(existing).map((l) => [l.name.toLowerCase(), l.code]));
  const locations: StoreLocation[] = [];
  const itemCodes: Record<string, string> = {};
  items.forEach((i) => {
    const place = i.location?.trim();
    if (!place || existing[place]) return;
    let code = byName.get(place.toLowerCase());
    if (!code) {
      code = locationCode(place, taken);
      taken.add(code);
      byName.set(place.toLowerCase(), code);
      locations.push({ code, name: place, zone: i.kind === 'fabric' ? 'Fabric store' : /button/i.test(place) ? 'Buttons' : 'Trims store', kind: kindFromName(place), active: true, createdAt: at, createdBy: by });
    }
    itemCodes[i.code] = code;
  });
  return { locations, itemCodes };
}

/** "Rack F1", or the old free text if the place is not a known location. */
export const placeName = (i: { location?: string; spot?: string } | undefined, locations: Record<string, StoreLocation>) =>
  !i?.location ? '' : `${locations[i.location]?.name ?? i.location}${i.spot ? `, ${i.spot}` : ''}`;
