// Starting data. firstRunData() is written once when a new Firebase project is
// set up (lines, standard minutes, stock codes from the catalogue, workers).
// localSeed() adds demo accounts and a few weeks of orders for the offline demo.
import { catalogue, measurementSets, settings } from '../data/catalogue';
import { initialFabricStock, initialTrimStock } from '../data/inventory';
import { buttonsNeeded } from '../logic/stock';
import { totalPrice } from '../logic/pricing';
import type { Customer, GarmentTypeId, Order, Selection } from '../types';
import { codeFor, newOrderPatch, statusFor } from './flow';
import { DEPTS, jobIdFor, type Assignment, type Dept, type Job, type JobEvent, type Line, type PickLine, type SamTable, type StaffUser, type StockItem, type StockMove, type Worker } from './model';

export const DEFAULT_LINES: Line[] = [
  { id: 'pattern-1', name: 'Pattern table', dept: 'pattern', people: 1, minutesPerDay: 480, efficiency: 90 },
  { id: 'cutting-1', name: 'Cutting table', dept: 'cutting', people: 1, minutesPerDay: 480, efficiency: 90 },
  { id: 'sewing-a', name: 'Line A · shirts and trousers', dept: 'sewing', people: 3, minutesPerDay: 480, efficiency: 75 },
  { id: 'sewing-b', name: 'Line B · tailoring', dept: 'sewing', people: 3, minutesPerDay: 480, efficiency: 70 },
  { id: 'finishing-1', name: 'Finishing and press', dept: 'finishing', people: 2, minutesPerDay: 480, efficiency: 85 },
  { id: 'qc-1', name: 'Quality check', dept: 'qc', people: 1, minutesPerDay: 480, efficiency: 95 },
];

/** Standard minutes per garment, per department (a starting point to adjust). */
export const DEFAULT_SAM: SamTable = {
  shirt: { pattern: 30, cutting: 25, sewing: 180, finishing: 30, qc: 15 },
  trouser: { pattern: 40, cutting: 30, sewing: 240, finishing: 40, qc: 15 },
  jacket: { pattern: 90, cutting: 60, sewing: 1200, finishing: 120, qc: 30 },
};

export const DEFAULT_WORKERS: Worker[] = [
  { id: 'W-001', name: 'Ramesh', dept: 'pattern', active: true },
  { id: 'W-002', name: 'Salim', dept: 'cutting', active: true },
  { id: 'W-003', name: 'Anil', dept: 'sewing', active: true },
  { id: 'W-004', name: 'Farida', dept: 'sewing', active: true },
  { id: 'W-005', name: 'Joseph', dept: 'sewing', active: true },
  { id: 'W-006', name: 'Lakshmi', dept: 'sewing', active: true },
  { id: 'W-007', name: 'Imran', dept: 'sewing', active: true },
  { id: 'W-008', name: 'Priya', dept: 'sewing', active: true },
  { id: 'W-009', name: 'Meena', dept: 'finishing', active: true },
  { id: 'W-010', name: 'Raju', dept: 'finishing', active: true },
  { id: 'W-011', name: 'Kavita', dept: 'qc', active: true },
  { id: 'W-012', name: 'Deepak', dept: 'stores', active: true },
];

const CATEGORY: Record<string, string> = { shirt: 'Shirting', jacket: 'Suiting', trouser: 'Trousering' };
// Indicative cost per metre by fabric; the selling price is the studio's metre rate.
const FABRIC_COST: Record<string, number> = {
  'f-poplin': 420, 'f-oxford': 560, 'f-linen': 980, 'f-knit': 1250, 'f-tropical': 1650, 'f-flannel': 1900,
  'f-seersucker': 880, 'f-denim': 1100, 'f-twill': 640,
};

