import { useAuth } from '../auth';
import { claimStock, publishOrder } from '../ops/live';
import { useTechPack } from '../components/TechPack';
import { motion } from 'framer-motion';
import { useMemo, useState } from 'react';
import { ChoiceCard, GhostButton, PrimaryButton, StepHeading, cx } from '../components/ui';
import { catalogue, settings } from '../data/catalogue';
import { en } from '../i18n/en';
import { estimatedDelivery, formatINR, priceLines, totalPrice } from '../logic/pricing';
import { buttonsNeeded, fabricNeeded, fitKeyOf } from '../logic/stock';
import { normalizePhone, useOrders } from '../store/orders';
import { stepKeys, useStudio } from '../store/studio';
import { toast } from '../store/toast';
import { stepLabel } from '../store/derived';
import { SpecDetails, TechDrawings } from '../components/TechSheet';
import { useWide } from '../useWide';

const dateFmt = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'long' });

function Summary({ compact }: { compact?: boolean }) {
  const selection = useStudio((s) => s.selection);
  const lines = priceLines(catalogue, settings, selection);
  const total = totalPrice(catalogue, settings, selection);
  return (
    <div className="rounded-tag border border-rule bg-paper">
      <ul className="divide-y divide-stone-100">
        {lines.map((l) => (
          <li key={l.label} className={cx('flex items-baseline justify-between gap-4 px-4', compact ? 'py-2' : 'py-2.5')}>
            <span className="min-w-0">
              <span className="text-[13px] text-ink/60">{l.label}</span>
              {l.detail && <span className="ml-2 font-medium">{l.detail}</span>}
            </span>
            <span className="shrink-0 tabular-nums text-sm">{l.amount === 0 ? <span className="text-ink/45">{en.included}</span> : formatINR(l.amount)}</span>
          </li>
        ))}
      </ul>
      <div className="flex items-baseline justify-between border-t border-rule px-4 py-3">
        <span className="font-medium">{en.total}</span>
        <span data-testid="review-total" className="text-[20px] tabular-nums">{formatINR(total)}</span>
      </div>
    </div>
  );
}

export function ReviewStep() {
  const { selection, goTo } = useStudio();
  const [title, sub] = en.titles.review;
  const keys = stepKeys(selection.garmentTypeId).slice(1, stepKeys(selection.garmentTypeId).indexOf('review'));
  const delivery = estimatedDelivery(settings);
  const wide = useWide();
  return (
    <>
      <StepHeading title={title} subtitle={sub} />
      {!wide && <div className="mb-5 h-[58vh] min-h-[420px] outline outline-1 -outline-offset-1 outline-rule"><TechDrawings sel={selection} /></div>}
      <SpecDetails sel={selection} />
      <div className="mt-4"><Summary /></div>
      <div className="mt-4 flex items-center justify-between rounded-tag bg-paper px-4 py-3 ring-1 ring-rule">
        <span className="text-sm text-ink/75">{en.estDelivery}</span>
        <span className="font-medium">{dateFmt.format(delivery)}</span>
      </div>
      <div className="mt-5">
        <div className="mb-2 text-sm font-medium text-ink">{en.change}</div>
        <div className="flex flex-wrap gap-2">
          {keys.map((k) => (
            <GhostButton key={k} onClick={() => goTo(k)} testId={`change-${k}`}>{stepLabel(k, selection.garmentTypeId)}</GhostButton>
          ))}
        </div>
      </div>
    </>
  );
}

export { MeasureStep } from './MeasureStep';

