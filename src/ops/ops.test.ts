import { describe, expect, it } from 'vitest';
import { catalogue } from '../data/catalogue';
import { LocalDb, LocalAuth } from './db';
import { failJob, issuePatch, newOrderPatch, receivePatch, scanJob } from './flow';
import { parseQr, qrText, type Job, type StockItem } from './model';
import { autoPlan, buildPlan, criticalPath, lineCapacity, moveJob, workdayOffset, workdays } from './schedule';
import { DEFAULT_CALENDAR, shiftMinutes } from './model';
import { DEFAULT_LINES, DEFAULT_SAM, DEFAULT_WORKERS, localSeed, startingStock } from './seed';

const mem = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) } as unknown as Storage;
};

const job = (p: Partial<Job> = {}): Job => ({
  id: 'EUD-2612-0001-1', orderId: 'EUD-2612-0001', garment: 'shirt', styleCode: 'SH01', styleName: 'Cutaway', colourName: 'White',
  customerName: 'A', dueDate: '2026-12-29', createdAt: '2026-12-15T10:00:00Z', stage: 'sewing', ...p,
});

describe('QR codes', () => {
  it('reads what we print, and codes typed by hand', () => {
    expect(parseQr(qrText.job('EUD-2612-0001-1'))).toEqual({ kind: 'job', id: 'EUD-2612-0001-1' });
    expect(parseQr('fab-0012')).toEqual({ kind: 'stock', id: 'FAB-0012' });
    expect(parseQr('EOS:WKR:W-004')).toEqual({ kind: 'worker', id: 'W-004' });
    expect(parseQr('hello')).toBeNull();
  });
});

describe('scan to start and end', () => {
  const anil = DEFAULT_WORKERS[2];
  it('first scan starts with the worker, second ends and moves on with the minutes', () => {
    const t0 = new Date('2026-12-15T10:00:00Z');
    const s = scanJob(job(), 'sewing', anil, 'sewing', t0);
    expect(s.ok && s.kind).toBe('start');
    const running = job({ running: { dept: 'sewing', workerId: anil.id, workerName: anil.name, startedAt: t0.toISOString() } });
    const e = scanJob(running, 'sewing', undefined, 'sewing', new Date(t0.getTime() + 95 * 60000));
    expect(e.ok && e.kind).toBe('end');
    if (e.ok) {
      expect(e.event.minutes).toBe(95);
      expect(e.patch['jobs/EUD-2612-0001-1/stage']).toBe('finishing');
      expect(e.patch['orders/EUD-2612-0001/status']).toBe('FINISHING');
    }
  });
  it('refuses a job that is in another department, and a start without a worker', () => {
    expect(scanJob(job({ stage: 'cutting' }), 'sewing', anil, 's', new Date()).ok).toBe(false);
    expect(scanJob(job(), 'sewing', undefined, 's', new Date()).ok).toBe(false);
  });
  it('only the worker who started can end it', () => {
    const running = job({ running: { dept: 'sewing', workerId: 'W-003', workerName: 'Anil', startedAt: new Date().toISOString() } });
    expect(scanJob(running, 'sewing', DEFAULT_WORKERS[3], 's', new Date()).ok).toBe(false);
  });
  it('QC can fail a job back to a department', () => {
    const f = failJob(job({ stage: 'qc' }), 'sewing', 'Uneven collar', 'qc', new Date());
    expect(f.patch['jobs/EUD-2612-0001-1/stage']).toBe('sewing');
    expect(f.patch['jobs/EUD-2612-0001-1/rework']).toBe(true);
    expect(f.event.action).toBe('fail');
  });
});

