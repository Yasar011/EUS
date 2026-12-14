// Measurements, taken by the stylist with the customer watching.
// Tap the body to jump to a measurement, record how each area should feel,
// compare with a standard size, note body shape, add photos, and have the
// customer check and sign.
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { BodyDiagram, TAPE_TIPS } from '../components/BodyDiagram';
import { GhostButton, StepHeading, cx } from '../components/ui';
import { catalogue, measurementSets } from '../data/catalogue';
import { en } from '../i18n/en';
import { useOrders } from '../store/orders';
import { useStudio } from '../store/studio';
import type { Ease, GarmentTypeId, MeasurementRecord } from '../types';

const toUnit = (cm: number, unit: 'in' | 'cm') => (unit === 'cm' ? cm : cm / 2.54);
const fmt = (n: number) => String(Math.round(n * 10) / 10);
const dateFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

function ago(iso: string) {
  const days = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 86400000));
  if (days < 1) return 'today';
  if (days < 45) return `${days} day${days === 1 ? '' : 's'} ago`;
  const months = Math.round(days / 30);
  if (months < 18) return `${months} month${months === 1 ? '' : 's'} ago`;
  return `${Math.round(months / 12)} years ago`;
}

const STYLIST_KEY = 'eos-stylist';
const readStylist = () => { try { return localStorage.getItem(STYLIST_KEY) ?? ''; } catch { return ''; } };

// ───────────── Body shape ─────────────

type ShapeGroup = { key: string; label: string; garments: GarmentTypeId[]; options: [string, string][] };
const SHAPES: ShapeGroup[] = [
  { key: 'shoulders', label: 'Shoulders', garments: ['shirt', 'jacket'], options: [['sloping', 'Sloping'], ['regular', 'Regular'], ['square', 'Square']] },
  { key: 'stance', label: 'Stance', garments: ['shirt', 'jacket', 'trouser'], options: [['upright', 'Upright'], ['regular', 'Regular'], ['forward', 'Leans forward']] },
  { key: 'stomach', label: 'Stomach', garments: ['shirt', 'jacket', 'trouser'], options: [['flat', 'Flat'], ['regular', 'Regular'], ['full', 'Full']] },
  { key: 'seat', label: 'Seat', garments: ['jacket', 'trouser'], options: [['flat', 'Flat'], ['regular', 'Regular'], ['prominent', 'Prominent']] },
];
/** Posture notes now covered by the shape pictures. */
const COVERED = /shoulder|posture|belly|seat/i;

function ShapeIcon({ group, value }: { group: string; value: string }) {
  const i = ['sloping', 'upright', 'flat'].includes(value) ? 0 : value === 'regular' ? 1 : 2;
  const s = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  if (group === 'shoulders') {
    const drop = [11, 6, 1.5][i];
    return (
      <svg viewBox="0 0 48 40" className="h-10 w-12" aria-hidden>
        <circle cx="24" cy="9" r="6" {...s} />
        <path d={`M21 15 v4 M27 15 v4 M21 19 L6 ${19 + drop} M27 19 L42 ${19 + drop} M6 ${19 + drop} V38 M42 ${19 + drop} V38`} {...s} />
      </svg>
    );
  }
  if (group === 'stance') {
    const lean = [-1.5, 2, 7][i];
    return (
      <svg viewBox="0 0 48 40" className="h-10 w-12" aria-hidden>
        <circle cx={24 + lean} cy="6" r="4.5" {...s} />
        <path d={`M${23 + lean * 0.8},11 Q${22 + lean * 0.9},22 24,27 L24,39`} {...s} />
      </svg>
    );
  }
  const x = group === 'stomach' ? [29, 33, 40][i] : [17, 13, 6][i];
  return (
    <svg viewBox="0 0 48 40" className="h-10 w-12" aria-hidden>
      {group === 'stomach'
        ? <path d={`M18 2 V38 M27 2 Q${x} 20 27 38`} {...s} />
        : <path d={`M30 2 V38 M20 2 Q${x} 24 20 38`} {...s} />}
    </svg>
  );
}

