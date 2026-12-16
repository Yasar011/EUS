// Costing per order: the budget (standard cost) against what each order really
// cost (material issued, minutes worked, overhead), and the margin left.
import { AlertTriangle, Calculator, IndianRupee, Percent, Printer, TrendingUp } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { useAuth } from '../../auth';
import { saveRates } from '../actions';
import { costSheet, minutesWorked, type CostSheet } from '../costing';
import { DEFAULT_RATES, DEPTS, DEPT_COLOUR, DEPT_NAME, STAGE_NAME, garmentLabel, type CostRates, type Dept, type Job } from '../model';
import { useFactory } from '../live';
import { BarChart, Btn, Donut, Field, PageHead, PrintPortal, Section, Sheet, StageChip, Stat, cx, inputAuto, inr } from './kit';
import { useDashMotion } from './motion';
import { useNav } from './Workspace';

/** Cost sheets for every order, live. */
export function useCostSheets(): Record<string, CostSheet> {
  const { jobs, orders, picks, items, moves, sam, rates } = useFactory();
  return useMemo(() => {
    if (!sam) return {};
    const r = rates ?? DEFAULT_RATES;
    const mv = Object.values(moves);
    const out: Record<string, CostSheet> = {};
    Object.values(jobs).forEach((j) => {
      const o = orders[j.orderId];
      if (!o) return;
      const price = o.items[0]?.price ?? o.pricing.total;
      out[j.id] = costSheet(j, price, Object.values(picks[j.id] ?? {}), items, mv, sam, r, minutesWorked(j));
    });
    return out;
  }, [jobs, orders, picks, items, moves, sam, rates]);
}

const pct = (n: number) => `${n.toFixed(1)}%`;

