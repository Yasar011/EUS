// Starting data. firstRunData() is written once when a new Firebase project is
// set up (lines, standard minutes, stock codes from the catalogue, workers).
// localSeed() adds demo accounts and a few weeks of orders for the offline demo.
import { catalogue, measurementSets, settings } from '../data/catalogue';
import { initialFabricStock, initialTrimStock } from '../data/inventory';
import { buttonsNeeded } from '../logic/stock';
import { totalPrice } from '../logic/pricing';
import type { Customer, GarmentTypeId, Order, Selection } from '../types';
import { codeFor, newOrderPatch, statusFor } from './flow';
import { locationsFromItems } from './stockops';
import { DEFAULT_CALENDAR, DEFAULT_LATE_CODES, DEFAULT_PAY, DEFAULT_RATES, DEFAULT_ROUTING, DEPTS, jobIdFor, type Assignment, type Fitting, type Roll, type Supplier, type PurchaseOrder, type Grn, type FloorRequest, type Machine, type Thread, type ThreadMsg, type Dept, type Job, type JobEvent, type Line, type PickLine, type SamTable, type StaffUser, type StockItem, type StockMove, type Worker } from './model';

export const DEFAULT_LINES: Line[] = [
  { id: 'pattern-1', name: 'Pattern table', dept: 'pattern', people: 1, minutesPerDay: 510, efficiency: 90 },
  { id: 'cutting-1', name: 'Cutting table', dept: 'cutting', people: 1, minutesPerDay: 510, efficiency: 90 },
  { id: 'sewing-a', name: 'Line A · shirts and trousers', dept: 'sewing', people: 3, minutesPerDay: 510, efficiency: 75, garmentEff: { shirt: 80, trouser: 75, jacket: 60 } },
  { id: 'sewing-b', name: 'Line B · tailoring', dept: 'sewing', people: 3, minutesPerDay: 510, efficiency: 70, garmentEff: { jacket: 72, shirt: 68, trouser: 70 } },
  { id: 'finishing-1', name: 'Finishing and press', dept: 'finishing', people: 2, minutesPerDay: 510, efficiency: 85 },
  { id: 'qc-1', name: 'Quality check', dept: 'qc', people: 1, minutesPerDay: 510, efficiency: 95 },
];

/** Standard minutes per garment, per department (a starting point to adjust). */
export const DEFAULT_SAM: SamTable = {
  shirt: { pattern: 30, cutting: 25, sewing: 180, finishing: 30, qc: 15 },
  trouser: { pattern: 40, cutting: 30, sewing: 240, finishing: 40, qc: 15 },
  jacket: { pattern: 90, cutting: 60, sewing: 1200, finishing: 120, qc: 30 },
};

/** Demo only: how each worker's pace compares with standard time. */
const PACE: Record<string, number> = { 'W-001': 0.95, 'W-002': 1.0, 'W-003': 1.12, 'W-004': 0.85, 'W-005': 1.0, 'W-006': 0.95, 'W-007': 1.2, 'W-008': 0.9, 'W-009': 0.9, 'W-010': 1.1, 'W-011': 1.0 };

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
  { id: 'W-013', name: 'Suresh', dept: 'maintenance', active: true },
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

export const DEFAULT_SUPPLIERS: Supplier[] = [
  { id: 'S-001', name: 'Arvind Mills', phone: '7926820000', email: 'orders@arvind.example', leadDays: 10, supplies: 'Shirting, twill, denim', active: true },
  { id: 'S-002', name: 'Raymond Fabrics', phone: '2240349999', email: 'trade@raymond.example', leadDays: 14, supplies: 'Wool suiting, flannel', active: true },
  { id: 'S-003', name: 'Linen House, Kolkata', phone: '3322100000', leadDays: 12, supplies: 'Pure linen', active: true },
  { id: 'S-004', name: 'Button & Trim Co., Mumbai', phone: '2266660000', leadDays: 5, supplies: 'Buttons, buckles', active: true },
  { id: 'S-005', name: 'Coats India', phone: '8040000000', leadDays: 4, supplies: 'Thread', active: true },
  { id: 'S-006', name: 'Trimco, Bengaluru', phone: '8022220000', leadDays: 6, supplies: 'Interlining, lining, zips, labels, packaging', active: true },
];