export function ConfirmStep() {
  const { selection, measure, customer, setCustomer, finish, goTo } = useStudio();
  const createOrder = useOrders((s) => s.createOrder);
  const [title, sub] = en.titles.confirm;
  const [tried, setTried] = useState(false);
  const total = totalPrice(catalogue, settings, selection);
  const advance = Number(customer.advance || 0);
  const errors = useMemo(() => {
    const e: Record<string, string> = {};
    if (!customer.name.trim()) e.name = en.confirm.nameRequired;
    if (normalizePhone(customer.phone).length !== 10) e.phone = en.confirm.invalidPhone;
    if (customer.mode === 'delivery' && !customer.address.trim()) e.address = en.confirm.addressRequired;
    if (advance > total) e.advance = en.confirm.advanceTooHigh;
    return e;
  }, [customer, advance, total]);

  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setTried(true);
    if (Object.keys(errors).length || busy) return;
    const fit = fitKeyOf(catalogue, selection);
    const metres = fabricNeeded(settings, selection, fit);
    const btnOpt = catalogue.options.find((o) => o.id === selection.options.buttons);
    const buttons = buttonsNeeded(catalogue, selection);
    setBusy(true);
    // Set the stock aside on the shared database first: the last metre goes to one iPad only.
    const r = await claimStock(selection.colourId!, metres, btnOpt?.trimId, buttons).catch(() => null);
    setBusy(false);
    if (!r) { toast('No connection to the stock. Check the Wi-Fi and try again.', 'error'); return; }
    if (!r.ok) {
      toast(r.reason === 'fabric' ? en.confirm.soldOut : en.confirm.trimSoldOut, 'error');
      const gt = catalogue.garmentTypes.find((g) => g.id === selection.garmentTypeId)!;
      goTo(r.reason === 'fabric' ? 'colour' : (catalogue.optionGroups.find((g) => g.garmentTypeId === gt.id && g.key === 'buttons')?.step ?? 'review'));
      return;
    }
    const order = createOrder({
      customer: { name: customer.name.trim(), phone: customer.phone, email: customer.email.trim() || undefined },
      measurement: {
        garmentTypeId: selection.garmentTypeId!, valuesCm: measure.valuesCm, posture: measure.posture, notes: measure.notes, baseSize: measure.baseSize,
        ease: measure.ease, shape: measure.shape, photos: measure.photos, measuredBy: measure.measuredBy?.trim() || undefined,
        signature: measure.signature, signedAt: measure.signedAt,
      },
      item: {
        garmentTypeId: selection.garmentTypeId!, styleId: selection.styleId!, fabricId: selection.fabricId!, colourId: selection.colourId!,
        options: selection.options, monogram: selection.monogram?.text.trim() ? selection.monogram : undefined,
        fabricM: metres, buttons, price: total,
      },
      advancePaid: advance,
      delivery: { mode: customer.mode, promisedDate: estimatedDelivery(settings).toISOString().slice(0, 10), address: customer.mode === 'delivery' ? customer.address.trim() : undefined },
      notes: customer.notes.trim() || undefined,
      by: useAuth.getState().user?.name ?? 'Studio',
    });
    // Send it to the factory: job card, pick list for stores, stock set aside.
    const cust = useOrders.getState().customers[order.customerId];
    if (cust) publishOrder(order, cust, order.createdBy, r.codes).catch(() => toast('Saved on this iPad. It will reach the factory when the connection is back.'));
    finish(order.id);
  };

  const field = (key: keyof typeof customer, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="block">
      <span className="text-sm font-medium">{label}</span>
      <input
        data-testid={`c-${key}`}
        value={customer[key] as string}
        onChange={(e) => setCustomer({ [key]: e.target.value })}
        className={cx('mt-1 h-12 w-full rounded-tag border bg-paper px-3 outline-none focus:border-ink', tried && errors[key] ? 'border-red-400' : 'border-rule')}
        {...props}
      />
      {tried && errors[key] && <span className="mt-1 block text-xs font-medium text-red-600">{errors[key]}</span>}
    </label>
  );

  return (
    <>
      <StepHeading title={title} subtitle={sub} />
      <div className="grid gap-5 xl:grid-cols-2">
        <div className="space-y-3">
          {field('name', en.confirm.name, { autoComplete: 'name' })}
          {field('phone', en.confirm.phone, { inputMode: 'tel', autoComplete: 'tel' })}
          {field('email', en.confirm.email, { inputMode: 'email', autoComplete: 'email' })}
          <div className="grid grid-cols-2 gap-3">
            {(['pickup', 'delivery'] as const).map((m) => (
              <ChoiceCard key={m} selected={customer.mode === m} onClick={() => setCustomer({ mode: m })} className="px-4 py-3" testId={`mode-${m}`}>
                <span className="font-medium">{m === 'pickup' ? en.confirm.pickup : en.confirm.delivery}</span>
              </ChoiceCard>
            ))}
          </div>
          {customer.mode === 'delivery' && field('address', en.confirm.address)}
          {field('advance', en.confirm.advance, { inputMode: 'numeric' })}
          <label className="block">
            <span className="text-sm font-medium">{en.confirm.notes}</span>
            <textarea value={customer.notes} onChange={(e) => setCustomer({ notes: e.target.value })} rows={2}
              className="mt-1 w-full rounded-tag border border-rule bg-paper p-3 text-sm outline-none focus:border-ink" />
          </label>
        </div>
        <div className="space-y-4">
          {!measure.signature && <p className="border-l border-ink px-3 py-1 text-[13px] text-ink/75" data-testid="unsigned">The customer has not signed their measurements yet. You can still confirm, or go back to Measure.</p>}
          <Summary compact />
          <PrimaryButton onClick={submit} testId="place-order">{en.confirm.place}, {formatINR(total)}</PrimaryButton>
        </div>
      </div>
    </>
  );
}

