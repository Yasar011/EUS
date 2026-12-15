// Maintenance: every machine and its state, breakdowns reported on the floor
// (a worker scans the machine's QR), how long machines were stopped, and the
// service schedule so machines are looked after before they break.
import { CalendarClock, Clock, Gauge, Wrench } from 'lucide-react';
import { useMemo, useState, useRef } from 'react';
import { fmtMinutes } from '../flow';
import { useFactory } from '../live';
import { RequestList } from './Inbox';
import { MachineAdmin, serviceDue } from './MachineAdmin';
import { PageHead, Section, Stat, day } from './kit';
import { useDashMotion } from './motion';

const DAY = 86400000;

export default function Maintenance() {
  const { machines, requests } = useFactory();
  const [now] = useState(() => Date.now());
  const list = Object.values(machines).filter((m) => !m.retired).sort((a, b) => Number(b.status === 'down') - Number(a.status === 'down') || a.id.localeCompare(b.id));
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
      <PageHead title="Maintenance" sub="Add machines and print their QR stickers. Operators scan them to report a problem or ask for a needle." />
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Stat label="Machines running" value={`${list.length - down.length} of ${list.length}`} icon={Gauge} color="#0a9a20" />
        <Stat label="Stopped now" value={down.length} tone={down.length ? 'critical' : 'good'} note={down.length ? down.map((m) => m.id).join(', ') : 'All running'} icon={Wrench} testId="mt-down" />
        <Stat label="Lost time this week" value={fmtMinutes(lostWeek)} note={avgFix == null ? 'No repairs yet' : `Average repair ${fmtMinutes(avgFix)}`} icon={Clock} color="#f47230" />
        <Stat label="Service due in 3 days" value={dueSoon.length} tone={dueSoon.length ? 'warning' : undefined} note={dueSoon.length ? dueSoon.map((m) => m.id).join(', ') : 'None'} icon={CalendarClock} />
      </div>

      <Section title={`Breakdowns to fix · ${open.length}`} className="mt-5" accent="#dc3c3d" icon={<Wrench className="h-4 w-4 text-[#dc3c3d]" />}>
        {open.length ? <RequestList reqs={open} /> : <p className="text-[14px] text-ink/55">No machine is waiting for repair.</p>}
      </Section>

      <Section title="Machines" className="mt-5" aside="Tap a QR to print its sticker">
        <MachineAdmin />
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
