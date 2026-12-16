// Piece-rate pay, worked out from the scans. Pure: give it the data and a week.
//
// Rules (the usual ones in a garment unit):
// - Each garment pays once per department, at the piece rate for that garment and department.
// - Quality check is paid for every check, pass or fail: checking is the work.
// - A repair after QC sends a piece back is not paid (the first piece was), unless the rules say so.
// - Doing a step again after a fitting asks for changes pays the alteration share of the rate;
//   so does a later department going over a repaired piece again (it was not their fault).
// - Each day a worker scanned anything counts as a day worked; the week pays at least
//   the daily minimum for those days, and the difference is shown as a top-up.
import { DEFAULT_PAY, DEPTS, type CostRates, type Dept, type Job, type JobEvent, type PayRules, type SamTable, type Worker } from './model';
import type { GarmentTypeId } from '../types';

export type PieceKind = 'piece' | 'check' | 'alteration' | 'repair' | 'again';
export const PIECE_NAME: Record<PieceKind, string> = { piece: 'Piece', check: 'Check', alteration: 'Alteration', repair: 'Repair after QC', again: 'Again after a repair' };

export interface PayPiece {
  jobId: string;
  orderId: string;
  garment: GarmentTypeId;
  style: string;
  dept: Dept;
  at: string;
  minutes: number;
  kind: PieceKind;
  rate: number;
  amount: number;
}

export interface PaySlip {
  worker: Worker;
  pieces: PayPiece[];
  /** Pieces that earned money. */
  paid: number;
  /** Repairs done without pay. */
  unpaid: number;
  minutes: number;
  earned: number;
  days: number;
  guarantee: number;
  topUp: number;
  pay: number;
}

const local = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** The Monday of the week holding this date, as yyyy-mm-dd. */
export function weekOf(d: Date): string {
  const m = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
  return local(m);
}
export function addWeeks(week: string, n: number): string {
  const [y, mo, da] = week.split('-').map(Number);
  return local(new Date(y, mo - 1, da + n * 7));
}
/** The seven dates of a week, Monday first. */
export function weekDays(week: string): string[] {
  const [y, mo, da] = week.split('-').map(Number);
  return Array.from({ length: 7 }, (_, i) => local(new Date(y, mo - 1, da + i)));
}

/** ₹ per piece for a garment in a department. */
export function pieceRate(rules: PayRules, sam: SamTable, cost: CostRates, garment: GarmentTypeId, dept: Dept): number {
  const set = rules.rates[garment]?.[dept];
  if (set != null && set > 0) return set;
  return Math.round((sam[garment]?.[dept] ?? 0) * cost.labour[dept]);
}

/** Every paid (or unpaid) piece in a job's history, in time order. */
export function jobPieces(job: Job, events: Record<string, JobEvent>, rules: PayRules, sam: SamTable, cost: CostRates): (PayPiece & { workerId: string })[] {
  const list = Object.values(events).sort((a, b) => a.at.localeCompare(b.at));
  const doneIn = new Set<Dept>();
  /** What sent the job back into a department last: a QC fail or a fitting. */
  let lastBack: { why: 'fail' | 'fitting'; to?: Dept } | null = null;
  const out: (PayPiece & { workerId: string })[] = [];
  list.forEach((e) => {
    if (e.action === 'fitting' && e.to) lastBack = { why: 'fitting', to: e.to };
    const isQc = e.dept === 'qc' && (e.action === 'pass' || e.action === 'fail');
    const isEnd = e.action === 'end' && (DEPTS as string[]).includes(e.dept);
    if ((isQc || isEnd) && e.workerId) {
      const dept = e.dept as Dept;
      const rate = pieceRate(rules, sam, cost, job.garment, dept);
      let kind: PieceKind;
      let share = 1;
      if (isQc) kind = 'check';
      else if (!doneIn.has(dept)) kind = 'piece';
      else if (lastBack?.why === 'fitting') { kind = 'alteration'; share = rules.alterationPct / 100; }
      else if (lastBack?.why === 'fail' && lastBack.to === dept) { kind = 'repair'; share = rules.payRepairs ? 1 : 0; }
      else { kind = 'again'; share = rules.alterationPct / 100; }
      doneIn.add(dept);
      out.push({ workerId: e.workerId, jobId: job.id, orderId: job.orderId, garment: job.garment, style: job.styleName, dept, at: e.at, minutes: e.minutes ?? 0, kind, rate, amount: Math.round(rate * share) });
    }
    if (e.action === 'fail' && e.to) lastBack = { why: 'fail', to: e.to };
    if (e.action === 'pass') lastBack = null;
  });
  return out;
}

/** One pay slip per floor worker for the week starting on `week` (a Monday). */
export function payWeek(week: string, workers: Worker[], jobs: Record<string, Job>, events: Record<string, Record<string, JobEvent>>, sam: SamTable, cost: CostRates, rules: PayRules = DEFAULT_PAY): PaySlip[] {
  const days = new Set(weekDays(week));
  const inWeek = (iso: string) => days.has(local(new Date(iso)));
  const by: Record<string, PaySlip> = {};
  const present: Record<string, Set<string>> = {};
  workers.filter((w) => (DEPTS as string[]).includes(w.dept)).forEach((w) => {
    by[w.id] = { worker: w, pieces: [], paid: 0, unpaid: 0, minutes: 0, earned: 0, days: 0, guarantee: 0, topUp: 0, pay: 0 };
    present[w.id] = new Set();
  });
  Object.entries(events).forEach(([jobId, evs]) => {
    const job = jobs[jobId];
    if (!job) return;
    Object.values(evs).forEach((e) => { if (e.workerId && present[e.workerId] && inWeek(e.at)) present[e.workerId].add(local(new Date(e.at))); });
    jobPieces(job, evs, rules, sam, cost).forEach(({ workerId, ...p }) => {
      const s = by[workerId];
      if (!s || !inWeek(p.at)) return;
      s.pieces.push(p);
      s.minutes += p.minutes;
      s.earned += p.amount;
      if (p.amount > 0) s.paid++; else s.unpaid++;
    });
  });
  return Object.values(by).map((s) => {
    s.pieces.sort((a, b) => a.at.localeCompare(b.at));
    s.days = present[s.worker.id].size;
    s.guarantee = s.days * rules.minDaily;
    s.topUp = Math.max(0, s.guarantee - s.earned);
    s.pay = s.earned + s.topUp;
    return s;
  }).filter((s) => s.worker.active || s.pieces.length)
    .sort((a, b) => DEPTS.indexOf(a.worker.dept as Dept) - DEPTS.indexOf(b.worker.dept as Dept) || b.earned - a.earned || a.worker.name.localeCompare(b.worker.name));
}

/** The pay sheet as CSV, for the accounts. */
export function payCsv(week: string, slips: PaySlip[]): string {
  const rows = [['Week from', 'Worker ID', 'Name', 'Department', 'Pieces paid', 'Repairs unpaid', 'Minutes', 'Earned', 'Days worked', 'Minimum for days', 'Top-up', 'Pay']];
  slips.forEach((s) => rows.push([week, s.worker.id, s.worker.name, s.worker.dept, s.paid, s.unpaid, s.minutes, s.earned, s.days, s.guarantee, s.topUp, s.pay].map(String)));
  return rows.map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',')).join('\n');
}

/** The saved rules with defaults filled in (the database drops empty objects). */
export function payRulesOf(r: Partial<PayRules> | null | undefined): PayRules {
  return { ...DEFAULT_PAY, ...(r ?? {}), rates: r?.rates ?? {} };
}
