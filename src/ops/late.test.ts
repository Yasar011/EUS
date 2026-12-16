import { describe, expect, it } from 'vitest';
import { DEFAULT_LATE_CODES, type Job, type JobEvent, type LateReason, type PickLine } from './model';
import { lateSummary, needsReason, suggestReason } from './late';

const job = { id: 'J1', orderId: 'O1', garment: 'shirt', createdAt: '2026-12-01T10:00:00Z', stage: 'sewing' } as Job;
const pick = (code: string, taken: number, qty = 1, missing = false) => ({ code, taken, qty, missing }) as unknown as PickLine;

describe('late reason codes', () => {
  it('asks for a reason only on late steps', () => {
    expect(needsReason({ state: 'overdue' } as never)).toBe(true);
    expect(needsReason({ state: 'doneLate' } as never)).toBe(true);
    expect(needsReason({ state: 'done' } as never)).toBe(false);
    expect(needsReason({ state: 'soon' } as never)).toBe(false);
  });

  it('suggests a reason from what the system already knows', () => {
    expect(suggestReason(job, 'cutting', [], [pick('FAB-0001', 0, 1.6, true)], [], [])).toBe('FAB');
    expect(suggestReason(job, 'pattern', [], [pick('FAB-0001', 1.6, 1.6), pick('TRM-0001', 0, 11)], [], [])).toBe('TRM');
    const fail: JobEvent = { dept: 'qc', action: 'fail', to: 'sewing', by: 'q', at: '2026-12-10T10:00:00Z' };
    expect(suggestReason(job, 'sewing', [fail], [], [], [])).toBe('RWK');
    expect(suggestReason(job, 'finishing', [], [], [{ result: 'alter' } as never], [])).toBe('FIT');
    expect(suggestReason(job, 'sewing', [], [], [], [{ type: 'machine', dept: 'sewing', createdAt: '2026-12-05T10:00:00Z' } as never])).toBe('MCH');
    expect(suggestReason(job, 'sewing', [], [], [], [])).toBeNull();
  });

  it('adds up reasons, most days lost first', () => {
    const r = (code: string, daysLate: number, at = '2026-12-10T10:00:00Z'): LateReason => ({ code, daysLate, at, by: 'P', step: 'Cut', garment: 'shirt', customer: 'A' });
    const all = { J1: { cutting: r('FAB', 4), sewing: r('MCH', 1) }, J2: { cutting: r('FAB', 2), qc: r('RWK', 1) }, J3: { pattern: r('MCH', 1, '2026-10-01T10:00:00Z') } };
    const s = lateSummary(all, DEFAULT_LATE_CODES);
    expect(s.stats.map((x) => `${x.code}:${x.count}:${x.days}`)).toEqual(['FAB:2:6', 'MCH:2:2', 'RWK:1:1']);
    expect(s.total).toBe(5);
    expect(lateSummary(all, DEFAULT_LATE_CODES, '2026-12-01').total).toBe(4);
  });
});
