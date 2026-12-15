import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useWide } from './useWide';
import { startSession, useAuth } from './auth';
import { startFactorySync, stopFactorySync } from './ops/live';
import { ROLE_TABS, Workspace, useNav } from './ops/ui/Workspace';
import { Login } from './Login';
import { TechPackHost } from './components/TechPack';
import { IDLE_ON_LOGIN_MS, IDLE_SIGNED_IN_MS, IntroFilm, useIdle } from './IdleIntro';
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
  // Stock and orders are for staff; tucked behind the menu so the customer sees only their garment.
  const [staff, setStaff] = useState(false);
  const signOut = useAuth((s) => s.signOut);
  const user = useAuth((s) => s.session?.user);
  const role = useAuth((s) => s.user?.role);
  useEffect(() => { document.body.classList.toggle('staff', staff); }, [staff]);
  const link = 'min-h-[44px] px-2 text-[14px] text-ink hover:underline underline-offset-4';
  return (
    <header className="relative z-30 grid h-[68px] shrink-0 grid-cols-[1fr_auto_1fr] items-center bg-white px-4 md:px-9">
      <div className="flex items-center gap-2">
        <button type="button" className="grid h-11 w-11 place-items-center -ml-2" onClick={() => setStaff((v) => !v)} aria-expanded={staff} aria-label={staff ? 'Close staff menu' : 'Staff menu'} data-testid="staff">
          {staff
            ? <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden><path d="M4 4l12 12M16 4L4 16" stroke="#3f3f3f" strokeWidth="1.1" /></svg>
            : <svg width="22" height="16" viewBox="0 0 22 16" aria-hidden><path d="M0 1h22M0 8h22M0 15h22" stroke="#3f3f3f" strokeWidth="1.1" /></svg>}
        </button>
        {staff && (
          <div className="absolute left-4 top-[60px] z-40 flex min-w-[200px] flex-col border border-rule bg-white py-2 shadow-[0_8px_24px_rgba(0,0,0,.06)] md:left-9" role="menu">
            <button type="button" role="menuitem" className={cx(link, 'px-5 text-left')} onClick={() => { setStaff(false); onStock(); }} data-testid="open-stock">{en.stock}</button>
            <button type="button" role="menuitem" className={cx(link, 'px-5 text-left')} onClick={() => { setStaff(false); onOrders(); }} data-testid="open-orders">{en.orders}</button>
            {role && role !== 'sales' && (
              <button type="button" role="menuitem" className={cx(link, 'px-5 text-left')} onClick={() => { setStaff(false); useNav.getState().go(ROLE_TABS[role][0]); }} data-testid="back-workspace">Back to dashboard</button>
            )}
            <div className="mx-5 my-1 h-px bg-rule" />
            <button type="button" role="menuitem" className={cx(link, 'px-5 text-left text-ink/60')} onClick={signOut} data-testid="sign-out">Sign out{user ? ` (${user})` : ''}</button>
          </div>
        )}
      </div>
      <div className="select-none text-center text-[18px] font-medium leading-none tracking-[0.16em] [margin-right:-0.16em] text-ink" aria-label="Eudaemon sales studio">{en.brand}</div>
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

/** Quiet step index: plain words, the current one underlined. */
function StepBar() {
  const { keys, index, furthest } = useProgress();
  const { goTo, selection } = useStudio();
  const row = useRef<HTMLDivElement>(null);
  // Keep the current step in view when the row is wider than the screen.
  useEffect(() => {
    row.current?.querySelector('[aria-current=step]')?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }, [index]);
  return (
    <nav aria-label="Steps" className="shrink-0 border-b border-rule bg-white">
      <div className="no-scrollbar overflow-x-auto" ref={row}>
        <ol className="mx-auto flex w-max min-w-full justify-center gap-0.5 px-3 md:px-8">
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
                    'relative flex min-h-[44px] items-center px-3 text-[13px] transition-colors',
                    current ? 'text-ink' : reachable ? 'text-ink/60 hover:text-ink' : 'text-ink/25',
                  )}
                >
                  {stepLabel(k, selection.garmentTypeId)}
                  {current && <motion.span layoutId="step-line" className="absolute inset-x-3 bottom-0 h-px bg-ink" />}
                </button>
              </li>
            );
          })}
        </ol>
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
      <section className="relative h-full min-h-[260px] overflow-hidden bg-white" aria-label="Technical drawing">
        <TechDrawings sel={selection} />
      </section>
    );
  }

  const image = style?.image ?? garment?.image;
  return (
    <section className="flex h-full min-h-[260px] flex-col bg-white pl-4 md:pl-9" aria-label="Preview">
      <div className="relative min-h-0 flex-1 overflow-hidden bg-studio">
        {image
          ? <img src={image} alt={style?.name ?? garment?.name ?? ''} className="absolute inset-0 h-full w-full object-contain" />
          : <div className="grid h-full place-items-center px-8 text-center font-serif text-[26px] text-ink/55">{en.previewEmpty}</div>}
      </div>
      <div className="flex items-start justify-between gap-4 px-1 pb-5 pt-3.5">
        <div className="min-w-0">
          <div className="truncate text-[14px] text-ink">{style?.name ?? garment?.name ?? ''}</div>
          <div className="mt-0.5 flex items-center gap-2 text-[14px] text-ink/70">
            {colour && <FabricSwatch sel={selection} size={14} />}
            <span className="truncate">{fabric ? `${fabric.name}${colour ? `, ${colour.name.toLowerCase()}` : ''}` : style ? style.code : ''}</span>
          </div>
        </div>
        {style && <div className="shrink-0 text-right text-[14px] text-ink [font-variant-numeric:tabular-nums]" data-testid="live-price">{formatINR(total)}</div>}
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
    <div className="flex shrink-0 items-center gap-4 border-b border-rule bg-white px-4 py-2.5 md:px-9" data-testid="compact-bar">
      <img src={style.image} alt="" className="h-14 w-11 bg-studio object-cover" />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[14px] text-ink">{style.name}</div>
        <div className="flex items-center gap-2 truncate text-[13px] text-ink/70">{colour && <FabricSwatch sel={selection} size={12} />}{fabric ? fabric.name : style.code}{colour ? `, ${colour.name.toLowerCase()}` : ''}</div>
      </div>
      <div className="text-[14px] text-ink [font-variant-numeric:tabular-nums]" data-testid="live-price">{formatINR(totalPrice(catalogue, settings, selection))}</div>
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
      <div className="flex items-center justify-between border-t border-rule bg-white px-4 py-3 md:px-9">
        <GhostButton onClick={() => goTo(keys[index - 1])} testId="back">{en.back}</GhostButton>
      </div>
    );
  }
  return (
    <div className="flex items-center justify-between gap-3 border-t border-rule bg-white px-4 py-3 md:px-9">
      <div className="flex items-center gap-5">
        {index > 0 && <GhostButton onClick={() => goTo(keys[index - 1])} testId="back">{en.back}</GhostButton>}
        <span className="text-[13px] text-ink/50 [font-variant-numeric:tabular-nums]">{index + 1} / {keys.length}</span>
      </div>
      <div className="flex items-center gap-3">
        {blocked && <span className="hidden text-[13px] text-ink/55 sm:inline" data-testid="blocked">{blocked}</span>}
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
            className={cx('pointer-events-auto max-w-lg px-5 py-3 text-left text-[14px]',
              t.tone === 'error' ? 'bg-[#7a2e25] text-white' : t.tone === 'warn' ? 'border border-ink bg-white text-ink' : 'bg-ink text-white')}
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

// Test and staff devices can skip the film with localStorage 'eos-no-intro' = '1'.
const introAllowed = () => { try { return localStorage.getItem('eos-no-intro') !== '1'; } catch { return true; } };

export default function App() {
  const session = useAuth((s) => s.session);
  const user = useAuth((s) => s.user);
  const ready = useAuth((s) => s.ready);
  useEffect(() => { void startSession(); }, []);
  // Live factory data for whoever is signed in (the studio needs stock and order numbers too).
  useEffect(() => {
    if (!user) return;
    startFactorySync();
    return () => stopFactorySync();
  }, [user?.uid]);
  // The film plays first when the app opens, then again whenever the iPad is left alone.
  const [film, setFilm] = useState(introAllowed);
  const [idle, resetIdle] = useIdle(session ? IDLE_SIGNED_IN_MS : IDLE_ON_LOGIN_MS, !film && introAllowed());
  useEffect(() => { if (idle) setFilm(true); }, [idle]);
  const close = useCallback(() => { setFilm(false); resetIdle(); }, [resetIdle]);
  return (
    <>
      {!ready ? <Splash /> : !user ? <Login /> : user.role === 'sales' ? <Studio /> : <Workspace studio={<Studio />} />}
      {user && user.role !== 'sales' && <TechPackHost />}
      <IntroFilm open={film} onClose={close} />
    </>
  );
}

function Splash() {
  return (
    <div className="grid min-h-[100dvh] place-items-center bg-brand" role="status" aria-label="Loading">
      <div className="text-[26px] font-medium tracking-[0.16em] text-ink">EUDAEMON</div>
    </div>
  );
}

function Studio() {
  const step = useStudio((s) => s.step);
  const [stockOpen, setStockOpen] = useState(false);
  const [ordersOpen, setOrdersOpen] = useState(false);
  const online = useOnline();
  const wide = useWide();
  // The first two steps are the shop grid itself; a preview beside it would only repeat the photos.
  const showPreview = wide && step !== 'garment' && step !== 'style';

  useEffect(() => {
    if (step !== 'garment' && step !== 'done') toast(en.toast.draftRestored);
    // Only on first load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex h-[100dvh] flex-col">
        <Header onStock={() => setStockOpen(true)} onOrders={() => setOrdersOpen(true)} />
        {!online && <div className="bg-ink px-4 py-2 text-center text-[13px] text-white" role="status">{en.offline}</div>}
        {step === 'done' ? (
          <main className="flex-1 overflow-y-auto px-4"><DoneScreen /></main>
        ) : (
          <>
            <StepBar />
            {!wide && <CompactBar />}
            <div className={cx('grid min-h-0 flex-1', showPreview ? 'grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]' : 'grid-cols-1')}>
              {showPreview && <Preview />}
              <div className="flex min-h-0 flex-col">
                <main className="flex-1 overflow-y-auto px-4 pb-10 pt-8 md:px-10">
                  <AnimatePresence mode="wait">
                    <motion.div key={step} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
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
      <TechPackHost />
      <OrdersPanel open={ordersOpen} onClose={() => setOrdersOpen(false)} />
    </MotionConfig>
  );
}