const TRIMS: Omit<StockItem, 'code' | 'createdAt' | 'createdBy' | 'reserved'>[] = [
  { kind: 'trim', name: 'Interlining, fusible woven', category: 'Interlining', unit: 'm', qty: 40, reorderAt: 8, costPrice: 180, sellPrice: 0, bomItem: 'Interlining', location: 'Rack T1' },
  { kind: 'trim', name: 'Collar stays, brass', category: 'Trims', unit: 'pair', qty: 60, reorderAt: 10, costPrice: 60, sellPrice: 250, bomItem: 'Collar stays', location: 'Box T2' },
  { kind: 'trim', name: 'Half canvas, horsehair', category: 'Interlining', unit: 'm', qty: 6, reorderAt: 4, costPrice: 1400, sellPrice: 0, bomItem: 'Canvas', location: 'Rack T1' },
  { kind: 'trim', name: 'Interfacing, light fusible', category: 'Interlining', unit: 'm', qty: 25, reorderAt: 5, costPrice: 140, sellPrice: 0, bomItem: 'Interfacing', location: 'Rack T1' },
  { kind: 'trim', name: 'Shoulder pads, soft 6 mm', category: 'Trims', unit: 'pair', qty: 14, reorderAt: 6, costPrice: 120, sellPrice: 0, bomItem: 'Shoulder pads', location: 'Box T3' },
  { kind: 'trim', name: 'Cupro lining (Bemberg)', category: 'Lining', unit: 'm', qty: 18, reorderAt: 6, costPrice: 650, sellPrice: 1800, bomItem: 'Lining', location: 'Rack T4' },
  { kind: 'trim', name: 'Cupro bias tape, 2 cm', category: 'Lining', unit: 'm', qty: 80, reorderAt: 20, costPrice: 25, sellPrice: 0, bomItem: 'Bias binding', location: 'Box T4' },
  { kind: 'trim', name: 'Waistband curtain', category: 'Trims', unit: 'set', qty: 12, reorderAt: 5, costPrice: 90, sellPrice: 0, bomItem: 'Waistband curtain', location: 'Box T5' },
  { kind: 'trim', name: 'Cotton pocketing', category: 'Lining', unit: 'm', qty: 30, reorderAt: 6, costPrice: 110, sellPrice: 0, bomItem: 'Pocketing', location: 'Rack T4' },
  { kind: 'trim', name: 'Metal fly zip, 18 cm', category: 'Trims', unit: 'pcs', qty: 3, reorderAt: 10, costPrice: 45, sellPrice: 0, bomItem: 'Zip', location: 'Box T5' },
  { kind: 'trim', name: 'Gurkha buckles, antique brass', category: 'Trims', unit: 'pcs', qty: 10, reorderAt: 4, costPrice: 150, sellPrice: 0, bomItem: 'Buckles', location: 'Box T5' },
  { kind: 'trim', name: 'Trouser hook and bar', category: 'Trims', unit: 'set', qty: 40, reorderAt: 10, costPrice: 12, sellPrice: 0, bomItem: 'Hook and bar', location: 'Box T5' },
  { kind: 'trim', name: 'Core-spun thread, Tex 40', category: 'Thread', unit: 'cone', qty: 22, reorderAt: 6, costPrice: 220, sellPrice: 0, bomItem: 'Thread', location: 'Shelf T6' },
  { kind: 'trim', name: 'Embroidery thread', category: 'Thread', unit: 'pcs', qty: 15, reorderAt: 4, costPrice: 80, sellPrice: 0, bomItem: 'Monogram thread', location: 'Shelf T6' },
  { kind: 'trim', name: 'Labels: main, care, order', category: 'Packaging', unit: 'pcs', qty: 300, reorderAt: 60, costPrice: 8, sellPrice: 0, bomItem: 'Labels', location: 'Box T7' },
  { kind: 'trim', name: 'Packaging set', category: 'Packaging', unit: 'set', qty: 25, reorderAt: 8, costPrice: 180, sellPrice: 0, bomItem: 'Packaging', location: 'Shelf T8' },
];

const BUTTON_COST: Record<string, [number, number]> = {
  'btn-mop': [35, 90], 'btn-smoked': [45, 120], 'btn-horn': [70, 180], 'btn-corozo': [40, 110], 'btn-metal': [60, 160],
};

