// Data model for the factory side of Eos. Everything here is stored in the
// Realtime Database (or the local demo store) at the paths noted on each type.
import type { GarmentTypeId } from '../types';

export type Role =
  | 'admin' | 'founder' | 'sales' | 'merch' | 'planning' | 'stores' | 'maintenance'
  | 'pattern' | 'cutting' | 'sewing' | 'finishing' | 'qc';

/** Production departments, in the order a garment passes through them. */
export type Dept = 'pattern' | 'cutting' | 'sewing' | 'finishing' | 'qc';
export const DEPTS: Dept[] = ['pattern', 'cutting', 'sewing', 'finishing', 'qc'];

/** Where a job is: in a department, then ready, then with the customer. */
export type Stage = Dept | 'ready' | 'delivered';

export const DEPT_NAME: Record<Dept, string> = {
  pattern: 'Pattern', cutting: 'Cutting', sewing: 'Sewing', finishing: 'Finishing', qc: 'Quality check',
};
export const STAGE_NAME: Record<Stage, string> = { ...DEPT_NAME, ready: 'Ready', delivered: 'Delivered' };

export const ROLE_NAME: Record<Role, string> = {
  admin: 'Admin', founder: 'Founder', sales: 'Sales studio', merch: 'Merchandising', planning: 'Planning',
  stores: 'Inventory', maintenance: 'Maintenance', pattern: 'Pattern', cutting: 'Cutting', sewing: 'Sewing', finishing: 'Finishing', qc: 'Quality check',
};

/** /users/{uid}: a login account. */
export interface StaffUser {
  uid: string;
  username: string;
  name: string;
  role: Role;
  active: boolean;
  createdAt: string;
}

/** /workers/{id}: a person on the floor. They carry a badge QR, not a login. */
export interface Worker {
  id: string;
  name: string;
  dept: Dept | 'stores' | 'maintenance';
  active: boolean;
}

/** /jobs/{id}: one garment going through the workshop. Its card QR travels with it. */
export interface Job {
  id: string;
  orderId: string;
  garment: GarmentTypeId;
  styleCode: string;
  styleName: string;
  fabricCode?: string;
  colourName: string;
  customerName: string;
  dueDate: string; // yyyy-mm-dd
  createdAt: string;
  stage: Stage;
  /** Set while someone is working on it in the current department. */
  running?: { dept: Dept; workerId: string; workerName: string; startedAt: string } | null;
  /** Minutes worked so far, per department. */
  minutes?: Partial<Record<Dept, number>>;
  /** True after QC failed it back; cleared when it passes. */
  rework?: boolean;
  /** Changes asked for at a fitting, shown to the tailor until QC passes it again. */
  alteration?: { fittingId: string; lines: AlterationLine[]; note?: string; at: string } | null;
}

export type JobAction = 'start' | 'end' | 'pass' | 'fail' | 'deliver' | 'fitting';

/** /jobEvents/{jobId}/{pushId}: what happened, never edited. */
export interface JobEvent {
  dept: Dept | 'ready';
  action: JobAction;
  workerId?: string;
  workerName?: string;
  by: string;
  at: string;
  minutes?: number;
  note?: string;
  /** For a QC fail: where it was sent back to. */
  to?: Dept;
}

export type Unit = 'm' | 'pcs' | 'pair' | 'cone' | 'set';

/** /stock/items/{code}: one stock item (a fabric roll or a box of trims). */
export interface StockItem {
  code: string; // FAB-0001, TRM-0001
  kind: 'fabric' | 'trim';
  name: string;
  category: string; // e.g. Shirting, Buttons, Thread
  unit: Unit;
  qty: number;
  /** Set aside for orders and not yet taken. */
  reserved: number;
  reorderAt: number;
  /** Order up to this level when reordering. */
  maxLevel?: number;
  costPrice: number; // per unit, ₹ (weighted average of what was received)
  sellPrice: number; // per unit, ₹
  supplier?: string;
  /** Where it is kept: a location code (L-F1) from /stock/locations, or older free text. */
  location?: string;
  /** Shelf or position inside the location, if useful ("top shelf", "bin 3"). */
  spot?: string;
  colourId?: string; // links a fabric to the studio catalogue colour
  trimId?: string; // links a trim to studio buttons
  /** Bill-of-materials line this item fills (e.g. 'Interlining', 'Thread'). */
  bomItem?: string;
  createdAt: string;
  createdBy: string;
}

export type MoveType = 'receive' | 'issue' | 'adjust' | 'reserve' | 'unreserve' | 'return' | 'reject' | 'move';