export default function Costing() {
  const user = useAuth((s) => s.user)!;
  const { jobs, rates } = useFactory();
  const sheets = useCostSheets();
  const r = rates ?? DEFAULT_RATES;
  const [filter, setFilter] = useState<'all' | 'over' | 'finished' | 'open'>('all');
  const [open, setOpen] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  useDashMotion(root);

  const all = Object.entries(sheets).map(([id, c]) => ({ j: jobs[id], c })).filter((x) => x.j);
  const finished = all.filter((x) => x.c.complete);
  const rev = finished.reduce((s, x) => s + x.c.price, 0);
  const actCost = finished.reduce((s, x) => s + x.c.act.total, 0);
  const marginPct = rev ? ((rev - actCost) / rev) * 100 : 0;
  const stdAll = all.reduce((s, x) => s + x.c.std.total, 0);
  const revAll = all.reduce((s, x) => s + x.c.price, 0);
  const over = all.filter((x) => x.c.over);
  const list = all.filter((x) => (filter === 'over' ? x.c.over : filter === 'finished' ? x.c.complete : filter === 'open' ? !x.c.complete : true))
    .sort((a, b) => b.c.variance - a.c.variance);
  const byGarment = (['shirt', 'trouser', 'jacket'] as const).map((g) => {
    const xs = all.filter((x) => x.j.garment === g);
    const p = xs.reduce((s, x) => s + x.c.price, 0);
    const cst = xs.reduce((s, x) => s + (x.c.complete ? x.c.act.total : x.c.std.total), 0);
    return { label: g[0].toUpperCase() + g.slice(1), value: p ? Math.round(((p - cst) / p) * 1000) / 10 : 0, color: { shirt: '#257de0', trouser: '#00b894', jacket: '#f47230' }[g] };
  });
  const mix = finished.reduce((s, x) => ({ m: s.m + x.c.act.material, l: s.l + x.c.act.labour, o: s.o + x.c.act.overhead }), { m: 0, l: 0, o: 0 });
  const editable = user.role === 'admin' || user.role === 'founder';

  return (
    <div data-testid="costing" ref={root}>
      <PageHead title="Costing" sub="What each order should cost, what it really cost, and the margin left." />
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-5">
        <Stat label="Margin on finished orders" value={rev ? pct(marginPct) : '—'} icon={Percent} color="#008a17" tone={rev && marginPct < r.targetMarginPct ? 'warning' : 'good'} note={`Target ${r.targetMarginPct}%`} testId="cost-margin" />
        <Stat label="Revenue, finished orders" value={inr(rev)} icon={TrendingUp} color="#257de0" note={`${finished.length} orders`} />
        <Stat label="Actual cost, finished" value={inr(actCost)} icon={IndianRupee} color="#6a4ce2" />
        <Stat label="Budgeted margin, all orders" value={revAll ? pct(((revAll - stdAll) / revAll) * 100) : '—'} icon={Calculator} color="#00b894" note="Standard cost against price" />
        <Stat label="Over budget" value={over.length} icon={AlertTriangle} tone={over.length ? 'critical' : 'good'} note={`More than ${r.overrunPct}% over standard`} testId="cost-over" />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Section title="Margin by garment" aside="Actual for finished orders, budget for the rest">
          <BarChart horizontal data={byGarment} format={(n) => `${n}%`} testId="cost-by-garment" />
        </Section>
        <Section title="Where the money goes" aside="Finished orders, actual">
          <Donut data={[{ label: 'Material', value: mix.m, color: '#257de0' }, { label: 'Labour', value: mix.l, color: '#00b894' }, { label: 'Overhead', value: mix.o, color: '#f2a600' }]} format={inr} center={{ value: inr(mix.m + mix.l + mix.o), label: 'cost' }} />
        </Section>
      </div>

      <Section title={`Orders · ${list.length}`} className="mt-5" aside={
        <div className="flex gap-1">{(['all', 'over', 'open', 'finished'] as const).map((f) => (
          <button key={f} type="button" onClick={() => setFilter(f)} aria-pressed={filter === f} data-testid={`cost-filter-${f}`}
            className={cx('h-8 rounded-full px-3 text-[12px]', filter === f ? 'bg-ink text-white' : 'bg-[#f3f1ec] text-ink')}>{{ all: 'All', over: 'Over budget', open: 'In the workshop', finished: 'Finished' }[f]}</button>
        ))}</div>}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-[13px]" data-testid="cost-table">
            <thead className="text-left text-[12px] text-ink/55"><tr className="border-b border-rule">
              <th className="py-2 font-normal">Order</th><th className="font-normal">Garment</th><th className="font-normal">Where</th><th className="text-right font-normal">Price</th>
              <th className="text-right font-normal">Standard cost</th><th className="text-right font-normal">Actual so far</th><th className="text-right font-normal">Difference</th>
              <th className="text-right font-normal">Margin (budget)</th><th className="text-right font-normal">Margin (actual)</th><th className="pl-3 font-normal">Status</th>
            </tr></thead>
            <tbody>{list.map(({ j, c }) => (
              <tr key={j.id} className="cursor-pointer border-b border-rule hover:bg-[#faf9f7]" onClick={() => setOpen(j.id)} data-testid={`cost-row-${j.id}`}>
                <td className="py-2.5"><div className="tabular-nums">{j.orderId}</div><div className="text-[11px] text-ink/55">{j.customerName}</div></td>
                <td>{garmentLabel(j)}</td>
                <td><StageChip label={STAGE_NAME[j.stage]} color={DEPT_COLOUR[j.stage]} /></td>
                <td className="text-right tabular-nums">{inr(c.price)}</td>
                <td className="text-right tabular-nums">{inr(c.std.total)}</td>
                <td className="text-right tabular-nums">{inr(c.act.total)}</td>
                <td className={cx('text-right tabular-nums', c.variance > 0 ? 'text-[#c22f30]' : 'text-[#0a6b1a]')}>{c.variance > 0 ? '+' : ''}{inr(c.variance)}</td>
                <td className="text-right tabular-nums">{pct(c.marginStdPct)}</td>
                <td className={cx('text-right font-medium tabular-nums', c.complete ? (c.marginActPct < r.targetMarginPct ? 'text-[#8a6100]' : 'text-[#0a6b1a]') : 'text-ink/45')}>{c.complete ? pct(c.marginActPct) : '—'}</td>
                <td className="pl-3">{c.over ? <span className="rounded-full bg-[#fdeeee] px-2 text-[11px] leading-[20px] text-[#9b2c1f]">Over budget</span> : c.complete ? <span className="rounded-full bg-[#e4f6e7] px-2 text-[11px] leading-[20px] text-[#0a6b1a]">Closed</span> : <span className="rounded-full bg-[#f1f0ee] px-2 text-[11px] leading-[20px] text-ink/60">In progress</span>}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </Section>

      <RatesEditor editable={editable} />
      {open && sheets[open] && jobs[open] && <CostSheetSheet job={jobs[open]} c={sheets[open]} onClose={() => setOpen(null)} />}
    </div>
  );
}

function RatesEditor({ editable }: { editable: boolean }) {
  const rates = useFactory((s) => s.rates) ?? DEFAULT_RATES;
  const [d, setD] = useState<CostRates | null>(null);
  const r = d ?? rates;
  const [saved, setSaved] = useState(false);
  return (
    <Section title="Rates used for costing" className="mt-5" aside="Change these to match your books">
      <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-9">
        {DEPTS.map((dept) => (
          <Field key={dept} label={`${DEPT_NAME[dept]} ₹/min`}>
            <input type="number" step="0.1" value={r.labour[dept]} disabled={!editable} onChange={(e) => setD({ ...r, labour: { ...r.labour, [dept]: Number(e.target.value) } as Record<Dept, number> })} className={cx(inputAuto, 'w-full')} data-testid={`rate-${dept}`} />
          </Field>
        ))}
        <Field label="Overhead % of labour"><input type="number" value={r.overheadPct} disabled={!editable} onChange={(e) => setD({ ...r, overheadPct: Number(e.target.value) })} className={cx(inputAuto, 'w-full')} data-testid="rate-overhead" /></Field>
        <Field label="Target margin %"><input type="number" value={r.targetMarginPct} disabled={!editable} onChange={(e) => setD({ ...r, targetMarginPct: Number(e.target.value) })} className={cx(inputAuto, 'w-full')} /></Field>
        <Field label="Warn when over by %"><input type="number" value={r.overrunPct} disabled={!editable} onChange={(e) => setD({ ...r, overrunPct: Number(e.target.value) })} className={cx(inputAuto, 'w-full')} /></Field>
        {editable && <div className="flex items-end"><Btn variant="solid" disabled={!d} testId="rates-save" onClick={async () => { if (d) { await saveRates(d); setD(null); setSaved(true); window.setTimeout(() => setSaved(false), 2500); } }}>Save</Btn></div>}
      </div>
      {saved && <p className="mt-2 text-[13px] text-[#0a5d17]" role="status">Saved. Every cost sheet is updated.</p>}
    </Section>
  );
}

/** The cost sheet: standard against actual, line by line. */
export function CostSheetTable({ c }: { c: CostSheet }) {
  const groups: [string, CostSheet['lines'][number]['group']][] = [['Material', 'material'], ['Labour', 'labour'], ['Overhead', 'overhead']];
  return (
    <table className="w-full text-[13px]" data-testid="cost-sheet">
      <thead className="text-left text-[12px] text-ink/55"><tr className="border-b border-rule"><th className="py-1.5 font-normal">Line</th><th className="text-right font-normal">Standard</th><th className="text-right font-normal">Actual</th><th className="text-right font-normal">Difference</th></tr></thead>
      <tbody>
        {groups.map(([title, g]) => [
          <tr key={title}><td colSpan={4} className="pt-3 text-[12px] font-semibold uppercase tracking-[0.06em] text-ink/55">{title}</td></tr>,
          ...c.lines.filter((l) => l.group === g).map((l, i) => (
            <tr key={`${g}${i}`} className="border-b border-[#f3f1ec]">
              <td className="py-1.5">{l.label.replace(/^Labour: (\w+)/, (_, d: string) => DEPT_NAME[d as Dept] ?? d)}{l.detail && <div className="text-[11px] text-ink/50">{l.detail}</div>}</td>
              <td className="text-right tabular-nums">{inr(l.std)}</td><td className="text-right tabular-nums">{inr(l.act)}</td>
              <td className={cx('text-right tabular-nums', l.act - l.std > 0 ? 'text-[#c22f30]' : l.act - l.std < 0 ? 'text-[#0a6b1a]' : 'text-ink/40')}>{l.act - l.std > 0 ? '+' : ''}{inr(l.act - l.std)}</td>
            </tr>
          )),
        ])}
        <tr className="border-t-2 border-ink font-semibold"><td className="py-2">Total cost</td><td className="text-right tabular-nums">{inr(c.std.total)}</td><td className="text-right tabular-nums">{inr(c.act.total)}</td><td className={cx('text-right tabular-nums', c.variance > 0 ? 'text-[#c22f30]' : 'text-[#0a6b1a]')}>{c.variance > 0 ? '+' : ''}{inr(c.variance)}</td></tr>
        <tr><td className="py-1.5">Price</td><td className="text-right tabular-nums" colSpan={2}>{inr(c.price)}</td><td /></tr>
        <tr className="font-semibold"><td className="py-1.5">Margin</td><td className="text-right tabular-nums">{inr(c.marginStd)} · {pct(c.marginStdPct)}</td><td className="text-right tabular-nums">{inr(c.marginAct)} · {pct(c.marginActPct)}</td><td /></tr>
      </tbody>
    </table>
  );
}

function CostSheetSheet({ job, c, onClose }: { job: Job; c: CostSheet; onClose: () => void }) {
  const go = useNav((s) => s.go);
  const [print, setPrint] = useState(false);
  return (
    <Sheet open onClose={onClose} title={`Cost sheet · ${job.orderId}`} wide testId="cost-sheet-view">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="text-[14px] text-ink/70">{job.customerName} · {garmentLabel(job)} · {job.colourName}</div>
        <StageChip label={STAGE_NAME[job.stage]} color={DEPT_COLOUR[job.stage]} />
        {!c.complete && <span className="text-[12px] text-ink/55">Still in the workshop: the actual cost will grow.</span>}
        <div className="ml-auto flex gap-2">
          <Btn size="sm" onClick={() => setPrint(true)} testId="cost-print"><Printer className="h-3.5 w-3.5" />Print</Btn>
          <Btn size="sm" onClick={() => go('orders', job.orderId)}>Open order</Btn>
        </div>
      </div>
      <CostSheetTable c={c} />
      {print && <PrintPortal onDone={() => setPrint(false)}><div className="font-sans text-[10pt] text-black"><div className="mb-[4mm] flex justify-between border-b-2 border-black pb-[2mm]"><b className="text-[14pt] tracking-[0.2em]">EUDAEMON</b><span>Cost sheet · {job.orderId} · {garmentLabel(job)} · {job.customerName}</span></div><CostSheetTable c={c} /></div></PrintPortal>}
    </Sheet>
  );
}

/** Small summary for the order sheet. */
export function OrderCost({ job }: { job: Job }) {
  const sheets = useCostSheets();
  const [open, setOpen] = useState(false);
  const c = sheets[job.id];
  if (!c) return null;
  return (
    <Section title="Cost and margin" className="mt-5" icon={<IndianRupee className="h-4 w-4 text-[#6a4ce2]" />} aside={<Btn size="sm" onClick={() => setOpen(true)} testId="order-cost-open">Cost sheet</Btn>}>
      <div className="grid grid-cols-2 gap-3 text-[13px] md:grid-cols-4" data-testid="order-cost">
        <div><div className="text-ink/55">Standard cost</div><div className="text-[16px] font-semibold tabular-nums">{inr(c.std.total)}</div></div>
        <div><div className="text-ink/55">Actual so far</div><div className="text-[16px] font-semibold tabular-nums">{inr(c.act.total)}</div></div>
        <div><div className="text-ink/55">Margin (budget)</div><div className="text-[16px] font-semibold tabular-nums">{pct(c.marginStdPct)}</div></div>
        <div><div className="text-ink/55">Margin (actual)</div><div className={cx('text-[16px] font-semibold tabular-nums', c.over && 'text-[#c22f30]')}>{c.complete ? pct(c.marginActPct) : '—'}{c.over ? ' · over budget' : ''}</div></div>
      </div>
      {open && <CostSheetSheet job={job} c={c} onClose={() => setOpen(false)} />}
    </Section>
  );
}
