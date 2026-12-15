// Planning, in the spirit of an apparel planning board (FastReact-style):
// sewing is the bottleneck, so each job is loaded onto a sewing line in the
// planner's order. A line's daily capacity is people x minutes x efficiency.
// The bar's length is the job's standard minutes divided by that capacity.
// Colours: late (finishes after the promise), at risk (less than a day spare),
// on track. A critical path (time and action) gives every department a date.
import { DEPTS, type Assignment, type Dept, type Job, type JobEvent, type Line, type SamTable } from './model';

export type BarState = 'late' | 'risk' | 'ok';

export interface Bar {
  jobId: string;
  line: string;
  /** Working-day offsets from today (0 = start of today). */
  start: number;
  end: number;
  /** When it should be ready, after finishing and QC. */
  ready: number;
  due: number;
  state: BarState;
  /** 0-1 of sewing done. */
  progress: number;
  minutes: number;
}

export interface Plan {
  days: Date[];
  bars: Bar[];
  /** line id -> minutes loaded per day, for the capacity row. */
  load: Record<string, number[]>;
  capacity: Record<string, number>;
  unplanned: string[];
}

export const isWorkday = (d: Date) => d.getDay() !== 0; // Monday to Saturday

export function workdays(from: Date, n: number): Date[] {
  const out: Date[] = [];
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  while (out.length < n) {
    if (isWorkday(d)) out.push(new Date(d));
    d.setDate(d.getDate() + 1);
  }
  return out;
}

/** Working days from the start of today to the start of `date` (can be negative). */
export function workdayOffset(today: Date, date: Date): number {
  const a = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const b = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const sign = b >= a ? 1 : -1;
  let n = 0;
  const d = new Date(a);
  while ((sign > 0 && d < b) || (sign < 0 && d > b)) {
    if (isWorkday(d)) n += sign;
    d.setDate(d.getDate() + sign);
  }
  return n;
}

export const lineCapacity = (l: Line) => Math.round(l.people * l.minutesPerDay * (l.efficiency / 100));

/** Capacity per department (all its lines together), minutes per day. */
export function deptCapacity(lines: Line[], dept: Dept): number {
  return lines.filter((l) => l.dept === dept).reduce((s, l) => s + lineCapacity(l), 0) || 1;
}

/** Minutes of a department's work still to do on a job. */
export function remaining(job: Job, dept: Dept, sam: SamTable): number {
  if (job.stage === 'ready' || job.stage === 'delivered') return 0;
  const at = DEPTS.indexOf(job.stage), di = DEPTS.indexOf(dept);
  if (di < at) return 0;
  const std = sam[job.garment]?.[dept] ?? 0;
  if (di > at) return std;
  return Math.max(Math.round(std * 0.1), std - (job.minutes?.[dept] ?? 0) - runningMinutes(job, dept));
}

function runningMinutes(job: Job, dept: Dept, now = Date.now()): number {
  if (!job.running || job.running.dept !== dept) return 0;
  return Math.max(0, Math.round((now - new Date(job.running.startedAt).getTime()) / 60000));
}

const sumDays = (job: Job, depts: Dept[], lines: Line[], sam: SamTable) =>
  depts.reduce((s, d) => s + remaining(job, d, sam) / deptCapacity(lines, d), 0);

export function buildPlan(jobs: Job[], lines: Line[], sam: SamTable, assign: Record<string, Assignment>, today: Date, horizon = 18): Plan {
  const sewing = lines.filter((l) => l.dept === 'sewing');
  const days = workdays(today, horizon);
  const load: Record<string, number[]> = Object.fromEntries(sewing.map((l) => [l.id, days.map(() => 0)]));
  const capacity = Object.fromEntries(sewing.map((l) => [l.id, lineCapacity(l)]));
  const open = jobs.filter((j) => j.stage !== 'ready' && j.stage !== 'delivered' && DEPTS.indexOf(j.stage) <= DEPTS.indexOf('sewing'));
  const bars: Bar[] = [];
  const unplanned: string[] = [];

  for (const line of sewing) {
    const cap = capacity[line.id] || 1;
    const mine = open
      .filter((j) => assign[j.id]?.line === line.id)
      .sort((a, b) => (assign[a.id].seq - assign[b.id].seq) || a.dueDate.localeCompare(b.dueDate));
    let cursor = 0;
    for (const j of mine) {
      // Pattern and cutting must finish before sewing can start.
      const before = sumDays(j, ['pattern', 'cutting'], lines, sam);
      const work = remaining(j, 'sewing', sam);
      const start = Math.max(cursor, before);
      const end = start + work / cap;
      cursor = end;
      // Spread the minutes over the days the bar covers.
      for (let d = Math.floor(start); d < Math.ceil(end) && d < days.length; d++) {
        const from = Math.max(start, d), to = Math.min(end, d + 1);
        load[line.id][d] += Math.round((to - from) * cap);
      }
      const ready = end + sumDays(j, ['finishing', 'qc'], lines, sam);
      const due = workdayOffset(today, new Date(`${j.dueDate}T00:00:00`));
      const std = sam[j.garment]?.sewing || 1;
      bars.push({
        jobId: j.id, line: line.id, start, end, ready, due,
        state: ready > due ? 'late' : ready > due - 1 ? 'risk' : 'ok',
        progress: j.stage === 'sewing' ? Math.min(1, 1 - work / std) : 0,
        minutes: work,
      });
    }
  }
  open.forEach((j) => { if (!assign[j.id] || !capacity[assign[j.id].line]) unplanned.push(j.id); });
  return { days, bars, load, capacity, unplanned };
}

