import { describe, expect, it } from 'vitest';
import { costSheet } from './costing';
import { DEFAULT_RATES, type Job, type StockItem } from './model';
import { DEFAULT_SAM } from './seed';

const job: Job = { id: 'J', orderId: 'O', garment: 'shirt', styleCode: 'SH01', styleName: 'Cutaway', colourName: 'White', customerName: 'A', dueDate: '2026-12-30', createdAt: '', stage: 'ready', minutes: { pattern: 30, cutting: 25, sewing: 240, finishing: 30, qc: 15 } };
const items: Record<string, StockItem> = {
  'FAB-1': { code: 'FAB-1', kind: 'fabric', name: 'Poplin', category: 'Shirting', unit: 'm', qty: 10, reserved: 0, reorderAt: 5, costPrice: 400, sellPrice: 0, createdAt: '', createdBy: '' },
  'TRM-1': { code: 'TRM-1', kind: 'trim', name: 'Buttons', category: 'Buttons', unit: 'pcs', qty: 100, reserved: 0, reorderAt: 5, costPrice: 35, sellPrice: 0, createdAt: '', createdBy: '' },
};
const picks = [{ code: 'FAB-1', name: 'Poplin', qty: 1.6, unit: 'm' as const, taken: 1.6 }, { code: 'TRM-1', name: 'Buttons', qty: 11, unit: 'pcs' as const, taken: 11 }];

describe('costing per order', () => {
  it('standard cost: BOM x cost, standard minutes x rate, overhead on labour', () => {
    const c = costSheet(job, 12000, picks, items, [], DEFAULT_SAM, DEFAULT_RATES);
    expect(c.std.material).toBe(640 + 385);
    // shirt: 30x6 + 25x4 + 180x3.5 + 30x3 + 15x4 = 180+100+630+90+60
    expect(c.std.labour).toBe(1060);
    expect(c.std.overhead).toBe(371);
    expect(c.std.total).toBe(1025 + 1060 + 371);
    expect(c.marginStdPct).toBeCloseTo(((12000 - 2456) / 12000) * 100, 0);
  });
  it('actual cost: material issued less returns at its cost, minutes worked (rework shows)', () => {
    const moves = [
      { code: 'FAB-1', type: 'issue' as const, qty: -1.8, unitCost: 420, jobId: 'J', by: '', at: '' },
      { code: 'FAB-1', type: 'return' as const, qty: 0.2, unitCost: 420, jobId: 'J', by: '', at: '' },
      { code: 'TRM-1', type: 'issue' as const, qty: -11, unitCost: 35, jobId: 'J', by: '', at: '' },
    ];
    const c = costSheet(job, 12000, picks, items, moves, DEFAULT_SAM, DEFAULT_RATES);
    expect(c.act.material).toBe(672 + 385);
    expect(c.act.labour).toBe(180 + 100 + 840 + 90 + 60); // 240 sewing min worked
    expect(c.variance).toBeGreaterThan(0);
    expect(c.over).toBe(true); // over by more than 10%
  });
});
