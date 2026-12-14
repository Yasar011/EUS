import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { useWide } from './useWide';
import { GhostButton, PrimaryButton, cx } from './components/ui';
import { OrdersPanel, StockPanel } from './components/Panels';
import { FabricSwatch, TechDrawings } from './components/TechSheet';
import { catalogue, settings } from './data/catalogue';
import { en } from './i18n/en';
import { formatINR, totalPrice } from './logic/pricing';
import { useProgress, stepLabel } from './store/derived';
import { useStudio } from './store/studio';
import { toast, useToast } from './store/toast';
import { ColourStep, FabricStep, GarmentStep, OptionStep, StyleStep } from './steps/ChoiceSteps';
import { ConfirmStep, DoneScreen, MeasureStep, ReviewStep } from './steps/OrderSteps';


function Header({ onStock, onOrders }: { onStock: () => void; onOrders: () => void }) {
  const reset = useStudio((s) => s.reset);
  const step = useStudio((s) => s.step);
  const [armed, setArmed] = useState(false);
  // Stock and orders are for staff; tucked away so the customer sees only their garment.
  const [staff, setStaff] = useState(false);
  const link = 'min-h-[44px] px-2 text-[14px] text-ink/80 underline-offset-4 hover:text-ink hover:underline';
  return (
    <header className="grid h-16 shrink-0 grid-cols-[1fr_auto_1fr] items-center border-b border-rule bg-cream px-4 md:px-8">
      <div className="flex items-center gap-1 md:gap-3">
        <button type="button" className={cx(link, 'text-ink/50')} onClick={() => setStaff((v) => !v)} aria-expanded={staff} data-testid="staff">{staff ? 'Close staff' : 'Staff'}</button>
        {staff && (
          <>
            <button type="button" className={link} onClick={onStock} data-testid="open-stock">{en.stock}</button>
            <button type="button" className={link} onClick={onOrders} data-testid="open-orders">{en.orders}</button>
          </>
        )}
      </div>
      <div className="text-center leading-none">
        <div className="text-[21px] font-bold tracking-[0.06em] text-ink">{en.brand}</div>
        <div className="mt-1 hidden font-serif text-[15px] italic text-ink/70 sm:block">Sales studio</div>
      </div>
      <div className="flex justify-end">
        <button
          type="button"
          className={link}
          data-testid="header-new"
          onClick={() => {
            // Two taps instead of window.confirm, which embedded viewers block.
            if (step === 'garment' || step === 'done' || armed) { setArmed(false); reset(); }
            else { setArmed(true); window.setTimeout(() => setArmed(false), 4000); }
          }}
        >
          {armed ? 'Tap again to clear' : en.newCustomer}
        </button>
      </div>
    </header>
  );
}

/** Quiet step index, like a catalogue's table of contents. */
function StepBar() {
  const { keys, index, furthest } = useProgress();
  const { goTo, selection } = useStudio();
  const pct = (index / (keys.length - 1)) * 100;
  const row = useRef<HTMLDivElement>(null);
  // Keep the current step in view when the row is wider than the screen.
  useEffect(() => {
    row.current?.querySelector('[aria-current=step]')?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }, [index]);
  return (
    <nav aria-label="Steps" className="shrink-0 bg-cream">
      <div className="no-scrollbar overflow-x-auto" ref={row}>
      <ol className="mx-auto flex w-max min-w-full justify-center gap-1 px-3 md:px-8">
        {keys.map((k, i) => {
          const reachable = i <= furthest;
          const current = i === index;
          return (
            <li key={k} className="shrink-0">
              <button
                type="button"
                data-testid={`step-${k}`}
                disabled={!reachable}
                aria-current={current ? 'step' : undefined}
                onClick={() => goTo(k)}
                className={cx(
                  'flex min-h-[44px] items-baseline gap-1.5 px-2.5 text-[13px] transition-colors',
                  current ? 'text-ink' : reachable ? 'text-ink/70 hover:text-ink' : 'text-ink/30',
                )}
              >
                <span className="font-serif text-[15px] italic">{i + 1}</span>
                <span className={cx(current && 'underline decoration-ink decoration-1 underline-offset-[6px]')}>{stepLabel(k, selection.garmentTypeId)}</span>
              </button>
            </li>
          );
        })}
      </ol>
      </div>
      <div className="h-px bg-rule" aria-hidden>
        <motion.div className="h-px bg-ochre" animate={{ width: `${pct}%` }} transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }} />
      </div>
    </nav>
  );
}

