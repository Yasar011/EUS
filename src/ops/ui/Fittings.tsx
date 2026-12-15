// Fittings and alterations for made-to-measure. Book a trial or final fitting
// (or an alteration after delivery), record what happened: approved, or the
// changes area by area (take in 2 cm at the waist...). Changes send the garment
// back to the workshop with an alteration ticket; the tailor sees the list on
// the floor until QC passes it again.
import { CalendarClock, Camera, CheckCircle2, MessageCircle, Minus, Plus, Printer, Ruler, Scissors, Trash2, UserX, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useAuth } from '../../auth';
import { bookFitting, recordFitting, setFittingStatus } from '../actions';
import {
  ALTER_AREAS, ALTER_NAME, DEPTS, DEPT_COLOUR, DEPT_NAME, FITTING_NAME, STAGE_NAME, garmentLabel, qrText,
  type AlterAction, type AlterationLine, type Dept, type Fitting, type FittingType, type Job, type Role,
} from '../model';
import { useFactory } from '../live';
import { catalogue } from '../../data/catalogue';

const styleImage = (j: Job) => catalogue.styles.find((s) => s.code === j.styleCode && s.garmentTypeId === j.garment)?.image;
import { Btn, Field, PrintPortal, Qr, Section, Sheet, StageChip, Stat, cx, day, inputAuto, inputCls, textareaCls } from './kit';

export const canFit = (r: Role) => r === 'admin' || r === 'founder' || r === 'merch' || r === 'sales';

const STATUS_STYLE: Record<Fitting['status'], string> = {
  booked: 'bg-[#e3efff] text-[#1d5fb0]', done: 'bg-[#e4f6e7] text-[#0a6b1a]', 'no-show': 'bg-[#fdeeee] text-[#9b2c1f]', cancelled: 'bg-[#f1f0ee] text-ink/55',
};
const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export function fittingsOf(all: Record<string, Record<string, Fitting>>, jobId: string): Fitting[] {
  return Object.values(all[jobId] ?? {}).sort((a, b) => a.at.localeCompare(b.at));
}

