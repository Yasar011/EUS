// The founder's view: the business today, the workshop, and every person on it.
import { CircleAlert, RotateCcw, TriangleAlert } from 'lucide-react';
import { useMemo } from 'react';
import { useAuth } from '../../auth';
import { daysToDue, fmtMinutes } from '../flow';
import { business, lastDays, people } from '../kpis';
import { DEPTS, DEPT_NAME, STAGE_NAME, type Stage } from '../model';
import { useFactory } from '../live';
import { BarChart, PageHead, Section, Stat, cx, day, inr } from './kit';
import { ROLE_TABS, useNav } from './Workspace';

export default function Overview() {
  const user = useAuth((s) => s.user)!;
  const { orders, jobs, events, items, workers, sam, picks } = useFactory();
  const go = useNav((s) => s.go);
  const now = useMemo(() => new Date(), []);
  const orderList = Object.values(orders);
  const jobList = Object.values(jobs);
  const b = useMemo(() => business(orderList, jobList, events, Object.values(items), now), [orderList, jobList, events, items, now]);
  const team = useMemo(() => (sam ? people(Object.values(workers), jobs, events, sam, now) : []), [workers, jobs, events, sam, now]);
  const week = lastDays(now, 7);
  const canOrders = ROLE_TABS[user.role].includes('orders');

  const stages: Stage[] = [...DEPTS, 'ready'];
  const wip = stages.map((s) => ({ label: STAGE_NAME[s], value: jobList.filter((j) => j.stage === s).length }));
  const lateJobs = jobList.filter((j) => j.stage !== 'ready' && j.stage !== 'delivered' && daysToDue(j.dueDate, now) < 0).sort((a, c) => a.dueDate.localeCompare(c.dueDate));
  const reworks = jobList.filter((j) => j.rework);
  const waitingPicks = Object.entries(picks).filter(([id, ls]) => jobs[id] && jobs[id].stage !== 'delivered' && Object.values(ls).some((l) => l.taken < l.qty)).length;
  const low = Object.values(items).filter((i) => i.qty - i.reserved <= i.reorderAt).sort((a, c) => (a.qty - a.reserved) - (c.qty - c.reserved)).slice(0, 6);

  return (
    <div data-testid="overview">
      <PageHead title={`Good ${now.getHours() < 12 ? 'morning' : now.getHours() < 17 ? 'afternoon' : 'evening'}, ${user.name.split(' ')[0]}`} sub={now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })} />

      <div className="grid grid-cols-2 gap-6 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Orders this month" value={b.ordersThisMonth} testId="kpi-orders" />
        <Stat label="Sales this month" value={inr(b.sales)} />
        <Stat label="Balance to collect" value={inr(b.balance)} note={`${inr(b.advance)} taken as advance`} />
        <Stat label="In the workshop" value={b.inWorkshop} testId="kpi-wip" />
        <Stat label="Late" value={b.late} tone={b.late ? 'critical' : undefined} note={b.late ? 'Past the promised date' : 'None'} testId="kpi-late" />
        <Stat label="On time" value={b.onTimePct === null ? '—' : `${b.onTimePct}%`} note={`of ${b.finished} finished`} />
      </div>

      <div className="mt-10 grid gap-10 lg:grid-cols-[1.4fr_1fr]">
        <Section title="Orders taken, last 30 days">
          <BarChart data={b.perDay} testId="chart-orders" format={(n) => `${n} ${n === 1 ? 'order' : 'orders'}`} />
        </Section>
        <Section title="Where the garments are">
          <BarChart data={wip} horizontal testId="chart-wip" format={(n) => `${n}`} />
        </Section>
      </div>

      <Section title="Each person, last 7 days" aside="Efficiency = standard minutes earned ÷ minutes worked" className="mt-10">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" data-testid="people">
          {team.filter((p) => p.worker.dept !== 'stores').map((p) => {
            const max = Math.max(60, ...p.daily);
            return (
              <div key={p.worker.id} className="border border-rule p-4" data-testid={`person-${p.worker.id}`}>
                <div className="flex items-baseline justify-between">
                  <div className="text-[15px] text-ink">{p.worker.name}</div>
                  <div className="text-[12px] text-ink/55">{p.worker.dept === 'stores' ? 'Stores' : DEPT_NAME[p.worker.dept]}</div>
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2 text-[12px] text-ink/60">
                  <div><div className="font-serif text-[22px] leading-none text-ink tabular-nums">{p.pieces}</div>pieces</div>
                  <div><div className="font-serif text-[22px] leading-none text-ink tabular-nums">{Math.round(p.minutes / 6) / 10}</div>hours</div>
                  <div><div className={cx('font-serif text-[22px] leading-none tabular-nums', p.efficiency !== null && p.efficiency < 70 ? 'text-[#9b2c1f]' : 'text-ink')}>{p.efficiency === null ? '—' : `${p.efficiency}%`}</div>efficiency</div>
                </div>
                <div className="mt-4 flex h-12 items-end gap-[2px] border-b border-[#c2c2c2]" aria-label={`Minutes worked per day: ${p.daily.join(', ')}`}>
                  {p.daily.map((m, i) => (
                    <div key={i} className="flex h-full flex-1 items-end" title={`${day(week[i])}: ${fmtMinutes(m)}`}>
                      <div className="w-full rounded-t-[3px] bg-ink" style={{ height: `${(m / max) * 100}%`, minHeight: m ? 2 : 0 }} />
                    </div>
                  ))}
                </div>
                <div className="mt-1 flex justify-between text-[10px] text-ink/45"><span>{day(week[0])}</span><span>Today</span></div>
                {p.reworkSent > 0 && <div className="mt-2 flex items-center gap-1 text-[12px] text-[#8a6100]"><RotateCcw className="h-3 w-3" />{p.reworkSent} sent back by QC</div>}
              </div>
            );
          })}
        </div>
      </Section>

      <div className="mt-10 grid gap-10 lg:grid-cols-3">
        <Section title={`Late · ${lateJobs.length}`}>
          <ul className="space-y-2 text-[14px]" data-testid="late-list">
            {lateJobs.slice(0, 8).map((j) => (
              <li key={j.id}>
                <button type="button" disabled={!canOrders} onClick={() => go('orders', j.orderId)} className="flex w-full items-start gap-2 text-left hover:underline disabled:no-underline">
                  <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#dc3c3d]" aria-hidden />
                  <span>{j.orderId} · {j.customerName.split(' ')[0]} · in {STAGE_NAME[j.stage].toLowerCase()} · {-daysToDue(j.dueDate, now)} {-daysToDue(j.dueDate, now) === 1 ? 'day' : 'days'} late</span>
                </button>
              </li>
            ))}
            {!lateJobs.length && <li className="text-ink/55">Nothing late.</li>}
          </ul>
        </Section>
        <Section title="Stock to reorder">
          <ul className="space-y-2 text-[14px]">
            {low.map((i) => (
              <li key={i.code} className="flex items-start gap-2"><TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#b07d00]" aria-hidden /><span>{i.code} · {i.name} · {Math.max(0, Math.round((i.qty - i.reserved) * 10) / 10)} {i.unit} free</span></li>
            ))}
            {!low.length && <li className="text-ink/55">All stock is above its reorder level.</li>}
          </ul>
        </Section>
        <Section title="Also">
          <ul className="space-y-2 text-[14px] text-ink/80">
            <li>{waitingPicks} {waitingPicks === 1 ? 'order is' : 'orders are'} waiting for material from stores</li>
            <li>{reworks.length} {reworks.length === 1 ? 'garment is' : 'garments are'} back for rework</li>
            <li>Stock value at cost {inr(b.stockValue)}</li>
            {Object.entries(b.salesByGarment).map(([g, v]) => <li key={g}>{g[0].toUpperCase() + g.slice(1)} sales this month {inr(v)}</li>)}
          </ul>
        </Section>
      </div>
    </div>
  );
}
