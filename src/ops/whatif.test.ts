import { describe, expect, it } from 'vitest';
import type { Job, Scenario } from './model';
import { applyScenario, buildPlan, comparePlans, earliestReady, lineCapacity } from './schedule';
import { DEFAULT_LINES, DEFAULT_SAM } from './seed';
import { DEFAULT_CALENDAR } from './model';

const today = new Date(2026, 11, 16, 9, 0); // Wednesday, before the shift
const job = (id: string, p: Partial<Job> = {}): Job => ({
  id, orderId: id, garment: 'shirt', styleCode: 'SH01', styleName: 'Cutaway', colourName: 'White',
  customerName: 'A', dueDate: '2026-12-22', createdAt: '2026-12-15T10:00:00Z', stage: 'sewing', ...p,
});
const jobs = ['A', 'B', 'C', 'D'].map((id) => job(id, { garment: id === 'D' ? 'jacket' : 'shirt' }));
const assign = { A: { line: 'sewing-a', seq: 1 }, B: { line: 'sewing-a', seq: 2 }, C: { line: 'sewing-a', seq: 3 }, D: { line: 'sewing-b', seq: 1 } };
const map = Object.fromEntries(jobs.map((j) => [j.id, j]));

describe('what-if scenarios', () => {
  it('overtime adds capacity', () => {
    const l = DEFAULT_LINES.find((x) => x.id === 'sewing-a')!;
    expect(lineCapacity({ ...l, overtime: 60 }, DEFAULT_CALENDAR)).toBeGreaterThan(lineCapacity(l, DEFAULT_CALENDAR));
  });

  it('plans a copy with more people and a test order, without touching the live plan', () => {
    const s: Scenario = {
      id: 's1', name: 'Rush', by: 'P', at: today.toISOString(), assign: { ...assign, 'TEST-1': { line: 'sewing-b', seq: 2 } },
      lines: { 'sewing-a': { people: 6, overtime: 60 } }, tests: { 'TEST-1': { garment: 'shirt', dueDate: '2026-12-28', name: 'Wedding' } },
    };
    const live = buildPlan(jobs, DEFAULT_LINES, DEFAULT_SAM, assign, today, 15, DEFAULT_CALENDAR);
    const a = applyScenario(map, DEFAULT_LINES, s);
    expect(a.jobs['TEST-1'].stage).toBe('pattern');
    expect(DEFAULT_LINES.find((l) => l.id === 'sewing-a')!.overtime).toBeUndefined();
    const what = buildPlan(Object.values(a.jobs), a.lines, DEFAULT_SAM, a.assign, today, 15, DEFAULT_CALENDAR);
    const c = comparePlans(live, what);
    const rowC = c.rows.find((r) => r.jobId === 'C')!;
    expect(rowC.ready!).toBeLessThan(rowC.liveReady!);
    expect(c.rows.find((r) => r.jobId === 'TEST-1')!.liveReady).toBeUndefined();
    expect(c.capacityChange).toBeGreaterThan(0);
  });

  it('finds the earliest date a new order could be ready, best line first', () => {
    const opts = earliestReady(jobs, DEFAULT_LINES, DEFAULT_SAM, assign, today, 'shirt', DEFAULT_CALENDAR);
    expect(opts.length).toBe(DEFAULT_LINES.filter((l) => l.dept === 'sewing').length);
    expect(opts[0].readyOffset).toBeLessThanOrEqual(opts[1].readyOffset);
    expect(opts[0].ready.getTime()).toBeGreaterThan(today.getTime());
    // More work on a line pushes its date back.
    const busy = earliestReady([...jobs, job('E'), job('F')], DEFAULT_LINES, DEFAULT_SAM, { ...assign, E: { line: 'sewing-a', seq: 4 }, F: { line: 'sewing-a', seq: 5 } }, today, 'shirt', DEFAULT_CALENDAR);
    const a0 = opts.find((o) => o.line === 'sewing-a')!, a1 = busy.find((o) => o.line === 'sewing-a')!;
    expect(a1.readyOffset).toBeGreaterThan(a0.readyOffset);
  });
});
