// Step-time model, trained in the app from Eos's own scans (whoever presses
// Train uses their own computer's CPU). It learns how long each department
// really takes against its standard minutes, by garment and by worker, and
// how much rework and alterations add. Ridge regression on log(actual /
// standard); the strength is chosen by cross-validation, grouped by order,
// against two baselines. It also gives late risk and worker performance.
import { DEPTS, type Dept, type Job, type JobEvent, type SamTable, type Worker } from '../model';
import type { GarmentTypeId } from '../../types';

export interface StepRow { jobId: string; dept: Dept; garment: GarmentTypeId; workerId: string; minutes: number; sam: number; rework: boolean; alteration: boolean; afternoon: boolean; at: string }

/** One row per finished step with a worker and minutes. */
export function stepRows(jobs: Record<string, Job>, events: Record<string, Record<string, JobEvent>>, sam: SamTable): StepRow[] {
  const out: StepRow[] = [];
  Object.entries(events).forEach(([jobId, evs]) => {
    const j = jobs[jobId];
    if (!j) return;
    const list = Object.values(evs).sort((a, b) => a.at.localeCompare(b.at));
    let back: Dept | null = null;
    let fitted = false;
    list.forEach((e) => {
      if (e.action === 'fail' && e.to) back = e.to;
      if (e.action === 'fitting' && e.to) fitted = true;
      if ((e.action === 'end' || e.action === 'pass') && e.workerId && (e.minutes ?? 0) > 0 && (DEPTS as string[]).includes(e.dept)) {
        const dept = e.dept as Dept;
        const std = sam[j.garment]?.[dept] ?? 0;
        if (std > 0) out.push({ jobId, dept, garment: j.garment, workerId: e.workerId, minutes: e.minutes!, sam: std, rework: back === dept, alteration: fitted, afternoon: new Date(e.at).getHours() >= 13, at: e.at });
        if (back === dept) back = null;
      }
    });
  });
  return out;
}

const GARMENTS: GarmentTypeId[] = ['shirt', 'trouser', 'jacket'];

/** Feature names for a set of workers. */
export function featureNames(workers: string[]): string[] {
  return ['bias', ...DEPTS.map((d) => `dept:${d}`), ...GARMENTS.map((g) => `garment:${g}`), ...DEPTS.flatMap((d) => GARMENTS.map((g) => `dg:${d}:${g}`)), ...workers.map((w) => `worker:${w}`), 'rework', 'alteration', 'afternoon'];
}

function vec(names: Map<string, number>, r: Pick<StepRow, 'dept' | 'garment' | 'rework' | 'alteration' | 'afternoon'> & { workerId?: string }): number[] {
  const x = new Array(names.size).fill(0);
  const on = (k: string) => { const i = names.get(k); if (i !== undefined) x[i] = 1; };
  on('bias'); on(`dept:${r.dept}`); on(`garment:${r.garment}`); on(`dg:${r.dept}:${r.garment}`);
  if (r.workerId) on(`worker:${r.workerId}`);
  if (r.rework) on('rework');
  if (r.alteration) on('alteration');
  if (r.afternoon) on('afternoon');
  return x;
}