/** On an order: its fittings, book one, record one. */
export function FittingsSection({ job }: { job: Job }) {
  const user = useAuth((s) => s.user)!;
  const { fittings, customers, orders } = useFactory();
  const list = fittingsOf(fittings, job.id);
  const [booking, setBooking] = useState(false);
  const [recording, setRecording] = useState<Fitting | null>(null);
  const [ticket, setTicket] = useState<Fitting | null>(null);
  const allowed = canFit(user.role);
  const phone = (customers[orders[job.orderId]?.customerId ?? '']?.phone ?? '').replace(/\D/g, '');
  return (
    <Section title={`Fittings · ${list.length}`} icon={<Ruler className="h-4 w-4 text-[#6a4ce2]" />} className="mt-5"
      aside={allowed && <Btn size="sm" variant="brand" onClick={() => setBooking(true)} testId="fit-book"><CalendarClock className="h-3.5 w-3.5" />Book fitting</Btn>}>
      {job.alteration && (
        <div className="mb-3 rounded-lg bg-[#fff1c2] px-3 py-2 text-[13px] text-[#6b4f00]" data-testid="fit-open-alteration">
          <b className="font-medium">Alteration in the workshop ({STAGE_NAME[job.stage].toLowerCase()}):</b> {job.alteration.lines.map((l) => `${l.area} ${ALTER_NAME[l.action].toLowerCase()}${l.cm ? ` ${l.cm} cm` : ''}`).join(', ')}
        </div>
      )}
      <ul className="space-y-2" data-testid="fit-list">
        {list.map((f) => (
          <li key={f.id} className="rounded-lg border border-[#ebe9e4] p-3 text-[13px]" data-testid={`fit-${f.id}`}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[14px] text-ink">{FITTING_NAME[f.type]}</span>
              <span className={cx('rounded-full px-2 text-[11px] leading-[20px]', STATUS_STYLE[f.status])}>{{ booked: 'Booked', done: f.result === 'alter' ? 'Done · alterations' : 'Done · approved', 'no-show': 'No-show', cancelled: 'Cancelled' }[f.status]}</span>
              <span className="text-ink/60">{when(f.at)}</span>
            </div>
            {f.note && <div className="mt-1 text-ink/70">{f.note}</div>}
            {f.alterations?.length ? (
              <ul className="mt-2 space-y-0.5">
                {f.alterations.map((l, i) => <li key={i} className="text-ink/85">• {l.area}: {ALTER_NAME[l.action].toLowerCase()}{l.cm ? ` ${l.cm} cm` : ''}{l.note ? ` (${l.note})` : ''}</li>)}
                <li className="text-ink/55">Sent to {DEPT_NAME[f.sendTo ?? 'sewing'].toLowerCase()} · {f.doneBy}</li>
              </ul>
            ) : null}
            {f.photos?.length ? <div className="mt-2 flex gap-2">{f.photos.map((p, i) => <img key={i} src={p} alt="" className="h-16 w-16 rounded object-cover" />)}</div> : null}
            <div className="mt-2 flex flex-wrap gap-2">
              {allowed && f.status === 'booked' && <>
                <Btn size="sm" variant="solid" onClick={() => setRecording(f)} testId={`fit-record-${f.id}`}><CheckCircle2 className="h-3.5 w-3.5" />Record fitting</Btn>
                <Btn size="sm" onClick={() => setFittingStatus(f, 'no-show')} testId={`fit-noshow-${f.id}`}><UserX className="h-3.5 w-3.5" />No-show</Btn>
                <Btn size="sm" variant="text" onClick={() => setFittingStatus(f, 'cancelled')}>Cancel</Btn>
                {phone && <a className="inline-flex h-9 items-center gap-1.5 px-1 text-[13px] text-ink underline-offset-4 hover:underline" target="_blank" rel="noopener noreferrer"
                  href={`https://wa.me/91${phone}?text=${encodeURIComponent(`Hi ${job.customerName.split(' ')[0]}, your ${FITTING_NAME[f.type].toLowerCase()} for your Eudaemon ${job.garment} is booked for ${when(f.at)} at the studio. See you then.`)}`}>
                  <MessageCircle className="h-3.5 w-3.5" />Remind on WhatsApp</a>}
              </>}
              {f.result === 'alter' && <Btn size="sm" onClick={() => setTicket(f)} testId={`fit-ticket-${f.id}`}><Printer className="h-3.5 w-3.5" />Alteration ticket</Btn>}
            </div>
          </li>
        ))}
        {!list.length && <li className="text-[13px] text-ink/55">No fittings yet. Book a trial before the garment is finished, or a final fitting when it is ready.</li>}
      </ul>
      <BookSheet job={job} open={booking} onClose={() => setBooking(false)} />
      <RecordSheet job={job} fitting={recording} onClose={() => setRecording(null)} onAltered={(f) => { setRecording(null); setTicket(f); }} />
      {ticket && <PrintPortal size="A5 portrait" onDone={() => setTicket(null)}><AlterationTicket job={job} fitting={ticket} /></PrintPortal>}
    </Section>
  );
}

export function BookSheet({ job, open, onClose }: { job: Job; open: boolean; onClose: () => void }) {
  const user = useAuth((s) => s.user)!;
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const [type, setType] = useState<FittingType>(job.stage === 'delivered' ? 'after-sale' : job.stage === 'ready' ? 'final' : 'trial');
  const [date, setDate] = useState(tomorrow);
  const [time, setTime] = useState('11:00');
  const [note, setNote] = useState('');
  if (!open) return null;
  return (
    <Sheet open onClose={onClose} title="Book a fitting" testId="fit-book-sheet">
      <p className="mb-4 text-[14px] text-ink/65">{job.customerName} · {garmentLabel(job)} · now in {STAGE_NAME[job.stage].toLowerCase()}</p>
      <div className="grid grid-cols-3 gap-2">
        {(['trial', 'final', 'after-sale'] as FittingType[]).map((t) => (
          <button key={t} type="button" onClick={() => setType(t)} aria-pressed={type === t} data-testid={`fit-type-${t}`}
            className={cx('min-h-[56px] rounded-xl border px-2 text-[13px]', type === t ? 'border-ink bg-ink text-white' : 'border-line')}>{FITTING_NAME[t]}</button>
        ))}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <Field label="Date"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} data-testid="fit-date" /></Field>
        <Field label="Time"><input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={inputCls} data-testid="fit-time" /></Field>
      </div>
      <div className="mt-3"><Field label="Note (optional)"><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. bring the shoes he will wear" className={inputCls} /></Field></div>
      <Btn variant="brand" size="lg" className="mt-5 w-full" disabled={!date || !time} testId="fit-book-save" onClick={async () => {
        await bookFitting(job, { type, at: new Date(`${date}T${time}:00`).toISOString(), note: note.trim() || undefined }, user.name);
        onClose();
      }}><CalendarClock className="h-5 w-5" />Book</Btn>
    </Sheet>
  );
}

