// How an order moves through the workshop. Pure functions that return the
// database writes (multi-path patches), so they are easy to test and the same
// for Firebase and the local demo.
import type { Catalogue, Customer, Order, OrderStatus } from '../types';
import { billOfMaterials } from '../logic/techpack';
import {
  DEPTS, NEXT, jobIdFor, type AlterationLine, type Fitting, type Dept, type Job, type JobEvent, type PickLine, type StockItem, type StockMove, type Unit, type Worker,
} from './model';

const r2 = (n: number) => Math.round(n * 100) / 100;

const STATUS: Record<Job['stage'], OrderStatus> = {
  pattern: 'PATTERN', cutting: 'CUTTING', sewing: 'SEWING', finishing: 'FINISHING', qc: 'QC', ready: 'READY', delivered: 'DELIVERED',
};
export const statusFor = (stage: Job['stage']) => STATUS[stage];

const UNIT: Record<string, Unit> = { m: 'm', pcs: 'pcs', pc: 'pcs', pair: 'pair', cone: 'cone', set: 'set', spool: 'pcs' };

/** Find the stock item that fills a bill-of-materials row. */
export function stockFor(items: StockItem[], row: { item: string }, link: { colourId?: string; trimId?: string }): StockItem | undefined {
  if (row.item === 'Shell fabric') return items.find((i) => i.kind === 'fabric' && i.colourId === link.colourId);
  if (row.item === 'Buttons') return items.find((i) => i.trimId === link.trimId);
  return items.find((i) => i.bomItem === row.item);
}

/** What one garment needs from stores. */
export function pickList(cat: Catalogue, order: Order, itemIndex: number, items: StockItem[]): PickLine[] {
  const it = order.items[itemIndex];
  const btn = cat.options.find((o) => o.id === it.options.buttons);
  return billOfMaterials(cat, it)
    .filter((row) => row.qty > 0)
    .map((row) => {
      const s = stockFor(items, row, { colourId: it.colourId, trimId: btn?.trimId });
      return s
        ? { code: s.code, name: s.name, qty: row.qty, unit: s.unit, taken: 0 }
        : { code: `NEW-${row.item.replace(/\W+/g, '').toUpperCase()}`, name: row.item, qty: row.qty, unit: UNIT[row.unit] ?? 'pcs', taken: 0, missing: true };
    });
}

/**
 * Everything written when the studio confirms an order: the order, the
 * customer, a job card per garment, its pick list, and stock set aside.
 */
export function newOrderPatch(
  cat: Catalogue, order: Order, customer: Customer, stock: Record<string, StockItem>, by: string,
  /** Codes already set aside by claimStock (fabric, buttons). */
  claimed: Set<string> = new Set(),
): Record<string, unknown> {
  const items = Object.values(stock);
  const patch: Record<string, unknown> = {
    [`orders/${order.id}`]: { ...order, status: 'PATTERN' },
    [`customers/${customer.id}`]: customer,
  };
  const reserve: Record<string, number> = {};
  order.items.forEach((it, i) => {
    const style = cat.styles.find((s) => s.id === it.styleId);
    const colour = cat.colours.find((c) => c.id === it.colourId);
    const fabric = items.find((s) => s.kind === 'fabric' && s.colourId === it.colourId);
    const job: Job = {
      id: jobIdFor(order.id, i + 1),
      orderId: order.id,
      garment: it.garmentTypeId,
      styleCode: style?.code ?? '',
      styleName: style?.name ?? '',
      fabricCode: fabric?.code,
      colourName: colour?.name ?? '',
      customerName: customer.name,
      dueDate: order.delivery.promisedDate,
      createdAt: order.createdAt,
      stage: 'pattern',
    };
    patch[`jobs/${job.id}`] = job;
    const picks = pickList(cat, order, i, items);
    picks.forEach((p) => {
      patch[`picks/${job.id}/${p.code}`] = p;
      if (!p.missing && !claimed.has(p.code)) reserve[p.code] = (reserve[p.code] ?? 0) + p.qty;
    });
  });
  Object.entries(reserve).forEach(([code, qty]) => {
    patch[`stock/items/${code}/reserved`] = r2((stock[code]?.reserved ?? 0) + qty);
  });
  void by;
  return patch;
}