export function DoneScreen() {
  const { lastOrderId, reset } = useStudio();
  const order = useOrders((s) => s.orders.find((o) => o.id === lastOrderId));
  const customer = useOrders((s) => (order ? s.customers[order.customerId] : undefined));
  if (!order) return null;
  const item = order.items[0];
  const style = catalogue.styles.find((s) => s.id === item.styleId)!;
  const colour = catalogue.colours.find((c) => c.id === item.colourId)!;
  const fabric = catalogue.fabrics.find((f) => f.id === item.fabricId)!;
  return (
    <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="mx-auto max-w-xl py-6 text-center" data-testid="done">
      <div className="mx-auto mb-5 h-px w-12 bg-ink" aria-hidden />
      <h1 className="font-serif text-4xl">{en.done.title}</h1>
      <p className="mt-1 text-ink/75">{en.done.subtitle}</p>
      <div className="mt-6 rounded-tag border border-rule bg-paper p-5 text-left">
        <div className="text-sm font-medium text-ink">{en.done.orderId}</div>
        <div className="font-serif text-4xl tracking-wide" data-testid="order-id">{order.id}</div>
        <div className="mt-4 grid grid-cols-2 gap-y-2 text-sm">
          <span className="text-ink/60">Customer</span><span className="font-medium">{customer?.name}, {customer?.phone}</span>
          <span className="text-ink/60">Garment</span><span className="font-medium">{style.name}</span>
          <span className="text-ink/60">Fabric</span><span className="font-medium">{fabric.name}, {colour.name}</span>
          <span className="text-ink/60">{en.estDelivery}</span><span className="font-medium">{dateFmt.format(new Date(order.delivery.promisedDate))}, {order.delivery.mode}</span>
          <span className="text-ink/60">{en.total}</span><span className="font-medium" data-testid="order-total">{formatINR(order.pricing.total)}</span>
          <span className="text-ink/60">Advance</span><span className="font-medium">{formatINR(order.pricing.advancePaid)}</span>
          <span className="text-ink/60">{en.done.balance}</span><span className="font-medium">{formatINR(order.pricing.total - order.pricing.advancePaid)}</span>
          <span className="text-ink/60">Status</span><span className="font-medium">{order.status}</span>
        </div>
      </div>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <GhostButton onClick={() => useTechPack.getState().open(order.id)} testId="open-techpack">Tech pack for production</GhostButton>
        <PrimaryButton onClick={reset} testId="new-customer">{en.done.start}</PrimaryButton>
      </div>
    </motion.div>
  );
}
