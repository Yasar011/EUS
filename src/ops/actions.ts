// Every write the factory screens make. Each one is a single multi-path
// update, so a dropped connection never leaves half a change behind.
import { db } from './db';
import type { Grn, PoLine, PurchaseOrder, StockItem as SItem, Supplier } from './model';
import { countPatch, docId, grnPatch, returnPatch } from './stockops';

import type { FloorRequest, Machine, Role, Routing, Thread, ThreadMsg } from './model';
import { codeFor, failJob, fittingResult, issuePatch, receivePatch, scanJob } from './flow';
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

// ── Floor requests, machines, messages and tasks ─────────────────


export async function raiseRequest(r: Omit<FloorRequest, 'id' | 'status' | 'createdAt' | 'to'>, routing: Routing): Promise<FloorRequest> {
  const id = db().newKey();
  const req: FloorRequest = { ...r, id, to: routing[r.type] ?? 'admin', status: 'open', createdAt: new Date().toISOString() };
  const patch: Record<string, unknown> = { [`requests/${id}`]: clean(req) };
  // A broken machine is marked down at once, so planning and the dashboard see it.
  if (r.type === 'machine' && r.machineId) { patch[`machines/${r.machineId}/status`] = 'down'; patch[`machines/${r.machineId}/downSince`] = req.createdAt; }
  await db().update('', patch);
  return req;
}

export async function handleRequest(r: FloorRequest, status: FloorRequest['status'], by: string, reply?: string) {
  const patch: Record<string, unknown> = {
    [`requests/${r.id}/status`]: status, [`requests/${r.id}/handledBy`]: by, [`requests/${r.id}/handledAt`]: new Date().toISOString(),
    ...(reply ? { [`requests/${r.id}/reply`]: reply } : {}),
  };
  if (r.type === 'machine' && r.machineId && status === 'done') { patch[`machines/${r.machineId}/status`] = 'ok'; patch[`machines/${r.machineId}/downSince`] = null; }
  await db().update('', patch);
}

export async function addMachine(m: Omit<Machine, 'id' | 'status'>): Promise<Machine> {
  const n = (await db().transaction<number>('counters/machine', (c) => (c ?? 0) + 1)) ?? 1;
  const mc: Machine = { ...m, id: `M-${String(n).padStart(3, '0')}`, status: 'ok' };
  await db().set(`machines/${mc.id}`, clean(mc));
  return mc;
}
export async function setMachine(id: string, patch: Partial<Machine>) { await db().update(`machines/${id}`, clean(patch) as Record<string, unknown>); }
export async function saveRouting(r: Routing) { await db().set('settings/routing', r); }

export async function startThread(t: Omit<Thread, 'id' | 'createdAt' | 'lastAt' | 'lastText' | 'status'>, text: string): Promise<string> {
  const id = db().newKey();
  const at = new Date().toISOString();
  const thread: Thread = { ...t, id, status: 'open', createdAt: at, lastAt: at, lastText: text };
  const msg: ThreadMsg = { by: t.from.uid, name: t.from.name, text, at };
  await db().update('', { [`threads/${id}`]: clean(thread), [`threadMsgs/${id}/${db().newKey()}`]: msg, [`reads/${t.from.uid}/${id}`]: at });
  return id;
}

export async function reply(thread: Thread, me: { uid: string; name: string }, text: string) {
  const at = new Date().toISOString();
  await db().update('', {
    [`threadMsgs/${thread.id}/${db().newKey()}`]: { by: me.uid, name: me.name, text, at } satisfies ThreadMsg,
    [`threads/${thread.id}/lastAt`]: at, [`threads/${thread.id}/lastText`]: text, [`reads/${me.uid}/${thread.id}`]: at,
  });
}

export async function setThreadDone(thread: Thread, done: boolean, by: string) {
  await db().update(`threads/${thread.id}`, { status: done ? 'done' : 'open', doneBy: done ? by : null });
}