export type ScanResult =
  | { ok: true; kind: 'start' | 'end'; message: string; patch: Record<string, unknown>; event: JobEvent }
  | { ok: false; message: string };

/**
 * A department scans a job card. First scan starts the work, the next scan
 * (same department) ends it and sends the job on. Minutes are counted between.
 */
export function scanJob(job: Job, dept: Dept, worker: Worker | undefined, by: string, now: Date): ScanResult {
  const at = now.toISOString();
  if (job.stage === 'ready' || job.stage === 'delivered') return { ok: false, message: `${job.id} is already finished.` };
  if (job.stage !== dept) return { ok: false, message: `${job.id} is in ${job.stage}, not here. Send it there first.` };
  if (!job.running) {
    if (!worker) return { ok: false, message: 'Scan your badge first, or pick your name.' };
    const event: JobEvent = { dept, action: 'start', workerId: worker.id, workerName: worker.name, by, at };
    return {
      ok: true, kind: 'start', event,
      message: `${worker.name} started ${job.id}.`,
      patch: { [`jobs/${job.id}/running`]: { dept, workerId: worker.id, workerName: worker.name, startedAt: at } },
    };
  }
  if (worker && worker.id !== job.running.workerId) {
    return { ok: false, message: `${job.running.workerName} is working on this. Only they can end it.` };
  }
  const minutes = Math.max(1, Math.round((now.getTime() - new Date(job.running.startedAt).getTime()) / 60000));
  const total = (job.minutes?.[dept] ?? 0) + minutes;
  // QC ends with a pass or fail (qcResult); a plain end there is a pass.
  const next = NEXT[dept];
  const event: JobEvent = { dept, action: dept === 'qc' ? 'pass' : 'end', workerId: job.running.workerId, workerName: job.running.workerName, by, at, minutes };
  return {
    ok: true, kind: 'end', event,
    message: `${job.running.workerName} finished ${job.id} in ${fmtMinutes(minutes)}. Now in ${next}.`,
    patch: {
      [`jobs/${job.id}/running`]: null,
      [`jobs/${job.id}/stage`]: next,
      [`jobs/${job.id}/minutes/${dept}`]: total,
      ...(dept === 'qc' ? { [`jobs/${job.id}/rework`]: null, [`jobs/${job.id}/alteration`]: null } : {}),
      [`orders/${job.orderId}/status`]: statusFor(next),
    },
  };
}

/** QC fails a job back to a department, with the reason. */
export function failJob(job: Job, to: Dept, note: string, by: string, now: Date): { patch: Record<string, unknown>; event: JobEvent } {
  const at = now.toISOString();
  const minutes = job.running ? Math.max(1, Math.round((now.getTime() - new Date(job.running.startedAt).getTime()) / 60000)) : 0;
  return {
    event: { dept: 'qc', action: 'fail', to, note, by, at, minutes: minutes || undefined, workerId: job.running?.workerId, workerName: job.running?.workerName },
    patch: {
      [`jobs/${job.id}/running`]: null,
      [`jobs/${job.id}/stage`]: to,
      [`jobs/${job.id}/rework`]: true,
      ...(minutes ? { [`jobs/${job.id}/minutes/qc`]: (job.minutes?.qc ?? 0) + minutes } : {}),
      [`orders/${job.orderId}/status`]: statusFor(to),
    },
  };
}

/** Stores hands material over: stock goes down, the pick line is ticked, and we know who took it. */
export function issuePatch(
  item: StockItem, qty: number, opts: { jobId?: string; orderId?: string; pick?: PickLine; takenBy?: string; by: string; now: Date },
): { patch: Record<string, unknown>; move: StockMove } | { error: string } {
  if (!(qty > 0)) return { error: 'Enter how much is taken.' };
  if (qty > item.qty + 1e-9) return { error: `Only ${item.qty} ${item.unit} of ${item.code} in stock.` };
  const at = opts.now.toISOString();
  const patch: Record<string, unknown> = { [`stock/items/${item.code}/qty`]: r2(item.qty - qty) };
  if (opts.pick && opts.jobId) {
    const freed = Math.min(qty, Math.max(0, opts.pick.qty - opts.pick.taken));
    patch[`stock/items/${item.code}/reserved`] = r2(Math.max(0, item.reserved - freed));
    patch[`picks/${opts.jobId}/${opts.pick.code}/taken`] = r2(opts.pick.taken + qty);
    patch[`picks/${opts.jobId}/${opts.pick.code}/takenBy`] = opts.takenBy ?? opts.by;
    patch[`picks/${opts.jobId}/${opts.pick.code}/takenAt`] = at;
  }
  const move: StockMove = {
    code: item.code, type: 'issue', qty: -r2(qty), unitCost: item.costPrice, by: opts.by, at,
    ...(opts.orderId ? { orderId: opts.orderId } : {}), ...(opts.jobId ? { jobId: opts.jobId } : {}), ...(opts.takenBy ? { takenBy: opts.takenBy } : {}),
  };
  return { patch, move };
}