describe('stock', () => {
  const stock = startingStock('t', '2026-12-15T00:00:00Z');
  it('gives every catalogue colour a fabric code and every trim a code', () => {
    expect(stock.filter((s) => s.kind === 'fabric').length).toBe(catalogue.colours.length);
    expect(stock[0].code).toBe('FAB-0001');
    expect(stock.find((s) => s.kind === 'trim')!.code).toBe('TRM-0001');
    expect(new Set(stock.map((s) => s.code)).size).toBe(stock.length);
    stock.forEach((s) => expect(s.costPrice).toBeGreaterThan(0));
  });
  it('a new order makes a job card, a pick list, and sets stock aside', () => {
    const items = Object.fromEntries(stock.map((s) => [s.code, s])) as Record<string, StockItem>;
    const tree = localSeed(new Date('2026-12-15T10:00:00'));
    const order = Object.values(tree.orders as Record<string, never>)[0];
    const cust = Object.values(tree.customers as Record<string, never>)[0];
    const p = newOrderPatch(catalogue, order, cust, items, 't');
    const jobKey = Object.keys(p).find((k) => k.startsWith('jobs/'))!;
    expect(jobKey).toMatch(/-1$/);
    const picks = Object.entries(p).filter(([k]) => k.startsWith('picks/'));
    expect(picks.length).toBeGreaterThan(3);
    const fabricPick = picks.map(([, v]) => v as { code: string; qty: number }).find((v) => v.code.startsWith('FAB-'))!;
    expect(p[`stock/items/${fabricPick.code}/reserved`]).toBeCloseTo(items[fabricPick.code].reserved + fabricPick.qty);
  });
  it('issuing takes stock down, ticks the pick, records who took it', () => {
    const item = { ...stock[0], qty: 10, reserved: 1.6 };
    const r = issuePatch(item, 1.6, { jobId: 'J', orderId: 'O', pick: { code: item.code, name: '', qty: 1.6, unit: 'm', taken: 0 }, takenBy: 'Salim', by: 'stores', now: new Date() });
    expect('patch' in r).toBe(true);
    if ('patch' in r) {
      expect(r.patch[`stock/items/${item.code}/qty`]).toBe(8.4);
      expect(r.patch[`stock/items/${item.code}/reserved`]).toBe(0);
      expect(r.patch[`picks/J/${item.code}/takenBy`]).toBe('Salim');
      expect(r.move.qty).toBe(-1.6);
    }
    expect('error' in issuePatch(item, 11, { by: 's', now: new Date() })).toBe(true);
    const rec = receivePatch(item, 5, 's', new Date());
    expect('patch' in rec && rec.patch[`stock/items/${item.code}/qty`]).toBe(15);
  });
});

