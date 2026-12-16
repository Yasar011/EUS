// Merchandising: every order, where it is, whether it will be on time, and
// what the customer has been told. Updates go out on WhatsApp or SMS and are
// logged on the order, so the next person can see the conversation.
import { CalendarClock, FileText, MessageCircle, PackageCheck, Phone, Printer, Search } from 'lucide-react';
import { useEffect, useMemo, useState, useRef } from 'react';
import { useAuth } from '../../auth';
import { useTechPack } from '../../components/TechPack';
import { catalogue } from '../../data/catalogue';
import { changeDueDate, markDelivered, sendUpdate } from '../actions';
import { daysToDue, fmtMinutes } from '../flow';
import { DEPTS, DEPT_COLOUR, STAGE_NAME, qrText, type CustomerUpdate, type Job, type Stage, garmentLabel } from '../model';
import { useFactory } from '../live';
import { criticalPath, type Milestone } from '../schedule';
import { ReasonCell } from './LateReasons';
import { ChatPanel, WaitingChats } from './ChatHelper';
import { StageChip, Btn, PageHead, PrintPortal, Qr, Section, Sheet, StateTag, Stat, cx, day, inputAuto, inr, time, textareaCls } from './kit';
import { FittingsBoard, FittingsSection } from './Fittings';
import { OrderCost } from './Costing';
import { useDashMotion } from './motion';
import { can, useNav } from './Workspace';

const STAGES: Stage[] = [...DEPTS, 'ready', 'delivered'];

