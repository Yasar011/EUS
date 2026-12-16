// Planning, in the spirit of an apparel planning board (FastReact-style):
// sewing is the bottleneck, so each job is loaded onto a sewing line in the
// planner's order. A line's daily capacity is people x minutes x efficiency.
// The bar's length is the job's standard minutes divided by that capacity.
// Colours: late (finishes after the promise), at risk (less than a day spare),
// on track. A critical path (time and action) gives every department a date.
import { DEFAULT_CALENDAR, DEPTS, shiftMinutes, shiftStartMin, type Assignment, type Dept, type Job, type JobEvent, type Line, type SamTable, type Scenario, type WorkCalendar } from './model';

export type BarState = 'late' | 'risk' | 'ok';

export interface Bar {
  jobId: string;
  line: string;
  /** Efficiency used for this job on this line, % (after any learning curve). */
  eff: number;
  /** First garment after the line changed garment type: slower start. */
  learning: boolean;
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

export const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** A working day: not a weekly off day (Sunday by default) and not a holiday. */
export const isWorkday = (d: Date, cal: WorkCalendar = DEFAULT_CALENDAR) => !cal.weeklyOff.includes(d.getDay()) && !cal.holidays[ymd(d)];

export function workdays(from: Date, n: number, cal: WorkCalendar = DEFAULT_CALENDAR): Date[] {
  const out: Date[] = [];
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  for (let guard = 0; out.length < n && guard < n * 7 + 60; guard++) {
    if (isWorkday(d, cal)) out.push(new Date(d));
    d.setDate(d.getDate() + 1);
  }
  return out;
}

/** Every calendar day in a range, with whether it is worked (for shading the board). */
export function calendarDays(from: Date, to: Date, cal: WorkCalendar = DEFAULT_CALENDAR): { date: Date; work: boolean; name?: string }[] {
  const out: { date: Date; work: boolean; name?: string }[] = [];
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  while (d <= to) {
    out.push({ date: new Date(d), work: isWorkday(d, cal), name: cal.holidays[ymd(d)] ?? (cal.weeklyOff.includes(d.getDay()) ? 'Weekly off' : undefined) });
    d.setDate(d.getDate() + 1);
  }
  return out;
}

/** How far into today's shift we are, 0-1 (0 before the shift, or on a day off). */
export function shiftProgress(now: Date, cal: WorkCalendar = DEFAULT_CALENDAR): number {
  if (!isWorkday(now, cal)) return 0;
  const m = now.getHours() * 60 + now.getMinutes();
  const span = shiftMinutes(cal) + cal.lunchMin;
  return Math.max(0, Math.min(1, (m - shiftStartMin(cal)) / span));
}

/** The clock time of a point on the board (working-day offset), for tooltips. */
export function offsetToTime(offset: number, days: Date[], cal: WorkCalendar = DEFAULT_CALENDAR): Date {
  const i = Math.max(0, Math.min(days.length - 1, Math.floor(offset)));
  const frac = Math.max(0, Math.min(1, offset - i));
  const d = new Date(days[i] ?? days[days.length - 1]);
  const span = shiftMinutes(cal) + cal.lunchMin;
  d.setHours(0, shiftStartMin(cal) + Math.round(frac * span), 0, 0);
  return d;
}

/** Working days from the start of today to the start of `date` (can be negative). */
export function workdayOffset(today: Date, date: Date, cal: WorkCalendar = DEFAULT_CALENDAR): number {
  const a = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const b = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const sign = b >= a ? 1 : -1;
  let n = 0;
  const d = new Date(a);
  while ((sign > 0 && d < b) || (sign < 0 && d > b)) {
    if (isWorkday(d, cal)) n += sign;
    d.setDate(d.getDate() + sign);
  }
  return n;
}

/** Standard minutes a line can earn in a day: people x shift minutes x efficiency. */
export const lineCapacity = (l: Line, cal?: WorkCalendar) => Math.round(l.people * ((cal ? shiftMinutes(cal) : l.minutesPerDay) + (l.overtime ?? 0)) * (l.efficiency / 100));
/** Clock minutes the line has in a day (people x shift). */
export const lineMinutes = (l: Line, cal?: WorkCalendar) => l.people * ((cal ? shiftMinutes(cal) : l.minutesPerDay) + (l.overtime ?? 0));
/** The line's efficiency for a garment type (its product-type profile). */
export const lineEff = (l: Line, garment: Job['garment']) => l.garmentEff?.[garment] ?? l.efficiency;

/** Capacity per department (all its lines together), minutes per day. */
export function deptCapacity(lines: Line[], dept: Dept, cal?: WorkCalendar): number {
  return lines.filter((l) => l.dept === dept).reduce((s, l) => s + lineCapacity(l, cal), 0) || 1;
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

const sumDays = (job: Job, depts: Dept[], lines: Line[], sam: SamTable, cal?: WorkCalendar) =>
  depts.reduce((s, d) => s + remaining(job, d, sam) / deptCapacity(lines, d, cal), 0);

export function buildPlan(jobs: Job[], lines: Line[], sam: SamTable, assign: Record<string, Assignment>, today: Date, horizon = 18, cal?: WorkCalendar): Plan {
  const c = cal ?? DEFAULT_CALENDAR;
  const sewing = lines.filter((l) => l.dept === 'sewing');
  const days = workdays(today, horizon, c);
  const load: Record<string, number[]> = Object.fromEntries(sewing.map((l) => [l.id, days.map(() => 0)]));
  // Capacity here is clock minutes; each job converts its standard minutes with its own efficiency.
  const capacity = Object.fromEntries(sewing.map((l) => [l.id, lineMinutes(l, cal)]));
  const t0 = cal ? shiftProgress(today, c) : 0;
  const open = jobs.filter((j) => j.stage !== 'ready' && j.stage !== 'delivered' && DEPTS.indexOf(j.stage) <= DEPTS.indexOf('sewing'));
  const bars: Bar[] = [];
  const unplanned: string[] = [];

  for (const line of sewing) {
    const cap = capacity[line.id] || 1;
    const mine = open
      .filter((j) => assign[j.id]?.line === line.id)
      .sort((a, b) => (assign[a.id].seq - assign[b.id].seq) || a.dueDate.localeCompare(b.dueDate));
    let cursor = t0;
    let prevGarment: Job['garment'] | null = null;
    for (const j of mine) {
      // Pattern and cutting must finish before sewing can start.
      const before = t0 + sumDays(j, ['pattern', 'cutting'], lines, sam, cal);
      const work = remaining(j, 'sewing', sam);
      // Learning curve: the first garment after a change of garment type runs slower.
      const auto = prevGarment !== null && prevGarment !== j.garment && cal !== undefined;
      const learning = assign[j.id].startup ?? auto;
      const eff = lineEff(line, j.garment) * (learning ? c.changeoverEff / 100 : 1);
      prevGarment = j.garment;
      const clock = work / Math.max(0.05, eff / 100);
      const start = Math.max(cursor, before);
      const end = start + clock / cap;
      cursor = end;
      // Spread the minutes over the days the bar covers.
      for (let d = Math.floor(start); d < Math.ceil(end) && d < days.length; d++) {
        const from = Math.max(start, d), to = Math.min(end, d + 1);
        load[line.id][d] += Math.round((to - from) * cap);
      }
      const ready = end + sumDays(j, ['finishing', 'qc'], lines, sam, cal);
      const due = workdayOffset(today, new Date(`${j.dueDate}T00:00:00`), c);
      const std = sam[j.garment]?.sewing || 1;
      bars.push({
        jobId: j.id, line: line.id, start, end, ready, due, eff: Math.round(eff), learning,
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
export function autoPlan(jobs: Job[], lines: Line[], sam: SamTable, assign: Record<string, Assignment>, today: Date, cal?: WorkCalendar): Record<string, Assignment> {
  const next = { ...assign };
  const sewing = lines.filter((l) => l.dept === 'sewing');
  if (!sewing.length) return next;
  const plan0 = buildPlan(jobs, lines, sam, next, today, 1, cal);
  const waiting = plan0.unplanned
    .map((id) => jobs.find((j) => j.id === id)!)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  for (const j of waiting) {
    let best: { line: string; ready: number } | null = null;
    for (const l of sewing) {
      const seq = Math.max(0, ...Object.values(next).filter((a) => a.line === l.id).map((a) => a.seq)) + 1;
      const trial = buildPlan(jobs, lines, sam, { ...next, [j.id]: { line: l.id, seq } }, today, 1, cal);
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

function addWorkdays(d: Date, n: number, cal: WorkCalendar = DEFAULT_CALENDAR): Date {
  const out = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const step = n >= 0 ? 1 : -1;
  let left = Math.abs(n);
  while (left > 0) {
    out.setDate(out.getDate() + step);
    if (isWorkday(out, cal)) left--;
  }
  return out;
}

/** Planned finish for each step, worked backwards from the promised date. */
export function criticalPath(job: Job, events: JobEvent[], lines: Line[], sam: SamTable, now: Date, fabricTakenAt?: string, cal?: WorkCalendar): Milestone[] {
  const c = cal ?? DEFAULT_CALENDAR;
  const due = new Date(`${job.dueDate}T00:00:00`);
  const lead = (d: Dept) => Math.max(1, Math.ceil((sam[job.garment]?.[d] ?? 0) / deptCapacity(lines, d, cal)));
  const planned: Partial<Record<Milestone['key'], Date>> = { delivery: due };
  let cursor = addWorkdays(due, -1, c); // ready one working day before the promise
  for (const d of [...DEPTS].reverse()) {
    planned[d] = cursor;
    cursor = addWorkdays(cursor, -lead(d), c);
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
    else if (workdayOffset(today, p, c) <= 1) m.state = 'soon';
    else m.state = 'later';
  }
  return rows;
}

// ── What-if scenarios and promising dates ─────────────────────────

export const isTestJob = (id: string) => id.startsWith('TEST-');

/** A job for an order that does not exist yet, so it can be planned in a what-if. */
export function testJob(id: string, t: NonNullable<Scenario['tests']>[string], at: string): Job {
  return { id, orderId: id, garment: t.garment, styleCode: '', styleName: 'Test order', colourName: '', customerName: t.name || 'Test order', dueDate: t.dueDate, createdAt: at, stage: 'pattern', minutes: {} };
}

/** The jobs, lines and running order a scenario plans with. */
export function applyScenario(jobs: Record<string, Job>, lines: Line[], s: Scenario): { jobs: Record<string, Job>; lines: Line[]; assign: Record<string, Assignment> } {
  const extra = Object.fromEntries(Object.entries(s.tests ?? {}).map(([id, t]) => [id, testJob(id, t, s.at)]));
  return {
    jobs: { ...jobs, ...extra },
    lines: lines.map((l) => (s.lines?.[l.id] ? { ...l, people: s.lines[l.id].people, overtime: s.lines[l.id].overtime } : l)),
    assign: s.assign ?? {},
  };
}

export interface CompareRow { jobId: string; liveLine?: string; line?: string; liveReady?: number; ready?: number; due: number; liveLate: boolean; late: boolean }
export interface Comparison {
  rows: CompareRow[];
  liveLate: number;
  late: number;
  /** Sewing load over the days shown, % of capacity. */
  liveLoad: number;
  load: number;
  /** Clock minutes a day added (or taken away) across the sewing lines. */
  capacityChange: number;
}

const loadPct = (p: Plan) => {
  const used = Object.values(p.load).reduce((s, d) => s + d.reduce((a, b) => a + b, 0), 0);
  const cap = Object.values(p.capacity).reduce((s, c) => s + c, 0) * p.days.length;
  return cap ? Math.round((used / cap) * 100) : 0;
};

/** The live plan against a what-if: which orders move, and what happens to lateness and load. */
export function comparePlans(live: Plan, what: Plan): Comparison {
  const byLive = new Map(live.bars.map((b) => [b.jobId, b]));
  const byWhat = new Map(what.bars.map((b) => [b.jobId, b]));
  const ids = Array.from(new Set([...byLive.keys(), ...byWhat.keys(), ...live.unplanned, ...what.unplanned]));
  const rows = ids.map((id) => {
    const a = byLive.get(id), b = byWhat.get(id);
    return { jobId: id, liveLine: a?.line, line: b?.line, liveReady: a?.ready, ready: b?.ready, due: (b ?? a)?.due ?? 0, liveLate: a?.state === 'late', late: b?.state === 'late' };
  });
  const cap = (p: Plan) => Object.values(p.capacity).reduce((s, c) => s + c, 0);
  return { rows, liveLate: live.bars.filter((b) => b.state === 'late').length, late: what.bars.filter((b) => b.state === 'late').length, liveLoad: loadPct(live), load: loadPct(what), capacityChange: cap(what) - cap(live) };
}

export interface PromiseOption { line: string; start: Date; end: Date; ready: Date; readyOffset: number }

/**
 * Available to promise: if a new garment were ordered now and put at the end of
 * each sewing line, when would it be ready (after pattern, cutting, sewing,
 * finishing and QC)? Earliest first.
 */
export function earliestReady(jobs: Job[], lines: Line[], sam: SamTable, assign: Record<string, Assignment>, today: Date, garment: Job['garment'], cal?: WorkCalendar): PromiseOption[] {
  const c = cal ?? DEFAULT_CALENDAR;
  const probe: Job = { ...testJob('TEST-PROBE', { garment, dueDate: ymd(today), name: '' }, today.toISOString()) };
  const out: PromiseOption[] = [];
  for (const l of lines.filter((x) => x.dept === 'sewing')) {
    const seq = Math.max(0, ...Object.values(assign).filter((a) => a.line === l.id).map((a) => a.seq)) + 1;
    const p = buildPlan([...jobs, probe], lines, sam, { ...assign, [probe.id]: { line: l.id, seq } }, today, 90, cal);
    const b = p.bars.find((x) => x.jobId === probe.id);
    if (!b) continue;
    out.push({ line: l.id, start: offsetToTime(b.start, p.days, c), end: offsetToTime(b.end, p.days, c), ready: offsetToTime(b.ready, p.days, c), readyOffset: b.ready });
  }
  return out.sort((a, b) => a.readyOffset - b.readyOffset);
}
