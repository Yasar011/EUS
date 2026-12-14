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

/** A choice: a flat ivory panel, outlined in charcoal when chosen. */
export function ChoiceCard({
  selected, disabled, onClick, children, className, reason, testId,
}: {
  selected?: boolean; disabled?: boolean; onClick?: () => void; children: ReactNode; className?: string; reason?: string; testId?: string;
}) {
  return (
    <motion.button
      type="button"
      data-testid={testId}
      aria-pressed={selected}
      aria-disabled={disabled}
      onClick={disabled ? undefined : onClick}
      whileTap={disabled ? undefined : { scale: 0.985 }}
      className={cx(
        'relative w-full min-h-[56px] bg-paper text-left outline outline-1 -outline-offset-1 transition-[outline-color] duration-300',
        selected ? 'outline-ink' : 'outline-rule hover:outline-ink/40',
        disabled && 'cursor-not-allowed bg-transparent text-ink/40 hover:outline-rule',
        className,
      )}
    >
      {children}
      {selected && (
        <span className="absolute right-3 top-3 grid h-6 w-6 place-items-center rounded-full bg-ink text-white" aria-hidden>
          <Check className="h-3.5 w-3.5" />
        </span>
      )}
      {disabled && reason && <span className="mt-1 block px-4 pb-3 text-xs font-medium text-ink/75">{reason}</span>}
    </motion.button>
  );
}

const levelStyle: Record<StockLevel, string> = {
  in: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  low: 'bg-amber-50 text-amber-800 ring-amber-200',
  out: 'bg-stone-100 text-ink/60 ring-rule',
};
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

const dotStyle: Record<StockLevel, string> = { in: 'bg-[#7d8b6a]', low: 'bg-ochre', out: 'bg-rule' };

export function StockBadge({ level, extra }: { level: StockLevel; extra?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-1.5 text-xs', levelStyle[level])}>
      <span className={cx('h-1.5 w-1.5 rounded-full', dotStyle[level])} />
      {en.stockLevel[level]}
      {extra && <span className="font-normal text-ink/60 no-underline">({extra})</span>}
    </span>
  );
}

export function StepHeading({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="font-serif text-[2.1rem] font-normal leading-[1.05] tracking-[-0.01em] text-ink [font-variation-settings:'opsz'_24] font-medium md:text-[2.75rem]">{title}</h1>
        {subtitle && <p className="mt-2 max-w-[60ch] text-[15px] text-ink/75">{subtitle}</p>}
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
      className="min-h-[52px] bg-ink px-9 text-[15px] tracking-[0.07em] text-white transition-colors duration-300 hover:bg-black disabled:cursor-not-allowed disabled:bg-ink/25 disabled:text-white"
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
      className="min-h-[48px] border border-ink/70 bg-transparent px-6 text-[14px] tracking-[0.05em] text-ink transition-colors duration-300 hover:bg-ink hover:text-white"
    >
      {children}
    </button>
  );
}

/** Fabric swatch cut with pinking shears, weave tinted with the colour. */
export function Swatch({ hex, weave, size = 56, className }: { hex: string; weave?: string; size?: number; className?: string }) {
  return (
    <span
      className={cx('pinked block shrink-0', className)}
      style={{
        width: size, height: size, backgroundColor: hex,
        backgroundImage: weave ? `url(${weave})` : undefined,
        backgroundSize: '64px', backgroundBlendMode: 'multiply',
      }}
    />
  );
}
