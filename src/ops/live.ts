// Live copy of the factory data for the screens. One listener per collection,
// started after sign-in; every device sees a change as soon as it is written.
// It also keeps the sales studio's own stores (orders, stock) in step.
import { create } from 'zustand';
import { catalogue } from '../data/catalogue';
import { stockEdits, useInventory } from '../store/inventory';
import { useOrders } from '../store/orders';
import type { Customer, FabricStock, Order, TrimStock } from '../types';
import { db, type Unsub } from './db';
import { newOrderPatch } from './flow';
import type { StepModel } from './ml/steps';
import type { StoreLocation } from './model';
import type { ChatDoc, LateCode, LateReason, Scenario, PayRules, PayWeek, CostRates, Grn, PurchaseOrder, Roll, StockCount, Supplier, Fitting, WorkCalendar, FloorRequest, Machine, Routing, Thread, ThreadMsg, Assignment, CustomerUpdate, Job, JobEvent, Line, PickLine, SamTable, StaffUser, StockItem, StockMove, Worker } from './model';

type OrderRow = Order & { updates?: Record<string, CustomerUpdate> };

export interface FactoryState {
  loaded: boolean;
  jobs: Record<string, Job>;
  events: Record<string, Record<string, JobEvent>>;
  orders: Record<string, OrderRow>;
  customers: Record<string, Customer>;
  items: Record<string, StockItem>;
  moves: Record<string, StockMove>;
  picks: Record<string, Record<string, PickLine>>;
  workers: Record<string, Worker>;
  users: Record<string, StaffUser>;
  lines: Record<string, Line>;
  sam: SamTable | null;
  assign: Record<string, Assignment>;
  machines: Record<string, Machine>;
  requests: Record<string, FloorRequest>;
  threads: Record<string, Thread>;
  threadMsgs: Record<string, Record<string, ThreadMsg>>;
  routing: Routing | null;
  calendar: WorkCalendar | null;
  rates: CostRates | null;
  payRules: PayRules | null;
  /** Approved weeks; only the admin and founder can read them. */
  payWeeks: Record<string, PayWeek>;
  /** What-if copies of the plan. */
  scenarios: Record<string, Scenario>;
  /** Why steps were late, by job and step. */
  lateReasons: Record<string, Record<string, LateReason>>;
  lateCodes: LateCode[] | null;
  /** Models trained in the app from live data. */
  mlModels: { steps?: StepModel };
  /** Scans from earlier, closed orders kept for training (demo: seeded). */
  mlHistory: Record<string, import('./ml/steps').StepRow>;
  /** Customer chats (staff only can list them). */
  chats: Record<string, ChatDoc>;
  fittings: Record<string, Record<string, Fitting>>;
  suppliers: Record<string, Supplier>;
  pos: Record<string, PurchaseOrder>;
  grns: Record<string, Grn>;
  rolls: Record<string, Record<string, Roll>>;
  counts: Record<string, StockCount>;
  locations: Record<string, StoreLocation>;
  /** My read marks: thread id -> last seen. */
  reads: Record<string, string>;
}

const empty: FactoryState = {
  loaded: false, jobs: {}, events: {}, orders: {}, customers: {}, items: {}, moves: {}, picks: {}, workers: {}, users: {}, lines: {}, sam: null, assign: {},
  machines: {}, requests: {}, threads: {}, threadMsgs: {}, routing: null, calendar: null, rates: null, payRules: null, payWeeks: {}, scenarios: {}, lateReasons: {}, lateCodes: null, mlModels: {}, mlHistory: {}, chats: {}, fittings: {}, suppliers: {}, pos: {}, grns: {}, rolls: {}, counts: {}, locations: {}, reads: {},
};

export const useFactory = create<FactoryState>(() => ({ ...empty }));

const PATHS: [keyof FactoryState, string][] = [
  ['jobs', 'jobs'], ['events', 'jobEvents'], ['orders', 'orders'], ['customers', 'customers'], ['items', 'stock/items'],
  ['moves', 'stock/moves'], ['picks', 'picks'], ['workers', 'workers'], ['users', 'users'], ['lines', 'planning/lines'],
  ['sam', 'planning/sam'], ['assign', 'planning/assign'], ['fittings', 'fittings'], ['suppliers', 'stock/suppliers'], ['pos', 'stock/pos'], ['grns', 'stock/grns'], ['rolls', 'stock/rolls'], ['counts', 'stock/counts'], ['locations', 'stock/locations'], ['machines', 'machines'], ['requests', 'requests'],
  ['threads', 'threads'], ['threadMsgs', 'threadMsgs'], ['routing', 'settings/routing'], ['calendar', 'settings/calendar'], ['rates', 'settings/costing'], ['payRules', 'settings/pay'], ['payWeeks', 'pay/weeks'], ['scenarios', 'planning/scenarios'], ['lateReasons', 'lateReasons'], ['lateCodes', 'settings/lateCodes'], ['mlModels', 'ml/models'], ['mlHistory', 'ml/history/steps'], ['chats', 'chats'],
];

let offs: Unsub[] = [];