async function shrink(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
  const s = Math.min(1, 640 / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  URL.revokeObjectURL(url);
  return c.toDataURL('image/jpeg', 0.72);
}

export function RecordSheet({ job, fitting, onClose, onAltered }: { job: Job; fitting: Fitting | null; onClose: () => void; onAltered: (f: Fitting) => void }) {
  const user = useAuth((s) => s.user)!;
  const [result, setResult] = useState<'approved' | 'alter'>('approved');
  const [lines, setLines] = useState<AlterationLine[]>([]);
  const [area, setArea] = useState('');
  const [action, setAction] = useState<AlterAction>('take-in');
  const [cm, setCm] = useState(1);
  const [lineNote, setLineNote] = useState('');
  const [to, setTo] = useState<Dept>('sewing');
  const [note, setNote] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [seen, setSeen] = useState<string | null>(null);
  if ((fitting?.id ?? null) !== seen) {
    setSeen(fitting?.id ?? null);
    setResult('approved'); setLines([]); setArea(''); setNote(''); setPhotos([]); setErr(''); setTo('sewing');
  }
  if (!fitting) return null;
  const areas = ALTER_AREAS[job.garment];
  const needsCm = action !== 'reshape' && action !== 'other';
  return (
    <Sheet open onClose={onClose} title={`Record ${FITTING_NAME[fitting.type].toLowerCase()}`} wide testId="fit-record-sheet">
      <p className="text-[14px] text-ink/65">{job.customerName} · {garmentLabel(job)} · {job.colourName} · booked {when(fitting.at)}</p>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <button type="button" onClick={() => setResult('approved')} aria-pressed={result === 'approved'} data-testid="fit-approved"
          className={cx('flex min-h-[64px] items-center justify-center gap-2 rounded-xl border-2 text-[15px]', result === 'approved' ? 'border-[#0a9a20] bg-[#e4f6e7] text-[#0a5d17]' : 'border-line')}>
          <CheckCircle2 className="h-5 w-5" />Fits well: approved
        </button>
        <button type="button" onClick={() => setResult('alter')} aria-pressed={result === 'alter'} data-testid="fit-alter"
          className={cx('flex min-h-[64px] items-center justify-center gap-2 rounded-xl border-2 text-[15px]', result === 'alter' ? 'border-[#f47230] bg-[#fff0e6] text-[#8a3a0c]' : 'border-line')}>
          <Scissors className="h-5 w-5" />Needs alterations
        </button>
      </div>

      {result === 'alter' && (
        <div className="mt-5 rounded-xl border border-[#ebe9e4] p-4">
          <div className="text-[13px] text-ink/70">Where</div>
          <div className="mt-1.5 flex flex-wrap gap-1.5" data-testid="fit-areas">
            {areas.map((a) => (
              <button key={a} type="button" onClick={() => setArea(a)} aria-pressed={area === a} data-testid={`fit-area-${a}`}
                className={cx('h-9 rounded-full px-3 text-[13px]', area === a ? 'bg-ink text-white' : 'bg-[#f3f1ec] text-ink')}>{a}</button>
            ))}
            <input value={areas.includes(area) ? '' : area} onChange={(e) => setArea(e.target.value)} placeholder="Other area" className={cx(inputAuto, 'h-9 w-32 text-[13px]')} aria-label="Other area" />
          </div>
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <Field label="Change">
              <select value={action} onChange={(e) => setAction(e.target.value as AlterAction)} className={inputAuto} data-testid="fit-action">
                {(Object.keys(ALTER_NAME) as AlterAction[]).map((a) => <option key={a} value={a}>{ALTER_NAME[a]}</option>)}
              </select>
            </Field>
            {needsCm && (
              <Field label="By (cm)">
                <div className="flex h-11 items-center rounded-lg border border-line">
                  <button type="button" className="grid h-full w-10 place-items-center" onClick={() => setCm((c) => Math.max(0.5, Math.round((c - 0.5) * 2) / 2))} aria-label="Less"><Minus className="h-4 w-4" /></button>
                  <span className="w-12 text-center tabular-nums" data-testid="fit-cm">{cm}</span>
                  <button type="button" className="grid h-full w-10 place-items-center" onClick={() => setCm((c) => Math.round((c + 0.5) * 2) / 2)} aria-label="More"><Plus className="h-4 w-4" /></button>
                </div>
              </Field>
            )}
            <div className="min-w-[160px] flex-1"><Field label="Note"><input value={lineNote} onChange={(e) => setLineNote(e.target.value)} placeholder="e.g. at the side seams" className={inputCls} /></Field></div>
            <Btn disabled={!area.trim()} testId="fit-add-line" onClick={() => { setLines((l) => [...l, { area: area.trim(), action, ...(needsCm ? { cm } : {}), ...(lineNote.trim() ? { note: lineNote.trim() } : {}) }]); setArea(''); setLineNote(''); setCm(1); }}><Plus className="h-4 w-4" />Add</Btn>
          </div>
          <ul className="mt-3 space-y-1.5" data-testid="fit-lines">
            {lines.map((l, i) => (
              <li key={i} className="flex items-center gap-2 rounded-lg bg-[#fff6ef] px-3 py-2 text-[14px]">
                <Scissors className="h-4 w-4 text-[#f47230]" /><span className="flex-1">{l.area}: {ALTER_NAME[l.action].toLowerCase()}{l.cm ? ` ${l.cm} cm` : ''}{l.note ? <span className="text-ink/55"> · {l.note}</span> : null}</span>
                <button type="button" onClick={() => setLines((x) => x.filter((_, k) => k !== i))} aria-label="Remove" className="grid h-8 w-8 place-items-center rounded text-ink/50 hover:bg-white"><Trash2 className="h-4 w-4" /></button>
              </li>
            ))}
            {!lines.length && <li className="text-[13px] text-ink/50">Choose an area, the change and how much, then Add.</li>}
          </ul>
          <div className="mt-4 flex flex-wrap items-center gap-2 text-[13px]">
            <span className="text-ink/70">Send to</span>
            {DEPTS.filter((d) => d !== 'qc').map((d) => (
              <button key={d} type="button" onClick={() => setTo(d)} aria-pressed={to === d} data-testid={`fit-to-${d}`}
                className={cx('inline-flex h-8 items-center gap-1.5 rounded-full px-3', to === d ? 'text-white' : 'bg-[#f3f1ec]')} style={to === d ? { background: DEPT_COLOUR[d] } : undefined}>{DEPT_NAME[d]}</button>
            ))}
          </div>
        </div>
      )}

      <div className="mt-4 grid gap-3 md:grid-cols-[1fr_auto]">
        <Field label="Notes from the fitting"><textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} className={textareaCls} data-testid="fit-note" /></Field>
        <div>
          <span className="mb-1.5 block text-[13px] text-ink/70">Photos</span>
          <label className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-lg border border-line px-4 text-[14px] hover:border-ink">
            <Camera className="h-4 w-4" />Add photo
            <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { const p = await shrink(f); setPhotos((x) => [...x, p].slice(-4)); } e.target.value = ''; }} />
          </label>
          {photos.length > 0 && <div className="mt-2 flex gap-1.5">{photos.map((p, i) => <span key={i} className="relative"><img src={p} alt="" className="h-12 w-12 rounded object-cover" /><button type="button" className="absolute -right-1 -top-1 rounded-full bg-white shadow" onClick={() => setPhotos((x) => x.filter((_, k) => k !== i))} aria-label="Remove photo"><X className="h-3 w-3" /></button></span>)}</div>}
        </div>
      </div>
      {err && <p className="mt-3 text-[13px] text-[#9b2c1f]" role="alert">{err}</p>}
      <Btn variant={result === 'alter' ? 'solid' : 'brand'} size="lg" className="mt-5 w-full" disabled={busy || (result === 'alter' && !lines.length)} testId="fit-save" onClick={async () => {
        setBusy(true);
        const e = await recordFitting(job, fitting, result, lines, to, user.name, note.trim() || undefined, photos);
        setBusy(false);
        if (e) { setErr(e); return; }
        if (result === 'alter') onAltered({ ...fitting, status: 'done', result, alterations: lines, sendTo: to, doneBy: user.name, note: note.trim() || fitting.note });
        else onClose();
      }}>{result === 'alter' ? `Send to ${DEPT_NAME[to].toLowerCase()} and print ticket` : 'Save: approved'}</Btn>
    </Sheet>
  );
}

