// Forecasts for every open order from the trained step-time model and the
// plan, and the customer-chat snapshot built from them.
import { useMemo } from 'react';
import type { ChatSnap } from '../ml/chat';
import { lateRisk, validStepModel } from '../ml/steps';
import { useFactory } from '../live';
import { DEFAULT_CALENDAR, DEPTS, STAGE_NAME, garmentLabel, type Dept, type Job } from '../model';
import { buildPlan, deptCapacity, offsetToTime, workdayOffset, ymd } from '../schedule';

export interface Forecast { jobId: string; expected: Date; planReady: Date; risk: number | null }

const STEP_LABEL: Record<Dept, string> = { pattern: 'Pattern made', cutting: 'Cut', sewing: 'Sewn', finishing: 'Finished', qc: 'Passed QC' };

export function useForecasts(): Record<string, Forecast> {
  const { jobs, lines, sam, assign, calendar, mlModels } = useFactory();
  return useMemo(() => {
    if (!sam) return {};
    const cal = calendar ?? DEFAULT_CALENDAR;
    const today = new Date();
    const ls = Object.values(lines);
    const plan = buildPlan(Object.values(jobs), ls, sam, assign, today, 60, cal);
    const out: Record<string, Forecast> = {};
    Object.values(jobs).forEach((j) => {
      if (j.stage === 'ready' || j.stage === 'delivered') return;
      const bar = plan.bars.find((b) => b.jobId === j.id);
      // After sewing (or not yet planned) the remaining days come from each department's capacity.
      const from = DEPTS.indexOf(j.stage as Dept);
      const left = DEPTS.slice(bar ? DEPTS.indexOf('finishing') : from);
      const extra = left.reduce((s, d) => s + Math.max(0.25, (sam[j.garment]?.[d] ?? 0) / deptCapacity(ls, d, cal)), 0);
      const readyOffset = bar ? bar.ready : extra;
      const dueOffset = workdayOffset(today, new Date(`${j.dueDate}T00:00:00`), cal);
      const at = (o: number) => offsetToTime(Math.min(o, plan.days.length - 0.01), plan.days, cal);
      const m = validStepModel(mlModels.steps) ? mlModels.steps : undefined;
      const lr = m ? lateRisk(m, sam, j, readyOffset, dueOffset) : null;
      out[j.id] = { jobId: j.id, planReady: at(readyOffset), expected: at(lr ? lr.median : readyOffset), risk: lr ? lr.risk : null };
    });
    return out;
  }, [jobs, lines, sam, assign, calendar, mlModels]);
}

export function useChatSnap(job: Job | undefined, f: Forecast | undefined): ChatSnap | null {
  const { orders, fittings, calendar } = useFactory();
  return useMemo(() => (job ? buildSnap(job, orders[job.orderId], fittings[job.id], calendar ?? DEFAULT_CALENDAR, f) : null), [job, orders, fittings, calendar, f]);
}

export function buildSnap(job: Job, order: { pricing: { total: number; advancePaid: number }; delivery: { mode: 'pickup' | 'delivery' } } | undefined, fits: Record<string, import('../model').Fitting> | undefined, cal: import('../model').WorkCalendar, f?: Forecast): ChatSnap {
  const idx = job.stage === 'ready' || job.stage === 'delivered' ? DEPTS.length : DEPTS.indexOf(job.stage as Dept);
  const next = Object.values(fits ?? {}).filter((x) => x.status === 'booked' && x.at >= new Date().toISOString()).sort((a, b) => a.at.localeCompare(b.at))[0];
  return {
    first: job.customerName.split(' ')[0],
    orderId: job.orderId,
    garment: job.garment,
    garmentLabel: garmentLabel(job),
    colour: job.colourName,
    stage: job.stage,
    stageLabel: STAGE_NAME[job.stage],
    steps: DEPTS.map((d, i) => ({ label: STEP_LABEL[d], done: i < idx })),
    promised: job.dueDate,
    ...(f ? { expected: ymd(f.expected), ...(f.risk != null ? { lateRisk: Math.round(f.risk * 100) / 100 } : {}) } : {}),
    ...(next ? { fitting: { type: { trial: 'trial', final: 'final', 'after-sale': 'alteration' }[next.type], at: next.at } } : {}),
    total: order?.pricing.total ?? 0,
    paid: order?.pricing.advancePaid ?? 0,
    mode: order?.delivery.mode ?? 'pickup',
    hours: { start: cal.start, end: cal.end, weeklyOff: cal.weeklyOff },
    updatedAt: '',
  };
}

/** Same snapshot, ignoring the time stamp, so the publisher only writes changes. */
export const sameSnap = (a?: ChatSnap, b?: ChatSnap) => JSON.stringify({ ...a, updatedAt: '' }) === JSON.stringify({ ...b, updatedAt: '' });