/** Every catalogue colour becomes a fabric roll code; buttons and trims get trim codes. */
export function startingStock(by: string, at: string): StockItem[] {
  const fabricStock = initialFabricStock();
  const items: StockItem[] = [];
  catalogue.colours.forEach((c) => {
    const f = catalogue.fabrics.find((x) => x.id === c.fabricId)!;
    const cost = FABRIC_COST[f.id] ?? 600;
    items.push({
      code: codeFor('fabric', items.length + 1), kind: 'fabric', name: `${f.name}, ${c.name}`, category: CATEGORY[f.garmentTypes[0]],
      unit: 'm', qty: fabricStock[c.id]?.availableM ?? 0, reserved: 0, reorderAt: 5, costPrice: cost, sellPrice: Math.round(cost * 2.4 / 10) * 10,
      supplier: f.textureKey === 'linen' ? 'Linen House, Kolkata' : f.composition.includes('wool') ? 'Raymond Fabrics' : 'Arvind Mills',
      location: `Rack F${(items.length % 6) + 1}`, colourId: c.id, createdAt: at, createdBy: by,
    });
  });
  let t = 0;
  Object.entries(initialTrimStock()).forEach(([id, s]) => {
    const [cost, sell] = BUTTON_COST[id] ?? [40, 100];
    items.push({
      code: codeFor('trim', ++t), kind: 'trim', name: `Buttons, ${s.name.toLowerCase()}`, category: 'Buttons', unit: 'pcs', qty: s.available,
      reserved: 0, reorderAt: s.lowStock, costPrice: cost, sellPrice: sell, trimId: id, location: 'Button cabinet', createdAt: at, createdBy: by,
    });
  });
  TRIMS.forEach((x) => items.push({ ...x, code: codeFor('trim', ++t), reserved: 0, createdAt: at, createdBy: by }));
  return items;
}

/** Written once on a brand-new Firebase project, right after the admin is created. */
export function firstRunData(by: string): Record<string, unknown> {
  const at = new Date().toISOString();
  const stock = startingStock(by, at);
  const patch: Record<string, unknown> = {
    'planning/lines': Object.fromEntries(DEFAULT_LINES.map((l) => [l.id, l])),
    'planning/sam': DEFAULT_SAM,
    workers: Object.fromEntries(DEFAULT_WORKERS.map((w) => [w.id, w])),
    'counters/fabric': stock.filter((s) => s.kind === 'fabric').length,
    'counters/trim': stock.filter((s) => s.kind === 'trim').length,
    'counters/worker': DEFAULT_WORKERS.length,
  };
  stock.forEach((s) => { patch[`stock/items/${s.code}`] = s; });
  return patch;
}

// ── Offline demo ──────────────────────────────────────────────────

// Hashes of "username:password" for the demo accounts. The passwords are
// shared privately, not written here.
const DEMO_ACCOUNTS: { username: string; name: string; role: StaffUser['role']; hash: string }[] = [
  { username: 'admin', name: 'Admin', role: 'admin', hash: 'a891ac769c5cb5bcf85358cc9ff49e73b71cc2ac503df40a588c91a5338887bb' },
  { username: 'manik', name: 'Manik', role: 'founder', hash: 'e8b7e29f049e85c0df31d92ab5173a36888afa7508f8465a74ec07ccab726cc8' },
  { username: 'sales', name: 'Sales studio', role: 'sales', hash: '7d0a306e157f89556b2fd12988ca72f10a370cd6a9ca44201ca7d49bae2aef4a' },
  { username: 'merch', name: 'Merchandising', role: 'merch', hash: 'a15dfd71a38c92dcfd7e158a08669eb524d679a2d41d2dd90934543a16009e06' },
  { username: 'planning', name: 'Planning', role: 'planning', hash: '30be7ee2c41c8c17715cb391d1a04a35154d50f3074d348307742e64e7976468' },
  { username: 'stores', name: 'Inventory', role: 'stores', hash: 'a57a447e0b5ba7e34f02c75cd2eb8a7837fdf9ac6b81218e1b2e476427fb518d' },
  { username: 'pattern', name: 'Pattern room', role: 'pattern', hash: 'eb9ebef03d034c6b3c3b9f30918d927dbc76918303ddd854484aa340fd0b7af1' },
  { username: 'cutting', name: 'Cutting room', role: 'cutting', hash: 'c8e1b5f5de49f2f910f8642c95fe47e64bf68a6e6e180d81ca3ee09554bbf5f9' },
  { username: 'sewing', name: 'Sewing floor', role: 'sewing', hash: 'b7f6790127b164f7b4d775e477d5a0e43e3ce6f33e9977445123c411cb7cd8ab' },
  { username: 'finishing', name: 'Finishing', role: 'finishing', hash: '5053dec7d179310f2e8a11a14fd8bd0a7cef62d8522ac8fa0a4de55b91bfb7b5' },
  { username: 'qc', name: 'Quality check', role: 'qc', hash: 'c0d491b6e11fba35d87f1a9f234bd24ed38b337f366e8f7008a6dc021302e459' },
];