/** Solve (XᵀX + λI)β = Xᵀy, the bias not shrunk. */
export function ridge(X: number[][], y: number[], lambda: number): number[] {
  const p = X[0]?.length ?? 0;
  const A = Array.from({ length: p }, () => new Array(p + 1).fill(0));
  X.forEach((x, n) => {
    for (let i = 0; i < p; i++) {
      if (!x[i]) continue;
      for (let j = 0; j < p; j++) A[i][j] += x[i] * x[j];
      A[i][p] += x[i] * y[n];
    }
  });
  for (let i = 1; i < p; i++) A[i][i] += lambda;
  A[0][0] += 1e-6;
  for (let c = 0; c < p; c++) {
    let piv = c;
    for (let r = c + 1; r < p; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
    [A[c], A[piv]] = [A[piv], A[c]];
    const d = A[c][c] || 1e-9;
    for (let j = c; j <= p; j++) A[c][j] /= d;
    for (let r = 0; r < p; r++) if (r !== c && A[r][c]) { const f = A[r][c]; for (let j = c; j <= p; j++) A[r][j] -= f * A[c][j]; }
  }
  return A.map((row) => row[p]);
}

export interface StepModel {
  features: string[];
  coef: number[];
  /** Spread of log(actual / predicted), for ranges and late risk. */
  sigma: number;
  lambda: number;
  chosen: string;
  /** Cross-validated mean absolute error in minutes, per candidate. */
  cv: Record<string, number>;
  rows: number;
  orders: number;
  params: number;
  trainedAt: string;
  trainedBy: string;
}

/** Train with grouped k-fold cross-validation and pick the best candidate. */
export function trainSteps(rows: StepRow[], by: string, k = 5): StepModel | null {
  if (rows.length < 8) return null;
  const workers = Array.from(new Set(rows.map((r) => r.workerId))).sort();
  const names = featureNames(workers);
  const map = new Map(names.map((n, i) => [n, i]));
  const X = rows.map((r) => vec(map, r));
  const y = rows.map((r) => Math.log(r.minutes / r.sam));
  const orders = Array.from(new Set(rows.map((r) => r.jobId))).sort();
  const fold = new Map(orders.map((o, i) => [o, i % k]));
  /** Mean absolute error in minutes over k folds; `fit` trains on the fold's
   * other orders and returns a predictor of log(actual / standard). */
  const mae = (fit: (train: number[]) => (i: number) => number) => {
    let s = 0;
    for (let f = 0; f < k; f++) {
      const tr = rows.map((_, i) => i).filter((i) => fold.get(rows[i].jobId) !== f);
      const te = rows.map((_, i) => i).filter((i) => fold.get(rows[i].jobId) === f);
      if (!tr.length || !te.length) continue;
      const pred = fit(tr);
      te.forEach((i) => { s += Math.abs(rows[i].sam * Math.exp(pred(i)) - rows[i].minutes); });
    }
    return s / rows.length;
  };
  const cv: Record<string, number> = {};
  cv['Standard minutes (no model)'] = mae(() => () => 0);
  cv['Average speed-up only'] = mae((tr) => { const m = tr.reduce((s, i) => s + y[i], 0) / tr.length; return () => m; });
  let best = { name: 'Standard minutes (no model)', lambda: 0, err: cv['Standard minutes (no model)'] };
  if (cv['Average speed-up only'] < best.err) best = { name: 'Average speed-up only', lambda: 1e6, err: cv['Average speed-up only'] };
  for (const lambda of [0.3, 1, 3, 10, 30]) {
    const name = `Ridge, strength ${lambda}`;
    cv[name] = mae((tr) => { const b = ridge(tr.map((t) => X[t]), tr.map((t) => y[t]), lambda); return (i) => X[i].reduce((s, v, j) => s + v * b[j], 0); });
    if (cv[name] < best.err) best = { name, lambda, err: cv[name] };
  }
  for (const key of Object.keys(cv)) cv[key] = Math.round(cv[key] * 10) / 10;
  // Average speed-up only = ridge with every effect shrunk to nothing but the bias.
  const lambda = best.lambda;
  const coef = best.lambda ? ridge(X, y, lambda) : names.map(() => 0);
  const resid = X.map((x, i) => y[i] - x.reduce((s, v, j) => s + v * coef[j], 0));
  const sigma = Math.sqrt(resid.reduce((s, r) => s + r * r, 0) / Math.max(1, resid.length - 1));
  return { features: names, coef: coef.map((c) => Math.round(c * 1e5) / 1e5), sigma: Math.round(sigma * 1e4) / 1e4, lambda, chosen: best.name, cv, rows: rows.length, orders: orders.length, params: names.length, trainedAt: new Date().toISOString(), trainedBy: by };
}

/** Expected minutes for a step (median), with an 80% range. */
export function predictStep(m: StepModel, sam: SamTable, garment: GarmentTypeId, dept: Dept, workerId?: string, extra: { rework?: boolean; alteration?: boolean } = {}): { minutes: number; low: number; high: number } {
  const map = new Map(m.features.map((n, i) => [n, i]));
  const x = vec(map, { dept, garment, workerId, rework: !!extra.rework, alteration: !!extra.alteration, afternoon: false });
  const z = x.reduce((s, v, j) => s + v * (m.coef[j] ?? 0), 0);
  const std = sam[garment]?.[dept] ?? 0;
  const k = 1.2816 * m.sigma;
  return { minutes: std * Math.exp(z), low: std * Math.exp(z - k), high: std * Math.exp(z + k) };
}

/** How fast each worker is against the average for the same work (from the model). */
export function workerEffects(m: StepModel, workers: Worker[], rows: StepRow[]): { worker: Worker; factor: number; steps: number }[] {
  return workers.map((w) => {
    const i = m.features.indexOf(`worker:${w.id}`);
    return { worker: w, factor: i >= 0 ? Math.exp(m.coef[i]) : 1, steps: rows.filter((r) => r.workerId === w.id).length };
  }).filter((x) => x.steps > 0).sort((a, b) => a.factor - b.factor);
}

/** Deterministic normal draws (so the same data gives the same answer). */
function normals(n: number, seed = 7): number[] {
  let s = seed >>> 0;
  const u = () => ((s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5 >>> 0) / 4294967296) || 1e-9;
  return Array.from({ length: n }, () => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u()));
}

/**
 * Late risk: the plan says the job is ready after `readyOffset` working days;
 * the model says the remaining steps really take `ratio` times standard, give
 * or take sigma each. Simulate and count how often it misses the promise.
 */
export function lateRisk(m: StepModel, sam: SamTable, job: Job, readyOffset: number, dueOffset: number, draws = 400): { risk: number; median: number } {
  const from = job.stage === 'ready' || job.stage === 'delivered' ? DEPTS.length : DEPTS.indexOf(job.stage as Dept);
  const left = DEPTS.slice(Math.max(0, from));
  if (!left.length) return { risk: 0, median: readyOffset };
  const stdTotal = left.reduce((s, d) => s + (sam[job.garment]?.[d] ?? 0), 0) || 1;
  const mu = left.map((d) => Math.log(predictStep(m, sam, job.garment, d, undefined, { rework: job.rework && d === job.stage }).minutes || 1e-6));
  const z = normals(draws * left.length, job.id.length * 131 + left.length);
  const out: number[] = [];
  for (let k = 0; k < draws; k++) {
    let total = 0;
    mu.forEach((u, i) => { total += Math.exp(u + m.sigma * z[k * left.length + i]); });
    out.push(readyOffset * (total / stdTotal));
  }
  out.sort((a, b) => a - b);
  return { risk: out.filter((r) => r > dueOffset).length / draws, median: out[Math.floor(draws / 2)] };
}

/** A saved model is only used if it is complete (a bad write must not break screens). */
export function validStepModel(m: unknown): m is StepModel {
  const x = m as StepModel | undefined;
  return !!x && Array.isArray(x.features) && Array.isArray(x.coef) && x.features.length === x.coef.length && typeof x.sigma === 'number' && !!x.cv && typeof x.chosen === 'string';
}