/** /stock/moves/{pushId}: every change in stock, with who did it. */
export interface StockMove {
  code: string;
  type: MoveType;
  qty: number; // positive in, negative out
  orderId?: string;
  jobId?: string;
  takenBy?: string; // worker who took it from stores
  /** Cost per unit at the time of the movement (for order costing). */
  unitCost?: number;
  /** GRN, PO or count this movement belongs to. */
  ref?: string;
  reason?: string;
  by: string; // signed-in account
  at: string;
  note?: string;
}

/** /picks/{jobId}/{code}: what an order needs from stores. Blinks until taken. */
export interface PickLine {
  code: string;
  name: string;
  qty: number;
  unit: Unit;
  taken: number;
  /** Not in stock under any code: stores must buy it. */
  missing?: boolean;
  takenBy?: string;
  takenAt?: string;
}

/** /planning/lines/{id}: a production line or table. */
export interface Line {
  id: string;
  name: string;
  dept: Dept;
  people: number;
  /** Per person; the calendar's shift replaces this when it is set. */
  minutesPerDay: number;
  efficiency: number; // 0-100
  /** Efficiency for each garment type on this line (product-type profile), %. */
  garmentEff?: Partial<Record<GarmentTypeId, number>>;
  /** Overtime each working day, minutes per person (0 = none). */
  overtime?: number;
}

/** /planning/sam/{garment}/{dept}: standard minutes per garment. */
export type SamTable = Record<GarmentTypeId, Record<Dept, number>>;

/** /planning/assign/{jobId}: sewing line and running order chosen by the planner. */
/** `startup`: the planner switched the learning curve on or off for this order (FastReact's "Change start up"). */
export interface Assignment { line: string; seq: number; startup?: boolean }

/** /orders/{id}/updates/{pushId}: what the merchandiser told the customer. */
export interface CustomerUpdate {
  text: string;
  channel: 'whatsapp' | 'sms' | 'call' | 'note';
  by: string;
  at: string;
}

export const NEXT: Record<Dept, Stage> = { pattern: 'cutting', cutting: 'sewing', sewing: 'finishing', finishing: 'qc', qc: 'ready' };

/** "Worko Trouser", not "Worko Trouser trouser". */
export const garmentLabel = (j: { styleName: string; garment: string }) =>
  j.styleName.toLowerCase().includes(j.garment) ? j.styleName : `${j.styleName} ${j.garment}`.trim();

export const jobIdFor = (orderId: string, n: number) => `${orderId}-${n}`;

/** What a QR holds. Plain text so any scanner app can read it too. */
export const qrText = {
  job: (id: string) => `EOS:JOB:${id}`,
  stock: (code: string) => `EOS:STK:${code}`,
  worker: (id: string) => `EOS:WKR:${id}`,
  machine: (id: string) => `EOS:MCH:${id}`,
  location: (code: string) => `EOS:LOC:${code}`,
};

export function parseQr(raw: string): { kind: 'job' | 'stock' | 'worker' | 'machine' | 'location'; id: string } | null {
  const t = raw.trim();
  const m = /^EOS:(JOB|STK|WKR|MCH|LOC):(.+)$/i.exec(t);
  if (m) return { kind: ({ JOB: 'job', STK: 'stock', WKR: 'worker', MCH: 'machine', LOC: 'location' } as const)[m[1].toUpperCase() as 'JOB'], id: m[2].trim().toUpperCase() };
  // Typed by hand: recognise the code shapes.
  const u = t.toUpperCase();
  if (/^EUD-\d{4}-\d{4}-\d+$/.test(u)) return { kind: 'job', id: u };
  if (/^(FAB|TRM)-\d+$/.test(u)) return { kind: 'stock', id: u };
  if (/^W-\d+$/.test(u)) return { kind: 'worker', id: u };
  if (/^M-\d+$/.test(u)) return { kind: 'machine', id: u };
  if (/^L-[A-Z0-9-]+$/.test(u)) return { kind: 'location', id: u };
  return null;
}

// ── Machines, floor requests, messages and tasks ─────────────────

/** /machines/{id}: a machine on the floor; its QR is stuck on it. */
export interface Machine {
  id: string; // M-001
  name: string;
  dept: Dept;
  status: 'ok' | 'down';
  location?: string;
  downSince?: string | null;
  /** Last service and how often it is due (days). */
  lastService?: string;
  serviceDays?: number;
  /** Make and serial number, for spares and warranty. */
  make?: string;
  serial?: string;
  addedBy?: string;
  /** Taken off the floor: hidden from operators, kept for history. */
  retired?: boolean;
}

