// Maintenance: every machine and its state, breakdowns reported on the floor
// (a worker scans the machine's QR), how long machines were stopped, and the
// service schedule so machines are looked after before they break.
import { CalendarClock, CircleCheck, Clock, Gauge, Wrench } from 'lucide-react';
import { useMemo, useState, useRef } from 'react';
import { useAuth } from '../../auth';
import { handleRequest, logService } from '../actions';
import { fmtMinutes } from '../flow';
import { DEPT_COLOUR, DEPT_NAME, type Machine } from '../model';
import { useFactory } from '../live';
import { RequestList } from './Inbox';
import { Btn, PageHead, Section, Stat, cx, day, time } from './kit';
import { useDashMotion } from './motion';

const DAY = 86400000;
export const serviceDue = (m: Machine): Date | null => (m.lastService && m.serviceDays ? new Date(new Date(m.lastService).getTime() + m.serviceDays * DAY) : null);

export default function Maintenance() {
  const user = useAuth((s) => s.user)!;
  const { machines, requests } = useFactory();
  const [now] = useState(() => Date.now());
  const list = Object.values(machines).sort((a, b) => Number(b.status === 'down') - Number(a.status === 'down') || a.id.localeCompare(b.id));
  const down = list.filter((m) => m.status === 'down');
  const breakdowns = Object.values(requests).filter((r) => r.type === 'machine');
  const open = breakdowns.filter((r) => r.status === 'open' || r.status === 'accepted').sort((a, b) => Number(b.urgent) - Number(a.urgent) || a.createdAt.localeCompare(b.createdAt));
  const week = now - 7 * DAY;
  const fixed = breakdowns.filter((r) => r.status === 'done' && r.handledAt && new Date(r.handledAt).getTime() > week);
  const downMin = (r: { createdAt: string; handledAt?: string }) => Math.round(((r.handledAt ? new Date(r.handledAt).getTime() : now) - new Date(r.createdAt).getTime()) / 60000);
  const lostWeek = fixed.reduce((s, r) => s + downMin(r), 0) + open.reduce((s, r) => s + downMin(r), 0);
  const avgFix = fixed.length ? Math.round(fixed.reduce((s, r) => s + downMin(r), 0) / fixed.length) : null;
  const dueSoon = list.filter((m) => { const d = serviceDue(m); return d && d.getTime() - now < 3 * DAY; });
  const history = useMemo(() => breakdowns.filter((r) => r.status === 'done').sort((a, b) => (b.handledAt ?? '').localeCompare(a.handledAt ?? '')).slice(0, 10), [breakdowns]);

  const root = useRef<HTMLDivElement>(null);
  useDashMotion(root);

  return (
    <div data-testid="maintenance" ref={root}>
      <PageHead title="Maintenance" sub="Machines on the floor, breakdowns, and the service schedule." />
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Stat label="Machines running" value={`${list.length - down.length} of ${list.length}`} icon={Gauge} color="#0a9a20" />
        <Stat label="Stopped now" value={down.length} tone={down.length ? 'critical' : 'good'} note={down.length ? down.map((m) => m.id).join(', ') : 'All running'} icon={Wrench} testId="mt-down" />
        <Stat label="Lost time this week" value={fmtMinutes(lostWeek)} note={avgFix == null ? 'No repairs yet' : `Average repair ${fmtMinutes(avgFix)}`} icon={Clock} color="#f47230" />
        <Stat label="Service due in 3 days" value={dueSoon.length} tone={dueSoon.length ? 'warning' : undefined} note={dueSoon.length ? dueSoon.map((m) => m.id).join(', ') : 'None'} icon={CalendarClock} />
      </div>

      <Section title={`Breakdowns to fix · ${open.length}`} className="mt-5" accent="#dc3c3d" icon={<Wrench className="h-4 w-4 text-[#dc3c3d]" />}>
        {open.length ? <RequestList reqs={open} /> : <p className="text-[14px] text-ink/55">No machine is waiting for repair.</p>}
      </Section>

      <Section title="Machines" className="mt-5">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="mt-machines">
          {list.map((m) => {
            const due = serviceDue(m);
            const overdue = due && due.getTime() < now;
            const req = open.find((r) => r.machineId === m.id);
            return (
              <div key={m.id} className={cx('rounded-xl border p-4', m.status === 'down' ? 'border-[#f2b8b8] bg-[#fff7f7]' : 'border-[#ebe9e4]')} style={{ borderLeft: `4px solid ${DEPT_COLOUR[m.dept]}` }} data-testid={`mt-${m.id}`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[15px] text-ink">{m.name}</div>
                    <div className="text-[12px] text-ink/55">{m.id} · {DEPT_NAME[m.dept]}{m.location ? ` · ${m.location}` : ''}</div>
                  </div>
                  {m.status === 'down'
                    ? <span className="shrink-0 rounded-full bg-[#dc3c3d] px-2.5 text-[12px] leading-[22px] text-white">Stopped</span>
                    : <span className="shrink-0 rounded-full bg-[#e4f6e7] px-2.5 text-[12px] leading-[22px] text-[#0a6b1a]">Running</span>}
                </div>
                {m.status === 'down' && <div className="mt-2 text-[13px] text-[#9b2c1f]">Stopped {m.downSince ? `since ${time(m.downSince)}` : ''}{req?.text ? ` · ${req.text}` : ''}</div>}
                <div className={cx('mt-2 text-[12px]', overdue ? 'text-[#c22f30]' : 'text-ink/60')}>
                  {m.lastService ? `Serviced ${day(m.lastService)}` : 'No service yet'}{due ? ` · next ${day(due)}${overdue ? ' (overdue)' : ''}` : ''}
                </div>
                <div className="mt-3 flex gap-2">
                  {m.status === 'down' && req && <Btn size="sm" variant="solid" onClick={() => handleRequest(req, 'done', user.name, 'Fixed')} testId={`mt-fix-${m.id}`}><CircleCheck className="h-3.5 w-3.5" />Fixed</Btn>}
                  <Btn size="sm" onClick={() => logService(m, user.name)} testId={`mt-service-${m.id}`}>Log service</Btn>
                </div>
              </div>
            );
          })}
        </div>
      </Section>

      <Section title="Repairs done" className="mt-5">
        <ul className="divide-y divide-[#f1efea] text-[14px]">
          {history.map((r) => (
            <li key={r.id} className="grid grid-cols-[110px_1fr_auto] gap-3 py-2">
              <span className="text-ink/55">{r.handledAt ? day(r.handledAt) : ''}</span>
              <span>{r.machineId} · {machines[r.machineId ?? '']?.name ?? ''} · {r.text}{r.reply ? ` → ${r.reply}` : ''} <span className="text-ink/50">({r.handledBy})</span></span>
              <span className="tabular-nums text-ink/70">{fmtMinutes(downMin(r))} stopped</span>
            </li>
          ))}
          {!history.length && <li className="py-2 text-ink/55">No repairs yet.</li>}
        </ul>
      </Section>
    </div>
  );
}
