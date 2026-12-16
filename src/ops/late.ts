// Late reason codes: why a pre-production or production step missed its
// target, and a summary for continuous improvement (FastReact's "failure
// reason codes"). Pure: give it the data.
import type { Fitting, FloorRequest, Job, JobEvent, LateCode, LateReason, PickLine } from './model';
import type { Milestone } from './schedule';

/** Late steps need a reason: overdue now, or done after the target. */
export const needsReason = (m: Milestone) => m.state === 'overdue' || m.state === 'doneLate';

/**
 * The likeliest code from what the system already knows, for the planner to
 * confirm: missing material, a QC fail, a fitting with changes, a machine
 * stopped in that department.
 */
export function suggestReason(job: Job, step: Milestone['key'], events: JobEvent[], picks: PickLine[], fittings: Fitting[], requests: FloorRequest[]): string | null {
  const missing = picks.filter((p) => p.missing || p.taken < p.qty - 1e-9);
  if (step === 'fabric' || step === 'pattern' || step === 'cutting') {
    if (missing.some((p) => p.code.startsWith('FAB-'))) return 'FAB';
    if (missing.some((p) => p.code.startsWith('TRM-'))) return 'TRM';
  }
  if (events.some((e) => e.action === 'fail' && (step === 'qc' || step === 'delivery' || e.to === step))) return 'RWK';
  if (fittings.some((f) => f.result === 'alter' || f.status === 'no-show')) return 'FIT';
  const dept = step === 'fabric' || step === 'delivery' ? null : step;
  if (dept && requests.some((r) => r.type === 'machine' && r.dept === dept && r.createdAt >= job.createdAt)) return 'MCH';
  if (missing.length && step !== 'delivery') return missing.some((p) => p.code.startsWith('FAB-')) ? 'FAB' : 'TRM';
  return null;
}

export interface ReasonStat { code: string; label: string; group: LateCode['group']; count: number; days: number }

/** Late reasons added up, most days lost first (a Pareto list). */
export function lateSummary(reasons: Record<string, Record<string, LateReason>>, codes: LateCode[], since?: string): { stats: ReasonStat[]; total: number; days: number; byStep: Record<string, number> } {
  const by: Record<string, ReasonStat> = {};
  const byStep: Record<string, number> = {};
  let total = 0, days = 0;
  Object.values(reasons).forEach((steps) => Object.values(steps).forEach((r) => {
    if (since && r.at < since) return;
    const c = codes.find((x) => x.code === r.code) ?? { code: r.code, label: r.code, group: 'other' as const };
    const s = (by[c.code] ??= { code: c.code, label: c.label, group: c.group, count: 0, days: 0 });
    s.count++; s.days += Math.max(0, r.daysLate); total++; days += Math.max(0, r.daysLate);
    byStep[r.step] = (byStep[r.step] ?? 0) + 1;
  }));
  return { stats: Object.values(by).sort((a, b) => b.days - a.days || b.count - a.count), total, days, byStep };
}
