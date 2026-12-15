// Numbers for the founder's dashboard. Pure: give it the data and a date.
import type { Order } from '../types';
import { daysToDue } from './flow';
import { DEPTS, type Dept, type Job, type JobEvent, type SamTable, type StockItem, type Worker } from './model';

export interface PersonStats {
  worker: Worker;
  pieces: number;
  minutes: number;
  /** Standard minutes earned / minutes worked, as a percentage. */
  efficiency: number | null;
  /** Minutes worked on each of the last 7 days (oldest first). */
  daily: number[];
  reworkSent: number;
}

const ymd = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

export function lastDays(now: Date, n: number): Date[] {
  return Array.from({ length: n }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - (n - 1 - i)));
}

export function people(workers: Worker[], jobs: Record<string, Job>, events: Record<string, Record<string, JobEvent>>, sam: SamTable, now: Date, days = 7): PersonStats[] {
  const window = lastDays(now, days);
  const keys = window.map(ymd);
  const since = window[0].getTime();
  const by: Record<string, PersonStats> = {};
  workers.forEach((w) => { by[w.id] = { worker: w, pieces: 0, minutes: 0, efficiency: null, daily: keys.map(() => 0), reworkSent: 0 }; });
  const earned: Record<string, number> = {};
  Object.entries(events).forEach(([jobId, evs]) => {
    const job = jobs[jobId];
    Object.values(evs).forEach((e) => {
      const t = new Date(e.at);
      if (t.getTime() < since || !e.workerId || !by[e.workerId]) return;
      if (e.action === 'end' || e.action === 'pass') {
        const p = by[e.workerId];
        p.pieces++;
        p.minutes += e.minutes ?? 0;
        const k = keys.indexOf(ymd(t));
        if (k >= 0) p.daily[k] += e.minutes ?? 0;
        if (job && (DEPTS as string[]).includes(e.dept)) earned[e.workerId] = (earned[e.workerId] ?? 0) + (sam[job.garment]?.[e.dept as Dept] ?? 0);
      }
    });
    // A QC fail counts against whoever last finished that department.
    const list = Object.values(evs).sort((a, b) => a.at.localeCompare(b.at));
    list.forEach((e, i) => {
      if (e.action !== 'fail' || !e.to || new Date(e.at).getTime() < since) return;
      const last = list.slice(0, i).reverse().find((x) => x.dept === e.to && x.action === 'end');
      if (last?.workerId && by[last.workerId]) by[last.workerId].reworkSent++;
    });
  });
  Object.values(by).forEach((p) => { if (p.minutes > 0) p.efficiency = Math.round(((earned[p.worker.id] ?? 0) / p.minutes) * 100); });
  return Object.values(by).filter((p) => p.pieces > 0 || p.worker.active).sort((a, b) => b.pieces - a.pieces || a.worker.name.localeCompare(b.worker.name));
}

export function business(orders: Order[], jobs: Job[], events: Record<string, Record<string, JobEvent>>, items: StockItem[], now: Date) {
  const month = orders.filter((o) => { const d = new Date(o.createdAt); return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear(); });
  const sales = month.reduce((s, o) => s + o.pricing.total, 0);
  const advance = orders.reduce((s, o) => s + o.pricing.advancePaid, 0);
  const openOrders = orders.filter((o) => o.status !== 'DELIVERED');
  const balance = openOrders.reduce((s, o) => s + o.pricing.total - o.pricing.advancePaid, 0);
  const open = jobs.filter((j) => j.stage !== 'ready' && j.stage !== 'delivered');
  const late = open.filter((j) => daysToDue(j.dueDate, now) < 0);
  // On time = ready (passed QC) on or before the promised date.
  const finished = jobs.filter((j) => j.stage === 'ready' || j.stage === 'delivered');
  const onTime = finished.filter((j) => {
    const pass = Object.values(events[j.id] ?? {}).filter((e) => e.action === 'pass').map((e) => e.at).sort().pop();
    return pass && pass.slice(0, 10) <= j.dueDate;
  });
  // Last month up to the same day, so the trend compares like with like.
  const prevFrom = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevTo = new Date(now.getFullYear(), now.getMonth() - 1, now.getDate(), 23, 59, 59);
  const prev = orders.filter((o) => { const d = new Date(o.createdAt); return d >= prevFrom && d <= prevTo; });
  const pct = (a: number, b: number) => (b > 0 ? Math.round(((a - b) / b) * 100) : null);
  const days = lastDays(now, 30);
  const daysBefore = days.map((d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - 30));
  const salesOn = (d: Date) => orders.filter((o) => ymd(new Date(o.createdAt)) === ymd(d)).reduce((s, o) => s + o.pricing.total, 0);
  const perDay = days.map((d) => ({ label: d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }), value: orders.filter((o) => ymd(new Date(o.createdAt)) === ymd(d)).length }));
  const salesByGarment: Record<string, number> = {};
  month.forEach((o) => o.items.forEach((i) => { salesByGarment[i.garmentTypeId] = (salesByGarment[i.garmentTypeId] ?? 0) + i.price; }));
  return {
    ordersThisMonth: month.length, sales, advance, balance,
    inWorkshop: open.length, late: late.length,
    onTimePct: finished.length ? Math.round((onTime.length / finished.length) * 100) : null,
    finished: finished.length,
    stockValue: items.reduce((s, i) => s + i.qty * i.costPrice, 0),
    lowStock: items.filter((i) => i.qty - i.reserved <= i.reorderAt).length,
    perDay,
    salesPerDay: days.map((d) => ({ label: d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }), value: salesOn(d) })),
    salesBefore: daysBefore.map(salesOn),
    ordersTrend: pct(month.length, prev.length),
    salesTrend: pct(sales, prev.reduce((s, o) => s + o.pricing.total, 0)),
    salesByGarment,
  };
}