export type RequestType = 'machine' | 'needle' | 'supplies' | 'leave' | 'complaint' | 'other';

export const REQUEST_NAME: Record<RequestType, string> = {
  machine: 'Machine problem', needle: 'Needle', supplies: 'Thread, bobbin or supplies', leave: 'Leave', complaint: 'Complaint', other: 'Other',
};

/** /requests/{id}: raised on the floor (by a worker at a station) or by any account. */
export interface FloorRequest {
  id: string;
  type: RequestType;
  text: string;
  fromName: string;
  fromWorkerId?: string;
  fromUid?: string;
  dept: Dept | 'stores' | 'office';
  machineId?: string;
  leave?: { from: string; to: string; days: number };
  /** Role that handles it, from the routing rules. */
  to: Role;
  urgent: boolean;
  status: 'open' | 'accepted' | 'done' | 'rejected';
  createdAt: string;
  handledBy?: string;
  handledAt?: string;
  reply?: string;
}

/** /threads/{id}: a message or a task to a person or to a whole role. */
export interface Thread {
  id: string;
  kind: 'message' | 'task';
  subject: string;
  from: { uid: string; name: string; role: Role };
  to: { role?: Role; uid?: string; name: string };
  urgent: boolean;
  due?: string;
  status: 'open' | 'done';
  orderId?: string;
  createdAt: string;
  lastAt: string;
  lastText: string;
  doneBy?: string;
}

/** /threadMsgs/{threadId}/{pushId} */
export interface ThreadMsg { by: string; name: string; text: string; at: string }

/** /settings/routing: who handles each floor request. */
export type Routing = Record<RequestType, Role>;
export const DEFAULT_ROUTING: Routing = { machine: 'maintenance', needle: 'stores', supplies: 'stores', leave: 'admin', complaint: 'admin', other: 'admin' };

/**
 * Who may message whom. Everyone may write to the admin and the founder;
 * the founder and admin may write to anyone.
 */
export const MESSAGE_RULES: Record<Role, Role[]> = {
  admin: ['founder', 'sales', 'merch', 'planning', 'stores', 'maintenance', ...DEPTS],
  founder: ['admin', 'sales', 'merch', 'planning', 'stores', 'maintenance', ...DEPTS],
  maintenance: ['admin', 'founder', 'planning', 'stores', ...DEPTS],
  merch: ['founder', 'admin', 'sales', 'planning', 'stores', ...DEPTS],
  planning: ['founder', 'admin', 'merch', 'stores', 'maintenance', ...DEPTS],
  sales: ['founder', 'admin', 'merch', 'stores'],
  stores: ['founder', 'admin', 'merch', 'planning', 'maintenance', ...DEPTS],
  pattern: ['admin', 'founder', 'planning', 'stores', 'maintenance', 'cutting', 'qc'],
  cutting: ['admin', 'founder', 'planning', 'stores', 'maintenance', 'pattern', 'sewing'],
  sewing: ['admin', 'founder', 'planning', 'stores', 'maintenance', 'cutting', 'finishing', 'qc'],
  finishing: ['admin', 'founder', 'planning', 'stores', 'maintenance', 'sewing', 'qc'],
  qc: ['admin', 'founder', 'planning', 'merch', ...DEPTS],
};
/** Roles that can give tasks (not just messages). */
export const CAN_ASSIGN: Role[] = ['admin', 'founder', 'merch', 'planning'];

/** One colour per department, used everywhere (validated categorical set). */
export const DEPT_COLOUR: Record<Dept | 'ready' | 'delivered', string> = {
  pattern: '#257de0', cutting: '#f47230', sewing: '#00b894', finishing: '#f2a600', qc: '#ee7fac', ready: '#008a17', delivered: '#8a8a8a',
};

/** /settings/calendar: the factory's working time. Planning skips off days and holidays. */
export interface WorkCalendar {
  start: string; // '09:30'
  end: string; // '18:30'
  lunchMin: number; // 30
  /** Days of the week off: 0 = Sunday. */
  weeklyOff: number[];
  holidays: Record<string, string>; // 'yyyy-mm-dd' -> name
  /** Efficiency on the first garment after a line changes garment type (learning curve), %. */
  changeoverEff: number;
}
export const DEFAULT_CALENDAR: WorkCalendar = { start: '09:30', end: '18:30', lunchMin: 30, weeklyOff: [0], holidays: {}, changeoverEff: 85 };

const mins = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + (m || 0); };
/** Paid working minutes in a day for one person. 09:30-18:30 less 30 min lunch = 510. */
export const shiftMinutes = (c: WorkCalendar) => Math.max(0, mins(c.end) - mins(c.start) - c.lunchMin);
export const shiftStartMin = (c: WorkCalendar) => mins(c.start);

