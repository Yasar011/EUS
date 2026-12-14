import { motion } from 'framer-motion';
import type { ReactNode } from 'react';
import { en } from '../i18n/en';
import type { StockLevel } from '../types';

export function cx(...c: (string | false | undefined | null)[]) {
  return c.filter(Boolean).join(' ');
}

export function Check({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" className={className} aria-hidden>
      <path d="M5 10.5l3.2 3.2L15 7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** A text choice: white, a hairline border, charcoal when chosen. No badges. */
export function ChoiceCard({
  selected, disabled, onClick, children, className, reason, testId, bare,
}: {
  selected?: boolean; disabled?: boolean; onClick?: () => void; children: ReactNode; className?: string; reason?: string; testId?: string;
  /** Image tiles: no border at all, like the shop's product grid. */
  bare?: boolean;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      aria-pressed={selected}
      aria-disabled={disabled}
      onClick={disabled ? undefined : onClick}
      className={cx(
        'group relative w-full text-left transition-[border-color,color] duration-300',
        bare ? 'flex flex-col self-start' : 'flex min-h-[56px] flex-col justify-start border bg-white',
        !bare && (selected ? 'border-ink' : 'border-rule hover:border-line'),
        disabled && 'cursor-not-allowed text-ink/35',
        className,
      )}
    >
      {children}
      {disabled && reason && <span className="mt-1 block pl-[92px] text-[12px] [block pl-[92px] text-[12px]:only-child]:pl-1 text-ink/60">{reason}</span>}
    </button>
  );
}

/** Product tile, as on the shop: photo on studio grey, a small caption beneath. */
export function ImageTile({ image, title, meta, note, selected, onClick, testId }: {
  image: string; title: string; meta?: string; note?: string; selected?: boolean; onClick?: () => void; testId?: string;
}) {
  return (
    <ChoiceCard bare selected={selected} onClick={onClick} testId={testId}>
      <div className={cx('relative aspect-[4/5] overflow-hidden bg-studio outline outline-1 -outline-offset-1 transition-[outline-color] duration-300', selected ? 'outline-ink' : 'outline-transparent')}>
        <img src={image} alt="" className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.02]" loading="lazy" />
      </div>
      <div className="px-1 pt-3 pb-1">
        <div className={cx('text-[14px] text-ink', selected && 'underline decoration-1 underline-offset-[5px]')}>{title}</div>
        {meta && <div className="mt-0.5 text-[14px] text-ink/75">{meta}</div>}
        {note && <div className="mt-0.5 text-[12px] text-ink/55">{note}</div>}
      </div>
    </ChoiceCard>
  );
}

/** A button, drawn as a button: round, with four holes. */
export function ButtonChip({ hex, size = 34 }: { hex: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 34 34" className="shrink-0" aria-hidden>
      <circle cx="17" cy="17" r="15.5" fill={hex} stroke="rgba(0,0,0,.25)" />
      <circle cx="17" cy="17" r="11" fill="none" stroke="rgba(0,0,0,.18)" />
      {[[13.5, 13.5], [20.5, 13.5], [13.5, 20.5], [20.5, 20.5]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="1.6" fill="rgba(0,0,0,.35)" />)}
    </svg>
  );
}

const dotStyle: Record<StockLevel, string> = { in: 'bg-ink/35', low: 'bg-ochre', out: 'bg-line' };

export function StockBadge({ level, extra }: { level: StockLevel; extra?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-1.5 text-[12px] text-ink/60', level === 'out' && 'text-ink/45')}>
      <span className={cx('h-1.5 w-1.5 rounded-full', dotStyle[level])} />
      {en.stockLevel[level]}
      {extra && <span className="font-normal text-ink/60 no-underline">({extra})</span>}
    </span>
  );
}

export function StepHeading({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="font-serif text-[30px] leading-[1.15] text-ink md:text-[34px]">{title}</h1>
        {subtitle && <p className="mt-1.5 max-w-[60ch] text-[14px] text-ink/70">{subtitle}</p>}
      </div>
      {children}
    </div>
  );
}

export function PrimaryButton({ children, disabled, onClick, testId, type = 'button' }: { children: ReactNode; disabled?: boolean; onClick?: () => void; testId?: string; type?: 'button' | 'submit' }) {
  return (
    <motion.button
      type={type}
      data-testid={testId}
      whileTap={disabled ? undefined : { scale: 0.97 }}
      disabled={disabled}
      onClick={onClick}
      className="min-h-[46px] min-w-[150px] bg-ink px-8 text-[14px] tracking-[0.07em] text-white transition-colors duration-300 hover:bg-black disabled:cursor-not-allowed disabled:bg-[#cfcfcf] disabled:text-white"
    >
      {children}
    </motion.button>
  );
}

export function GhostButton({ children, onClick, testId }: { children: ReactNode; onClick?: () => void; testId?: string }) {
  return (
    <button
      type="button"
      data-testid={testId}
      onClick={onClick}
      className="min-h-[46px] border border-ink bg-transparent px-7 text-[14px] tracking-[0.07em] text-ink transition-colors duration-300 hover:bg-ink hover:text-white"
    >
      {children}
    </button>
  );
}

/** Fabric swatch: a clean square of cloth, weave tinted with the colour. */
export function Swatch({ hex, weave, size = 56, className }: { hex: string; weave?: string; size?: number; className?: string }) {
  return (
    <span
      className={cx('block shrink-0 shadow-[inset_0_0_0_1px_rgba(0,0,0,.06)]', className)}
      style={{
        ...(size ? { width: size, height: size } : {}), backgroundColor: hex,
        backgroundImage: weave ? `url(${weave})` : undefined,
        backgroundSize: '64px', backgroundBlendMode: 'multiply',
      }}
    />
  );
}
