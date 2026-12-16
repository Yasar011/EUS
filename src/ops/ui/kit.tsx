// Shared pieces for the factory screens: quiet, white, hairlines, like the studio.
import jsQR from 'jsqr';
import { type LucideIcon, Camera, CircleAlert, CircleCheck, Clock, Keyboard, TriangleAlert, X } from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cx } from '../../components/ui';

export { cx };

export const STATUS = { good: '#0aac23', warning: '#fbb315', critical: '#dc3c3d' } as const;

export function PageHead({ title, sub, actions }: { title: string; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4 lg:pr-[150px]">
      <div>
        <h1 className="font-sans font-semibold tracking-[-0.02em] text-[30px] leading-[1.05] text-ink md:text-[36px]">{title}</h1>
        {sub && <p className="mt-1.5 text-[14px] text-ink/65">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** A white card on the grey workspace. */
export function Section({ title, aside, children, className, icon, accent }: {
  title?: string; aside?: ReactNode; children: ReactNode; className?: string; icon?: ReactNode; accent?: string;
}) {
  return (
    <section data-anim="card" className={cx('rounded-xl border border-[#ebe9e4] bg-white p-5 shadow-[0_1px_2px_rgba(30,25,10,.04)]', className)}
      style={accent ? { borderTop: `3px solid ${accent}` } : undefined}>
      {(title || aside) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          {title && <h2 className="flex items-center gap-2 text-[15px] font-medium text-ink">{icon}{title}</h2>}
          {aside && <div className="text-[13px] text-ink/60">{aside}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'solid' | 'line' | 'text' | 'brand' | 'danger'; size?: 'sm' | 'md' | 'lg'; testId?: string };
export function Btn({ variant = 'line', size = 'md', className, testId, children, ...rest }: BtnProps) {
  return (
    <button
      type="button"
      data-testid={testId}
      {...rest}
      className={cx(
        'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-[14px] tracking-[0.01em] transition-colors disabled:cursor-not-allowed disabled:opacity-45',
        size === 'md' && 'h-11 px-5', size === 'sm' && 'h-9 px-3.5 text-[13px]', size === 'lg' && 'h-14 px-6 text-[16px]',
        variant === 'solid' && 'bg-ink text-white hover:bg-black',
        variant === 'brand' && 'bg-brand text-ink hover:bg-[#e8b600]',
        variant === 'danger' && 'bg-[#dc3c3d] text-white hover:bg-[#c22f30]',
        variant === 'line' && 'border border-line bg-white text-ink hover:border-ink',
        variant === 'text' && 'px-1 text-ink underline-offset-4 hover:underline',
        className,
      )}
    >
      {children}
    </button>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[13px] text-ink/70">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[12px] text-ink/50">{hint}</span>}
    </label>
  );
}
const box = 'rounded-lg border border-line bg-white px-3 text-[15px] text-ink outline-none focus:border-ink';
export const inputCls = `${box} h-11 w-full`;
/** Same box, sized to its content (selects and short inputs in a row). */
export const inputAuto = `${box} h-11`;
/** A small select in a table row. */
export const inputSmall = `${box} h-9 !text-[13px]`;
export const textareaCls = `${box} w-full py-2`;

/** A KPI card: coloured icon tile, big number, a short note. */
export function Stat({ label, value, note, tone, testId, icon: Icon, color = '#3f3f3f', trend }: {
  label: string; value: ReactNode; note?: ReactNode; tone?: 'critical' | 'warning' | 'good'; testId?: string;
  icon?: LucideIcon; color?: string;
  /** Change against the previous period, in %; `upIsGood` false for things like late orders. */
  trend?: { pct: number | null; label: string; upIsGood?: boolean };
}) {
  const c = tone === 'critical' ? STATUS.critical : tone === 'warning' ? '#e09b00' : tone === 'good' ? '#0a9a20' : color;
  return (
    <div data-anim="card" className="rounded-xl border border-[#ebe9e4] bg-white p-4 shadow-[0_1px_2px_rgba(30,25,10,.04)]" data-testid={testId}>
      <div className="flex items-center justify-between gap-2">
        <div className="text-[13px] text-ink/65">{label}</div>
        {Icon && (
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg" style={{ background: `${c}1f` }}>
            <Icon className="h-[18px] w-[18px]" strokeWidth={1.8} style={{ color: c }} />
          </span>
        )}
      </div>
      <div className="mt-1 font-sans font-semibold tracking-[-0.02em] text-[30px] leading-none tabular-nums text-ink" data-count={typeof value === 'string' || typeof value === 'number' ? '' : undefined}>{value}</div>
      {trend && trend.pct !== null && (
        <div className="mt-2 flex items-center gap-1.5 text-[12px]">
          <span className={cx('inline-flex items-center rounded-full px-1.5 font-medium leading-[18px]', (trend.pct >= 0) === (trend.upIsGood ?? true) ? 'bg-[#e4f6e7] text-[#0a6b1a]' : 'bg-[#fdeeee] text-[#b12a2a]')}>
            {trend.pct >= 0 ? '▲' : '▼'} {Math.abs(trend.pct)}%
          </span>
          <span className="text-ink/55">{trend.label}</span>
        </div>
      )}
      {note && (
        <div className="mt-2 flex items-center gap-1.5 text-[12px] text-ink/60">
          {tone === 'critical' && <CircleAlert className="h-3.5 w-3.5" style={{ color: STATUS.critical }} aria-hidden />}
          {tone === 'warning' && <TriangleAlert className="h-3.5 w-3.5" style={{ color: '#b07d00' }} aria-hidden />}
          {note}
        </div>
      )}
    </div>
  );
}

/** A department or stage chip in its own colour. */
export function StageChip({ label, color }: { label: string; color: string }) {
  return (
    <span className="inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-[12px] text-ink" style={{ background: `${color}22` }}>
      <span className="h-2 w-2 rounded-full" style={{ background: color }} aria-hidden />{label}
    </span>
  );
}

/** A round initial for a person, in their department colour. */
export function Avatar({ name, color = '#3f3f3f', size = 36 }: { name: string; color?: string; size?: number }) {
  return (
    <span className="grid shrink-0 place-items-center rounded-full font-medium text-white" style={{ width: size, height: size, background: color, fontSize: size * 0.4 }} aria-hidden>
      {name.trim().charAt(0).toUpperCase()}
    </span>
  );
}

/** Late / at risk / on track: a colour with an icon and a word, never colour alone. */
export function StateTag({ state }: { state: 'late' | 'risk' | 'ok' | 'done' }) {
  const m = {
    late: { c: STATUS.critical, t: 'Late', I: CircleAlert },
    risk: { c: '#b07d00', t: 'At risk', I: TriangleAlert },
    ok: { c: '#5d5d5d', t: 'On track', I: Clock },
    done: { c: '#0a7d1d', t: 'Done', I: CircleCheck },
  }[state];
  return (
    <span className="inline-flex items-center gap-1 text-[12px]" style={{ color: m.c }}>
      <m.I className="h-3.5 w-3.5" aria-hidden />{m.t}
    </span>
  );
}

export function Pill({ children, tone = 'plain' }: { children: ReactNode; tone?: 'plain' | 'brand' | 'dark' }) {
  return (
    <span className={cx('inline-flex h-6 items-center rounded-full px-2.5 text-[12px]',
      tone === 'plain' && 'bg-[#f3f2f0] text-ink/80', tone === 'brand' && 'bg-brand text-ink', tone === 'dark' && 'bg-ink text-white')}>
      {children}
    </span>
  );
}

/** A side sheet for details and forms. */
export function Sheet({ open, onClose, title, children, wide, testId }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean; testId?: string }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[70] flex justify-end bg-black/25" onClick={onClose} data-testid={testId}>
      <div role="dialog" aria-modal aria-label={title} onClick={(e) => e.stopPropagation()}
        className={cx('flex h-full w-full flex-col bg-white shadow-[-20px_0_60px_rgba(0,0,0,.08)]', wide ? 'max-w-[860px]' : 'max-w-[520px]')}>
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-rule px-6">
          <h2 className="font-sans font-semibold tracking-[-0.02em] text-[24px] text-ink">{title}</h2>
          <button type="button" onClick={onClose} className="grid h-11 w-11 place-items-center -mr-3" aria-label="Close" data-testid="sheet-close"><X className="h-5 w-5" strokeWidth={1.4} /></button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-6">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

// ── QR ────────────────────────────────────────────────────────────

export function Qr({ text, size = 132, className, testId }: { text: string; size?: number; className?: string; testId?: string }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let live = true;
    QRCode.toDataURL(text, { margin: 1, width: size * 2, errorCorrectionLevel: 'M', color: { dark: '#111111', light: '#ffffff' } })
      .then((u) => { if (live) setSrc(u); }).catch(() => undefined);
    return () => { live = false; };
  }, [text, size]);
  return src ? <img src={src} width={size} height={size} alt={`QR code ${text}`} className={className} data-testid={testId} data-qr={text} /> : <div style={{ width: size, height: size }} className="bg-[#f3f2f0]" />;
}

/**
 * Camera QR scanner with a typing box beside it. A handheld USB/Bluetooth
 * scanner types into the box and presses Enter, so it works too.
 */
export function Scanner({ onCode, label = 'Scan a QR code', testId = 'scan' }: { onCode: (text: string) => void; label?: string; testId?: string }) {
  const [camera, setCamera] = useState(false);
  const [err, setErr] = useState('');
  const [typed, setTyped] = useState('');
  const video = useRef<HTMLVideoElement>(null);
  const last = useRef({ text: '', at: 0 });
  const cb = useRef(onCode);
  cb.current = onCode;
  const id = useId();

  useEffect(() => {
    if (!camera) return;
    let stream: MediaStream | null = null;
    let timer = 0;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        if (!video.current) return;
        video.current.srcObject = stream;
        await video.current.play();
        timer = window.setInterval(() => {
          const v = video.current;
          if (!v || !ctx || !v.videoWidth) return;
          const w = 480, h = Math.round((v.videoHeight / v.videoWidth) * w);
          canvas.width = w; canvas.height = h;
          ctx.drawImage(v, 0, 0, w, h);
          const hit = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' });
          if (hit?.data) {
            const now = Date.now();
            // The same card held in view should count once.
            if (hit.data === last.current.text && now - last.current.at < 2500) return;
            last.current = { text: hit.data, at: now };
            navigator.vibrate?.(60);
            cb.current(hit.data);
          }
        }, 220);
      } catch {
        setErr('The camera is not available here. Type the code instead, or allow the camera in Settings.');
        setCamera(false);
      }
    })();
    return () => { window.clearInterval(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, [camera]);

  return (
    <div data-testid={testId}>
      <div className="flex flex-wrap items-stretch gap-2">
        <Btn variant={camera ? 'solid' : 'line'} onClick={() => { setErr(''); setCamera((c) => !c); }} testId={`${testId}-camera`}>
          <Camera className="h-4 w-4" strokeWidth={1.5} />{camera ? 'Stop camera' : label}
        </Btn>
        <form className="flex min-w-[220px] flex-1" onSubmit={(e) => { e.preventDefault(); if (typed.trim()) { cb.current(typed.trim()); setTyped(''); } }}>
          <label htmlFor={id} className="sr-only">Type a code</label>
          <div className="flex h-11 flex-1 items-center border border-line focus-within:border-ink">
            <Keyboard className="mx-3 h-4 w-4 shrink-0 text-ink/45" strokeWidth={1.5} aria-hidden />
            <input id={id} value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Or type a code, e.g. EUD-2612-0001-1"
              autoCapitalize="characters" autoCorrect="off" spellCheck={false}
              className="h-full min-w-0 flex-1 bg-transparent pr-2 text-[14px] outline-none" data-testid={`${testId}-input`} />
          </div>
          <Btn variant="solid" type="submit" className="ml-2" testId={`${testId}-go`}>Go</Btn>
        </form>
      </div>
      {camera && (
        <div className="relative mt-3 aspect-[4/3] max-w-[420px] overflow-hidden bg-black">
          <video ref={video} playsInline muted className="h-full w-full object-cover" />
          <div className="pointer-events-none absolute inset-[18%] border-2 border-brand" aria-hidden />
        </div>
      )}
      {err && <p className="mt-2 text-[13px] text-[#9b2c1f]">{err}</p>}
    </div>
  );
}

// ── Printing ──────────────────────────────────────────────────────

/** Renders children only for printing, then prints. */
export function PrintPortal({ children, onDone, size = 'A4 portrait' }: { children: ReactNode; onDone: () => void; size?: string }) {
  useEffect(() => {
    document.body.classList.add('printing-ops');
    const style = document.createElement('style');
    style.textContent = `@media print { @page { size: ${size}; margin: 8mm; } }`;
    document.head.appendChild(style);
    const t = window.setTimeout(() => {
      // Wait for QR images to be ready before the print dialog.
      const imgs = Array.from(document.querySelectorAll<HTMLImageElement>('.ops-print img'));
      Promise.all(imgs.map((i) => (i.complete ? Promise.resolve() : new Promise((r) => { i.onload = i.onerror = () => r(null); }))))
        .then(() => { window.print(); onDone(); });
    }, 350);
    return () => { window.clearTimeout(t); document.body.classList.remove('printing-ops'); style.remove(); };
  }, [onDone, size]);
  return createPortal(<div className="ops-print">{children}</div>, document.body);
}

// ── Charts ────────────────────────────────────────────────────────

export interface Datum { label: string; value: number; note?: string; color?: string }

/**
 * One series of bars. Hover or focus a bar to read it; every value is also in
 * the table view. Thin bars, rounded at the data end, recessive axis.
 */
export function BarChart({ data, unit = '', height = 180, color = '#3f3f3f', testId, horizontal, format }: {
  data: Datum[]; unit?: string; height?: number; color?: string; testId?: string; horizontal?: boolean; format?: (n: number) => string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const max = Math.max(1, ...data.map((d) => d.value));
  const fmt = format ?? ((n: number) => `${Math.round(n * 10) / 10}${unit}`);
  const tip = hover !== null ? data[hover] : null;
  return (
    <div data-testid={testId}>
      <div className="mb-2 flex justify-end">
        <button type="button" className="text-[12px] text-ink/55 underline-offset-4 hover:underline" onClick={() => setTable((t) => !t)}>{table ? 'Show chart' : 'Show as table'}</button>
      </div>
      {table ? (
        <table className="w-full text-[13px]">
          <tbody>{data.map((d) => <tr key={d.label} className="border-b border-rule"><td className="py-1.5">{d.label}</td><td className="py-1.5 text-right tabular-nums">{fmt(d.value)}</td></tr>)}</tbody>
        </table>
      ) : horizontal ? (
        <div className="space-y-2.5">
          {data.map((d, i) => (
            <div key={d.label} className="grid grid-cols-[minmax(80px,140px)_1fr_auto] items-center gap-3 text-[13px]" tabIndex={0}
              onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}>
              <span className="flex items-center gap-2 truncate text-ink/80">{d.color && <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: d.color }} aria-hidden />}{d.label}</span>
              <span className="relative h-3">
                <span data-anim="hbar" className="absolute inset-y-0 left-0 rounded-r-[4px] transition-opacity" style={{ width: `${(d.value / max) * 100}%`, background: d.color ?? color, opacity: hover === null || hover === i ? 1 : 0.55 }} />
              </span>
              <span className="tabular-nums text-ink/80">{fmt(d.value)}</span>
            </div>
          ))}
        </div>
      ) : (
        <div className="relative">
          <div className="flex items-end gap-[2px] border-b border-[#c2c2c2]" style={{ height }}>
            {data.map((d, i) => (
              <div key={d.label + i} className="flex h-full flex-1 items-end" tabIndex={0} aria-label={`${d.label}: ${fmt(d.value)}`}
                onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}>
                <div data-anim="bar" className="mx-auto w-full max-w-[22px] rounded-t-[4px] transition-opacity" style={{ height: `${(d.value / max) * 100}%`, minHeight: d.value ? 2 : 0, background: d.color ?? color, opacity: hover === null || hover === i ? 1 : 0.55 }} />
              </div>
            ))}
          </div>
          <div className="mt-1.5 flex justify-between text-[11px] text-ink/50">
            <span>{data[0]?.label}</span><span>{data[data.length - 1]?.label}</span>
          </div>
          {tip && (
            <div className="pointer-events-none absolute -top-2 right-0 border border-rule bg-white px-3 py-2 text-[12px] shadow-sm">
              <div className="text-[15px] font-medium tabular-nums text-ink">{fmt(tip.value)}</div>
              <div className="text-ink/60">{tip.label}{tip.note ? ` · ${tip.note}` : ''}</div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export const inr = (n: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n);
export const day = (iso: string | Date) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
export const time = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

// ── Line and donut charts ─────────────────────────────────────────

/**
 * One measure over time as a line with a soft area under it. A crosshair
 * follows the pointer and snaps to the nearest day; the table view has every value.
 */
export function LineChart({ data, color = '#257de0', height = 200, format = (n: number) => String(n), testId, compare }: {
  data: Datum[]; color?: string; height?: number; format?: (n: number) => string; testId?: string;
  /** An earlier period drawn as a thin grey line for comparison (same length). */
  compare?: { label: string; data: number[] };
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth || 600));
    ro.observe(el);
    return () => ro.disconnect();
  }, [table]);
  const pad = { l: 8, r: 8, t: 12, b: 22 };
  const max = Math.max(1, ...data.map((d) => d.value), ...(compare?.data ?? []));
  const x = (i: number) => pad.l + (i / Math.max(1, data.length - 1)) * (w - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - v / max) * (height - pad.t - pad.b);
  const path = useMemo(() => data.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d.value).toFixed(1)}`).join(''), [data, w, max]); // eslint-disable-line react-hooks/exhaustive-deps
  const cmp = compare ? compare.data.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('') : '';
  const area = `${path}L${x(data.length - 1).toFixed(1)},${height - pad.b}L${x(0).toFixed(1)},${height - pad.b}Z`;
  const gid = useId().replace(/:/g, '');
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.round(((e.clientX - r.left - pad.l) / (r.width - pad.l - pad.r)) * (data.length - 1));
    setHover(Math.max(0, Math.min(data.length - 1, i)));
  };
  const tip = hover !== null ? data[hover] : null;
  return (
    <div data-testid={testId}>
      <div className="mb-2 flex items-center justify-between gap-3 text-[12px] text-ink/55">
        <span className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5"><span className="h-[2px] w-4 rounded" style={{ background: color }} />This period</span>
          {compare && <span className="inline-flex items-center gap-1.5"><span className="h-[2px] w-4 rounded bg-[#b9b7b1]" />{compare.label}</span>}
        </span>
        <button type="button" className="underline-offset-4 hover:underline" onClick={() => setTable((t) => !t)}>{table ? 'Show chart' : 'Show as table'}</button>
      </div>
      {table ? (
        <table className="w-full text-[13px]"><tbody>{data.map((d, i) => <tr key={i} className="border-b border-rule"><td className="py-1.5">{d.label}</td><td className="py-1.5 text-right tabular-nums">{format(d.value)}</td>{compare && <td className="py-1.5 text-right tabular-nums text-ink/50">{format(compare.data[i] ?? 0)}</td>}</tr>)}</tbody></table>
      ) : (
        <div ref={wrap} className="relative">
          <svg width="100%" height={height} viewBox={`0 0 ${w} ${height}`} onPointerMove={onMove} onPointerLeave={() => setHover(null)} role="img" aria-label="Trend chart" className="touch-none">
            <defs>
              <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor={color} stopOpacity="0.22" /><stop offset="100%" stopColor={color} stopOpacity="0" />
              </linearGradient>
            </defs>
            {[0.25, 0.5, 0.75].map((f) => <line key={f} x1={pad.l} x2={w - pad.r} y1={pad.t + f * (height - pad.t - pad.b)} y2={pad.t + f * (height - pad.t - pad.b)} stroke="#eeece7" />)}
            <line x1={pad.l} x2={w - pad.r} y1={height - pad.b} y2={height - pad.b} stroke="#c2c2c2" />
            {compare && <path d={cmp} fill="none" stroke="#b9b7b1" strokeWidth={1.5} strokeDasharray="4 4" />}
            <path data-anim="area" d={area} fill={`url(#${gid})`} />
            <path data-anim="line" d={path} fill="none" stroke={color} strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" />
            {hover !== null && (
              <g>
                <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={height - pad.b} stroke="#3f3f3f" strokeWidth={1} opacity={0.35} />
                <circle cx={x(hover)} cy={y(data[hover].value)} r={5} fill={color} stroke="#fff" strokeWidth={2} />
              </g>
            )}
            <text x={pad.l} y={height - 6} fontSize="11" fill="#8a8a8a">{data[0]?.label}</text>
            <text x={w - pad.r} y={height - 6} fontSize="11" fill="#8a8a8a" textAnchor="end">{data[data.length - 1]?.label}</text>
          </svg>
          {tip && (
            <div className="pointer-events-none absolute top-0 rounded-lg border border-rule bg-white px-3 py-2 text-[12px] shadow-md" style={{ left: Math.min(Math.max(0, x(hover!) - 60), w - 140) }}>
              <div className="text-[15px] font-medium tabular-nums text-ink">{format(tip.value)}</div>
              {compare && <div className="tabular-nums text-ink/55">{format(compare.data[hover!] ?? 0)} {compare.label.toLowerCase()}</div>}
              <div className="text-ink/60">{tip.label}</div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Part of a whole, up to five slices, each with its colour, name and share. */
export function Donut({ data, format = (n: number) => String(n), center, testId }: {
  data: Datum[]; format?: (n: number) => string; center?: { value: string; label: string }; testId?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const total = data.reduce((s, d) => s + d.value, 0) || 1;
  const R = 70, r = 46, C = 90;
  let a0 = -Math.PI / 2;
  const arcs = data.map((d, i) => {
    const a1 = a0 + (d.value / total) * Math.PI * 2 - (data.length > 1 ? 0.02 : 0);
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const p = (rad: number, a: number) => `${(C + rad * Math.cos(a)).toFixed(2)},${(C + rad * Math.sin(a)).toFixed(2)}`;
    const path = `M${p(R, a0)}A${R},${R} 0 ${large} 1 ${p(R, a1)}L${p(r, a1)}A${r},${r} 0 ${large} 0 ${p(r, a0)}Z`;
    const out = { path, d, i };
    a0 = a1 + (data.length > 1 ? 0.02 : 0);
    return out;
  });
  const h = hover !== null ? data[hover] : null;
  return (
    <div className="flex flex-wrap items-center gap-6" data-testid={testId}>
      <svg width={180} height={180} viewBox="0 0 180 180" role="img" aria-label="Share chart">
        {arcs.map(({ path, d, i }) => (
          <path key={i} data-anim="arc" d={path} fill={d.color ?? '#3f3f3f'} opacity={hover === null || hover === i ? 1 : 0.45}
            onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} tabIndex={0} onFocus={() => setHover(i)} onBlur={() => setHover(null)} aria-label={`${d.label}: ${format(d.value)}`} />
        ))}
        {(() => { const t = h ? `${Math.round((h.value / total) * 100)}%` : center?.value ?? ''; return <text x={C} y={C - 2} textAnchor="middle" fontSize={t.length > 6 ? 13 : 20} fontWeight="600" fill="#3f3f3f">{t}</text>; })()}
        <text x={C} y={C + 16} textAnchor="middle" fontSize="11" fill="#8a8a8a">{h ? h.label : center?.label}</text>
      </svg>
      <ul className="min-w-[160px] flex-1 space-y-2 text-[13px]">
        {data.map((d, i) => (
          <li key={d.label} className="flex items-center gap-2" onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}>
            <span className="h-3 w-3 shrink-0 rounded-sm" style={{ background: d.color }} aria-hidden />
            <span className="flex-1 text-ink/80">{d.label}</span>
            <span className="tabular-nums text-ink">{format(d.value)}</span>
            <span className="w-10 text-right tabular-nums text-ink/50">{Math.round((d.value / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