export function receivePatch(item: StockItem, qty: number, by: string, now: Date, note?: string): { patch: Record<string, unknown>; move: StockMove } | { error: string } {
  if (!(qty > 0)) return { error: 'Enter how much came in.' };
  return {
    patch: { [`stock/items/${item.code}/qty`]: r2(item.qty + qty) },
    move: { code: item.code, type: 'receive', qty: r2(qty), by, at: now.toISOString(), ...(note ? { note } : {}) },
  };
}

/** Next free code, e.g. FAB-0012. */
export const codeFor = (kind: StockItem['kind'], n: number) => `${kind === 'fabric' ? 'FAB' : 'TRM'}-${String(n).padStart(4, '0')}`;

export function fmtMinutes(m: number): string {
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), mm = m % 60;
  return mm ? `${h} h ${mm} min` : `${h} h`;
}

/** Departments still to do for a job, including the current one. */
export function remainingDepts(job: Job): Dept[] {
  if (job.stage === 'ready' || job.stage === 'delivered') return [];
  return DEPTS.slice(DEPTS.indexOf(job.stage));
}

/** Days late (+) or early (-) against the promised date, for a job still open. */
export function daysToDue(dueDate: string, now: Date): number {
  const d = new Date(`${dueDate}T00:00:00`);
  const t = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((d.getTime() - t.getTime()) / 86400000);
}

/**
 * The customer tried the garment on. Approved: nothing moves. Alter: the job
 * goes back to the department that will do it (usually sewing) with the list of
 * changes, then through finishing and QC again. A delivered garment brought
 * back for alteration re-opens the same way.
 */
export function fittingResult(
  job: Job, fitting: Fitting, result: 'approved' | 'alter', lines: AlterationLine[], to: Dept, by: string, now: Date, note?: string,
): { patch: Record<string, unknown>; event: JobEvent } | { error: string } {
  if (result === 'alter' && !lines.length) return { error: 'Add at least one change.' };
  if (job.running) return { error: `${job.running.workerName} is working on ${job.id} now. Wait until they finish.` };
  const at = now.toISOString();
  const base = `fittings/${job.id}/${fitting.id}`;
  const patch: Record<string, unknown> = {
    [`${base}/status`]: 'done', [`${base}/result`]: result, [`${base}/doneBy`]: by, [`${base}/doneAt`]: at,
    ...(note ? { [`${base}/note`]: note } : {}),
  };
  const summary = lines.map((l) => `${l.area} ${ALTER_LABEL[l.action]}${l.cm ? ` ${l.cm} cm` : ''}`).join(', ');
  if (result === 'alter') {
    patch[`${base}/alterations`] = lines;
    patch[`${base}/sendTo`] = to;
    patch[`jobs/${job.id}/stage`] = to;
    patch[`jobs/${job.id}/rework`] = true;
    patch[`jobs/${job.id}/alteration`] = { fittingId: fitting.id, lines, at, ...(note ? { note } : {}) };
    patch[`orders/${job.orderId}/status`] = statusFor(to);
  }
  return {
    patch,
    event: { dept: 'ready', action: 'fitting', by, at, note: result === 'approved' ? `${fittingName(fitting.type)}: approved` : `${fittingName(fitting.type)}: alter (${summary})`, ...(result === 'alter' ? { to } : {}) },
  };
}

const ALTER_LABEL: Record<AlterationLine['action'], string> = { 'take-in': 'take in', 'let-out': 'let out', shorten: 'shorten', lengthen: 'lengthen', reshape: 'reshape', other: 'change' };
const fittingName = (t: Fitting['type']) => ({ trial: 'Trial fitting', final: 'Final fitting', 'after-sale': 'Alteration after delivery' }[t]);
