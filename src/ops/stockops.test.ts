import { describe, expect, it } from 'vitest';
import type { PurchaseOrder, StockItem, Supplier } from './model';
import { abc, ageing, countPatch, grnPatch, onOrder, poOpenLines, reorderSuggestions, returnPatch, weightedCost } from './stockops';

const item = (p: Partial<StockItem>): StockItem => ({
  code: 'FAB-0001', kind: 'fabric', name: 'Poplin, white', category: 'Shirting', unit: 'm', qty: 10, reserved: 0, reorderAt: 5,
  costPrice: 400, sellPrice: 1000, createdAt: '2026-01-01T00:00:00Z', createdBy: 't', ...p,
});
let k = 0;
const key = () => `k${++k}`;

describe('stores', () => {
  it('weighted average cost', () => {
    expect(weightedCost(10, 400, 10, 500)).toBe(450);
    expect(weightedCost(0, 0, 5, 300)).toBe(300);
  });
  it('goods receipt: accepted stock at average cost, rejects logged, rolls kept, PO part-received', () => {
    const items = { 'FAB-0001': item({}) };
    const po: PurchaseOrder = { id: 'PO-0001', supplierId: 'S-001', supplierName: 'Arvind', status: 'sent', by: 'x', at: '', lines: [{ code: 'FAB-0001', name: 'Poplin', unit: 'm', qty: 40, unitCost: 500, received: 0 }] };
    const r = grnPatch(items, {
      id: 'GRN-0001', poId: 'PO-0001', supplierName: 'Arvind', by: 'stores', at: '2026-12-15T10:00:00Z',
      lines: [{ code: 'FAB-0001', name: 'Poplin', unit: 'm', qty: 30, rejected: 5, unitCost: 500, inspection: 'passed', rolls: [{ rollNo: 'A1', length: 25, shade: 'B' }, { rollNo: 'A2', length: 5, pass: false }] }],
    }, po, 0, key);
    expect(r.patch['stock/items/FAB-0001/qty']).toBe(35);
    expect(r.patch['stock/items/FAB-0001/costPrice']).toBe(471.43);
    expect(r.total).toBe(12500);
    expect(Object.keys(r.patch).filter((x) => x.startsWith('stock/rolls/'))).toHaveLength(1);
    expect(r.patch['stock/pos/PO-0001/status']).toBe('part');
    expect(Object.values(r.patch).some((v) => (v as { type?: string }).type === 'reject')).toBe(true);
  });
  it('open PO lines and quantities on order', () => {
    const po: PurchaseOrder = { id: 'PO-1', supplierId: 's', supplierName: 'S', status: 'part', by: '', at: '', lines: [{ code: 'A', name: 'A', unit: 'pcs', qty: 10, unitCost: 1, received: 4 }] };
    expect(poOpenLines(po)[0].qty).toBe(6);
    expect(onOrder([po]).A).toBe(6);
  });
  it('reorder: below the reorder point, up to the max level less what is on order', () => {
    const items = [item({ qty: 3, reorderAt: 5, maxLevel: 30, supplier: 'Arvind' }), item({ code: 'FAB-0002', qty: 50 })];
    const sup: Supplier[] = [{ id: 'S-001', name: 'Arvind', leadDays: 7, active: true }];
    const g = reorderSuggestions(items, [], sup);
    expect(g).toHaveLength(1);
    expect(g[0].lines[0].suggest).toBe(27);
    const po: PurchaseOrder = { id: 'PO-1', supplierId: 'S-001', supplierName: 'Arvind', status: 'sent', by: '', at: '', lines: [{ code: 'FAB-0001', name: '', unit: 'm', qty: 27, unitCost: 1, received: 0 }] };
    expect(reorderSuggestions(items, [po], sup)).toHaveLength(0);
  });
  it('count: differences become adjustments', () => {
    const r = countPatch({ 'FAB-0001': item({ qty: 10 }) }, { 'FAB-0001': 9.5 }, 'CNT-0001', 's', '2026-12-15', key);
    expect(r.lines[0].variance).toBe(-0.5);
    expect(r.patch['stock/items/FAB-0001/qty']).toBe(9.5);
  });
  it('returns go back into stock', () => {
    const r = returnPatch(item({ qty: 10 }), 0.4, 's', 'now', 'Left over');
    expect('patch' in r && r.patch['stock/items/FAB-0001/qty']).toBe(10.4);
  });
  it('ABC classes and ageing', () => {
    const items = [item({ code: 'A', qty: 100, costPrice: 100 }), item({ code: 'B', qty: 10, costPrice: 100 }), item({ code: 'C', qty: 1, costPrice: 10 })];
    const c = abc(items);
    expect([c.A, c.B, c.C]).toEqual(['A', 'B', 'C']);
    const a = ageing(items, [{ code: 'A', type: 'receive', qty: 1, by: '', at: '2026-12-10T00:00:00Z' }], new Date('2026-12-15'));
    expect(a.days.A).toBe(5);
    expect(a.bands['Over 180 days']).toBeGreaterThan(0);
  });
});

describe('store locations', () => {
  it('gives places short codes and keeps them unique', async () => {
    const { locationCode, locationsFromItems, placeName } = await import('./stockops');
    const { parseQr, qrText } = await import('./model');
    expect(locationCode('Rack F1')).toBe('L-F1');
    expect(locationCode('Button cabinet')).toBe('L-BC');
    expect(locationCode('Rack F1', new Set(['L-F1']))).toBe('L-F1-2');
    const items = [
      { code: 'FAB-0001', kind: 'fabric', location: 'Rack F1' }, { code: 'FAB-0002', kind: 'fabric', location: 'Rack F1' },
      { code: 'TRM-0001', kind: 'trim', location: 'Button cabinet' }, { code: 'TRM-0002', kind: 'trim' },
    ] as never[];
    const r = locationsFromItems(items, {}, 'Admin', '2026-12-16');
    expect(r.locations.map((l) => `${l.code}:${l.name}:${l.zone}:${l.kind}`)).toEqual(['L-F1:Rack F1:Fabric store:rack', 'L-BC:Button cabinet:Buttons:cabinet']);
    expect(r.itemCodes).toEqual({ 'FAB-0001': 'L-F1', 'FAB-0002': 'L-F1', 'TRM-0001': 'L-BC' });
    const locs = Object.fromEntries(r.locations.map((l) => [l.code, l]));
    expect(placeName({ location: 'L-F1', spot: 'top shelf' }, locs)).toBe('Rack F1, top shelf');
    expect(placeName({ location: 'Old shelf' }, locs)).toBe('Old shelf');
    expect(parseQr(qrText.location('L-F1'))).toEqual({ kind: 'location', id: 'L-F1' });
    expect(parseQr('l-bc')).toEqual({ kind: 'location', id: 'L-BC' });
  });
});
