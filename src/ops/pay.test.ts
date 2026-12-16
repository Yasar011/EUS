import { describe, expect, it } from 'vitest';
import { DEFAULT_PAY, DEFAULT_RATES, type Job, type JobEvent, type SamTable, type Worker } from './model';
import { addWeeks, jobPieces, payCsv, payWeek, pieceRate, weekDays, weekOf } from './pay';

const sam = { shirt: { pattern: 30, cutting: 25, sewing: 180, finishing: 30, qc: 15 } } as unknown as SamTable;
const job = { id: 'J1', orderId: 'O1', garment: 'shirt', styleName: 'Cut Away Collar', stage: 'ready' } as Job;
const W: Worker[] = [
  { id: 'W1', name: 'Anil', dept: 'sewing', active: true },
  { id: 'W2', name: 'Meena', dept: 'finishing', active: true },
  { id: 'W3', name: 'Kavita', dept: 'qc', active: true },
  { id: 'W4', name: 'Farida', dept: 'sewing', active: true },
  { id: 'W9', name: 'Deepak', dept: 'stores', active: true },
];
const ev = (at: string, dept: JobEvent['dept'], action: JobEvent['action'], workerId?: string, extra: Partial<JobEvent> = {}): JobEvent =>
  ({ dept, action, workerId, by: 'x', at, minutes: action === 'start' ? undefined : 60, ...extra });

// Mon 7 Dec 2026 to Sun 13 Dec 2026.
const events: Record<string, JobEvent> = {
  a: ev('2026-12-07T05:00:00', 'sewing', 'start', 'W1'),
  b: ev('2026-12-07T08:00:00', 'sewing', 'end', 'W1'),
  c: ev('2026-12-07T10:00:00', 'finishing', 'end', 'W2'),
  d: ev('2026-12-08T05:00:00', 'qc', 'fail', 'W3', { to: 'sewing' }),
  e: ev('2026-12-08T07:00:00', 'sewing', 'end', 'W1'),
  f: ev('2026-12-08T09:00:00', 'finishing', 'end', 'W2'),
  g: ev('2026-12-08T10:00:00', 'qc', 'pass', 'W3'),
  h: ev('2026-12-09T06:00:00', 'ready', 'fitting', undefined, { to: 'sewing' }),
  i: ev('2026-12-09T09:00:00', 'sewing', 'end', 'W4'),
};

describe('piece-rate pay', () => {
  it('works out weeks from Monday', () => {
    expect(weekOf(new Date(2026, 11, 13))).toBe('2026-12-07'); // Sunday
    expect(weekOf(new Date(2026, 11, 14))).toBe('2026-12-14'); // Monday
    expect(addWeeks('2026-12-07', -1)).toBe('2026-11-30');
    expect(weekDays('2026-12-28').at(-1)).toBe('2027-01-03');
  });

  it('uses the set rate, or standard minutes x the costing rate', () => {
    expect(pieceRate(DEFAULT_PAY, sam, DEFAULT_RATES, 'shirt', 'sewing')).toBe(630);
    expect(pieceRate({ ...DEFAULT_PAY, rates: { shirt: { sewing: 500 } } }, sam, DEFAULT_RATES, 'shirt', 'sewing')).toBe(500);
  });

  it('pays the first piece, not the repair; alterations at a share; every QC check', () => {
    const p = jobPieces(job, events, DEFAULT_PAY, sam, DEFAULT_RATES);
    expect(p.map((x) => `${x.workerId}:${x.kind}:${x.amount}`)).toEqual([
      'W1:piece:630', 'W2:piece:90', 'W3:check:60', 'W1:repair:0', 'W2:again:45', 'W3:check:60', 'W4:alteration:315',
    ]);
    const paid = jobPieces(job, events, { ...DEFAULT_PAY, payRepairs: true }, sam, DEFAULT_RATES);
    expect(paid[3].amount).toBe(630);
  });

  it('adds a top-up to the daily minimum and leaves out other weeks and non-floor staff', () => {
    const extra = { J1: events, J2: { z: ev('2026-12-14T06:00:00', 'sewing', 'end', 'W1') } };
    const jobs = { J1: job, J2: { ...job, id: 'J2' } };
    const slips = payWeek('2026-12-07', W, jobs, extra, sam, DEFAULT_RATES, DEFAULT_PAY);
    const by = Object.fromEntries(slips.map((s) => [s.worker.id, s]));
    expect(by.W9).toBeUndefined();
    expect(by.W1).toMatchObject({ paid: 1, unpaid: 1, earned: 630, days: 2, guarantee: 1300, topUp: 670, pay: 1300 });
    expect(by.W2).toMatchObject({ earned: 135, days: 2, pay: 1300 });
    expect(by.W4).toMatchObject({ earned: 315, days: 1, topUp: 335, pay: 650 });
    // A worker who earned more than the minimum gets no top-up.
    const rich = payWeek('2026-12-07', W, jobs, extra, sam, DEFAULT_RATES, { ...DEFAULT_PAY, minDaily: 100 });
    expect(rich.find((s) => s.worker.id === 'W1')).toMatchObject({ topUp: 0, pay: 630 });
    expect(payCsv('2026-12-07', slips).split('\n')[0]).toContain('Top-up');
    expect(payWeek('2026-12-14', W, jobs, extra, sam, DEFAULT_RATES).find((s) => s.worker.id === 'W1')?.earned).toBe(630);
  });
});