// ───────────── Photos ─────────────

async function shrink(file: File, max = 640): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * k);
    c.height = Math.round(img.height * k);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.72);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function PhotoSlot({ label, value, onChange, testId }: { label: string; value?: string; onChange: (v?: string) => void; testId: string }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="flex flex-col items-center gap-2">
      <button type="button" onClick={() => input.current?.click()} data-testid={testId}
        className="grid h-36 w-28 place-items-center overflow-hidden bg-studio text-[13px] text-ink/60 hover:text-ink">
        {value ? <img src={value} alt={label} className="h-full w-full object-cover" /> : <span className="px-2 text-center">Add {label.toLowerCase()} photo</span>}
      </button>
      <span className="text-[13px] text-ink/75">{label}{value && <> · <button type="button" className="underline" onClick={() => onChange(undefined)}>Remove</button></>}</span>
      <input ref={input} type="file" accept="image/*" capture="environment" className="hidden"
        onChange={async (e) => { const f = e.target.files?.[0]; if (f) onChange(await shrink(f)); e.target.value = ''; }} />
    </div>
  );
}

// ───────────── Signature ─────────────

function SignaturePad({ value, onChange }: { value?: string; onChange: (v?: string) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const dirty = useRef(false);

  useEffect(() => {
    const c = canvas.current!;
    const r = c.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    c.width = r.width * dpr;
    c.height = r.height * dpr;
    const ctx = c.getContext('2d')!;
    ctx.scale(dpr, dpr);
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#3f3f3f';
    if (value) {
      const img = new Image();
      img.onload = () => ctx.drawImage(img, 0, 0, r.width, r.height);
      img.src = value;
    }
    // Draw the saved signature once, on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pos = (e: RPointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top] as const;
  };
  const down = (e: RPointerEvent) => {
    canvas.current!.setPointerCapture(e.pointerId);
    drawing.current = true;
    const ctx = canvas.current!.getContext('2d')!;
    const [x, y] = pos(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
  };
  const move = (e: RPointerEvent) => {
    if (!drawing.current) return;
    const ctx = canvas.current!.getContext('2d')!;
    const [x, y] = pos(e);
    ctx.lineTo(x, y);
    ctx.stroke();
    dirty.current = true;
  };
  const up = () => {
    if (!drawing.current) return;
    drawing.current = false;
    if (dirty.current) onChange(canvas.current!.toDataURL('image/png'));
  };
  const clear = () => {
    const c = canvas.current!;
    c.getContext('2d')!.clearRect(0, 0, c.width, c.height);
    dirty.current = false;
    onChange(undefined);
  };

  return (
    <div>
      <div className="relative">
        <canvas ref={canvas} data-testid="signature" className="h-36 w-full touch-none border border-rule bg-white"
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up} aria-label="Sign here with a finger" />
        {!value && <span className="pointer-events-none absolute inset-x-0 bottom-3 text-center text-[13px] tracking-[0.12em] text-ink/35">SIGN HERE</span>}
        <span className="pointer-events-none absolute inset-x-6 bottom-9 border-b border-ink/20" />
      </div>
      {value && <button type="button" onClick={clear} className="mt-2 min-h-[40px] text-sm underline underline-offset-4">Clear signature</button>}
    </div>
  );
}

// ───────────── Progress ring ─────────────

function Ring({ done, total }: { done: number; total: number }) {
  const r = 22, c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 56 56" className="h-14 w-14 shrink-0" aria-hidden>
      <circle cx="28" cy="28" r={r} fill="none" stroke="#e4e3e1" strokeWidth="1" />
      <circle cx="28" cy="28" r={r} fill="none" stroke="#3f3f3f" strokeWidth="1.2"
        strokeDasharray={c} strokeDashoffset={c * (1 - done / total)} transform="rotate(-90 28 28)"
        style={{ transition: 'stroke-dashoffset .5s cubic-bezier(.22,1,.36,1)' }} />
      <text x="28" y="33" textAnchor="middle" fontSize="12" fill="#3f3f3f" fontFamily="Mulish, sans-serif">{done}/{total}</text>
    </svg>
  );
}

// ───────────── Step ─────────────

const EASES: [Ease, string][] = [['snug', 'Snug'], ['regular', 'Usual'], ['easy', 'Easy']];

export function MeasureStep() {
  const { selection, measure, setMeasure, setCustomer, customer } = useStudio();
  const findCustomer = useOrders((s) => s.findCustomerByPhone);
  const orders = useOrders((s) => s.orders);
  const garment = selection.garmentTypeId!;
  const set = measurementSets[garment];
  const [active, setActive] = useState(set.fields[0].key);
  const [phone, setPhone] = useState(customer.phone);
  const [lookupMsg, setLookupMsg] = useState<string>();
  const [history, setHistory] = useState<{ record: MeasurementRecord; label: string }[]>([]);
  const inputs = useRef<Record<string, HTMLInputElement | null>>({});
  // Text being typed, per field, so "38." doesn't get reformatted mid-entry.
  const [draft, setDraft] = useState<Record<string, string>>({});
  const unit = measure.unit;
  const ease = measure.ease ?? {};
  const shape = measure.shape ?? {};
  const [title, sub] = en.titles.measure;

  // Remember who is measuring on this iPad.
  useEffect(() => {
    if (!measure.measuredBy) { const s = readStylist(); if (s) setMeasure({ measuredBy: s }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const d: Record<string, string> = {};
    for (const f of set.fields) {
      const v = measure.valuesCm[f.key];
      d[f.key] = v ? fmt(toUnit(v, unit)) : '';
    }
    setDraft(d);
    // Re-format only when the unit or the source of values changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unit, measure.baseSize, measure.loadedFrom?.takenAt, set.id]);

  const update = (key: string, text: string) => {
    setDraft((d) => ({ ...d, [key]: text }));
    const n = parseFloat(text);
    const valuesCm = { ...measure.valuesCm };
    if (Number.isFinite(n) && n > 0) valuesCm[key] = Math.round((unit === 'cm' ? n : n * 2.54) * 10) / 10;
    else delete valuesCm[key];
    // A change after signing means the customer must check again.
    setMeasure({ valuesCm, signature: undefined, signedAt: undefined });
  };

  const pick = (key: string) => {
    setActive(key);
    const el = inputs.current[key];
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el?.focus({ preventScroll: true });
  };

  const load = (record: MeasurementRecord, who: string) => {
    setMeasure({
      valuesCm: { ...record.valuesCm }, posture: [...record.posture], notes: record.notes, baseSize: record.baseSize,
      ease: record.ease ? { ...record.ease } : {}, shape: record.shape ? { ...record.shape } : {},
      photos: record.photos ? { ...record.photos } : undefined,
      loadedFrom: { customerId: who, takenAt: record.takenAt }, signature: undefined, signedAt: undefined,
    });
  };

  const lookup = () => {
    const c = findCustomer(phone);
    if (!c) { setHistory([]); setLookupMsg(en.measure.notFound); return; }
    setCustomer({ name: c.name, phone: c.phone, email: c.email ?? '' });
    const past = c.measurements.filter((m) => m.garmentTypeId === garment).slice().reverse();
    const labelFor = (m: MeasurementRecord) => {
      const item = orders.flatMap((o) => o.items).find((i) => i.measurementId === m.id);
      const style = item && catalogue.styles.find((s) => s.id === item.styleId);
      return `${style?.name ?? 'Measurements'}, ${dateFmt.format(new Date(m.takenAt))}${m.measuredBy ? `, by ${m.measuredBy}` : ''}`;
    };
    setHistory(past.map((record) => ({ record, label: labelFor(record) })));
    if (past[0]) {
      load(past[0], c.id);
      const by = past[0].measuredBy ? `Measured by ${past[0].measuredBy}, ${ago(past[0].takenAt)}.` : `Measured ${ago(past[0].takenAt)}.`;
      setLookupMsg(`${en.measure.found(c.name, dateFmt.format(new Date(past[0].takenAt)))}. ${by}`);
    } else setLookupMsg(`${c.name} found, but no ${garment} measurements yet. Measure fresh.`);
  };

  const filledKeys = useMemo(() => new Set(set.fields.filter((f) => measure.valuesCm[f.key] > 0).map((f) => f.key)), [set, measure.valuesCm]);
  const filled = filledKeys.size;
  const next = set.fields.find((f) => !filledKeys.has(f.key));
  const base = measure.baseSize ? set.sizeChart[measure.baseSize] : undefined;
  const activeField = set.fields.find((f) => f.key === active) ?? set.fields[0];
  const shapes = SHAPES.filter((g) => g.garments.includes(garment));
  const otherNotes = set.postureNotes.filter((p) => !COVERED.test(p));
  const complete = filled === set.fields.length;

  const box = 'border-t border-rule pt-5';
  const label = 'text-[12px] uppercase tracking-[0.14em] text-ink/60';

  return (
    <>
      <StepHeading title={title} subtitle={sub}>
        <div className="flex gap-1" role="radiogroup" aria-label={en.measure.unit}>
          {(['in', 'cm'] as const).map((u) => (
            <button key={u} type="button" role="radio" aria-checked={unit === u} data-testid={`unit-${u}`} onClick={() => setMeasure({ unit: u })}
              className={cx('min-h-[44px] min-w-[44px] px-2 text-[14px] underline-offset-[6px]', unit === u ? 'text-ink underline decoration-1' : 'text-ink/50 hover:text-ink')}>
              {u === 'in' ? en.measure.inches : en.measure.cm}
            </button>
          ))}
        </div>
      </StepHeading>

      {/* Who and where from */}
      <div className="mb-8 grid gap-x-8 gap-y-6 md:grid-cols-2">
        <div className={box}>
          <div className={cx(label, 'mb-3')}>{en.measure.returning}</div>
          <div className="flex gap-2">
            <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="98xxxxxxxx" data-testid="lookup-phone"
              className="h-[46px] min-w-0 flex-1 border px-3 outline-none" />
            <GhostButton onClick={lookup} testId="lookup-btn">{en.measure.find}</GhostButton>
          </div>
          {lookupMsg && <p className="mt-2 text-sm text-ink/85" data-testid="lookup-msg">{lookupMsg}</p>}
          {history.length > 1 && (
            <div className="mt-3">
              <div className="mb-1 text-[13px] text-ink/70">Copy from a past order</div>
              <div className="flex flex-col gap-1.5">
                {history.map(({ record, label }) => (
                  <button key={record.id} type="button" onClick={() => load(record, measure.loadedFrom?.customerId ?? '')}
                    className={cx('min-h-[44px] border px-3 text-left text-sm', measure.loadedFrom?.takenAt === record.takenAt ? 'border-ink' : 'border-rule hover:border-line')}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
        <div className={box}>
          <div className={cx(label, 'mb-3')}>{en.measure.standard}</div>
          <div className="flex flex-wrap gap-2">
            {Object.keys(set.sizeChart).map((size) => (
              <button key={size} type="button" data-testid={`size-${size}`}
                onClick={() => setMeasure({ valuesCm: { ...set.sizeChart[size] }, baseSize: size, loadedFrom: undefined, signature: undefined, signedAt: undefined })}
                className={cx('h-11 min-w-[50px] border px-3 text-[14px]', measure.baseSize === size ? 'border-ink text-ink' : 'border-rule text-ink/70 hover:border-line')}>
                {size}
              </button>
            ))}
          </div>
          <label className="mt-3 block">
            <span className={label}>Measured by</span>
            <input value={measure.measuredBy ?? ''} placeholder="Stylist’s name" data-testid="measured-by"
              onChange={(e) => { setMeasure({ measuredBy: e.target.value }); try { localStorage.setItem(STYLIST_KEY, e.target.value); } catch { /* private mode */ } }}
              className="mt-2 h-11 w-full border px-3 outline-none" />
          </label>
        </div>
      </div>

      <div className={cx(box, 'grid gap-8 md:grid-cols-[210px_1fr]')}>
        {/* Tap-to-measure figure */}
        <div className="md:sticky md:top-0 md:self-start">
          <div>
            <div className="mb-1 flex items-center gap-3">
              <Ring done={filled} total={set.fields.length} />
              <div className="text-[13px] leading-snug text-ink/75" data-testid="measure-progress">
                {complete ? en.measure.done : <>{en.measure.missing(set.fields.length - filled)}{next && <><br /><button type="button" className="text-ink underline underline-offset-4" onClick={() => pick(next.key)} data-testid="next-measure">Next: {next.label}</button></>}</>}
              </div>
            </div>
            <div className="mx-auto h-[300px] md:h-[380px]">
              <BodyDiagram garment={garment} active={active} keys={set.fields.map((f) => f.key)} filled={filledKeys} next={next?.key} onPick={pick} />
            </div>
            <div className="mt-3 border-t border-rule pt-3">
              <div className="text-[14px] text-ink">{activeField.label}</div>
              <p className="mt-0.5 text-[13px] leading-snug text-ink/75" data-testid="tape-tip">{TAPE_TIPS[activeField.key] ?? activeField.hint}</p>
            </div>
          </div>
        </div>

        <div>
          <div className="grid gap-x-6 gap-y-6 sm:grid-cols-2">
            {set.fields.map((f) => {
              const cm = measure.valuesCm[f.key];
              const unusual = cm > 0 && (cm < f.min || cm > f.max);
              const diff = base && cm > 0 && base[f.key] ? cm - base[f.key] : undefined;
              const e = ease[f.key] ?? 'regular';
              return (
                <div key={f.key}>
                  <label className="block">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className={cx('text-[14px]', active === f.key ? 'text-ink' : 'text-ink/80')}>{f.label}{next?.key === f.key && active !== f.key && <span className="ml-2 text-[12px] text-ochre">next</span>}</span>
                      <span className="text-[12px] text-ink/50">{unit}</span>
                    </span>
                    <input
                      ref={(el) => { inputs.current[f.key] = el; }}
                      data-testid={`m-${f.key}`}
                      inputMode="decimal"
                      value={draft[f.key] ?? ''}
                      onFocus={() => setActive(f.key)}
                      onChange={(ev) => update(f.key, ev.target.value.replace(/[^0-9.]/g, ''))}
                      className={cx('mt-1.5 h-12 w-full border px-3 text-[17px] tabular-nums outline-none', active === f.key ? '!border-ink' : '')}
                    />
                  </label>
                  <div className="mt-1 flex min-h-[18px] items-baseline justify-between gap-2 text-[12px]">
                    <span className="text-ink/55">{f.hint}</span>
                    {diff !== undefined && (
                      <span className={cx('shrink-0 tabular-nums', Math.abs(diff) >= 4 ? 'text-ochre' : 'text-ink/60')} data-testid={`diff-${f.key}`}>
                        {Math.abs(diff) < 0.05 ? `Same as ${measure.baseSize}` : `${diff > 0 ? '+' : '−'}${fmt(toUnit(Math.abs(diff), unit))} ${unit} vs ${measure.baseSize}`}
                      </span>
                    )}
                  </div>
                  {unusual && (
                    <span className="mt-1 block text-xs text-ochre" role="alert">
                      {en.measure.unusual(fmt(toUnit(f.min, unit)), fmt(toUnit(f.max, unit)))}
                    </span>
                  )}
                  <div className="mt-1.5 flex gap-4" role="radiogroup" aria-label={`${f.label} feel`}>
                    {EASES.map(([k, label]) => (
                      <button key={k} type="button" role="radio" aria-checked={e === k} data-testid={`ease-${f.key}-${k}`}
                        onClick={() => setMeasure({ ease: { ...ease, [f.key]: k } })}
                        className={cx('min-h-[36px] text-[13px] underline-offset-[6px]', e === k ? 'text-ink underline decoration-1' : 'text-ink/45 hover:text-ink')}>
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Body shape */}
          <div className={cx(box, 'mt-10')}>
            <div className={cx(label, 'mb-4')}>{en.measure.posture}</div>
            <div className="grid gap-4 lg:grid-cols-2">
              {shapes.map((g) => (
                <div key={g.key}>
                  <div className="mb-2 text-[14px] text-ink/80">{g.label}</div>
                  <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label={g.label}>
                    {g.options.map(([v, label]) => {
                      const on = (shape[g.key] ?? 'regular') === v;
                      return (
                        <button key={v} type="button" role="radio" aria-checked={on} data-testid={`shape-${g.key}-${v}`}
                          onClick={() => setMeasure({ shape: { ...shape, [g.key]: v } })}
                          className={cx('flex min-h-[76px] flex-col items-center justify-center gap-1 border text-[12px]', on ? 'border-ink text-ink' : 'border-rule text-ink/55 hover:border-line')}>
                          <ShapeIcon group={g.key} value={v} />
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
            {otherNotes.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-2">
                {otherNotes.map((p) => {
                  const on = measure.posture.includes(p);
                  return (
                    <button key={p} type="button" aria-pressed={on}
                      onClick={() => setMeasure({ posture: on ? measure.posture.filter((x) => x !== p) : [...measure.posture, p] })}
                      className={cx('min-h-[44px] border px-4 text-[13px]', on ? 'border-ink text-ink' : 'border-rule text-ink/60 hover:border-line')}>
                      {p}
                    </button>
                  );
                })}
              </div>
            )}
            <textarea value={measure.notes} onChange={(e) => setMeasure({ notes: e.target.value })} placeholder={en.measure.notes} rows={2}
              className="mt-4 w-full border p-3 text-[14px] outline-none" />
          </div>

          {/* Photos */}
          <div className={cx(box, 'mt-10')}>
            <div className={label}>Photos for the pattern master</div>
            <p className="mb-3 mt-0.5 text-[13px] text-ink/70">Standing relaxed, in a fitted shirt. Kept with this customer’s measurements only.</p>
            <div className="flex gap-6">
              <PhotoSlot label="Front" value={measure.photos?.front} testId="photo-front" onChange={(v) => setMeasure({ photos: { ...measure.photos, front: v } })} />
              <PhotoSlot label="Side" value={measure.photos?.side} testId="photo-side" onChange={(v) => setMeasure({ photos: { ...measure.photos, side: v } })} />
            </div>
          </div>

          {/* Customer check and sign-off */}
          <div className={cx(box, 'mt-10')} data-testid="sign-off">
            <div className="font-serif text-[26px] leading-tight text-ink">Customer check</div>
            <p className="mb-3 mt-0.5 text-[13px] text-ink/70">Please read your measurements, then sign to confirm they are correct.</p>
            <table className="mb-4 w-full text-[14px] tabular-nums">
              <tbody>
                {set.fields.map((f) => (
                  <tr key={f.key} className="border-b border-rule">
                    <td className="py-2 text-ink/70">{f.label}</td>
                    <td className="py-1.5 text-right">{measure.valuesCm[f.key] ? `${fmt(toUnit(measure.valuesCm[f.key], unit))} ${unit}` : '—'}</td>
                    <td className="w-20 py-1.5 text-right text-ink/60">{(ease[f.key] ?? 'regular') === 'regular' ? '' : EASES.find(([k]) => k === ease[f.key])![1]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {complete ? (
              <>
                <SignaturePad value={measure.signature} onChange={(v) => setMeasure({ signature: v, signedAt: v ? new Date().toISOString() : undefined })} />
                {measure.signedAt && <p className="mt-1 text-[13px] text-ink/70" data-testid="signed">Signed {dateFmt.format(new Date(measure.signedAt))}{measure.measuredBy ? `, measured by ${measure.measuredBy}` : ''}.</p>}
              </>
            ) : (
              <p className="text-[13px] text-ink/60">The signature box opens once every measurement is taken.</p>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