export async function markRead(uid: string, threadId: string) { await db().set(`reads/${uid}/${threadId}`, new Date().toISOString()); }

/** Is this thread for me (sent by me, to me, or to my role)? Admin and founder see everything. */
export function threadIsMine(t: Thread, me: { uid: string; role: Role }): boolean {
  return t.from.uid === me.uid || t.to.uid === me.uid || t.to.role === me.role || me.role === 'admin' || me.role === 'founder';
}

/** Maintenance records a service: the machine is due again after its interval. */
export async function logService(m: Machine, by: string, note?: string) {
  const at = new Date().toISOString();
  await db().update('', {
    [`machines/${m.id}/lastService`]: at,
    [`machineLog/${m.id}/${db().newKey()}`]: { at, by, kind: 'service', ...(note ? { note } : {}) },
  });
}

export async function saveCalendar(c: import('./model').WorkCalendar) { await db().set('settings/calendar', JSON.parse(JSON.stringify(c))); }

// ── Fittings ──────────────────────────────────────────────────────

export async function bookFitting(job: import('./model').Job, f: { type: import('./model').FittingType; at: string; note?: string }, by: string) {
  const id = db().newKey();
  const fitting: import('./model').Fitting = { id, jobId: job.id, orderId: job.orderId, type: f.type, at: f.at, status: 'booked', bookedBy: by, ...(f.note ? { note: f.note } : {}) };
  const patch: Record<string, unknown> = { [`fittings/${job.id}/${id}`]: fitting };
  // A delivered garment coming back for alteration re-opens in the workshop as ready.
  if (f.type === 'after-sale' && job.stage === 'delivered') { patch[`jobs/${job.id}/stage`] = 'ready'; patch[`orders/${job.orderId}/status`] = 'READY'; }
  await db().update('', patch);
  return fitting;
}

export async function recordFitting(job: import('./model').Job, fitting: import('./model').Fitting, result: 'approved' | 'alter', lines: import('./model').AlterationLine[], to: import('./model').Dept, by: string, note?: string, photos?: string[]) {
  const r = fittingResult(job, fitting, result, lines, to, by, new Date(), note);
  if ('error' in r) return r.error;
  const patch = { ...r.patch, ...(photos?.length ? { [`fittings/${job.id}/${fitting.id}/photos`]: photos } : {}) };
  await withEvent(job.id, patch, r.event);
  return null;
}

export async function setFittingStatus(f: import('./model').Fitting, status: 'no-show' | 'cancelled' | 'booked', at?: string) {
  await db().update(`fittings/${f.jobId}/${f.id}`, { status, ...(at ? { at } : {}) });
}

// ── Stores: suppliers, purchase orders, goods receipts, counts, returns ──


export async function addSupplier(s: Omit<Supplier, 'id' | 'active'>): Promise<Supplier> {
  const n = (await db().transaction<number>('counters/supplier', (c) => (c ?? 0) + 1)) ?? 1;
  const sup: Supplier = { ...s, id: `S-${String(n).padStart(3, '0')}`, active: true };
  await db().set(`stock/suppliers/${sup.id}`, clean(sup));
  return sup;
}

export async function createPo(input: { supplier: Supplier; lines: PoLine[]; expected?: string; note?: string; send?: boolean }, by: string): Promise<PurchaseOrder> {
  const n = (await db().transaction<number>('counters/po', (c) => (c ?? 0) + 1)) ?? 1;
  const at = new Date().toISOString();
  const po: PurchaseOrder = {
    id: docId('PO', n), supplierId: input.supplier.id, supplierName: input.supplier.name, status: input.send ? 'sent' : 'draft',
    lines: input.lines, by, at, ...(input.expected ? { expected: input.expected } : {}), ...(input.note ? { note: input.note } : {}), ...(input.send ? { sentAt: at } : {}),
  };
  await db().set(`stock/pos/${po.id}`, clean(po));
  return po;
}