// ── Fittings and alterations (made-to-measure) ───────────────────

export type FittingType = 'trial' | 'final' | 'after-sale';
export const FITTING_NAME: Record<FittingType, string> = { trial: 'Trial fitting', final: 'Final fitting', 'after-sale': 'Alteration after delivery' };

export type AlterAction = 'take-in' | 'let-out' | 'shorten' | 'lengthen' | 'reshape' | 'other';
export const ALTER_NAME: Record<AlterAction, string> = { 'take-in': 'Take in', 'let-out': 'Let out', shorten: 'Shorten', lengthen: 'Lengthen', reshape: 'Reshape', other: 'Other' };

/** One change: e.g. Waist, take in, 2 cm. */
export interface AlterationLine { area: string; action: AlterAction; cm?: number; note?: string }

/** /fittings/{jobId}/{id}: an appointment with the customer, and what came of it. */
export interface Fitting {
  id: string;
  jobId: string;
  orderId: string;
  type: FittingType;
  at: string; // ISO date and time of the appointment
  status: 'booked' | 'done' | 'no-show' | 'cancelled';
  bookedBy: string;
  note?: string;
  result?: 'approved' | 'alter';
  alterations?: AlterationLine[];
  sendTo?: Dept;
  doneBy?: string;
  doneAt?: string;
  /** Small JPEG data URLs taken at the fitting. */
  photos?: string[];
}

/** Where a garment is usually altered. */
export const ALTER_AREAS: Record<GarmentTypeId, string[]> = {
  shirt: ['Collar', 'Chest', 'Waist', 'Seat', 'Shoulder', 'Sleeve length', 'Bicep', 'Cuff', 'Shirt length'],
  trouser: ['Waist', 'Seat', 'Rise', 'Thigh', 'Knee', 'Hem width', 'Length', 'Waistband'],
  jacket: ['Chest', 'Waist', 'Shoulder', 'Sleeve length', 'Jacket length', 'Collar / lapel', 'Back balance', 'Button stance'],
};

// ── Stores: suppliers, purchase orders, goods receipts, rolls, counts ──

/** /stock/suppliers/{id} */
export interface Supplier { id: string; name: string; phone?: string; email?: string; gst?: string; leadDays: number; supplies?: string; active: boolean }

export interface PoLine { code: string; name: string; unit: Unit; qty: number; unitCost: number; received: number }
/** /stock/pos/{id}: an order to a supplier. */
export interface PurchaseOrder {
  id: string; // PO-0001
  supplierId: string;
  supplierName: string;
  status: 'draft' | 'sent' | 'part' | 'received' | 'cancelled';
  lines: PoLine[];
  expected?: string; // yyyy-mm-dd
  note?: string;
  by: string;
  at: string;
  sentAt?: string;
}

/** One fabric roll as received: length, shade (dye lot) and 4-point inspection. */
export interface RollIn { rollNo: string; length: number; shade?: string; width?: number; points?: number; pass?: boolean }

export interface GrnLine {
  code: string; name: string; unit: Unit;
  qty: number; // received
  rejected: number; // failed inspection, sent back
  unitCost: number;
  inspection: 'passed' | 'failed' | 'not-checked';
  rolls?: RollIn[];
}
/** /stock/grns/{id}: goods received note. */
export interface Grn { id: string; poId?: string; supplierId?: string; supplierName: string; invoice?: string; lines: GrnLine[]; by: string; at: string; total: number }

/** /stock/rolls/{code}/{id}: a fabric roll in the store. */
export interface Roll { id: string; code: string; rollNo: string; length: number; remaining: number; shade?: string; width?: number; points?: number; grnId: string; receivedAt: string; location?: string }

/** /stock/counts/{id}: a stock count and its corrections. */
export interface StockCount { id: string; at: string; by: string; scope: string; lines: { code: string; name: string; system: number; counted: number; variance: number }[]; note?: string }

/** /settings/costing: rates used to cost each order. */
export interface CostRates {
  /** Labour cost per standard minute, by department (₹). */
  labour: Record<Dept, number>;
  /** Factory overhead (rent, power, supervision) as % of labour. */
  overheadPct: number;
  /** Margin the founder aims for, % of the selling price. */
  targetMarginPct: number;
  /** Warn when actual cost runs this % over the standard. */
  overrunPct: number;
}
export const DEFAULT_RATES: CostRates = { labour: { pattern: 6, cutting: 4, sewing: 3.5, finishing: 3, qc: 4 }, overheadPct: 35, targetMarginPct: 55, overrunPct: 10 };