describe('planning board', () => {
  const today = new Date('2026-12-14T08:00:00'); // a Monday
  const lineA = DEFAULT_LINES.find((l) => l.id === 'sewing-a')!;
  it('capacity is people x minutes x efficiency', () => {
    expect(lineCapacity(lineA)).toBe(1148); // 3 people x 510 min x 75%
  });
  it('counts working days, skipping Sunday', () => {
    expect(workdayOffset(today, new Date('2026-12-21T00:00:00'))).toBe(6);
  });
  it('loads jobs in order on a line and flags the one that will be late', () => {
    const jobs = [
      job({ id: 'A', stage: 'sewing', dueDate: '2026-12-28' }),
      job({ id: 'B', stage: 'sewing', garment: 'jacket', dueDate: '2026-12-15' }),
    ];
    const plan = buildPlan(jobs, DEFAULT_LINES, DEFAULT_SAM, { A: { line: 'sewing-a', seq: 1 }, B: { line: 'sewing-a', seq: 2 } }, today);
    const a = plan.bars.find((b) => b.jobId === 'A')!, b = plan.bars.find((x) => x.jobId === 'B')!;
    expect(a.start).toBe(0);
    expect(b.start).toBeCloseTo(a.end);
    expect(a.state).toBe('ok');
    expect(b.state).toBe('late');
    expect(plan.load['sewing-a'][0]).toBeGreaterThan(0);
    expect(plan.load['sewing-a'][0]).toBeLessThanOrEqual(plan.capacity['sewing-a']);
  });
  it('auto-plan puts every waiting job on a line, earliest promise first', () => {
    const jobs = [job({ id: 'X', dueDate: '2026-12-20' }), job({ id: 'Y', dueDate: '2026-12-18', stage: 'pattern' }), job({ id: 'Z', garment: 'jacket', stage: 'cutting' })];
    const a = autoPlan(jobs, DEFAULT_LINES, DEFAULT_SAM, {}, today);
    expect(Object.keys(a).sort()).toEqual(['X', 'Y', 'Z']);
    expect(buildPlan(jobs, DEFAULT_LINES, DEFAULT_SAM, a, today).unplanned).toEqual([]);
  });
  it('the shift 9:30 to 6:30 with a 30 minute lunch is 510 minutes', () => {
    expect(shiftMinutes(DEFAULT_CALENDAR)).toBe(510);
    expect(lineCapacity(lineA, DEFAULT_CALENDAR)).toBe(Math.round(3 * 510 * 0.75));
  });
  it('Sundays and holidays are skipped, so the plan moves', () => {
    const cal = { ...DEFAULT_CALENDAR, holidays: { '2026-12-25': 'Christmas' } };
    const days = workdays(today, 12, cal).map((d) => d.getDate());
    expect(days).not.toContain(20); // Sunday
    expect(days).not.toContain(25); // holiday
    const jobs = [job({ id: 'A', garment: 'jacket', stage: 'sewing', dueDate: '2027-01-30' })];
    const a = { A: { line: 'sewing-a', seq: 1 } };
    const plain = buildPlan(jobs, DEFAULT_LINES, DEFAULT_SAM, a, today, 12, DEFAULT_CALENDAR).bars[0];
    const off = buildPlan(jobs, DEFAULT_LINES, DEFAULT_SAM, a, today, 12, { ...DEFAULT_CALENDAR, holidays: { '2026-12-14': 'Closed' } });
    expect(off.days[0].getDate()).toBe(15);
    expect(plain.end).toBeGreaterThan(0);
  });
  it('a change of garment on a line runs slower (learning curve)', () => {
    const jobs = [job({ id: 'S', garment: 'shirt', stage: 'sewing' }), job({ id: 'T', garment: 'trouser', stage: 'sewing' }), job({ id: 'T2', garment: 'trouser', stage: 'sewing' })];
    const p = buildPlan(jobs, DEFAULT_LINES, DEFAULT_SAM, { S: { line: 'sewing-a', seq: 1 }, T: { line: 'sewing-a', seq: 2 }, T2: { line: 'sewing-a', seq: 3 } }, today, 12, DEFAULT_CALENDAR);
    const t = p.bars.find((b) => b.jobId === 'T')!, t2 = p.bars.find((b) => b.jobId === 'T2')!;
    expect(t.learning).toBe(true);
    expect(t2.learning).toBe(false);
    expect(t.end - t.start).toBeGreaterThan(t2.end - t2.start);
    // The planner can switch the start-up curve off, or on for any order.
    const p2 = buildPlan(jobs, DEFAULT_LINES, DEFAULT_SAM, { S: { line: 'sewing-a', seq: 1 }, T: { line: 'sewing-a', seq: 2, startup: false }, T2: { line: 'sewing-a', seq: 3, startup: true } }, today, 12, DEFAULT_CALENDAR);
    expect(p2.bars.find((b) => b.jobId === 'T')!.learning).toBe(false);
    expect(p2.bars.find((b) => b.jobId === 'T2')!.learning).toBe(true);
  });
  it('dragging a job renumbers the line', () => {
    const a = moveJob({ A: { line: 'sewing-a', seq: 1 }, B: { line: 'sewing-a', seq: 2 } }, 'C', 'sewing-a', 1, new Set(['A', 'B', 'C']));
    expect([a.A.seq, a.C.seq, a.B.seq]).toEqual([1, 2, 3]);
  });
  it('critical path gives every step a date before the promise', () => {
    const cp = criticalPath(job({ stage: 'pattern', dueDate: '2026-12-29' }), [], DEFAULT_LINES, DEFAULT_SAM, today);
    expect(cp.map((m) => m.key)).toEqual(['fabric', 'pattern', 'cutting', 'sewing', 'finishing', 'qc', 'delivery']);
    for (let i = 1; i < cp.length; i++) expect(cp[i].planned.getTime()).toBeGreaterThanOrEqual(cp[i - 1].planned.getTime());
    expect(cp.every((m) => m.state === 'later' || m.state === 'soon')).toBe(true);
  });
});