export async function setPoStatus(po: PurchaseOrder, status: PurchaseOrder['status']) {
  await db().update(`stock/pos/${po.id}`, { status, ...(status === 'sent' ? { sentAt: new Date().toISOString() } : {}) });
}

export async function postGrn(items: Record<string, SItem>, input: Omit<Grn, 'id' | 'total' | 'at'>, po: PurchaseOrder | undefined): Promise<Grn> {
  const n = (await db().transaction<number>('counters/grn', (c) => (c ?? 0) + 1)) ?? 1;
  const rolls = input.lines.reduce((s, l) => s + (l.rolls?.length ?? 0), 0);
  const rollEnd = (await db().transaction<number>('counters/roll', (c) => (c ?? 0) + rolls)) ?? rolls;
  const grn = { ...input, id: docId('GRN', n), at: new Date().toISOString() };
  const r = grnPatch(items, grn, po, rollEnd - rolls, () => db().newKey());
  await db().update('', clean(r.patch));
  return { ...grn, total: r.total };
}

export async function postCount(items: Record<string, SItem>, counted: Record<string, number>, scope: string, by: string, note?: string) {
  const n = (await db().transaction<number>('counters/count', (c) => (c ?? 0) + 1)) ?? 1;
  const id = docId('CNT', n);
  const at = new Date().toISOString();
  const r = countPatch(items, counted, id, by, at, () => db().newKey());
  await db().update('', clean({ ...r.patch, [`stock/counts/${id}`]: { id, at, by, scope, lines: r.lines, ...(note ? { note } : {}) } }));
  return r.lines;
}

export async function returnStock(item: SItem, qty: number, by: string, reason: string, jobId?: string) {
  const r = returnPatch(item, qty, by, new Date().toISOString(), reason, jobId);
  if ('error' in r) return r.error;
  await withMove(r.patch, r.move);
  return null;
}

export async function saveRates(r: import('./model').CostRates) { await db().set('settings/costing', JSON.parse(JSON.stringify(r))); }

export async function savePayRules(r: import('./model').PayRules) { await db().set('settings/pay', JSON.parse(JSON.stringify(r))); }

/** Approve a week's pay. It is saved once and never changed (the rules refuse a second write). */
export async function approvePayWeek(week: string, slips: import('./pay').PaySlip[], by: string): Promise<string | null> {
  if (await db().get(`pay/weeks/${week}`)) return 'This week is already approved.';
  const lines = Object.fromEntries(slips.map((s) => [s.worker.id, { name: s.worker.name, dept: s.worker.dept, pieces: s.paid, earned: s.earned, days: s.days, topUp: s.topUp, pay: s.pay }]));
  const rec: import('./model').PayWeek = { week, approvedBy: by, approvedAt: new Date().toISOString(), total: slips.reduce((t, s) => t + s.pay, 0), lines };
  await db().set(`pay/weeks/${week}`, JSON.parse(JSON.stringify(rec)));
  return null;
}

// ── What-if scenarios (planning/scenarios) ──────────────────────
type Scn = import('./model').Scenario;
export async function saveScenario(s: Scn) { await db().set(`planning/scenarios/${s.id}`, JSON.parse(JSON.stringify(s))); }
export async function deleteScenario(id: string) { await db().set(`planning/scenarios/${id}`, null); }
/** A copy of the live plan to try things in. */
export async function newScenario(name: string, assign: Record<string, Assignment>, by: string): Promise<Scn> {
  const s: Scn = { id: `S${Date.now().toString(36)}`, name, by, at: new Date().toISOString(), assign: JSON.parse(JSON.stringify(assign)) };
  await saveScenario(s);
  return s;
}
/** Make the what-if the live plan: running order and line changes. Test orders stay behind. */
export async function releaseScenario(s: Scn, by: string) {
  const assign = Object.fromEntries(Object.entries(s.assign ?? {}).filter(([id]) => !id.startsWith('TEST-')));
  const patch: Record<string, unknown> = { 'planning/assign': assign, [`planning/scenarios/${s.id}/released`]: { by, at: new Date().toISOString() } };
  Object.entries(s.lines ?? {}).forEach(([id, l]) => { patch[`planning/lines/${id}/people`] = l.people; patch[`planning/lines/${id}/overtime`] = l.overtime; });
  await db().update('', JSON.parse(JSON.stringify(patch)));
}