function Preview() {
  const selection = useStudio((s) => s.selection);
  const step = useStudio((s) => s.step);
  const style = catalogue.styles.find((s) => s.id === selection.styleId);
  const garment = catalogue.garmentTypes.find((g) => g.id === selection.garmentTypeId);
  const colour = catalogue.colours.find((c) => c.id === selection.colourId);
  const fabric = catalogue.fabrics.find((f) => f.id === selection.fabricId);
  const total = style ? totalPrice(catalogue, settings, selection) : 0;

  // The finished drawing is shown only at the end, on Review.
  if (step === 'review' && style) {
    return (
      <section className="relative h-full min-h-[260px] overflow-hidden bg-paper" aria-label="Technical drawing">
        <TechDrawings sel={selection} />
      </section>
    );
  }

  const image = style?.image ?? garment?.image;
  return (
    <section className="relative h-full min-h-[260px] overflow-hidden bg-studio" aria-label="Preview">
      {image
        ? <img src={image} alt={style?.name ?? garment?.name ?? ''} className="absolute inset-0 h-full w-full object-contain" />
        : <div className="grid h-full place-items-center px-8 text-center font-serif text-2xl text-ink/60">{en.previewEmpty}</div>}
      <div className="pointer-events-none absolute inset-x-0 top-0 p-5 md:p-7">
        {style && <div className="font-serif text-5xl leading-none [font-variant-numeric:lining-nums] md:text-6xl">{style.code}</div>}
        <div className="mt-2 font-serif text-xl leading-tight">{style?.name ?? garment?.name ?? ''}</div>
        {fabric && <div className="mt-1 text-sm text-ink/75">{fabric.name}{colour ? `, ${colour.name.toLowerCase()}` : ''}</div>}
      </div>
      <div className="absolute inset-x-0 bottom-0 flex items-end justify-between p-5 md:p-7">
        {colour ? <FabricSwatch sel={selection} size={68} /> : <span />}
        {style && <div className="text-right"><div className="text-[13px] text-ink/70">Price so far</div><div className="font-serif text-[28px] [font-variant-numeric:lining-nums_tabular-nums]" data-testid="live-price">{formatINR(total)}</div></div>}
      </div>
    </section>
  );
}

/** Portrait iPad / phone: a slim line with the chosen garment, never a second big picture. */
function CompactBar() {
  const selection = useStudio((s) => s.selection);
  const step = useStudio((s) => s.step);
  const style = catalogue.styles.find((s) => s.id === selection.styleId);
  const colour = catalogue.colours.find((c) => c.id === selection.colourId);
  const fabric = catalogue.fabrics.find((f) => f.id === selection.fabricId);
  if (!style || step === 'garment' || step === 'style' || step === 'review') return null;
  return (
    <div className="flex shrink-0 items-center gap-4 border-b border-rule bg-paper px-4 py-2.5 md:px-8" data-testid="compact-bar">
      <img src={style.image} alt="" className="h-14 w-10 bg-studio object-cover" />
      <div className="min-w-0 flex-1">
        <div className="truncate font-serif text-[19px] leading-tight">{style.name}</div>
        <div className="truncate text-[13px] text-ink/70">{style.code}{fabric ? `, ${fabric.name.toLowerCase()}` : ''}{colour ? ` in ${colour.name.toLowerCase()}` : ''}</div>
      </div>
      {colour && <FabricSwatch sel={selection} size={40} />}
      <div className="font-serif text-[22px] [font-variant-numeric:lining-nums_tabular-nums]" data-testid="live-price">{formatINR(totalPrice(catalogue, settings, selection))}</div>
    </div>
  );
}