export const DEFAULT_MACHINES: Machine[] = [
  { id: 'M-001', name: 'Plotter and pattern table', dept: 'pattern', status: 'ok', location: 'Pattern room' },
  { id: 'M-002', name: 'Straight knife cutter', dept: 'cutting', status: 'ok', location: 'Cutting table' },
  { id: 'M-003', name: 'Lockstitch, Juki DDL-8700 (1)', dept: 'sewing', status: 'ok', location: 'Line A' },
  { id: 'M-004', name: 'Lockstitch, Juki DDL-8700 (2)', dept: 'sewing', status: 'ok', location: 'Line A' },
  { id: 'M-005', name: 'Overlock, 4 thread', dept: 'sewing', status: 'ok', location: 'Line A' },
  { id: 'M-006', name: 'Lockstitch, Juki DDL-8700 (3)', dept: 'sewing', status: 'ok', location: 'Line B' },
  { id: 'M-007', name: 'Blind stitch (hemming)', dept: 'sewing', status: 'ok', location: 'Line B' },
  { id: 'M-008', name: 'Pick stitch (edge)', dept: 'sewing', status: 'ok', location: 'Line B' },
  { id: 'M-009', name: 'Buttonhole machine', dept: 'finishing', status: 'ok', location: 'Finishing' },
  { id: 'M-010', name: 'Button sewing machine', dept: 'finishing', status: 'ok', location: 'Finishing' },
  { id: 'M-011', name: 'Steam press and vacuum table', dept: 'finishing', status: 'ok', location: 'Finishing' },
];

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
  // Every trim comes from a supplier too.
  items.forEach((i) => {
    if (i.supplier) return;
    i.supplier = i.category === 'Buttons' ? 'Button & Trim Co., Mumbai' : i.category === 'Thread' ? 'Coats India' : 'Trimco, Bengaluru';
  });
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
    'counters/machine': DEFAULT_MACHINES.length,
    'settings/routing': DEFAULT_ROUTING,
    'settings/costing': DEFAULT_RATES,
    'settings/pay': DEFAULT_PAY,
    'settings/lateCodes': DEFAULT_LATE_CODES,
    'settings/calendar': { ...DEFAULT_CALENDAR, holidays: { '2026-12-25': 'Christmas', '2027-01-01': 'New Year', '2027-01-26': 'Republic Day' } },
  };
  // Every place named on the starting stock becomes a store location with its own QR label.
  const locs = locationsFromItems(stock, {}, by, at);
  locs.locations.forEach((l) => { patch[`stock/locations/${l.code}`] = l; });
  stock.forEach((s) => { if (locs.itemCodes[s.code]) s.location = locs.itemCodes[s.code]; });
  stock.forEach((s) => { patch[`stock/items/${s.code}`] = s; });
  DEFAULT_SUPPLIERS.forEach((sup) => { patch[`stock/suppliers/${sup.id}`] = sup; });
  patch['counters/supplier'] = DEFAULT_SUPPLIERS.length;
  // Fabric in rolls of up to 25 m, with their shade (dye lot), as stores keep them.
  let roll = 0;
  stock.filter((s) => s.kind === 'fabric' && s.qty > 0).forEach((s, k) => {
    let left = s.qty;
    let n = 0;
    while (left > 0.05) {
      const len = Math.min(25, Math.round(left * 10) / 10);
      const id = `R-${String(++roll).padStart(4, '0')}`;
      patch[`stock/rolls/${s.code}/${id}`] = { id, code: s.code, rollNo: `${s.code.slice(4)}-${++n}`, length: len, remaining: len, shade: ['A', 'B', 'A', 'C'][(k + n) % 4], width: s.category === 'Shirting' ? 147 : 150, points: (k * 7 + n * 3) % 22, grnId: 'Opening', receivedAt: new Date().toISOString(), ...(s.location ? { location: s.location } : {}) } satisfies Roll;
      left = Math.round((left - len) * 100) / 100;
    }
  });
  patch['counters/roll'] = roll;
  // One key per machine: the rules allow the admin to create each machine, not to replace the list.
  DEFAULT_MACHINES.forEach((m, i) => {
    patch[`machines/${m.id}`] = { ...m, serviceDays: m.dept === 'sewing' ? 30 : 60, lastService: new Date(Date.now() - (5 + i * 5) * 86400000).toISOString() };
  });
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
  { username: 'maintenance', name: 'Maintenance', role: 'maintenance', hash: '4dfa51b74a94b5c9a9dd7c7ff83ab945138c2ae78d265be96e60d0ad84d14c38' },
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
      // Each demo worker has a lasting pace (as real people do), so the step-time model has something to learn.
      const mins = Math.round(std * (0.8 + rand() * 0.4) * (PACE[w.id] ?? 1) * (p.garment === 'jacket' ? 1.1 : 1));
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
    // A few late steps already explained, so the "why late" report has history.
    const why: Record<number, [string, string, string, number, string?]> = {
      0: ['cutting', 'Cut', 'FAB', 3, 'Raymond delivery came 3 days late'], 1: ['sewing', 'Sewn', 'MCH', 1], 3: ['finishing', 'Finished', 'FIT', 2, 'Customer asked for a slimmer sleeve'],
      5: ['pattern', 'Pattern made', 'APR', 2, 'Waiting for lapel choice'], 7: ['qc', 'Passed QC', 'RWK', 1, 'Collar points uneven'], 9: ['cutting', 'Cut', 'FAB', 2],
    };
    if (why[idx]) {
      const [step, label, code, daysLate, note] = why[idx];
      put({ [`lateReasons/${jobId}/${step}`]: { code, daysLate, step: label, by: 'Planning', at: clock.toISOString(), garment: p.garment, customer: name, ...(note ? { note } : {}) } });
    }
    if (stage === 'delivered' || stage === 'ready') {
      put({ [`orders/${id}/updates/u1`]: { text: `Hi ${name.split(' ')[0]}, your Eudaemon ${p.garment} is ready. You can collect it from the studio.`, channel: 'whatsapp', by: 'Merchandising', at: clock.toISOString() } });
    }
    // Plan most open jobs onto a sewing line; leave a few for the planner.
    if (stage !== 'ready' && stage !== 'delivered' && (DEPTS.indexOf(stage as Dept) >= 2 || idx % 3 !== 0)) {
      const line = p.garment === 'jacket' ? 'sewing-b' : 'sewing-a';
      assign[jobId] = { line, seq: ++seqs[line] };
    }
  });

  // Demo only: scans from earlier, closed orders (as a running factory would
  // have), so the step-time model has history to learn from. A real Eos keeps
  // every delivered order's scans, so this fills up by itself.
  const history: Record<string, unknown> = {};
  let h = 0;
  for (let o = 0; o < 48; o++) {
    const garment = (['shirt', 'shirt', 'trouser', 'jacket'] as const)[o % 4];
    let day = new Date(now.getTime() - (30 + o * 2) * 86400000);
    DEPTS.forEach((dept) => {
      const ws = workersBy(dept);
      const w = ws[Math.floor(rand() * ws.length)];
      const std = (tree.planning as { sam: SamTable }).sam[garment][dept];
      const minutes = Math.round(std * (0.8 + rand() * 0.4) * (PACE[w.id] ?? 1) * (garment === 'jacket' ? 1.1 : 1));
      day = new Date(day.getTime() + 86400000);
      if (day.getDay() === 0) day = new Date(day.getTime() + 86400000);
      const at = new Date(day); at.setHours(10 + Math.floor(rand() * 7), Math.floor(rand() * 60));
      history[`h${String(h++).padStart(3, '0')}`] = { jobId: `HIST-${String(o + 1).padStart(3, '0')}`, dept, garment, workerId: w.id, minutes, sam: std, rework: false, alteration: false, afternoon: at.getHours() >= 13, at: at.toISOString() };
    });
  }
  put({ 'ml/history/steps': history });
  // A few messages, tasks and floor requests, so the inbox is not empty.
  const ago = (h: number) => new Date(now.getTime() - h * 3600000).toISOString();
  const who = (role: StaffUser['role']) => { const i = DEMO_ACCOUNTS.findIndex((a) => a.role === role); return { uid: `u-demo-${i + 1}`, name: DEMO_ACCOUNTS[i].name, role }; };
  const threads: [Thread, ThreadMsg[]][] = [
    [{ id: 't1', kind: 'message', subject: 'Kabir needs his trousers two days early', from: who('merch'), to: { role: 'founder', name: 'Founder' }, urgent: true, status: 'open', orderId: `EUD-${String(now.getFullYear()).slice(2)}${String(now.getMonth() + 1).padStart(2, '0')}-0006`, createdAt: ago(3), lastAt: ago(3), lastText: '' },
      [{ by: who('merch').uid, name: 'Merchandising', text: 'He is travelling on Friday. Can we move his trousers ahead of the queue? Planning says Line A is full until Thursday.', at: ago(3) }]],
    [{ id: 't2', kind: 'task', subject: 'Put the jacket orders first on Line B this week', from: who('founder'), to: { role: 'planning', name: 'Planning' }, urgent: false, due: new Date(now.getTime() + 2 * 86400000).toISOString().slice(0, 10), status: 'open', createdAt: ago(26), lastAt: ago(20), lastText: '' },
      [{ by: who('founder').uid, name: 'Manik', text: 'The wedding season jackets come first. Shirts can wait a day.', at: ago(26) }, { by: who('planning').uid, name: 'Planning', text: 'Noted. I will move them after today’s run.', at: ago(20) }]],
    [{ id: 't3', kind: 'message', subject: 'Navy corozo buttons are out', from: who('stores'), to: { role: 'merch', name: 'Merchandising' }, urgent: false, status: 'open', createdAt: ago(30), lastAt: ago(30), lastText: '' },
      [{ by: who('stores').uid, name: 'Inventory', text: 'Supplier delivers Monday. Please tell customers who chose navy corozo.', at: ago(30) }]],
  ];
  threads.forEach(([t, msgs]) => {
    t.lastText = msgs[msgs.length - 1].text;
    put({ [`threads/${t.id}`]: t });
    msgs.forEach((m, i) => put({ [`threadMsgs/${t.id}/m${i}`]: m }));
  });
  const reqs: FloorRequest[] = [
    { id: 'r1', type: 'machine', text: 'Thread keeps breaking, tension knob loose', fromName: 'Lakshmi', fromWorkerId: 'W-006', dept: 'sewing', machineId: 'M-006', to: 'maintenance', urgent: true, status: 'open', createdAt: ago(1.5) },
    { id: 'r2', type: 'needle', text: 'Size 90/14 needles, 5 pieces', fromName: 'Anil', fromWorkerId: 'W-003', dept: 'sewing', machineId: 'M-003', to: 'stores', urgent: false, status: 'open', createdAt: ago(0.7) },
    { id: 'r3', type: 'leave', text: 'Sister’s wedding', fromName: 'Farida', fromWorkerId: 'W-004', dept: 'sewing', leave: { from: new Date(now.getTime() + 6 * 86400000).toISOString().slice(0, 10), to: new Date(now.getTime() + 8 * 86400000).toISOString().slice(0, 10), days: 3 }, to: 'admin', urgent: false, status: 'open', createdAt: ago(5) },
    { id: 'r5', type: 'machine', text: 'Belt slipping', fromName: 'Meena', fromWorkerId: 'W-009', dept: 'finishing', machineId: 'M-009', to: 'maintenance', urgent: false, status: 'done', createdAt: ago(50), handledBy: 'Maintenance', handledAt: ago(47.5), reply: 'Belt replaced.' },
    { id: 'r4', type: 'supplies', text: 'Bobbins for Line B', fromName: 'Joseph', fromWorkerId: 'W-005', dept: 'sewing', to: 'stores', urgent: false, status: 'done', createdAt: ago(28), handledBy: 'Inventory', handledAt: ago(27), reply: 'Ten bobbins sent.' },
  ];
  reqs.forEach((r) => put({ [`requests/${r.id}`]: r }));
  put({ 'machines/M-006/status': 'down', 'machines/M-006/downSince': ago(1.5) });

  // Fittings: a trial today and a final tomorrow for garments that are ready, and a past one approved.
  const jobIds = Object.keys(tree.jobs as Record<string, Job>).sort();
  const when = (days: number, h: number, m = 0) => { const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, h, m); if (d.getDay() === 0) d.setDate(d.getDate() + 1); return d.toISOString(); };
  const fit = (jobId: string, id: string, f: Partial<Fitting>) => {
    const j = (tree.jobs as Record<string, Job>)[jobId];
    if (j) put({ [`fittings/${jobId}/${id}`]: { id, jobId, orderId: j.orderId, type: 'trial', status: 'booked', bookedBy: 'Sales studio', ...f } as Fitting });
  };
  fit(jobIds[3], 'fit1', { type: 'trial', at: when(0, 16, 30), note: 'Bring the shoes he will wear' });
  fit(jobIds[2], 'fit2', { type: 'final', at: when(1, 12) });
  fit(jobIds[0], 'fit3', { type: 'final', at: when(-12, 11), status: 'done', result: 'approved', doneBy: 'Manik', doneAt: when(-12, 11, 40) });

  // Stores: an order sent to Raymond for the wool that ran out, a draft for buttons, and a receipt from Arvind.
  const items0 = (tree.stock as { items: Record<string, StockItem> }).items;
  const byName = (re: RegExp) => Object.values(items0).find((i) => re.test(i.name))!;
  const flannel = byName(/Wool Flannel, Charcoal Grey/), tropical = byName(/Tropical Wool, Frost Grey/), corozo = byName(/navy corozo/i), poplin = byName(/Cotton Poplin, Strong White/), zip = byName(/fly zip/i);
  const po1: PurchaseOrder = { id: 'PO-0001', supplierId: 'S-002', supplierName: 'Raymond Fabrics', status: 'sent', by: 'Inventory', at: when(-3, 11), sentAt: when(-3, 11, 30), expected: when(4, 10).slice(0, 10),
    lines: [{ code: flannel.code, name: flannel.name, unit: 'm', qty: 30, unitCost: 1880, received: 0 }, { code: tropical.code, name: tropical.name, unit: 'm', qty: 25, unitCost: 1640, received: 0 }] };
  const po2: PurchaseOrder = { id: 'PO-0002', supplierId: 'S-004', supplierName: 'Button & Trim Co., Mumbai', status: 'draft', by: 'Inventory', at: when(0, 10),
    lines: [{ code: corozo.code, name: corozo.name, unit: 'pcs', qty: 200, unitCost: 40, received: 0 }, { code: zip.code, name: zip.name, unit: 'pcs', qty: 30, unitCost: 45, received: 0 }] };
  const po3: PurchaseOrder = { id: 'PO-0003', supplierId: 'S-001', supplierName: 'Arvind Mills', status: 'received', by: 'Inventory', at: when(-14, 10), sentAt: when(-14, 11), expected: when(-6, 10).slice(0, 10),
    lines: [{ code: poplin.code, name: poplin.name, unit: 'm', qty: 22, unitCost: 420, received: 22 }] };
  const grn1: Grn = { id: 'GRN-0001', poId: 'PO-0003', supplierId: 'S-001', supplierName: 'Arvind Mills', invoice: 'AM/24-25/8812', by: 'Inventory', at: when(-6, 15), total: 22 * 420,
    lines: [{ code: poplin.code, name: poplin.name, unit: 'm', qty: 22, rejected: 0, unitCost: 420, inspection: 'passed', rolls: [{ rollNo: 'AM-881', length: 22, shade: 'A', width: 147, points: 12, pass: true }] }] };
  put({ 'stock/pos/PO-0001': po1, 'stock/pos/PO-0002': po2, 'stock/pos/PO-0003': po3, 'stock/grns/GRN-0001': grn1, 'counters/po': 3, 'counters/grn': 1 });
  put({ [`stock/moves/m2-grn1`]: { code: poplin.code, type: 'receive', qty: 22, ref: 'GRN-0001', by: 'Inventory', at: grn1.at, note: 'Arvind Mills · invoice AM/24-25/8812' } satisfies StockMove });

  put({ 'planning/assign': assign, 'counters/orders': { [`${String(now.getFullYear()).slice(2)}${String(now.getMonth() + 1).padStart(2, '0')}`]: n } });
  return tree;
}