// ── Late reason codes ───────────────────────────────────────────
export async function saveLateReason(jobId: string, step: string, r: import('./model').LateReason) { await db().set(`lateReasons/${jobId}/${step}`, JSON.parse(JSON.stringify(r))); }
export async function clearLateReason(jobId: string, step: string) { await db().set(`lateReasons/${jobId}/${step}`, null); }
export async function saveLateCodes(codes: import('./model').LateCode[]) { await db().set('settings/lateCodes', JSON.parse(JSON.stringify(codes))); }

// ── Models and customer chat ────────────────────────────────────
export async function saveStepModel(m: import('./ml/steps').StepModel) { await db().set('ml/models/steps', JSON.parse(JSON.stringify(m))); }

/** A long random token: the customer's link is the only way into their chat. */
export function newChatToken(): string {
  const b = new Uint8Array(18);
  crypto.getRandomValues(b);
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export async function startChat(jobId: string, orderId: string, snap: import('./ml/chat').ChatSnap, by: string): Promise<string> {
  const token = newChatToken();
  const doc: import('./model').ChatDoc = { jobId, orderId, createdAt: new Date().toISOString(), createdBy: by, snap };
  await db().update('', JSON.parse(JSON.stringify({ [`chats/${token}`]: doc, [`chatIndex/${jobId}`]: token })));
  return token;
}
export async function saveChatSnap(token: string, snap: import('./ml/chat').ChatSnap) { await db().set(`chats/${token}/snap`, JSON.parse(JSON.stringify(snap))); }
export async function sendChat(token: string, msg: import('./model').ChatMsg) { await db().push(`chats/${token}/msgs`, JSON.parse(JSON.stringify(msg))); }
export async function markChatHandled(token: string) { await db().set(`chats/${token}/handledAt`, new Date().toISOString()); }

// ── Store locations ─────────────────────────────────────────────
type Loc = import('./model').StoreLocation;
export async function saveLocation(l: Loc) { await db().set(`stock/locations/${l.code}`, JSON.parse(JSON.stringify(l))); }
/** Move an item to another place; the ledger keeps where it was. */
export async function moveItem(item: StockItem, to: string, by: string, names: { from: string; to: string }, spot?: string, rollIds: string[] = []) {
  // The item's rolls go with it.
  const rolls = Object.fromEntries(rollIds.map((id) => [`stock/rolls/${item.code}/${id}/location`, to]));
  await withMove({ [`stock/items/${item.code}/location`]: to, [`stock/items/${item.code}/spot`]: spot?.trim() || null, ...rolls }, { code: item.code, type: 'move', qty: 0, by, at: new Date().toISOString(), note: `${names.from || 'No place'} → ${names.to}${spot?.trim() ? `, ${spot.trim()}` : ''}` });
}
/** Turn the free-text places already on items into locations (for older data). */
export async function setUpLocations(items: StockItem[], existing: Record<string, Loc>, by: string) {
  const r = (await import('./stockops')).locationsFromItems(items, existing, by, new Date().toISOString());
  const p: Record<string, unknown> = {};
  r.locations.forEach((l) => { p[`stock/locations/${l.code}`] = l; });
  Object.entries(r.itemCodes).forEach(([code, loc]) => { p[`stock/items/${code}/location`] = loc; });
  if (Object.keys(p).length) await db().update('', JSON.parse(JSON.stringify(p)));
  return r.locations.length;
}
