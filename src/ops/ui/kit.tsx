// Shared pieces for the factory screens: quiet, white, hairlines, like the studio.
import jsQR from 'jsqr';
import { Camera, CircleAlert, CircleCheck, Clock, Keyboard, TriangleAlert, X } from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cx } from '../../components/ui';

export { cx };

export const STATUS = { good: '#0aac23', warning: '#fbb315', critical: '#dc3c3d' } as const;

export function PageHead({ title, sub, actions }: { title: string; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="font-serif text-[32px] leading-[1.05] text-ink md:text-[38px]">{title}</h1>
        {sub && <p className="mt-1.5 text-[14px] text-ink/65">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Section({ title, aside, children, className }: { title?: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx('border-t border-rule pt-5', className)}>
      {(title || aside) && (
        <div className="mb-4 flex items-baseline justify-between gap-3">
          {title && <h2 className="text-[15px] font-medium text-ink">{title}</h2>}
          {aside && <div className="text-[13px] text-ink/60">{aside}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'solid' | 'line' | 'text'; size?: 'sm' | 'md'; testId?: string };
export function Btn({ variant = 'line', size = 'md', className, testId, children, ...rest }: BtnProps) {
  return (
    <button
      type="button"
      data-testid={testId}
      {...rest}
      className={cx(
        'inline-flex items-center justify-center gap-2 whitespace-nowrap text-[14px] tracking-[0.02em] transition-colors disabled:cursor-not-allowed disabled:opacity-45',
        size === 'md' ? 'h-11 px-5' : 'h-9 px-3.5 text-[13px]',
        variant === 'solid' && 'bg-ink text-white hover:bg-black',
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
const inputBase = 'h-11 border border-line bg-white px-3 text-[15px] text-ink outline-none focus:border-ink';
export const inputCls = `${inputBase} w-full`;
/** Same box, sized to its content (selects and short inputs in a row). */
export const inputAuto = inputBase;

export function Stat({ label, value, note, tone, testId }: { label: string; value: ReactNode; note?: ReactNode; tone?: 'critical' | 'warning'; testId?: string }) {
  return (
    <div className="border-t border-rule pt-3" data-testid={testId}>
      <div className="text-[13px] text-ink/65">{label}</div>
      <div className="mt-1 font-serif text-[34px] leading-none tabular-nums text-ink">{value}</div>
      {note && (
        <div className="mt-1.5 flex items-center gap-1.5 text-[12px] text-ink/60">
          {tone === 'critical' && <CircleAlert className="h-3.5 w-3.5" style={{ color: STATUS.critical }} aria-hidden />}
          {tone === 'warning' && <TriangleAlert className="h-3.5 w-3.5" style={{ color: '#b07d00' }} aria-hidden />}
          {note}
        </div>
      )}
    </div>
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
    <span className={cx('inline-flex h-6 items-center px-2 text-[12px]',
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
    <div className="fixed inset-0 z-50 flex justify-end bg-black/25" onClick={onClose} data-testid={testId}>
      <div role="dialog" aria-modal aria-label={title} onClick={(e) => e.stopPropagation()}
        className={cx('flex h-full w-full flex-col bg-white shadow-[-20px_0_60px_rgba(0,0,0,.08)]', wide ? 'max-w-[860px]' : 'max-w-[520px]')}>
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-rule px-6">
          <h2 className="font-serif text-[24px] text-ink">{title}</h2>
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

export interface Datum { label: string; value: number; note?: string }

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
              <span className="truncate text-ink/80">{d.label}</span>
              <span className="relative h-3">
                <span className="absolute inset-y-0 left-0 rounded-r-[4px] transition-opacity" style={{ width: `${(d.value / max) * 100}%`, background: color, opacity: hover === null || hover === i ? 1 : 0.55 }} />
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
                <div className="mx-auto w-full max-w-[22px] rounded-t-[4px] transition-opacity" style={{ height: `${(d.value / max) * 100}%`, minHeight: d.value ? 2 : 0, background: color, opacity: hover === null || hover === i ? 1 : 0.55 }} />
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