function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
}

const NAMES = ['Arjun Mehta', 'Kabir Rao', 'Rohan Kapoor', 'Vikram Shah', 'Aditya Iyer', 'Neel Desai', 'Ishaan Bose', 'Dev Malhotra', 'Siddharth Nair', 'Karan Sethi', 'Rahul Menon', 'Aman Gupta', 'Varun Reddy', 'Nikhil Joshi', 'Pranav Das', 'Yash Khanna', 'Zubin Irani', 'Harsh Vora'];
const PLAN: { garment: GarmentTypeId; style: number; daysAgo: number; steps: number; colour: number }[] = [
  // steps = departments finished (5 = through QC, 6 = delivered)
  { garment: 'shirt', style: 0, daysAgo: 24, steps: 6, colour: 0 },
  { garment: 'trouser', style: 0, daysAgo: 22, steps: 6, colour: 3 },
  { garment: 'jacket', style: 0, daysAgo: 21, steps: 5, colour: 0 },
  { garment: 'shirt', style: 1, daysAgo: 19, steps: 5, colour: 4 },
  { garment: 'shirt', style: 0, daysAgo: 18, steps: 2, colour: 6 },
  { garment: 'trouser', style: 1, daysAgo: 16, steps: 3, colour: 1 },
  { garment: 'jacket', style: 1, daysAgo: 14, steps: 2, colour: 4 },
  { garment: 'shirt', style: 2, daysAgo: 12, steps: 4, colour: 9 },
  { garment: 'shirt', style: 0, daysAgo: 10, steps: 2, colour: 11 },
  { garment: 'trouser', style: 0, daysAgo: 9, steps: 2, colour: 6 },
  { garment: 'jacket', style: 0, daysAgo: 7, steps: 1, colour: 3 },
  { garment: 'shirt', style: 1, daysAgo: 6, steps: 1, colour: 12 },
  { garment: 'trouser', style: 2, daysAgo: 4, steps: 0, colour: 0 },
  { garment: 'shirt', style: 0, daysAgo: 3, steps: 1, colour: 14 },
  { garment: 'jacket', style: 2, daysAgo: 2, steps: 0, colour: 6 },
  { garment: 'shirt', style: 2, daysAgo: 1, steps: 0, colour: 8 },
  { garment: 'trouser', style: 0, daysAgo: 0, steps: 0, colour: 4 },
];

function at(base: Date, daysAgo: number, hour: number, min = 0): Date {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() - daysAgo, hour, min);
  if (d.getDay() === 0) d.setDate(d.getDate() - 1);
  return d;
}