/** /settings/pay: piece-rate pay for floor workers. */
export interface PayRules {
  /** ₹ paid per piece, by garment and department. A missing rate is standard minutes x the costing rate per minute. */
  rates: Partial<Record<GarmentTypeId, Partial<Record<Dept, number>>>>;
  /** Least a worker gets for each day they worked (minimum wage), ₹. */
  minDaily: number;
  /** Share of the piece rate paid for doing a step again after a fitting asks for changes, %. */
  alterationPct: number;
  /** Pay a repair after QC sends a piece back (normally not: the first piece was already paid). */
  payRepairs: boolean;
}
export const DEFAULT_PAY: PayRules = { rates: {}, minDaily: 650, alterationPct: 50, payRepairs: false };

/** /pay/weeks/{monday}: a week's pay, approved and locked. Never edited. */
export interface PayWeek {
  week: string; // yyyy-mm-dd, the Monday
  approvedBy: string;
  approvedAt: string;
  total: number;
  lines: Record<string, { name: string; dept: string; pieces: number; earned: number; days: number; topUp: number; pay: number }>;
}

/**
 * /planning/scenarios/{id}: a what-if copy of the plan (FastReact's "sandbox").
 * Changes here never touch the live plan until the planner releases it.
 */
export interface Scenario {
  id: string;
  name: string;
  by: string;
  at: string;
  /** The running order in this copy. */
  assign: Record<string, Assignment>;
  /** Line changes being tried: operators and overtime minutes a day. */
  lines?: Record<string, { people: number; overtime: number }>;
  /** Orders that do not exist yet (a new quote, a rush order), to see where they would fit. */
  tests?: Record<string, { garment: GarmentTypeId; dueDate: string; name: string }>;
  released?: { by: string; at: string };
}

/** A reason a step was late (FastReact's failure reason codes). /settings/lateCodes holds the list. */
export interface LateCode { code: string; label: string; group: 'material' | 'customer' | 'production' | 'planning' | 'other' }
export const LATE_GROUP: Record<LateCode['group'], string> = { material: 'Material', customer: 'Customer', production: 'Production', planning: 'Planning', other: 'Other' };
export const DEFAULT_LATE_CODES: LateCode[] = [
  { code: 'FAB', label: 'Fabric late from the supplier', group: 'material' },
  { code: 'TRM', label: 'Trims or buttons short', group: 'material' },
  { code: 'FIT', label: 'Fitting moved, or changes asked', group: 'customer' },
  { code: 'APR', label: 'Waiting for the customer to decide', group: 'customer' },
  { code: 'PAT', label: 'Pattern needed correcting', group: 'production' },
  { code: 'RWK', label: 'Rework after QC', group: 'production' },
  { code: 'MCH', label: 'Machine breakdown', group: 'production' },
  { code: 'ABS', label: 'Worker absent', group: 'production' },
  { code: 'CAP', label: 'Line overloaded, plan changed', group: 'planning' },
  { code: 'RSH', label: 'A rush order went first', group: 'planning' },
  { code: 'OTH', label: 'Other (write a note)', group: 'other' },
];

/** /lateReasons/{jobId}/{step}: why a step was late, as recorded. */
export interface LateReason {
  code: string;
  note?: string;
  by: string;
  at: string;
  /** Working days late when it was recorded. */
  daysLate: number;
  /** The step's name, kept for reports after the order closes. */
  step: string;
  garment: string;
  customer: string;
}

/** /chats/{token}: a customer's chat about one order. The token is the secret in their link. */
export interface ChatMsg { from: 'customer' | 'bot' | 'staff'; text: string; at: string; intent?: string; confidence?: number; needsPerson?: boolean; by?: string }
export interface ChatDoc { jobId: string; orderId: string; createdAt: string; createdBy: string; snap: import('./ml/chat').ChatSnap; msgs?: Record<string, ChatMsg>; handledAt?: string }

/** /stock/locations/{code}: a place in the store (rack, shelf, box...). Its QR label is EOS:LOC:{code}. */
export interface StoreLocation {
  code: string; // L-F1
  name: string; // Rack F1
  zone: string; // Fabric store
  kind: 'rack' | 'shelf' | 'box' | 'cabinet' | 'bin' | 'table';
  note?: string;
  active: boolean;
  createdAt: string;
  createdBy: string;
}
export const LOCATION_KIND: Record<StoreLocation['kind'], string> = { rack: 'Rack', shelf: 'Shelf', box: 'Box', cabinet: 'Cabinet', bin: 'Bin', table: 'Table' };
