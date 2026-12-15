// The founder's (and admin's, merchandising's) dashboard: urgent things first,
// then the business, the workshop by department, machines and requests, and
// every person on the floor in their department colour.
import {
  AlertTriangle, Banknote, CalendarClock, CircleAlert, ClipboardList, Factory, MessageSquare, RotateCcw, ShoppingBag, Timer, TrendingUp, Wrench,
} from 'lucide-react';
import { useMemo, useRef } from 'react';
import { useDashMotion } from './motion';
import { useAuth } from '../../auth';
import { daysToDue, fmtMinutes } from '../flow';
import { business, factoryKpis, lastDays, people } from '../kpis';
import { DEFAULT_CALENDAR, shiftMinutes } from '../model';
import { workdays } from '../schedule';
import { DEPTS, DEPT_COLOUR, DEPT_NAME, REQUEST_NAME, STAGE_NAME, type Stage } from '../model';
import { useFactory } from '../live';
import { REQUEST_COLOUR } from './Inbox';
import { Avatar, BarChart, Donut, LineChart, PageHead, Section, Stat, cx, day, inr, time } from './kit';
import { ROLE_TABS, useNav } from './Workspace';

export default function Overview() {
  const user = useAuth((s) => s.user)!;
  const { orders, jobs, events, items, workers, sam, picks, threads, reads, requests, machines, lines, calendar, fittings } = useFactory();
  const go = useNav((s) => s.go);
  const now = useMemo(() => new Date(), []);
  const orderList = Object.values(orders);
  const jobList = Object.values(jobs);
  const b = useMemo(() => business(orderList, jobList, events, Object.values(items), now), [orderList, jobList, events, items, now]);
  const team = useMemo(() => (sam ? people(Object.values(workers), jobs, events, sam, now) : []), [workers, jobs, events, sam, now]);
  const week = lastDays(now, 7);
  const cal = calendar ?? DEFAULT_CALENDAR;
  const sewingPeople = Object.values(lines).filter((l) => l.dept === 'sewing').reduce((s, l) => s + l.people, 0);
  const worked = week.filter((d) => workdays(d, 1, cal)[0]?.toDateString() === d.toDateString()).length;
  const fk = sam ? factoryKpis(jobs, events, sam, sewingPeople, shiftMinutes(cal), worked, now) : null;
  const tabs = ROLE_TABS[user.role];

  const stages: Stage[] = [...DEPTS, 'ready'];
  const wip = stages.map((s) => ({ label: STAGE_NAME[s], value: jobList.filter((j) => j.stage === s).length, color: DEPT_COLOUR[s] }));
  const lateJobs = jobList.filter((j) => j.stage !== 'ready' && j.stage !== 'delivered' && daysToDue(j.dueDate, now) < 0).sort((a, c) => a.dueDate.localeCompare(c.dueDate));
  const reworks = jobList.filter((j) => j.rework);
  const waitingPicks = Object.entries(picks).filter(([id, ls]) => jobs[id] && jobs[id].stage !== 'delivered' && Object.values(ls).some((l) => l.taken < l.qty)).length;
  const low = Object.values(items).filter((i) => i.qty - i.reserved <= i.reorderAt).sort((a, c) => (a.qty - a.reserved) - (c.qty - c.reserved)).slice(0, 5);
  const down = Object.values(machines).filter((m) => m.status === 'down');
  const openReqs = Object.values(requests).filter((r) => r.status === 'open' || r.status === 'accepted').sort((a, c) => Number(c.urgent) - Number(a.urgent) || c.createdAt.localeCompare(a.createdAt));
  // Urgent messages to me that I have not read yet.
  const urgent = Object.values(threads).filter((t) => t.urgent && t.status === 'open' && (t.to.uid === user.uid || t.to.role === user.role) && (!reads[t.id] || reads[t.id] < t.lastAt));
  const tasks = Object.values(threads).filter((t) => t.kind === 'task' && t.status === 'open').sort((a, c) => (a.due ?? '9').localeCompare(c.due ?? '9'));
  const today = now.toISOString().slice(0, 10);

  const root = useRef<HTMLDivElement>(null);
  useDashMotion(root);

  return (
    <div data-testid="overview" ref={root}>
      <PageHead title={`Good ${now.getHours() < 12 ? 'morning' : now.getHours() < 17 ? 'afternoon' : 'evening'}, ${user.name.split(' ')[0]}`} sub={now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })} />

      {urgent.length > 0 && (
        <div className="mb-5 space-y-2" data-testid="urgent">
          {urgent.map((t) => (
            <button key={t.id} type="button" onClick={() => go('inbox')} className="flex w-full items-center gap-3 rounded-xl bg-[#dc3c3d] px-5 py-4 text-left text-white shadow-sm">
              <CircleAlert className="h-6 w-6 shrink-0" />
              <span className="flex-1"><b className="font-medium">Urgent from {t.from.name}:</b> {t.subject}<span className="block text-[13px] text-white/85">{t.lastText}</span></span>
              <span className="text-[13px] underline underline-offset-4">Open</span>
            </button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Orders this month" value={b.ordersThisMonth} testId="kpi-orders" icon={ShoppingBag} color="#257de0" trend={{ pct: b.ordersTrend, label: 'vs last month' }} />
        <Stat label="Sales this month" value={inr(b.sales)} icon={TrendingUp} color="#008a17" trend={{ pct: b.salesTrend, label: 'vs last month' }} />
        <Stat label="Balance to collect" value={inr(b.balance)} note={`${inr(b.advance)} advance taken`} icon={Banknote} color="#6a4ce2" />
        <Stat label="In the workshop" value={b.inWorkshop} testId="kpi-wip" icon={Factory} color="#00b894" />
        <Stat label="Late" value={b.late} tone={b.late ? 'critical' : 'good'} note={b.late ? 'Past the promised date' : 'None'} testId="kpi-late" icon={AlertTriangle} />
        <Stat label="On time" value={b.onTimePct === null ? '—' : `${b.onTimePct}%`} note={`of ${b.finished} finished`} icon={Timer} color="#f2a600" tone={b.onTimePct !== null && b.onTimePct < 80 ? 'warning' : undefined} />
      </div>

      {fk && (
        <div className="mt-4 grid grid-cols-2 gap-4 xl:grid-cols-4" data-testid="factory-kpis">
          <Stat label="Sewing line efficiency, 7 days" value={fk.lineEfficiency === null ? '—' : `${fk.lineEfficiency}%`} icon={Factory} color="#00b894" note="Standard minutes made ÷ operator minutes" tone={fk.lineEfficiency !== null && fk.lineEfficiency < 50 ? 'warning' : undefined} />
          <Stat label="DHU, defects per 100 checked" value={fk.dhu === null ? '—' : fk.dhu} icon={AlertTriangle} color="#ee7fac" note={`${fk.checked} checked in QC this week`} tone={fk.dhu !== null && fk.dhu > 10 ? 'critical' : undefined} />
          <Stat label="Right first time" value={fk.rightFirstTime === null ? '—' : `${fk.rightFirstTime}%`} icon={Timer} color="#6a4ce2" note="Passed QC without rework" />
          <Stat label="On-time delivery" value={b.onTimePct === null ? '—' : `${b.onTimePct}%`} icon={CalendarClock} color="#f2a600" note="Target 95% or more" tone={b.onTimePct !== null && b.onTimePct < 95 ? 'warning' : 'good'} />
        </div>
      )}

      <div className="mt-5 grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <Section title="Sales, last 30 days" icon={<TrendingUp className="h-4 w-4 text-[#008a17]" />} aside={inr(b.salesPerDay.reduce((s, d) => s + d.value, 0))}>
          <LineChart data={b.salesPerDay} color="#008a17" format={inr} testId="chart-sales" compare={{ label: 'The 30 days before', data: b.salesBefore }} />
        </Section>
        <Section title="Where the garments are" icon={<Factory className="h-4 w-4 text-[#00b894]" />} aside={tabs.includes('floor') ? <button type="button" className="underline underline-offset-4" onClick={() => go('floor')}>Production</button> : undefined}>
          <BarChart data={wip} horizontal testId="chart-wip" format={(n) => `${n}`} />
        </Section>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Section title="Orders taken per day" icon={<ShoppingBag className="h-4 w-4 text-[#257de0]" />}>
          <BarChart data={b.perDay} testId="chart-orders" color="#257de0" height={150} format={(n) => `${n} ${n === 1 ? 'order' : 'orders'}`} />
        </Section>
        <Section title="Sales this month by garment" icon={<Banknote className="h-4 w-4 text-[#6a4ce2]" />}>
          <Donut testId="chart-garments" format={inr}
            data={(['shirt', 'jacket', 'trouser'] as const).map((g, i) => ({ label: g[0].toUpperCase() + g.slice(1), value: b.salesByGarment[g] ?? 0, color: ['#257de0', '#f47230', '#00b894'][i] }))}
            center={{ value: inr(b.sales), label: 'this month' }} />
        </Section>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        <Section title={`Floor requests · ${openReqs.length}`} icon={<Wrench className="h-4 w-4 text-[#dc3c3d]" />} aside={<button type="button" className="underline underline-offset-4" onClick={() => go('inbox')}>All</button>}>
          {down.length > 0 && (
            <div className="mb-3 rounded-lg bg-[#fdeeee] px-3 py-2 text-[13px] text-[#9b2c1f]" data-testid="machines-down">
              {down.length} {down.length === 1 ? 'machine is' : 'machines are'} stopped: {down.map((m) => m.id).join(', ')}
            </div>
          )}
          <ul className="space-y-2 text-[14px]">
            {openReqs.slice(0, 5).map((r) => (
              <li key={r.id} className="flex items-start gap-2">
                <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: REQUEST_COLOUR[r.type] }} aria-hidden />
                <span className="flex-1">{REQUEST_NAME[r.type]} · {r.fromName}{r.urgent ? <b className="font-medium text-[#c22f30]"> · urgent</b> : ''}<span className="block text-[12px] text-ink/55">{time(r.createdAt)}{r.text ? ` · ${r.text}` : ''}</span></span>
              </li>
            ))}
            {!openReqs.length && <li className="text-ink/55">Nothing waiting.</li>}
          </ul>
        </Section>
        <Section title={`Tasks · ${tasks.length} open`} icon={<ClipboardList className="h-4 w-4 text-[#6a4ce2]" />} aside={<button type="button" className="underline underline-offset-4" onClick={() => go('inbox')}>All</button>}>
          <ul className="space-y-2 text-[14px]">
            {tasks.slice(0, 5).map((t) => (
              <li key={t.id} className="flex items-start gap-2">
                <CalendarClock className={cx('mt-0.5 h-4 w-4 shrink-0', t.due && t.due < today ? 'text-[#dc3c3d]' : 'text-ink/40')} />
                <span>{t.subject}<span className="block text-[12px] text-ink/55">{t.to.name}{t.due ? ` · due ${day(t.due)}` : ''}{t.due && t.due < today ? ' · overdue' : ''}</span></span>
              </li>
            ))}
            {!tasks.length && <li className="text-ink/55">No open tasks.</li>}
          </ul>
        </Section>
        <Section title={`Late · ${lateJobs.length}`} icon={<AlertTriangle className="h-4 w-4 text-[#dc3c3d]" />}>
          <ul className="space-y-2 text-[14px]" data-testid="late-list">
            {lateJobs.slice(0, 6).map((j) => (
              <li key={j.id}>
                <button type="button" disabled={!tabs.includes('orders')} onClick={() => go('orders', j.orderId)} className="flex w-full items-start gap-2 text-left hover:underline disabled:no-underline">
                  <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: DEPT_COLOUR[j.stage] }} aria-hidden />
                  <span>{j.orderId} · {j.customerName.split(' ')[0]}<span className="block text-[12px] text-ink/55">in {STAGE_NAME[j.stage].toLowerCase()} · {-daysToDue(j.dueDate, now)} {-daysToDue(j.dueDate, now) === 1 ? 'day' : 'days'} late</span></span>
                </button>
              </li>
            ))}
            {!lateJobs.length && <li className="text-ink/55">Nothing late.</li>}
          </ul>
        </Section>
      </div>

      <Section title="Each person, last 7 days" aside="Efficiency = standard minutes earned ÷ minutes worked" className="mt-5">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" data-testid="people">
          {team.filter((p) => p.worker.dept !== 'stores' && p.worker.dept !== 'maintenance').map((p) => {
            const c = DEPT_COLOUR[p.worker.dept as keyof typeof DEPT_COLOUR] ?? '#8a8a8a';
            const max = Math.max(60, ...p.daily);
            return (
              <div key={p.worker.id} className="rounded-xl border border-[#ebe9e4] p-4" style={{ borderTop: `3px solid ${c}` }} data-testid={`person-${p.worker.id}`}>
                <div className="flex items-center gap-3">
                  <Avatar name={p.worker.name} color={c} />
                  <div className="min-w-0 flex-1">
                    <div className="text-[15px] text-ink">{p.worker.name}</div>
                    <div className="text-[12px] text-ink/55">{DEPT_NAME[p.worker.dept as keyof typeof DEPT_NAME] ?? 'Stores'}</div>
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2 text-[12px] text-ink/60">
                  <div><div className="font-sans font-semibold tracking-[-0.02em] text-[22px] leading-none text-ink tabular-nums">{p.pieces}</div>pieces</div>
                  <div><div className="font-sans font-semibold tracking-[-0.02em] text-[22px] leading-none text-ink tabular-nums">{Math.round(p.minutes / 6) / 10}</div>hours</div>
                  <div><div className={cx('font-sans font-semibold tracking-[-0.02em] text-[22px] leading-none tabular-nums', p.efficiency !== null && p.efficiency < 70 ? 'text-[#c22f30]' : 'text-ink')}>{p.efficiency === null ? '—' : `${p.efficiency}%`}</div>efficiency</div>
                </div>
                <div className="mt-3 flex h-12 items-end gap-[3px] border-b border-[#d9d7d1]" aria-label={`Minutes worked per day: ${p.daily.join(', ')}`}>
                  {p.daily.map((m, i) => (
                    <div key={i} className="flex h-full flex-1 items-end" title={`${day(week[i])}: ${fmtMinutes(m)}`}>
                      <div className="w-full rounded-t-[3px]" style={{ height: `${(m / max) * 100}%`, minHeight: m ? 2 : 0, background: c }} />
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

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Section title="Stock to reorder" icon={<AlertTriangle className="h-4 w-4 text-[#f2a600]" />}>
          <ul className="space-y-2 text-[14px]">
            {low.map((i) => (
              <li key={i.code} className="flex items-center justify-between gap-3"><span>{i.code} · {i.name}</span><span className="shrink-0 rounded-full bg-[#fff1c2] px-2 text-[12px] leading-[20px] text-[#7a5a00]">{Math.max(0, Math.round((i.qty - i.reserved) * 10) / 10)} {i.unit} free</span></li>
            ))}
            {!low.length && <li className="text-ink/55">All stock is above its reorder level.</li>}
          </ul>
        </Section>
        <Section title="Also" icon={<MessageSquare className="h-4 w-4 text-ink/50" />}>
          <ul className="space-y-2 text-[14px] text-ink/80">
            <li>{waitingPicks} {waitingPicks === 1 ? 'order is' : 'orders are'} waiting for material from stores</li>
            <li>{reworks.length} {reworks.length === 1 ? 'garment is' : 'garments are'} back for rework</li>
            {(() => {
              const all = Object.values(fittings).flatMap((x) => Object.values(x));
              const todayN = all.filter((f) => f.status === 'booked' && new Date(f.at).toDateString() === now.toDateString()).length;
              const done = all.filter((f) => f.status === 'done' && f.doneAt && now.getTime() - new Date(f.doneAt).getTime() < 30 * 86400000);
              const alter = done.filter((f) => f.result === 'alter').length;
              return <li data-testid="overview-fittings">{todayN} {todayN === 1 ? 'fitting' : 'fittings'} today{done.length ? ` · ${Math.round((alter / done.length) * 100)}% of fittings needed alterations (30 days)` : ''}</li>;
            })()}
            <li>Stock value at cost {inr(b.stockValue)}</li>
            {Object.entries(b.salesByGarment).map(([g, v]) => <li key={g}>{g[0].toUpperCase() + g.slice(1)} sales this month {inr(v)}</li>)}
          </ul>
        </Section>
      </div>
    </div>
  );
}
