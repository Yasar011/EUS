// Piece-rate pay: what each floor worker earned this week from their scans,
// topped up to the daily minimum, with pay slips, approval and the rate card.
import { BadgeIndianRupee, CheckCircle2, ChevronLeft, ChevronRight, Download, Lock, Printer, Wrench } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { useAuth } from '../../auth';
import type { GarmentTypeId } from '../../types';
import { approvePayWeek, savePayRules } from '../actions';
import { useFactory } from '../live';
import { DEFAULT_RATES, DEPTS, DEPT_COLOUR, DEPT_NAME, type Dept, type PayRules } from '../model';
import { PIECE_NAME, addWeeks, payCsv, payRulesOf, payWeek, pieceRate, weekDays, weekOf, type PaySlip } from '../pay';
import { Avatar, BarChart, Btn, Field, PageHead, PrintPortal, Section, Sheet, Stat, cx, day, inputAuto, inr, time } from './kit';
import { useDashMotion } from './motion';

const GARMENTS: GarmentTypeId[] = ['shirt', 'trouser', 'jacket'];
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const hours = (m: number) => `${Math.round(m / 6) / 10} h`;

export function weekLabel(week: string) {
  const d = weekDays(week);
  const f = (s: string) => new Date(`${s}T12:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  return `${f(d[0])} – ${f(d[6])} ${d[6].slice(0, 4)}`;
}

/** Pay slips for a week, live. */
export function usePaySlips(week: string): PaySlip[] {
  const { jobs, events, workers, sam, rates, payRules } = useFactory();
  return useMemo(() => (sam ? payWeek(week, Object.values(workers), jobs, events, sam, rates ?? DEFAULT_RATES, payRulesOf(payRules)) : []),
    [week, jobs, events, workers, sam, rates, payRules]);
}

export default function Pay() {
  const user = useAuth((s) => s.user)!;
  const payWeeks = useFactory((s) => s.payWeeks);
  const [week, setWeek] = useState(() => weekOf(new Date()));
  const slips = usePaySlips(week);
  const [open, setOpen] = useState<string | null>(null);
  const [print, setPrint] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  useDashMotion(root);

  const thisWeek = weekOf(new Date());
  const approved = payWeeks[week];
  const total = slips.reduce((s, x) => s + x.pay, 0);
  const pieces = slips.reduce((s, x) => s + x.paid, 0);
  const repairs = slips.reduce((s, x) => s + x.unpaid, 0);
  const topped = slips.filter((s) => s.topUp > 0);
  const topUps = topped.reduce((s, x) => s + x.topUp, 0);
  const canApprove = (user.role === 'admin' || user.role === 'founder') && !approved && week < thisWeek;
  const slip = open ? slips.find((s) => s.worker.id === open) : undefined;

  const csv = () => {
    const blob = new Blob([payCsv(week, slips)], { type: 'text/csv' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `eos-pay-${week}.csv`; a.click();
  };

  return (
    <div data-testid="pay" ref={root}>
      <PageHead title="Pay" sub="Piece-rate pay from the scans, week by week (Monday to Sunday)." actions={
        <div className="flex flex-wrap gap-2">
          <Btn size="sm" onClick={csv} testId="pay-csv"><Download className="h-3.5 w-3.5" />Export CSV</Btn>
          <Btn size="sm" onClick={() => setPrint(true)} testId="pay-print"><Printer className="h-3.5 w-3.5" />Print pay slips</Btn>
        </div>} />

      <div className="mb-4 flex flex-wrap items-center gap-2" data-testid="pay-week-bar">
        <Btn size="sm" onClick={() => setWeek(addWeeks(week, -1))} testId="pay-prev" aria-label="Week before"><ChevronLeft className="h-4 w-4" /></Btn>
        <div className="min-w-[190px] text-center text-[16px] text-ink" data-testid="pay-week">{weekLabel(week)}</div>
        <Btn size="sm" onClick={() => setWeek(addWeeks(week, 1))} disabled={week >= thisWeek} testId="pay-next" aria-label="Week after"><ChevronRight className="h-4 w-4" /></Btn>
        {week !== thisWeek && <Btn size="sm" onClick={() => setWeek(thisWeek)}>This week</Btn>}
        <div className="ml-auto flex items-center gap-2 text-[13px]">
          {approved ? (
            <span className="flex items-center gap-1.5 rounded-full bg-[#e4f6e7] px-3 py-1 text-[#0a6b1a]" data-testid="pay-approved"><Lock className="h-3.5 w-3.5" />Approved by {approved.approvedBy} · {time(approved.approvedAt)} · {inr(approved.total)}</span>
          ) : week >= thisWeek ? (
            <span className="rounded-full bg-[#f1f0ee] px-3 py-1 text-ink/60">Week still running: approve it from Monday</span>
          ) : canApprove ? (
            <Btn variant="solid" size="sm" onClick={() => setConfirm(true)} testId="pay-approve"><CheckCircle2 className="h-4 w-4" />Approve this week</Btn>
          ) : null}
        </div>
      </div>
      {approved && approved.total !== total && (
        <p className="mb-4 rounded-xl bg-[#fff6dc] px-4 py-2.5 text-[13px] text-[#7a5a00]" data-testid="pay-changed">
          Scans for this week changed after it was approved. Approved {inr(approved.total)}; the scans now come to {inr(total)}. Pay the difference next week.
        </p>
      )}
      {msg && <p className="mb-4 text-[13px] text-[#0a5d17]" role="status">{msg}</p>}

      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Stat label="Pay for the week" value={inr(total)} icon={BadgeIndianRupee} color="#008a17" note={`${slips.length} people`} testId="pay-total" />
        <Stat label="Pieces paid" value={pieces} icon={CheckCircle2} color="#257de0" testId="pay-pieces" />
        <Stat label="Topped up to the minimum" value={inr(topUps)} icon={BadgeIndianRupee} color="#f2a600" note={`${topped.length} people earned less than the daily minimum`} testId="pay-topups" />
        <Stat label="Repairs not paid" value={repairs} icon={Wrench} color="#dc3c3d" tone={repairs ? 'warning' : 'good'} note="Sent back by QC" testId="pay-repairs" />
      </div>

      <Section title="Earned by person" className="mt-5" aside="Pieces at the piece rate, before top-up">
        <BarChart horizontal data={slips.filter((s) => s.earned > 0).map((s) => ({ label: s.worker.name, value: s.earned, color: DEPT_COLOUR[s.worker.dept as Dept] }))} format={inr} testId="pay-chart" />
      </Section>

      <Section title="Pay sheet" className="mt-5" aside="Click a person for their pay slip">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-[13px]" data-testid="pay-table">
            <thead className="text-left text-[12px] text-ink/55"><tr className="border-b border-rule">
              <th className="py-2 font-normal">Person</th><th className="text-right font-normal">Pieces</th><th className="text-right font-normal">Repairs</th>
              <th className="text-right font-normal">Time</th><th className="text-right font-normal">Earned</th><th className="text-right font-normal">Days</th>
              <th className="text-right font-normal">Minimum</th><th className="text-right font-normal">Top-up</th><th className="text-right font-normal">Pay</th>
            </tr></thead>
            <tbody>{slips.map((s) => (
              <tr key={s.worker.id} className="cursor-pointer border-b border-rule hover:bg-[#faf9f7]" onClick={() => setOpen(s.worker.id)} data-testid={`pay-row-${s.worker.id}`}>
                <td className="py-2.5"><div className="flex items-center gap-2.5"><Avatar name={s.worker.name} size={28} color={DEPT_COLOUR[s.worker.dept as Dept]} /><div>{s.worker.name}<div className="text-[11px] text-ink/50">{s.worker.id} · {DEPT_NAME[s.worker.dept as Dept]}</div></div></div></td>
                <td className="text-right tabular-nums">{s.paid}</td>
                <td className={cx('text-right tabular-nums', s.unpaid ? 'text-[#c22f30]' : 'text-ink/35')}>{s.unpaid}</td>
                <td className="text-right tabular-nums">{hours(s.minutes)}</td>
                <td className="text-right tabular-nums">{inr(s.earned)}</td>
                <td className="text-right tabular-nums">{s.days}</td>
                <td className="text-right tabular-nums text-ink/60">{inr(s.guarantee)}</td>
                <td className={cx('text-right tabular-nums', s.topUp ? 'text-[#8a6100]' : 'text-ink/35')}>{s.topUp ? `+${inr(s.topUp)}` : '—'}</td>
                <td className="text-right font-semibold tabular-nums" data-testid={`pay-amount-${s.worker.id}`}>{inr(s.pay)}</td>
              </tr>
            ))}</tbody>
            <tfoot><tr className="border-t-2 border-ink font-semibold">
              <td className="py-2.5">Total</td><td className="text-right tabular-nums">{pieces}</td><td className="text-right tabular-nums">{repairs}</td>
              <td className="text-right tabular-nums">{hours(slips.reduce((t, s) => t + s.minutes, 0))}</td><td className="text-right tabular-nums">{inr(slips.reduce((t, s) => t + s.earned, 0))}</td>
              <td /><td /><td className="text-right tabular-nums">{inr(topUps)}</td><td className="text-right tabular-nums">{inr(total)}</td>
            </tr></tfoot>
          </table>
        </div>
      </Section>

      <RateCard editable={user.role === 'admin' || user.role === 'founder'} />

      {slip && (
        <Sheet open onClose={() => setOpen(null)} title={`Pay slip · ${slip.worker.name}`} wide testId="pay-slip">
          <div className="mb-3 flex items-center gap-3">
            <div className="text-[14px] text-ink/70">{slip.worker.id} · {DEPT_NAME[slip.worker.dept as Dept]} · {weekLabel(week)}</div>
            <Btn size="sm" className="ml-auto" onClick={() => setPrint(true)} testId="pay-slip-print"><Printer className="h-3.5 w-3.5" />Print</Btn>
          </div>
          <PaySlipTable s={slip} />
        </Sheet>
      )}
      {print && (
        <PrintPortal onDone={() => setPrint(false)}>
          <div className="font-sans text-[10pt] text-black">
            {(slip ? [slip] : slips.filter((s) => s.pay > 0)).map((s, i) => (
              <div key={s.worker.id} style={{ breakBefore: i ? 'page' : undefined }}>
                <div className="mb-[4mm] flex justify-between border-b-2 border-black pb-[2mm]"><b className="text-[14pt] tracking-[0.2em]">EUDAEMON</b><span>Pay slip · {weekLabel(week)}</span></div>
                <div className="mb-[3mm] text-[12pt]">{s.worker.name} · {s.worker.id} · {DEPT_NAME[s.worker.dept as Dept]}</div>
                <PaySlipTable s={s} />
                <div className="mt-[12mm] flex justify-between text-[9pt]"><span>Signature of worker ____________________</span><span>Approved by ____________________</span></div>
              </div>
            ))}
          </div>
        </PrintPortal>
      )}
      {confirm && (
        <Sheet open onClose={() => setConfirm(false)} title="Approve this week's pay" testId="pay-confirm">
          <p className="text-[14px] text-ink/75">{weekLabel(week)}: {slips.length} people, {inr(total)} in all, {inr(topUps)} of it top-ups. Once approved, the week is locked and cannot be changed.</p>
          <div className="mt-5 flex justify-end gap-2">
            <Btn onClick={() => setConfirm(false)}>Cancel</Btn>
            <Btn variant="solid" testId="pay-confirm-yes" onClick={async () => {
              const err = await approvePayWeek(week, slips, user.name);
              setConfirm(false);
              setMsg(err ?? `Approved. ${inr(total)} for ${weekLabel(week)}.`);
            }}>Approve {inr(total)}</Btn>
          </div>
        </Sheet>
      )}
    </div>
  );
}

function PaySlipTable({ s }: { s: PaySlip }) {
  return (
    <table className="w-full text-[13px]" data-testid="pay-slip-table">
      <thead className="text-left text-[12px] text-ink/55"><tr className="border-b border-rule">
        <th className="py-1.5 font-normal">Day</th><th className="font-normal">Order</th><th className="font-normal">Garment</th><th className="font-normal">Work</th>
        <th className="text-right font-normal">Time</th><th className="text-right font-normal">Rate</th><th className="text-right font-normal">Amount</th>
      </tr></thead>
      <tbody>
        {s.pieces.length === 0 && <tr><td colSpan={7} className="py-3 text-ink/55">No pieces this week.</td></tr>}
        {s.pieces.map((p, i) => (
          <tr key={i} className="border-b border-[#f3f1ec]">
            <td className="py-1.5">{day(p.at)}</td><td className="tabular-nums">{p.orderId}</td><td>{p.style} ({p.garment})</td>
            <td className={cx(p.kind === 'repair' && p.amount === 0 && 'text-[#c22f30]')}>{DEPT_NAME[p.dept]} · {PIECE_NAME[p.kind]}{p.kind === 'repair' && p.amount === 0 ? ', not paid' : ''}</td>
            <td className="text-right tabular-nums">{p.minutes} min</td><td className="text-right tabular-nums">{inr(p.rate)}</td><td className="text-right tabular-nums">{inr(p.amount)}</td>
          </tr>
        ))}
        <tr className="border-t-2 border-ink font-semibold"><td className="py-2" colSpan={6}>Earned from {s.paid} pieces</td><td className="text-right tabular-nums">{inr(s.earned)}</td></tr>
        <tr><td className="py-1.5" colSpan={6}>Minimum for {s.days} days worked</td><td className="text-right tabular-nums">{inr(s.guarantee)}</td></tr>
        {s.topUp > 0 && <tr><td className="py-1.5" colSpan={6}>Top-up to the minimum</td><td className="text-right tabular-nums">+{inr(s.topUp)}</td></tr>}
        <tr className="text-[15px] font-semibold"><td className="py-2" colSpan={6}>Pay</td><td className="text-right tabular-nums" data-testid="pay-slip-total">{inr(s.pay)}</td></tr>
      </tbody>
    </table>
  );
}

function RateCard({ editable }: { editable: boolean }) {
  const { sam, rates, payRules } = useFactory();
  const saved = payRulesOf(payRules);
  const [d, setD] = useState<PayRules | null>(null);
  const r = d ?? saved;
  const [ok, setOk] = useState(false);
  const cost = rates ?? DEFAULT_RATES;
  const set = (g: GarmentTypeId, dept: Dept, v: string) => {
    const row = { ...(r.rates[g] ?? {}) };
    if (v === '') delete row[dept]; else row[dept] = Number(v);
    setD({ ...r, rates: { ...r.rates, [g]: row } });
  };
  return (
    <Section title="Rate card" className="mt-5" aside="₹ a piece. Empty means standard minutes x the costing rate (shown in grey).">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-[13px]" data-testid="rate-card">
          <thead className="text-left text-[12px] text-ink/55"><tr><th className="py-1.5 font-normal">Garment</th>{DEPTS.map((dp) => <th key={dp} className="font-normal">{DEPT_NAME[dp]}</th>)}</tr></thead>
          <tbody>{GARMENTS.map((g) => (
            <tr key={g}>
              <td className="py-1.5 pr-3">{cap(g)}</td>
              {DEPTS.map((dp) => (
                <td key={dp} className="pr-2">
                  <input type="number" min={0} disabled={!editable} value={r.rates[g]?.[dp] ?? ''} placeholder={sam ? String(pieceRate({ ...r, rates: {} }, sam, cost, g, dp)) : ''}
                    onChange={(e) => set(g, dp, e.target.value)} className={cx(inputAuto, 'w-full')} aria-label={`${cap(g)}, ${DEPT_NAME[dp]}, rupees a piece`} data-testid={`piece-${g}-${dp}`} />
                </td>
              ))}
            </tr>
          ))}</tbody>
        </table>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Field label="Minimum a day worked (₹)" hint="Check your state's minimum wage"><input type="number" min={0} value={r.minDaily} disabled={!editable} onChange={(e) => setD({ ...r, minDaily: Number(e.target.value) })} className={cx(inputAuto, 'w-full')} data-testid="pay-min" /></Field>
        <Field label="Alteration pays % of the rate"><input type="number" min={0} max={100} value={r.alterationPct} disabled={!editable} onChange={(e) => setD({ ...r, alterationPct: Number(e.target.value) })} className={cx(inputAuto, 'w-full')} data-testid="pay-alter" /></Field>
        <label className="flex items-center gap-2 self-end pb-3 text-[14px] text-ink">
          <input type="checkbox" checked={r.payRepairs} disabled={!editable} onChange={(e) => setD({ ...r, payRepairs: e.target.checked })} data-testid="pay-repairs-toggle" />
          Pay repairs after QC
        </label>
        {editable && <div className="flex items-end"><Btn variant="solid" disabled={!d} testId="pay-rules-save" onClick={async () => { if (d) { await savePayRules(d); setD(null); setOk(true); window.setTimeout(() => setOk(false), 2500); } }}>Save</Btn></div>}
      </div>
      {ok && <p className="mt-2 text-[13px] text-[#0a5d17]" role="status">Saved. This week's pay is worked out again; approved weeks stay as they were.</p>}
    </Section>
  );
}