/** Goes with the garment back to the workshop. */
export function AlterationTicket({ job, fitting }: { job: Job; fitting: Fitting }) {
  return (
    <div className="mx-auto w-[128mm] border-2 border-black p-[6mm] font-sans text-black">
      <div className="flex items-start justify-between">
        <div><div className="text-[11pt] font-medium tracking-[0.2em]">EUDAEMON</div><div className="text-[9pt] font-semibold tracking-[0.25em]">ALTERATION TICKET</div></div>
        <div className="text-right text-[9pt]">{FITTING_NAME[fitting.type]}<br />{day(fitting.doneAt ?? fitting.at)}</div>
      </div>
      <div className="mt-[4mm] flex gap-[5mm]">
        <Qr text={qrText.job(job.id)} size={120} />
        <div className="text-[10pt] leading-snug">
          <div className="text-[15pt] font-semibold">{job.id}</div>
          <div>{garmentLabel(job)} · {job.colourName}</div>
          <div>{job.customerName.split(' ')[0]} · promised {day(job.dueDate)}</div>
          <div className="mt-1 font-semibold">To: {DEPT_NAME[fitting.sendTo ?? 'sewing']}</div>
        </div>
      </div>
      <table className="mt-[5mm] w-full border-collapse text-[10pt]">
        <thead><tr>{['Area', 'Change', 'cm', 'Done'].map((h) => <th key={h} className="border border-black px-1.5 py-1 text-left">{h}</th>)}</tr></thead>
        <tbody>{(fitting.alterations ?? []).map((l, i) => (
          <tr key={i}><td className="border border-black px-1.5 py-1.5">{l.area}{l.note ? <div className="text-[8pt]">{l.note}</div> : null}</td><td className="border border-black px-1.5">{ALTER_NAME[l.action]}</td><td className="border border-black px-1.5 text-center">{l.cm ?? ''}</td><td className="w-[14mm] border border-black" /></tr>
        ))}</tbody>
      </table>
      {fitting.note && <div className="mt-[3mm] text-[9pt]">Note: {fitting.note}</div>}
      <div className="mt-[3mm] text-[8pt]">Scan the QR to start and end the work. It goes through finishing and QC again.</div>
    </div>
  );
}