export function localSeed(now = new Date()): Record<string, unknown> {
  const rand = rng(20261215);
  const createdAt = at(now, 40, 9).toISOString();
  const tree: Record<string, unknown> = {};
  const put = (patch: Record<string, unknown>) => {
    for (const [path, v] of Object.entries(patch)) {
      const ks = path.split('/');
      let cur = tree as Record<string, unknown>;
      ks.slice(0, -1).forEach((k) => { cur = (cur[k] ??= {}) as Record<string, unknown>; });
      cur[ks[ks.length - 1]] = v;
    }
  };
  put(firstRunData('Admin'));
  DEMO_ACCOUNTS.forEach((a, i) => {
    const uid = `u-demo-${i + 1}`;
    put({
      [`users/${uid}`]: { uid, username: a.username, name: a.name, role: a.role, active: true, createdAt },
      [`localAuth/${a.username}`]: { uid, hash: a.hash },
    });
  });
  const stock = (tree.stock as { items: Record<string, StockItem> }).items;
  // Opening stock receipt, so every item has a history.
  Object.values(stock).forEach((s) => {
    put({ [`stock/moves/m0-${s.code}`]: { code: s.code, type: 'receive', qty: s.qty, by: 'Admin', at: createdAt, note: 'Opening stock' } satisfies StockMove });
  });

  const workersBy = (d: Dept) => DEFAULT_WORKERS.filter((w) => w.dept === d);
  const assign: Record<string, Assignment> = {};
  const seqs: Record<string, number> = { 'sewing-a': 0, 'sewing-b': 0 };
  let n = 0;
  let moveN = 0;
  PLAN.forEach((p, idx) => {
    const styles = catalogue.styles.filter((s) => s.garmentTypeId === p.garment && s.active);
    const style = styles[p.style % styles.length];
    const colours = catalogue.colours.filter((c) => catalogue.fabrics.find((f) => f.id === c.fabricId)?.garmentTypes.includes(p.garment));
    const colour = colours[p.colour % colours.length];
    const sel: Selection = { garmentTypeId: p.garment, styleId: style.id, fabricId: colour.fabricId, colourId: colour.id, options: { ...style.defaults } };
    const created = at(now, p.daysAgo, 11 + (idx % 6), 10 + idx);
    const due = new Date(created);
    due.setDate(due.getDate() + settings.standardLeadDays);
    const yymm = `${String(created.getFullYear()).slice(2)}${String(created.getMonth() + 1).padStart(2, '0')}`;
    const id = `EUD-${yymm}-${String(++n).padStart(4, '0')}`;
    const price = totalPrice(catalogue, settings, sel);
    const size = ['M', 'L', 'S', 'XL'][idx % 4];
    const values = measurementSets[p.garment].sizeChart[size] ?? Object.values(measurementSets[p.garment].sizeChart)[0];
    const name = NAMES[idx % NAMES.length];
    const customer: Customer = {
      id: `c-demo-${idx + 1}`, name, phone: `98${String(10000000 + idx * 7919).slice(0, 8)}`, createdAt: created.toISOString(),
      measurements: [{ id: `m-demo-${idx + 1}`, garmentTypeId: p.garment, valuesCm: { ...values }, posture: [], notes: '', baseSize: size, takenAt: created.toISOString(), measuredBy: 'Manik' }],
    };
    const order: Order = {
      id, customerId: customer.id, createdBy: idx % 3 ? 'Manik' : 'Sales studio', createdAt: created.toISOString(),
      items: [{
        garmentTypeId: p.garment, styleId: style.id, fabricId: colour.fabricId, colourId: colour.id, options: sel.options,
        measurementId: customer.measurements[0].id, fabricM: settings.fabricConsumption[p.garment].regular,
        buttons: buttonsNeeded(catalogue, sel), price,
      }],
      pricing: { subtotal: price, discount: 0, total: price, advancePaid: Math.round(price / 2 / 100) * 100 },
      delivery: { mode: idx % 4 === 0 ? 'delivery' : 'pickup', promisedDate: due.toISOString().slice(0, 10) },
      status: 'PATTERN',
      events: [{ type: 'ORDER_CREATED', by: 'Manik', at: created.toISOString() }],
    };
    put(newOrderPatch(catalogue, order, customer, stock, 'Manik'));
    // Keep reserved stock in the local tree in step with the patch above.
    const jobId = jobIdFor(id, 1);
    const job = (tree.jobs as Record<string, Job>)[jobId];
    const picks = (tree.picks as Record<string, Record<string, PickLine>>)[jobId];

    // Departments done, each with a worker and time.
    const events: JobEvent[] = [];
    let clock = new Date(created.getTime() + 60 * 60000);
    const minutes: Partial<Record<Dept, number>> = {};
    const done = Math.min(p.steps, 5);
    for (let d = 0; d < done; d++) {
      const dept = DEPTS[d];
      const ws = workersBy(dept);
      const w = ws[Math.floor(rand() * ws.length)];
      const std = (tree.planning as { sam: SamTable }).sam[p.garment][dept];
      const mins = Math.round(std * (0.75 + rand() * 0.6));
      // Spread the finished steps between the order and today, in working hours.
      // Finished orders took about ten days; open ones are still going today.
      const span = Math.max(1, Math.min(now.getTime() - created.getTime() - 4 * 3600000, p.steps >= 5 ? 10 * 86400000 : Infinity));
      const start = new Date(Math.max(clock.getTime() + 15 * 60000, created.getTime() + span * ((d + 0.35) / (Math.max(done, 1) + 0.6))));
      start.setHours(9 + Math.floor(rand() * 6), Math.floor(rand() * 60));
      if (start.getDay() === 0) start.setDate(start.getDate() - 1);
      if (start.getTime() < clock.getTime()) start.setTime(clock.getTime() + 20 * 60000);
      if (start.getTime() + mins * 60000 > now.getTime()) start.setTime(now.getTime() - mins * 60000 - (5 - d) * 3600000);
      const end = new Date(start.getTime() + mins * 60000);
      events.push({ dept, action: 'start', workerId: w.id, workerName: w.name, by: dept, at: start.toISOString() });
      events.push({ dept, action: dept === 'qc' ? 'pass' : 'end', workerId: w.id, workerName: w.name, by: dept, at: end.toISOString(), minutes: mins });
      minutes[dept] = mins;
      clock = end;
      if (dept === 'pattern') {
        // Stores hands over everything once the pattern is ready.
        Object.values(picks).forEach((pl) => {
          if (pl.missing) return;
          const s = stock[pl.code];
          pl.taken = pl.qty; pl.takenBy = 'Deepak'; pl.takenAt = end.toISOString();
          s.reserved = Math.max(0, Math.round((s.reserved - pl.qty) * 100) / 100);
          put({ [`stock/moves/m1-${++moveN}`]: { code: pl.code, type: 'issue', qty: -pl.qty, orderId: id, jobId, takenBy: 'Deepak', by: 'Inventory', at: end.toISOString() } satisfies StockMove });
        });
      }
    }
    // One job failed QC once and went back to sewing.
    if (idx === 7) {
      events.push({ dept: 'qc', action: 'fail', to: 'sewing', note: 'Collar points uneven', by: 'qc', at: new Date(clock.getTime() + 3600000).toISOString(), workerId: 'W-011', workerName: 'Kavita' });
    }
    const stage: Job['stage'] = p.steps >= 6 ? 'delivered' : p.steps === 5 ? 'ready' : idx === 7 ? 'sewing' : DEPTS[done];
    if (p.steps >= 6) events.push({ dept: 'ready', action: 'deliver', by: 'merch', at: new Date(clock.getTime() + 26 * 3600000).toISOString() });
    // Some work is going on right now.
    let running: Job['running'] = null;
    if (stage !== 'ready' && stage !== 'delivered' && idx % 2 === 0 && p.daysAgo > 0) {
      const ws = workersBy(stage as Dept);
      const w = ws[idx % ws.length];
      const startedAt = new Date(now.getTime() - (20 + idx * 7) * 60000).toISOString();
      running = { dept: stage as Dept, workerId: w.id, workerName: w.name, startedAt };
      events.push({ dept: stage as Dept, action: 'start', workerId: w.id, workerName: w.name, by: String(stage), at: startedAt });
    }
    Object.assign(job, { stage, minutes, running, ...(idx === 7 ? { rework: true } : {}) });
    put({ [`orders/${id}/status`]: statusFor(stage) });
    events.forEach((e, i) => put({ [`jobEvents/${jobId}/e${String(i).padStart(3, '0')}`]: e }));
    if (stage === 'delivered' || stage === 'ready') {
      put({ [`orders/${id}/updates/u1`]: { text: `Hi ${name.split(' ')[0]}, your Eudaemon ${p.garment} is ready. You can collect it from the studio.`, channel: 'whatsapp', by: 'Merchandising', at: clock.toISOString() } });
    }
    // Plan most open jobs onto a sewing line; leave a few for the planner.
    if (stage !== 'ready' && stage !== 'delivered' && (DEPTS.indexOf(stage as Dept) >= 2 || idx % 3 !== 0)) {
      const line = p.garment === 'jacket' ? 'sewing-b' : 'sewing-a';
      assign[jobId] = { line, seq: ++seqs[line] };
    }
  });
  put({ 'planning/assign': assign, 'counters/orders': { [`${String(now.getFullYear()).slice(2)}${String(now.getMonth() + 1).padStart(2, '0')}`]: n } });
  return tree;
}
