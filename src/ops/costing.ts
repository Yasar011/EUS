// Costing per order, as apparel ERPs do it: a standard cost (the budget) set
// when the order is taken, and the actual cost from what really happened.
// - Material: standard = the pick list (BOM) x cost; actual = what stores issued
//   for the order, less returns, at the cost of the day it moved.
// - Labour: standard = standard minutes x rate per department; actual = minutes
//   scanned on the floor x the same rates, so rework and alterations show up.
// - Overhead: a % of labour. Margin = price - cost.
import { DEPTS, type CostRates, type Dept, type Job, type PickLine, type SamTable, type StockItem, type StockMove } from './model';

const r0 = (n: number) => Math.round(n);

export interface CostLine { label: string; group: 'material' | 'labour' | 'overhead'; std: number; act: number; detail?: string }
export interface CostSheet {
  orderId: string;
  price: number;
  lines: CostLine[];
  std: { material: number; labour: number; overhead: number; total: number };
  act: { material: number; labour: number; overhead: number; total: number };
  /** How far the work has gone, so the actual can be read fairly. */
  complete: boolean;
  marginStd: number; marginStdPct: number;
  marginAct: number; marginActPct: number;
  variance: number; // actual - standard (positive = over budget)
  over: boolean;
}

export function costSheet(
  job: Job, price: number, picks: PickLine[], items: Record<string, StockItem>, moves: StockMove[], sam: SamTable, rates: CostRates,
  /** Minutes worked per department, including rework and any running work. */
  minutes: Partial<Record<Dept, number>> = job.minutes ?? {},
): CostSheet {
  const lines: CostLine[] = [];
  // Material
  const mine = moves.filter((m) => m.jobId === job.id || (!m.jobId && m.orderId === job.orderId));
  const codes = new Set([...picks.map((p) => p.code), ...mine.map((m) => m.code)]);
  codes.forEach((code) => {
    const p = picks.find((x) => x.code === code);
    const it = items[code];
    const cost = it?.costPrice ?? 0;
    const std = p && !p.missing ? p.qty * cost : 0;
    const issued = mine.filter((m) => m.code === code && (m.type === 'issue' || m.type === 'return'))
      .reduce((s, m) => s + -m.qty * (m.unitCost ?? cost), 0);
    if (!std && !issued) return;
    lines.push({ label: it?.name ?? p?.name ?? code, group: 'material', std: r0(std), act: r0(issued), detail: `${code}${p ? ` · plan ${p.qty} ${p.unit}` : ' · not planned'}` });
  });
  // Labour, by department
  DEPTS.forEach((d) => {
    const stdMin = sam[job.garment]?.[d] ?? 0;
    const actMin = minutes[d] ?? 0;
    lines.push({ label: `Labour: ${d}`, group: 'labour', std: r0(stdMin * rates.labour[d]), act: r0(actMin * rates.labour[d]), detail: `${stdMin} standard min · ${actMin} worked` });
  });
  const sum = (g: CostLine['group'], k: 'std' | 'act') => lines.filter((l) => l.group === g).reduce((s, l) => s + l[k], 0);
  const std = { material: sum('material', 'std'), labour: sum('labour', 'std'), overhead: 0, total: 0 };
  const act = { material: sum('material', 'act'), labour: sum('labour', 'act'), overhead: 0, total: 0 };
  std.overhead = r0(std.labour * rates.overheadPct / 100);
  act.overhead = r0(act.labour * rates.overheadPct / 100);
  lines.push({ label: `Overhead (${rates.overheadPct}% of labour)`, group: 'overhead', std: std.overhead, act: act.overhead });
  std.total = std.material + std.labour + std.overhead;
  act.total = act.material + act.labour + act.overhead;
  const complete = job.stage === 'ready' || job.stage === 'delivered';
  const pct = (m: number) => (price > 0 ? Math.round((m / price) * 1000) / 10 : 0);
  const variance = act.total - std.total;
  return {
    orderId: job.orderId, price, lines, std, act, complete,
    marginStd: price - std.total, marginStdPct: pct(price - std.total),
    marginAct: price - act.total, marginActPct: pct(price - act.total),
    variance,
    // Only judge an overrun once the garment is finished, or when it is already over.
    over: std.total > 0 && act.total > std.total * (1 + rates.overrunPct / 100),
  };
}

/** Minutes worked per department for a job, adding any work still running now. */
export function minutesWorked(job: Job, now = Date.now()): Partial<Record<Dept, number>> {
  const out = { ...(job.minutes ?? {}) };
  if (job.running) out[job.running.dept] = (out[job.running.dept] ?? 0) + Math.max(0, Math.round((now - new Date(job.running.startedAt).getTime()) / 60000));
  return out;
}
