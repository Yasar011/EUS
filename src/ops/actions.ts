// Every write the factory screens make. Each one is a single multi-path
// update, so a dropped connection never leaves half a change behind.
import { db } from './db';
import { codeFor, failJob, issuePatch, receivePatch, scanJob } from './flow';
import type { Assignment, CustomerUpdate, Dept, Job, JobEvent, Line, PickLine, SamTable, StockItem, StockMove, Worker } from './model';

const clean = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

async function withEvent(jobId: string, patch: Record<string, unknown>, event: JobEvent) {
  const key = db().newKey();
  await db().update('', { ...clean(patch), [`jobEvents/${jobId}/${key}`]: clean(event) });
}

export async function scan(job: Job, dept: Dept, worker: Worker | undefined, by: string) {
  const r = scanJob(job, dept, worker, by, new Date());
  if (r.ok) await withEvent(job.id, r.patch, r.event);
  return r;
}

export async function qcFail(job: Job, to: Dept, note: string, by: string) {
  const r = failJob(job, to, note, by, new Date());
  await withEvent(job.id, r.patch, r.event);
}

export async function markDelivered(job: Job, by: string) {
  await withEvent(job.id, { [`jobs/${job.id}/stage`]: 'delivered', [`orders/${job.orderId}/status`]: 'DELIVERED' }, { dept: 'ready', action: 'deliver', by, at: new Date().toISOString() });
}

async function withMove(patch: Record<string, unknown>, move: StockMove) {
  await db().update('', { ...clean(patch), [`stock/moves/${db().newKey()}`]: clean(move) });
}

export async function issue(item: StockItem, qty: number, opts: { jobId?: string; orderId?: string; pick?: PickLine; takenBy?: string; by: string }) {
  const r = issuePatch(item, qty, { ...opts, now: new Date() });
  if ('error' in r) return r.error;
  await withMove(r.patch, r.move);
  return null;
}

export async function receive(item: StockItem, qty: number, by: string, note?: string) {
  const r = receivePatch(item, qty, by, new Date(), note);
  if ('error' in r) return r.error;
  await withMove(r.patch, r.move);
  return null;
}

export async function adjust(item: StockItem, patch: Partial<StockItem>, by: string) {
  const p: Record<string, unknown> = {};
  Object.entries(patch).forEach(([k, v]) => { p[`stock/items/${item.code}/${k}`] = v ?? null; });
  if (patch.qty !== undefined && patch.qty !== item.qty) {
    await withMove(p, { code: item.code, type: 'adjust', qty: Math.round((patch.qty - item.qty) * 100) / 100, by, at: new Date().toISOString(), note: 'Stock count corrected' });
  } else await db().update('', p);
}

/** A new fabric roll or trim box: the next code is taken atomically. */
export async function addItem(input: Omit<StockItem, 'code' | 'reserved' | 'createdAt' | 'createdBy'>, by: string): Promise<StockItem> {
  const n = (await db().transaction<number>(`counters/${input.kind}`, (c) => (c ?? 0) + 1)) ?? 1;
  const item: StockItem = { ...input, code: codeFor(input.kind, n), reserved: 0, createdAt: new Date().toISOString(), createdBy: by };
  await withMove({ [`stock/items/${item.code}`]: item }, { code: item.code, type: 'receive', qty: item.qty, by, at: item.createdAt, note: 'New item' });
  return item;
}

export async function sendUpdate(orderId: string, u: CustomerUpdate) {
  await db().push(`orders/${orderId}/updates`, clean(u));
}

export async function changeDueDate(job: Job, date: string, by: string, reason: string) {
  await db().update('', {
    [`jobs/${job.id}/dueDate`]: date,
    [`orders/${job.orderId}/delivery/promisedDate`]: date,
    [`orders/${job.orderId}/updates/${db().newKey()}`]: { text: `Delivery date moved to ${date}. ${reason}`.trim(), channel: 'note', by, at: new Date().toISOString() },
  });
}

export async function saveAssign(next: Record<string, Assignment>) {
  await db().set('planning/assign', next);
}
export async function saveLine(l: Line) { await db().set(`planning/lines/${l.id}`, l); }
export async function saveSam(s: SamTable) { await db().set('planning/sam', s); }

export async function addWorker(name: string, dept: Worker['dept']): Promise<Worker> {
  const n = (await db().transaction<number>('counters/worker', (c) => (c ?? 0) + 1)) ?? 1;
  const w: Worker = { id: `W-${String(n).padStart(3, '0')}`, name: name.trim(), dept, active: true };
  await db().set(`workers/${w.id}`, w);
  return w;
}
export async function setWorker(id: string, patch: Partial<Worker>) {
  await db().update(`workers/${id}`, clean(patch) as Record<string, unknown>);
}
export async function setUserActive(uid: string, active: boolean) { await db().set(`users/${uid}/active`, active); }
export async function setUserRole(uid: string, role: string) { await db().set(`users/${uid}/role`, role); }