// The studio's stock panel shows free stock; saving sets the counted quantity.
stockEdits.onFabric = (colourId, free) => {
  const it = Object.values(useFactory.getState().items).find((i) => i.colourId === colourId);
  if (it) void db().set(`stock/items/${it.code}/qty`, Math.round((free + it.reserved) * 100) / 100);
};
stockEdits.onTrim = (trimId, free) => {
  const it = Object.values(useFactory.getState().items).find((i) => i.trimId === trimId);
  if (it) void db().set(`stock/items/${it.code}/qty`, free + it.reserved);
};

export function startFactorySync(uid?: string) {
  stopFactorySync();
  const paths: [keyof FactoryState, string][] = uid ? [...PATHS, ['reads', `reads/${uid}`]] : PATHS;
  let pending = paths.length;
  offs = paths.map(([key, path]) => {
    let first = true;
    return db().watch(path, (v) => {
      useFactory.setState({ [key]: v ?? (key === 'sam' || key === 'routing' || key === 'calendar' || key === 'rates' || key === 'payRules' || key === 'lateCodes' ? null : {}) } as Partial<FactoryState>);
      if (first) { first = false; if (--pending === 0) useFactory.setState({ loaded: true }); }
      if (key === 'items') mirrorStock(v as Record<string, StockItem> | null);
      if (key === 'orders' || key === 'customers') mirrorOrders();
    });
  });
  offs.push(db().watch<Record<string, number>>('counters/orders', (c) => {
    if (c) useOrders.setState((s) => ({ counters: Object.fromEntries(Object.keys({ ...s.counters, ...c }).map((k) => [k, Math.max(s.counters[k] ?? 0, c[k] ?? 0)])) }));
  }));
}

export function stopFactorySync() {
  offs.forEach((o) => o());
  offs = [];
  useFactory.setState({ ...empty });
}

/** The studio checks fabric by colour and buttons by trim id; feed it from stock. */
function mirrorStock(items: Record<string, StockItem> | null) {
  if (!items) return;
  const fabric: Record<string, FabricStock> = {};
  const trims: Record<string, TrimStock> = {};
  Object.values(items).forEach((i) => {
    if (i.colourId) fabric[i.colourId] = { availableM: Math.max(0, i.qty - i.reserved), reservedM: i.reserved, lowStockM: i.reorderAt };
    if (i.trimId) trims[i.trimId] = { name: i.name.replace(/^Buttons, /, ''), type: 'button', available: Math.max(0, Math.floor(i.qty - i.reserved)), reserved: i.reserved, lowStock: i.reorderAt };
  });
  useInventory.setState((s) => ({ fabric: { ...s.fabric, ...fabric }, trims: { ...s.trims, ...trims } }));
}

function mirrorOrders() {
  const { orders, customers } = useFactory.getState();
  const list = Object.values(orders).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  useOrders.setState({ orders: list, customers: { ...customers } });
}

/**
 * Called by the studio when an order is confirmed: write the order, its job
 * card, the pick list for stores, and set the stock aside. The studio already
 * checked stock locally; the reserve here is what other devices see.
 */
export async function publishOrder(order: Order, customer: Customer, by: string, claimed: string[] = []) {
  const items = useFactory.getState().items;
  // The database refuses `undefined`; a JSON round trip drops those fields.
  const patch = JSON.parse(JSON.stringify(newOrderPatch(catalogue, order, customer, items, by, new Set(claimed)))) as Record<string, unknown>;
  const yymm = order.id.slice(4, 8);
  const n = Number(order.id.slice(-4));
  await db().update('', patch);
  await db().transaction<number>(`counters/orders/${yymm}`, (cur) => Math.max(cur ?? 0, n));
}

/**
 * Set aside the fabric and buttons for an order before it is placed, in a
 * transaction on the database, so two iPads can never sell the same last metre.
 */
export async function claimStock(colourId: string, metres: number, trimId: string | undefined, buttons: number):
  Promise<{ ok: true; codes: string[] } | { ok: false; reason: 'fabric' | 'trim' }> {
  const items = Object.values(useFactory.getState().items);
  const fabric = items.find((i) => i.kind === 'fabric' && i.colourId === colourId);
  const btn = trimId ? items.find((i) => i.trimId === trimId) : undefined;
  const take = async (code: string, qty: number) => {
    let ok = false;
    await db().transaction<StockItem>(`stock/items/${code}`, (cur) => {
      ok = !!cur && cur.qty - (cur.reserved ?? 0) >= qty - 1e-9;
      return cur && ok ? { ...cur, reserved: Math.round(((cur.reserved ?? 0) + qty) * 100) / 100 } : undefined;
    });
    return ok;
  };
  const give = (code: string, qty: number) =>
    db().transaction<StockItem>(`stock/items/${code}`, (cur) => (cur ? { ...cur, reserved: Math.max(0, Math.round(((cur.reserved ?? 0) - qty) * 100) / 100) } : undefined));
  if (!fabric || !(await take(fabric.code, metres))) return { ok: false, reason: 'fabric' };
  if (trimId && buttons > 0) {
    if (!btn || !(await take(btn.code, buttons + 2))) { await give(fabric.code, metres); return { ok: false, reason: 'trim' }; }
  }
  return { ok: true, codes: [fabric.code, ...(btn && buttons > 0 ? [btn.code] : [])] };
}