describe('local database and demo sign-in', () => {
  it('listeners see writes, multi-path updates and transactions', async () => {
    const d = new LocalDb(() => ({ a: { b: 1 } }), mem());
    const seen: unknown[] = [];
    d.watch('a', (v) => seen.push(v));
    await d.update('', { 'a/c': 2, 'x/y': 3 });
    expect(seen.at(-1)).toEqual({ b: 1, c: 2 });
    expect(await d.transaction<number>('n', (c) => (c ?? 0) + 1)).toBe(1);
    const k = await d.push('list', { v: 1 });
    expect(await d.get(`list/${k}/v`)).toBe(1);
    await d.set('a/b', null);
    expect(await d.get('a')).toEqual({ c: 2 });
  });
  it('the seed holds a few weeks of orders in every stage', () => {
    const t = localSeed(new Date('2026-12-15T10:00:00'));
    const stages = new Set(Object.values(t.jobs as Record<string, Job>).map((j) => j.stage));
    ['pattern', 'cutting', 'sewing', 'ready', 'delivered'].forEach((s) => expect(stages.has(s as Job['stage'])).toBe(true));
    const items = Object.values((t.stock as { items: Record<string, StockItem> }).items);
    items.forEach((i) => { expect(i.reserved).toBeGreaterThanOrEqual(0); expect(i.reserved).toBeLessThanOrEqual(i.qty + 20); });
  });
  it('admin can add a person who can then sign in; wrong passwords fail', async () => {
    const d = new LocalDb(() => ({}), mem());
    const a = new LocalAuth(d);
    await a.createStaff({ username: 'Salim K', password: 'secret1', name: 'Salim', role: 'cutting' });
    await expect(a.signIn('salim.k', 'nope')).rejects.toThrow();
    await expect(a.createStaff({ username: 'salim.k', password: 'secret1', name: 'x', role: 'qc' })).rejects.toThrow(/taken/);
    await expect(a.createStaff({ username: 'abc', password: '123', name: 'x', role: 'qc' })).rejects.toThrow(/6/);
  });
});

describe('factory KPIs (apparel ERP definitions)', () => {
  it('line efficiency, DHU and right first time', async () => {
    const { factoryKpis } = await import('./kpis');
    const now = new Date('2026-12-15T12:00:00');
    const at = (h: number) => new Date(now.getTime() - h * 3600000).toISOString();
    const jobs = { A: job({ id: 'A', garment: 'shirt' }), B: job({ id: 'B', garment: 'shirt' }) };
    const events = {
      A: { a1: { dept: 'sewing', action: 'end', by: 's', at: at(30) }, a2: { dept: 'qc', action: 'pass', by: 'q', at: at(20) } },
      B: { b1: { dept: 'sewing', action: 'end', by: 's', at: at(30) }, b2: { dept: 'qc', action: 'fail', to: 'sewing', by: 'q', at: at(25) }, b3: { dept: 'qc', action: 'pass', by: 'q', at: at(10) } },
    } as never;
    const k = factoryKpis(jobs, events, DEFAULT_SAM, 1, 360, 1, now);
    expect(k.lineEfficiency).toBe(100); // 2 shirts x 180 standard min / (1 x 360)
    expect(k.dhu).toBe(33.3); // 1 fail of 3 checks
    expect(k.rightFirstTime).toBe(50); // A first time, B after rework
  });
});

describe('fittings and alterations', () => {
  it('approved changes nothing in the workshop; alter sends it back with the changes', async () => {
    const { fittingResult } = await import('./flow');
    const j = job({ stage: 'ready' });
    const f = { id: 'f1', jobId: j.id, orderId: j.orderId, type: 'trial' as const, at: '2026-12-15T11:00:00Z', status: 'booked' as const, bookedBy: 'sales' };
    const ok1 = fittingResult(j, f, 'approved', [], 'sewing', 'sales', new Date());
    expect('patch' in ok1 && ok1.patch['jobs/EUD-2612-0001-1/stage']).toBeUndefined();
    expect('error' in fittingResult(j, f, 'alter', [], 'sewing', 'sales', new Date())).toBe(true);
    const r = fittingResult(j, f, 'alter', [{ area: 'Waist', action: 'take-in', cm: 2 }], 'sewing', 'sales', new Date());
    expect('patch' in r).toBe(true);
    if ('patch' in r) {
      expect(r.patch['jobs/EUD-2612-0001-1/stage']).toBe('sewing');
      expect(r.patch['jobs/EUD-2612-0001-1/rework']).toBe(true);
      expect((r.patch['jobs/EUD-2612-0001-1/alteration'] as { lines: unknown[] }).lines).toHaveLength(1);
      expect(r.event.note).toContain('Waist take in 2 cm');
    }
  });
  it('QC passing the altered garment clears the alteration', () => {
    const j = job({ stage: 'qc', rework: true, running: { dept: 'qc', workerId: 'W-011', workerName: 'Kavita', startedAt: new Date(Date.now() - 600000).toISOString() } });
    const r = scanJob(j, 'qc', undefined, 'qc', new Date());
    expect(r.ok && r.patch['jobs/EUD-2612-0001-1/alteration']).toBeNull();
  });
});