export default function Orders() {
  const { jobs, orders } = useFactory();
  const openOrder = useNav((s) => s.openOrder);
  const [q, setQ] = useState('');
  const [stage, setStage] = useState<Stage | 'open' | 'all'>('open');
  const [open, setOpen] = useState<string | null>(openOrder);
  const [view, setView] = useState<'orders' | 'fittings'>('orders');
  useEffect(() => { if (openOrder) setOpen(openOrder); }, [openOrder]);
  const now = new Date();
  const list = Object.values(jobs)
    .filter((j) => (stage === 'all' ? true : stage === 'open' ? j.stage !== 'delivered' : j.stage === stage))
    .filter((j) => { const s = q.trim().toLowerCase(); return !s || `${j.id} ${j.customerName} ${garmentLabel(j)} ${orders[j.orderId]?.customerId ?? ''}`.toLowerCase().includes(s); })
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const open_ = Object.values(jobs).filter((j) => j.stage !== 'delivered' && j.stage !== 'ready');
  const late = open_.filter((j) => daysToDue(j.dueDate, now) < 0);
  const risk = open_.filter((j) => { const d = daysToDue(j.dueDate, now); return d >= 0 && d <= 2; });
  const ready = Object.values(jobs).filter((j) => j.stage === 'ready');

  const root = useRef<HTMLDivElement>(null);
  useDashMotion(root);

  return (
    <div data-testid="orders" ref={root}>
      <PageHead title="Orders" sub="Every order, where it is, and what the customer knows."
        actions={
          <div className="flex rounded-full bg-white p-1 ring-1 ring-[#e4e2dc]" role="tablist">
            {(['orders', 'fittings'] as const).map((v) => (
              <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => setView(v)} data-testid={`orders-view-${v}`}
                className={cx('h-9 rounded-full px-4 text-[13px]', view === v ? 'bg-ink text-white' : 'text-ink/70 hover:text-ink')}>{v === 'orders' ? 'Orders' : 'Fittings'}</button>
            ))}
          </div>
        } />
      <WaitingChats />
      {view === 'fittings' ? <FittingsBoard /> : <>
      <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat label="In the workshop" value={open_.length} />
        <Stat label="Late" value={late.length} tone={late.length ? 'critical' : undefined} note={late.length ? 'Past the promised date' : 'None'} testId="stat-late" />
        <Stat label="Due in 2 days" value={risk.length} tone={risk.length ? 'warning' : undefined} note="Check they will make it" />
        <Stat label="Ready to hand over" value={ready.length} note={ready.length ? 'Tell the customer' : '—'} />
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex h-11 min-w-[240px] flex-1 items-center rounded-lg border border-line bg-white focus-within:border-ink">
          <Search className="mx-3 h-4 w-4 text-ink/45" strokeWidth={1.5} aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search order, customer, style" className="h-full flex-1 bg-transparent text-[14px] outline-none" aria-label="Search orders" data-testid="orders-search" />
        </div>
        {(['open', ...STAGES, 'all'] as const).map((s) => (
          <button key={s} type="button" onClick={() => setStage(s)} aria-pressed={stage === s} data-testid={`orders-filter-${s}`}
            className={cx('h-10 rounded-full border px-3.5 text-[13px]', stage === s ? 'border-ink bg-ink text-white' : 'border-[#e4e2dc] bg-white text-ink/75')}>
            {s === 'open' ? 'Open' : s === 'all' ? 'All' : STAGE_NAME[s]}
          </button>
        ))}
      </div>
      <div className="overflow-x-auto rounded-xl border border-[#ebe9e4] bg-white px-4">
        <table className="w-full min-w-[760px] text-[14px]" data-testid="orders-table">
          <thead className="text-left text-[12px] text-ink/55">
            <tr className="border-b border-rule"><th className="py-2 font-normal">Order</th><th className="font-normal">Customer</th><th className="font-normal">Garment</th><th className="font-normal">Where</th><th className="font-normal">Promised</th><th className="font-normal">Last update to customer</th></tr>
          </thead>
          <tbody>
            {list.map((j) => {
              const o = orders[j.orderId];
              const ups = Object.values(o?.updates ?? {}).sort((a, b) => b.at.localeCompare(a.at));
              const d = daysToDue(j.dueDate, now);
              return (
                <tr key={j.id} className="cursor-pointer border-b border-rule hover:bg-[#faf9f7]" onClick={() => setOpen(j.orderId)} data-testid={`order-${j.orderId}`}>
                  <td className="py-3 tabular-nums">{j.orderId}</td>
                  <td>{j.customerName}</td>
                  <td className="text-ink/75">{garmentLabel(j)}</td>
                  <td><StageChip label={STAGE_NAME[j.stage]} color={DEPT_COLOUR[j.stage]} />{j.running ? <span className="text-ink/55"> · {j.running.workerName}</span> : ''}{j.rework ? <span className="text-[#8a6100]"> · rework</span> : ''}</td>
                  <td><div className="tabular-nums">{day(j.dueDate)}</div>{j.stage !== 'delivered' && <StateTag state={j.stage === 'ready' ? 'done' : d < 0 ? 'late' : d <= 2 ? 'risk' : 'ok'} />}</td>
                  <td className="text-[13px] text-ink/60">{ups[0] ? `${day(ups[0].at)} · ${ups[0].text.slice(0, 48)}${ups[0].text.length > 48 ? '…' : ''}` : <span className="text-[#8a6100]">Not yet</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!list.length && <p className="py-6 text-[14px] text-ink/55">No orders here.</p>}
      </div>
      </>}
      <OrderSheet orderId={open} onClose={() => { setOpen(null); useNav.setState({ openOrder: null }); }} />
    </div>
  );
}

function templates(j: Job, first: string): string[] {
  const g = j.garment;
  const due = day(j.dueDate);
  const by: Record<Stage, string> = {
    pattern: `Hi ${first}, thank you for your order with Eudaemon. Your ${g}'s pattern is being drafted to your measurements. We are on track for ${due}.`,
    cutting: `Hi ${first}, your fabric has been cut for your ${g}. We are on track for ${due}.`,
    sewing: `Hi ${first}, your ${g} is with our tailors now. We are on track for ${due}.`,
    finishing: `Hi ${first}, your ${g} is being finished and pressed. Nearly there.`,
    qc: `Hi ${first}, your ${g} is in its final quality check.`,
    ready: `Hi ${first}, your Eudaemon ${g} is ready. You can collect it from the studio, or reply and we will arrange delivery.`,
    delivered: `Hi ${first}, we hope you are enjoying your ${g}. We would love to hear how it fits.`,
  };
  return [by[j.stage], `Hi ${first}, a quick update on your ${g}: we need a little more time. Your new date is ${due}. Sorry for the wait.`];
}

const MS_COLOUR: Record<Milestone['state'], string> = { done: '#0a7d1d', doneLate: '#dc3c3d', overdue: '#dc3c3d', soon: '#b07d00', later: '#9a9a9a' };
const MS_TEXT: Record<Milestone['state'], string> = { done: 'Done', doneLate: 'Done late', overdue: 'Overdue', soon: 'Due soon', later: 'Planned' };

function OrderSheet({ orderId, onClose }: { orderId: string | null; onClose: () => void }) {
  const user = useAuth((s) => s.user)!;
  const { orders, jobs, customers, events, picks, lines, sam, calendar } = useFactory();
  const openTp = useTechPack((s) => s.open);
  const [text, setText] = useState('');
  const [newDate, setNewDate] = useState('');
  const [reason, setReason] = useState('');
  const [printCard, setPrintCard] = useState(false);
  const o = orderId ? orders[orderId] : undefined;
  const job = useMemo(() => Object.values(jobs).find((j) => j.orderId === orderId), [jobs, orderId]);
  useEffect(() => { setText(''); setNewDate(''); setReason(''); }, [orderId]);
  if (!o || !job) return null;
  const c = customers[o.customerId];
  const first = (c?.name ?? job.customerName).split(' ')[0];
  const evs = Object.values(events[job.id] ?? {}).sort((a, b) => a.at.localeCompare(b.at));
  const fabricTaken = Object.values(picks[job.id] ?? {}).find((p) => p.code.startsWith('FAB-'))?.takenAt;
  const cp = sam ? criticalPath(job, evs, Object.values(lines), sam, new Date(), fabricTaken, calendar ?? undefined) : [];
  const ups = Object.values(o.updates ?? {}).sort((a, b) => b.at.localeCompare(a.at));
  const phone = (c?.phone ?? '').replace(/\D/g, '');
  const canTalk = can.updateCustomers(user.role);
  const style = catalogue.styles.find((s) => s.id === o.items[0]?.styleId);

  const send = async (channel: CustomerUpdate['channel']) => {
    const msg = text.trim();
    if (!msg) return;
    if (channel === 'whatsapp' && phone) window.open(`https://wa.me/91${phone}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
    if (channel === 'sms' && phone) window.location.href = `sms:+91${phone}?&body=${encodeURIComponent(msg)}`;
    await sendUpdate(o.id, { text: msg, channel, by: user.name, at: new Date().toISOString() });
    setText('');
  };

  return (
    <Sheet open onClose={onClose} title={o.id} wide testId="order-sheet">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="font-sans font-semibold tracking-[-0.02em] text-[26px] leading-tight text-ink">{c?.name ?? job.customerName}</div>
          <div className="mt-1 text-[14px] text-ink/65">{style?.code} {garmentLabel(job)} · {job.colourName} · {inr(o.pricing.total)} ({inr(o.pricing.advancePaid)} paid)</div>
          <div className="mt-1 text-[14px] text-ink/65">Promised {day(job.dueDate)} · {o.delivery.mode === 'delivery' ? 'Delivery' : 'Pick up at the studio'}</div>
          {phone && <a href={`tel:+91${phone}`} className="mt-2 inline-flex items-center gap-1.5 text-[14px] text-ink underline-offset-4 hover:underline"><Phone className="h-4 w-4" strokeWidth={1.5} />+91 {phone}</a>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Btn size="sm" onClick={() => openTp(o.id)} testId="order-techpack"><FileText className="h-3.5 w-3.5" />Tech pack</Btn>
          <Btn size="sm" onClick={() => setPrintCard(true)} testId="order-jobcard"><Printer className="h-3.5 w-3.5" />Job card</Btn>
          {job.stage === 'ready' && canTalk && <Btn size="sm" variant="solid" onClick={() => markDelivered(job, user.name)} testId="order-delivered"><PackageCheck className="h-3.5 w-3.5" />Handed over</Btn>}
        </div>
      </div>

      <Section title="Critical path" aside={`Now: ${STAGE_NAME[job.stage]}`} className="mt-6">
        <ol className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4 lg:grid-cols-7" data-testid="critical-path">
          {cp.map((m) => (
            <li key={m.key} className="border-t-2 pt-2" style={{ borderColor: MS_COLOUR[m.state] }}>
              <div className="text-[13px] text-ink">{m.label}</div>
              <div className="text-[12px] text-ink/60">Plan {day(m.planned)}</div>
              <div className="text-[12px]" style={{ color: MS_COLOUR[m.state] }}>{m.actual ? `${MS_TEXT[m.state]} ${day(m.actual)}` : MS_TEXT[m.state]}</div>
              <div className="mt-1"><ReasonCell job={job} m={m} compact /></div>
            </li>
          ))}
        </ol>
      </Section>

      <FittingsSection job={job} />
      {(user.role === 'admin' || user.role === 'merch' || user.role === 'founder') && <ChatPanel job={job} phone={phone} />}
      {(user.role === 'admin' || user.role === 'founder') && <OrderCost job={job} />}

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Section title="Tell the customer">
          {canTalk ? (
            <>
              <div className="mb-2 flex flex-wrap gap-2">
                {templates(job, first).map((t, i) => (
                  <button key={i} type="button" onClick={() => setText(t)} className="border border-line px-3 py-1.5 text-left text-[12px] text-ink/75 hover:border-ink" data-testid={`tpl-${i}`}>
                    {i === 0 ? `Progress: ${STAGE_NAME[job.stage].toLowerCase()}` : 'Delay'}
                  </button>
                ))}
              </div>
              <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} className={textareaCls} placeholder="Write an update" data-testid="update-text" aria-label="Update to customer" />
              <div className="mt-2 flex flex-wrap gap-2">
                <Btn variant="solid" size="sm" disabled={!text.trim()} onClick={() => send('whatsapp')} testId="send-whatsapp"><MessageCircle className="h-3.5 w-3.5" />WhatsApp</Btn>
                <Btn size="sm" disabled={!text.trim()} onClick={() => send('sms')} testId="send-sms">SMS</Btn>
                <Btn size="sm" disabled={!text.trim()} onClick={() => send('call')} testId="send-call">Told on a call</Btn>
                <Btn size="sm" disabled={!text.trim()} onClick={() => send('note')} testId="send-note">Note only</Btn>
              </div>
            </>
          ) : <p className="text-[14px] text-ink/55">Merchandising and the admin send updates.</p>}
          <ul className="mt-5 space-y-3" data-testid="updates">
            {ups.map((u, i) => (
              <li key={i} className="border-l-2 border-brand pl-3 text-[13px]">
                <div className="text-ink">{u.text}</div>
                <div className="mt-0.5 text-ink/55">{time(u.at)} · {{ whatsapp: 'WhatsApp', sms: 'SMS', call: 'Call', note: 'Note' }[u.channel]} · {u.by}</div>
              </li>
            ))}
            {!ups.length && <li className="text-[13px] text-ink/55">Nothing sent yet.</li>}
          </ul>
          {canTalk && job.stage !== 'delivered' && (
            <div className="mt-6 border-t border-rule pt-4">
              <div className="mb-2 flex items-center gap-1.5 text-[13px] text-ink/70"><CalendarClock className="h-4 w-4" strokeWidth={1.5} />Move the promised date</div>
              <div className="flex flex-wrap gap-2">
                <input type="date" value={newDate} onChange={(e) => setNewDate(e.target.value)} className={inputAuto} data-testid="due-date" aria-label="New date" />
                <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why" className={cx(inputAuto, 'min-w-0 flex-1')} aria-label="Reason" />
                <Btn size="md" disabled={!newDate} onClick={async () => { await changeDueDate(job, newDate, user.name, reason); setNewDate(''); setReason(''); }} testId="due-save">Save</Btn>
              </div>
            </div>
          )}
        </Section>

        <Section title="What happened">
          <ul className="space-y-2 text-[13px]" data-testid="history">
            <li className="grid grid-cols-[110px_1fr] gap-2"><span className="text-ink/55">{time(o.createdAt)}</span><span>Order taken by {o.createdBy}</span></li>
            {evs.map((e, i) => (
              <li key={i} className="grid grid-cols-[110px_1fr] gap-2">
                <span className="text-ink/55">{time(e.at)}</span>
                <span>
                  {e.action === 'start' && `${e.workerName} started ${STAGE_NAME[e.dept].toLowerCase()}`}
                  {e.action === 'end' && `${e.workerName} finished ${STAGE_NAME[e.dept].toLowerCase()}${e.minutes ? ` in ${fmtMinutes(e.minutes)}` : ''}`}
                  {e.action === 'pass' && `Passed QC (${e.workerName})`}
                  {e.action === 'fail' && <span className="text-[#9b2c1f]">QC sent back to {e.to}: {e.note}</span>}
                  {e.action === 'deliver' && 'Handed to the customer'}
                  {e.action === 'fitting' && <span className={e.to ? 'text-[#a14a0c]' : 'text-[#0a6b1a]'}>{e.note}{e.to ? ` → ${e.to}` : ''}</span>}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      </div>
      {printCard && <PrintPortal size="A5 portrait" onDone={() => setPrintCard(false)}><JobCard job={job} /></PrintPortal>}
    </Sheet>
  );
}

/** The card that travels with the garment. Every department scans its QR. */
export function JobCard({ job }: { job: Job }) {
  const { orders, picks } = useFactory.getState();
  const o = orders[job.orderId];
  const fabric = Object.values(picks[job.id] ?? {}).find((p) => p.code.startsWith('FAB-'));
  return (
    <div className="mx-auto w-[128mm] border border-black p-[6mm] font-sans text-black">
      <div className="flex items-start justify-between">
        <div>
          <div className="text-[11pt] font-medium tracking-[0.2em]">EUDAEMON</div>
          <div className="text-[8pt] tracking-[0.3em]">JOB CARD</div>
        </div>
        <div className="text-right text-[9pt]">Due <b>{day(job.dueDate)}</b><br />{o?.delivery.mode === 'delivery' ? 'Delivery' : 'Pick up'}</div>
      </div>
      <div className="mt-[5mm] flex gap-[5mm]">
        <Qr text={qrText.job(job.id)} size={150} />
        <div className="text-[10pt] leading-snug">
          <div className="text-[16pt] font-medium tabular-nums">{job.id}</div>
          <div className="mt-1">{job.styleCode} {job.styleName}</div>
          <div className="capitalize">{job.garment} · {job.colourName}</div>
          {fabric && <div>Fabric {fabric.code} · {fabric.qty} m</div>}
          <div className="mt-1">{job.customerName.split(' ')[0]}</div>
        </div>
      </div>
      <table className="mt-[5mm] w-full border-collapse text-[9pt]">
        <thead><tr>{['Dept', 'Worker', 'Start', 'End'].map((h) => <th key={h} className="border border-black px-1 py-0.5 text-left font-medium">{h}</th>)}</tr></thead>
        <tbody>{DEPTS.map((d) => <tr key={d}><td className="border border-black px-1 py-[2.5mm]">{STAGE_NAME[d]}</td><td className="border border-black" /><td className="border border-black" /><td className="border border-black" /></tr>)}</tbody>
      </table>
      <div className="mt-[3mm] text-[8pt]">Scan the QR to start, scan again when done. Keep this card with the garment.</div>
    </div>
  );
}