function StepContent({ step }: { step: string }) {
  switch (step) {
    case 'garment': return <GarmentStep />;
    case 'style': return <StyleStep />;
    case 'fabric': return <FabricStep />;
    case 'colour': return <ColourStep />;
    case 'review': return <ReviewStep />;
    case 'measure': return <MeasureStep />;
    case 'confirm': return <ConfirmStep />;
    default: return <OptionStep stepKey={step} />;
  }
}

function Footer() {
  const { keys, index, blocked } = useProgress();
  const goTo = useStudio((s) => s.goTo);
  const step = keys[index];
  if (step === 'confirm') {
    return (
      <div className="flex items-center justify-between border-t border-rule bg-cream px-4 py-3 md:px-8">
        <GhostButton onClick={() => goTo(keys[index - 1])} testId="back">{en.back}</GhostButton>
      </div>
    );
  }
  return (
    <div className="flex items-center justify-between gap-3 border-t border-rule bg-cream px-4 py-3 md:px-8">
      {index > 0 ? <GhostButton onClick={() => goTo(keys[index - 1])} testId="back">{en.back}</GhostButton> : <span />}
      <div className="flex items-center gap-3">
        {blocked && <span className="hidden text-sm text-ink/75 sm:inline" data-testid="blocked">{blocked}</span>}
        <PrimaryButton disabled={!!blocked} onClick={() => goTo(keys[index + 1])} testId="next">
          {step === 'review' ? en.looksGood : `${en.next}`}
        </PrimaryButton>
      </div>
    </div>
  );
}

function Toasts() {
  const { toasts, dismiss } = useToast();
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex flex-col items-center gap-2 px-4" aria-live="polite">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.button
            key={t.id}
            layout
            initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12 }}
            onClick={() => dismiss(t.id)}
            data-testid="toast"
            className={cx('pointer-events-auto max-w-lg rounded-tag px-5 py-3 text-left text-sm font-medium',
              t.tone === 'error' ? 'bg-[#7a2e25] text-white' : t.tone === 'warn' ? 'bg-sand text-ink' : 'bg-ink text-white')}
          >
            {t.text}
          </motion.button>
        ))}
      </AnimatePresence>
    </div>
  );
}

function useOnline() {
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  return online;
}

export default function App() {
  const step = useStudio((s) => s.step);
  const [stockOpen, setStockOpen] = useState(false);
  const [ordersOpen, setOrdersOpen] = useState(false);
  const online = useOnline();
  const wide = useWide();

  useEffect(() => {
    if (step !== 'garment' && step !== 'done') toast(en.toast.draftRestored);
    // Only on first load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex h-[100dvh] flex-col">
        <Header onStock={() => setStockOpen(true)} onOrders={() => setOrdersOpen(true)} />
        {!online && <div className="bg-sand px-4 py-2 text-center text-sm font-medium text-ink" role="status">{en.offline}</div>}
        {step === 'done' ? (
          <main className="flex-1 overflow-y-auto px-4"><DoneScreen /></main>
        ) : (
          <>
            <StepBar />
            {!wide && <CompactBar />}
            <div className={cx('grid min-h-0 flex-1', wide ? 'grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]' : 'grid-cols-1')}>
              {wide && <Preview />}
              <div className="flex min-h-0 flex-col">
                <main className="flex-1 overflow-y-auto px-4 py-8 md:px-12">
                  <AnimatePresence mode="wait">
                    <motion.div key={step} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.22 }}>
                      <StepContent step={step} />
                    </motion.div>
                  </AnimatePresence>
                </main>
                <Footer />
              </div>
            </div>
          </>
        )}
      </div>
      <Toasts />
      <StockPanel open={stockOpen} onClose={() => setStockOpen(false)} />
      <OrdersPanel open={ordersOpen} onClose={() => setOrdersOpen(false)} />
    </MotionConfig>
  );
}