/**
 * Load every unplanned job onto the sewing line where it would be ready
 * soonest, earliest promise first. Jobs already on a line keep their place.
 */
export function autoPlan(jobs: Job[], lines: Line[], sam: SamTable, assign: Record<string, Assignment>, today: Date): Record<string, Assignment> {
  const next = { ...assign };
  const sewing = lines.filter((l) => l.dept === 'sewing');
  if (!sewing.length) return next;
  const plan0 = buildPlan(jobs, lines, sam, next, today, 1);
  const waiting = plan0.unplanned
    .map((id) => jobs.find((j) => j.id === id)!)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  for (const j of waiting) {
    let best: { line: string; ready: number } | null = null;
    for (const l of sewing) {
      const seq = Math.max(0, ...Object.values(next).filter((a) => a.line === l.id).map((a) => a.seq)) + 1;
      const trial = buildPlan(jobs, lines, sam, { ...next, [j.id]: { line: l.id, seq } }, today, 1);
      const bar = trial.bars.find((b) => b.jobId === j.id)!;
      if (!best || bar.ready < best.ready) best = { line: l.id, ready: bar.ready };
    }
    const seq = Math.max(0, ...Object.values(next).filter((a) => a.line === best!.line).map((a) => a.seq)) + 1;
    next[j.id] = { line: best!.line, seq };
  }
  return next;
}

/** Move a job to a line at a position; renumbers that line so the order is clean. */
export function moveJob(assign: Record<string, Assignment>, jobId: string, line: string, index: number, openIds: Set<string>): Record<string, Assignment> {
  const next = { ...assign };
  const others = Object.entries(next)
    .filter(([id, a]) => a.line === line && id !== jobId && openIds.has(id))
    .sort((a, b) => a[1].seq - b[1].seq)
    .map(([id]) => id);
  others.splice(Math.max(0, Math.min(index, others.length)), 0, jobId);
  others.forEach((id, i) => { next[id] = { line, seq: i + 1 }; });
  return next;
}

// ── Critical path (time and action) ───────────────────────────────

export type MilestoneState = 'done' | 'doneLate' | 'overdue' | 'soon' | 'later';

export interface Milestone {
  key: Dept | 'fabric' | 'delivery';
  label: string;
  planned: Date;
  actual?: Date;
  state: MilestoneState;
}

function addWorkdays(d: Date, n: number): Date {
  const out = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const step = n >= 0 ? 1 : -1;
  let left = Math.abs(n);
  while (left > 0) {
    out.setDate(out.getDate() + step);
    if (isWorkday(out)) left--;
  }
  return out;
}

/** Planned finish for each step, worked backwards from the promised date. */
export function criticalPath(job: Job, events: JobEvent[], lines: Line[], sam: SamTable, now: Date, fabricTakenAt?: string): Milestone[] {
  const due = new Date(`${job.dueDate}T00:00:00`);
  const lead = (d: Dept) => Math.max(1, Math.ceil((sam[job.garment]?.[d] ?? 0) / deptCapacity(lines, d)));
  const planned: Partial<Record<Milestone['key'], Date>> = { delivery: due };
  let cursor = addWorkdays(due, -1); // ready one working day before the promise
  for (const d of [...DEPTS].reverse()) {
    planned[d] = cursor;
    cursor = addWorkdays(cursor, -lead(d));
  }
  planned.fabric = cursor;
  const doneAt = (d: Dept): Date | undefined => {
    const e = [...events].reverse().find((x) => x.dept === d && (x.action === 'end' || x.action === 'pass'));
    // Done only if the job has moved past it.
    const past = job.stage === 'ready' || job.stage === 'delivered' || DEPTS.indexOf(job.stage) > DEPTS.indexOf(d);
    return e && past ? new Date(e.at) : undefined;
  };
  const deliveredAt = events.find((e) => e.action === 'deliver')?.at;
  const rows: Milestone[] = [
    { key: 'fabric', label: 'Fabric issued', planned: planned.fabric!, actual: fabricTakenAt ? new Date(fabricTakenAt) : undefined, state: 'later' },
    ...DEPTS.map((d) => ({ key: d, label: { pattern: 'Pattern made', cutting: 'Cut', sewing: 'Sewn', finishing: 'Finished', qc: 'Passed QC' }[d], planned: planned[d]!, actual: doneAt(d), state: 'later' as MilestoneState })),
    { key: 'delivery', label: 'Delivered', planned: due, actual: deliveredAt ? new Date(deliveredAt) : undefined, state: 'later' },
  ];
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  for (const m of rows) {
    const p = m.planned;
    if (m.actual) m.state = new Date(m.actual.getFullYear(), m.actual.getMonth(), m.actual.getDate()) > p ? 'doneLate' : 'done';
    else if (p < today) m.state = 'overdue';
    else if (workdayOffset(today, p) <= 1) m.state = 'soon';
    else m.state = 'later';
  }
  return rows;
}