/** All fittings: today, coming up, and missed. */
export function FittingsBoard({ compact }: { compact?: boolean }) {
  const user = useAuth((s) => s.user)!;
  const { fittings, jobs, customers, orders } = useFactory();
  const [rec, setRec] = useState<{ job: Job; f: Fitting } | null>(null);
  const [ticket, setTicket] = useState<{ job: Job; f: Fitting } | null>(null);
  const [range, setRange] = useState<'day' | 'week' | 'month'>('week');
  const now = useMemo(() => new Date(), []);
  const all = Object.values(fittings).flatMap((x) => Object.values(x)).filter((f) => jobs[f.jobId]);
  const ymd = (d: Date) => d.toDateString();
  const today = all.filter((f) => f.status === 'booked' && ymd(new Date(f.at)) === ymd(now)).sort((a, b) => a.at.localeCompare(b.at));
  const missed = all.filter((f) => f.status === 'booked' && new Date(f.at) < new Date(now.getFullYear(), now.getMonth(), now.getDate()));
  const horizonDays = { day: 2, week: 8, month: 31 }[range];
  const coming = all.filter((f) => f.status === 'booked' && new Date(f.at) >= new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) && new Date(f.at) < new Date(now.getFullYear(), now.getMonth(), now.getDate() + horizonDays)).sort((a, b) => a.at.localeCompare(b.at));
  const done30 = all.filter((f) => f.status === 'done' && f.doneAt && now.getTime() - new Date(f.doneAt).getTime() < 30 * 86400000);
  const alterRate = done30.length ? Math.round((done30.filter((f) => f.result === 'alter').length / done30.length) * 100) : null;
  const noShows = all.filter((f) => f.status === 'no-show').length;
  const allowed = canFit(user.role);

  const Row = ({ f }: { f: Fitting }) => {
    const j = jobs[f.jobId];
    const phone = customers[orders[j.orderId]?.customerId ?? '']?.phone;
    const notReady = f.type === 'final' && j.stage !== 'ready';
    return (
      <li className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3" data-testid={`fitrow-${f.id}`}>
        <div className="w-[76px] shrink-0 text-[15px] font-semibold tabular-nums text-ink">{new Date(f.at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</div>
        {styleImage(j) && <img src={styleImage(j)} alt="" className="h-14 w-11 shrink-0 rounded-md bg-studio object-cover" />}
        <div className="min-w-0 flex-1">
          <div className="text-[14px] text-ink">{j.customerName} <span className="text-ink/55">· {FITTING_NAME[f.type]}</span></div>
          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[12px] text-ink/60">
            <span>{j.orderId} · {garmentLabel(j)}</span><StageChip label={STAGE_NAME[j.stage]} color={DEPT_COLOUR[j.stage]} />
            {phone && <span>+91 {phone}</span>}
            {notReady && <span className="font-medium text-[#c22f30]">Not ready yet</span>}
          </div>
        </div>
        {allowed && <div className="flex gap-2">
          <Btn size="sm" variant="solid" onClick={() => setRec({ job: j, f })} testId={`fitboard-record-${f.id}`}>Record</Btn>
          <Btn size="sm" onClick={() => setFittingStatus(f, 'no-show')}>No-show</Btn>
        </div>}
      </li>
    );
  };

  return (
    <div data-testid="fittings-board">
      {!compact && (
        <div className="mb-5 grid grid-cols-2 gap-4 xl:grid-cols-4">
          <Stat label="Fittings today" value={today.length} icon={CalendarClock} color="#6a4ce2" testId="fit-today" />
          <Stat label="Coming up" value={coming.length} icon={Ruler} color="#257de0" />
          <Stat label="Needed alterations, 30 days" value={alterRate === null ? '—' : `${alterRate}%`} icon={Scissors} color="#f47230" note={`of ${done30.length} fittings`} tone={alterRate !== null && alterRate > 40 ? 'warning' : undefined} />
          <Stat label="Missed or no-show" value={missed.length + noShows} icon={UserX} tone={missed.length + noShows ? 'warning' : undefined} note={missed.length ? `${missed.length} not recorded yet` : 'All recorded'} />
        </div>
      )}
      <div className={cx('grid gap-5', !compact && 'lg:grid-cols-2')}>
        <Section title={`Today · ${today.length}`} icon={<CalendarClock className="h-4 w-4 text-[#6a4ce2]" />}>
          <ul className="divide-y divide-[#f1efea]">{today.map((f) => <Row key={f.id} f={f} />)}{!today.length && <li className="py-2 text-[14px] text-ink/55">No fittings today.</li>}</ul>
        </Section>
        {!compact && (
          <Section title={`Coming up · ${coming.length}`} aside={
            <div className="flex rounded-full bg-[#f3f1ec] p-0.5">
              {(['day', 'week', 'month'] as const).map((r) => (
                <button key={r} type="button" onClick={() => setRange(r)} aria-pressed={range === r} data-testid={`fit-range-${r}`}
                  className={cx('h-7 rounded-full px-3 text-[12px]', range === r ? 'bg-white text-ink shadow-sm' : 'text-ink/60')}>{{ day: 'Tomorrow', week: 'Week', month: 'Month' }[r]}</button>
              ))}
            </div>}>
            <ul className="divide-y divide-[#f1efea]">
              {coming.slice(0, 12).map((f) => <div key={f.id}><div className="pt-2 text-[12px] font-medium text-ink/55">{day(f.at)}</div><Row f={f} /></div>)}
              {!coming.length && <li className="py-2 text-[14px] text-ink/55">Nothing booked.</li>}
            </ul>
          </Section>
        )}
        {missed.length > 0 && (
          <Section title={`Not recorded · ${missed.length}`} className={cx(!compact && 'lg:col-span-2')} accent="#dc3c3d">
            <ul className="divide-y divide-[#f1efea]">{missed.map((f) => <div key={f.id}><div className="pt-2 text-[12px] font-medium text-[#c22f30]">{day(f.at)}</div><Row f={f} /></div>)}</ul>
          </Section>
        )}
      </div>
      {rec && <RecordSheet job={rec.job} fitting={rec.f} onClose={() => setRec(null)} onAltered={(f) => { const j = rec.job; setRec(null); setTicket({ job: j, f }); }} />}
      {ticket && <PrintPortal size="A5 portrait" onDone={() => setTicket(null)}><AlterationTicket job={ticket.job} fitting={ticket.f} /></PrintPortal>}
    </div>
  );
}
