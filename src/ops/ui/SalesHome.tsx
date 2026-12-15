// The sales team's dashboard: their numbers, a big button to start an order,
// where their customers' garments are, and fabrics that have run out.
import { Banknote, CalendarCheck, PackageCheck, Plus, Ruler, ShoppingBag, TrendingUp } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { useAuth } from '../../auth';
import { useStudio } from '../../store/studio';
import { daysToDue } from '../flow';
import { DEPT_COLOUR, STAGE_NAME, garmentLabel } from '../model';
import { useFactory } from '../live';
import { BarChart, Btn, PageHead, Section, Sheet, StageChip, Stat, StateTag, day, inr } from './kit';
import { FittingsBoard, FittingsSection } from './Fittings';
import { useDashMotion } from './motion';
import { useNav } from './Workspace';

export default function SalesHome() {
  const user = useAuth((s) => s.user)!;
  const { orders, jobs, items, customers } = useFactory();
  const go = useNav((s) => s.go);
  const now = useMemo(() => new Date(), []);
  const mine = Object.values(orders).filter((o) => o.createdBy === user.name).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const sameDay = (iso: string) => new Date(iso).toDateString() === now.toDateString();
  const month = mine.filter((o) => { const d = new Date(o.createdAt); return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear(); });
  const jobOf = (orderId: string) => Object.values(jobs).find((j) => j.orderId === orderId);
  const ready = mine.map((o) => jobOf(o.id)).filter((j) => j && j.stage === 'ready');
  const out = Object.values(items).filter((i) => i.kind === 'fabric' && i.colourId && i.qty - i.reserved < 1.3).slice(0, 8);
  const days = Array.from({ length: 14 }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - 13 + i));
  const perDay = days.map((d) => ({ label: d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }), value: mine.filter((o) => new Date(o.createdAt).toDateString() === d.toDateString()).reduce((s, o) => s + o.pricing.total, 0) }));

  const [fitJob, setFitJob] = useState<string | null>(null);
  const newOrder = () => { useStudio.getState().reset(); go('studio'); };

  const root = useRef<HTMLDivElement>(null);
  useDashMotion(root);

  return (
    <div data-testid="sales-home" ref={root}>
      <PageHead title={`Hello, ${user.name.split(' ')[0]}`} sub="Your orders and customers."
        actions={<Btn variant="brand" size="lg" onClick={newOrder} testId="sales-new-order"><Plus className="h-5 w-5" />New order</Btn>} />
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Stat label="Orders today" value={mine.filter((o) => sameDay(o.createdAt)).length} icon={ShoppingBag} color="#257de0" testId="sales-today" />
        <Stat label="Orders this month" value={month.length} icon={CalendarCheck} color="#00b894" />
        <Stat label="Sales this month" value={inr(month.reduce((s, o) => s + o.pricing.total, 0))} icon={TrendingUp} color="#008a17" />
        <Stat label="Advance taken this month" value={inr(month.reduce((s, o) => s + o.pricing.advancePaid, 0))} icon={Banknote} color="#6a4ce2" />
      </div>
      <div className="mt-5 grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <Section title="Your sales, last 14 days">
          <BarChart data={perDay} color="#008a17" format={(n) => inr(n)} />
        </Section>
        <Section title={`Ready to hand over · ${ready.length}`} icon={<PackageCheck className="h-4 w-4 text-[#008a17]" />}>
          <ul className="space-y-2 text-[14px]">
            {ready.map((j) => j && (
              <li key={j.id} className="flex items-center justify-between gap-2">
                <span>{j.customerName}<span className="block text-[12px] text-ink/55">{garmentLabel(j)} · {customers[orders[j.orderId]?.customerId]?.phone ? `+91 ${customers[orders[j.orderId].customerId].phone}` : ''}</span></span>
                <StageChip label="Ready" color={DEPT_COLOUR.ready} />
              </li>
            ))}
            {!ready.length && <li className="text-ink/55">Nothing ready yet.</li>}
          </ul>
        </Section>
      </div>
      <div className="mt-5"><FittingsBoard compact /></div>
      <Section title="Your recent orders" className="mt-5">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px] text-[14px]" data-testid="sales-orders">
            <thead className="text-left text-[12px] text-ink/55"><tr className="border-b border-[#eeece7]"><th className="py-2 font-normal">Order</th><th className="font-normal">Customer</th><th className="font-normal">Garment</th><th className="font-normal">Where</th><th className="font-normal">Promised</th><th className="text-right font-normal">Total</th><th /></tr></thead>
            <tbody>
              {mine.slice(0, 12).map((o) => {
                const j = jobOf(o.id);
                const d = daysToDue(o.delivery.promisedDate, now);
                return (
                  <tr key={o.id} className="border-b border-[#f1efea]">
                    <td className="py-2.5 tabular-nums">{o.id}</td>
                    <td>{customers[o.customerId]?.name ?? ''}</td>
                    <td className="text-ink/75">{j ? garmentLabel(j) : ''}</td>
                    <td>{j && <StageChip label={STAGE_NAME[j.stage]} color={DEPT_COLOUR[j.stage]} />}</td>
                    <td><span className="tabular-nums">{day(o.delivery.promisedDate)}</span> {j && j.stage !== 'delivered' && <StateTag state={j.stage === 'ready' ? 'done' : d < 0 ? 'late' : d <= 2 ? 'risk' : 'ok'} />}</td>
                    <td className="text-right tabular-nums">{inr(o.pricing.total)}</td>
                    <td className="pl-3 text-right">{j && <Btn size="sm" onClick={() => setFitJob(j.id)} testId={`sales-fit-${j.id}`}><Ruler className="h-3.5 w-3.5" />Fittings</Btn>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!mine.length && <p className="py-6 text-center text-[14px] text-ink/55">No orders yet. Tap New order to start.</p>}
        </div>
      </Section>
      <Section title="Fabrics running out" className="mt-5" aside="Offer another colour">
        <div className="flex flex-wrap gap-2">
          {out.map((i) => <span key={i.code} className="rounded-full bg-[#fdeeee] px-3 py-1 text-[13px] text-[#9b2c1f]">{i.name} · {Math.max(0, Math.round((i.qty - i.reserved) * 10) / 10)} m</span>)}
          {!out.length && <span className="text-[14px] text-ink/55">Everything is in stock.</span>}
        </div>
      </Section>
      <Sheet open={!!fitJob && !!jobs[fitJob]} onClose={() => setFitJob(null)} title="Fittings" wide testId="sales-fit-sheet">
        {fitJob && jobs[fitJob] && <><p className="text-[14px] text-ink/65">{jobs[fitJob].customerName} · {garmentLabel(jobs[fitJob])} · {jobs[fitJob].orderId}</p><FittingsSection job={jobs[fitJob]} /></>}
      </Sheet>
    </div>
  );
}
