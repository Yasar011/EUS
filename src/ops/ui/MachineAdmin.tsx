// Machines on the floor, for maintenance (and the admin): add a machine, print
// its QR sticker, see whether it runs, log services, and take it off the floor.
// Operators scan the sticker to report a problem or ask for a needle.
import { CircleCheck, Pencil, Plus, Printer, QrCode, Search, Wrench } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '../../auth';
import { addMachine, handleRequest, logService, setMachine } from '../actions';
import { DEPTS, DEPT_COLOUR, DEPT_NAME, qrText, type Dept, type Machine } from '../model';
import { useFactory } from '../live';
import { Btn, Field, PrintPortal, Qr, Sheet, cx, day, inputAuto, inputCls, time } from './kit';

const DAY = 86400000;
export const serviceDue = (m: Machine): Date | null => (m.lastService && m.serviceDays ? new Date(new Date(m.lastService).getTime() + m.serviceDays * DAY) : null);

export function MachineAdmin() {
  const user = useAuth((s) => s.user)!;
  const { machines, requests } = useFactory();
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState<Machine | null>(null);
  const [edit, setEdit] = useState<Machine | null>(null);
  const [print, setPrint] = useState<Machine[] | null>(null);
  const [dept, setDept] = useState<Dept | 'all' | 'retired'>('all');
  const [q, setQ] = useState('');
  const [now] = useState(() => Date.now());
  const all = Object.values(machines).sort((a, b) => Number(b.status === 'down') - Number(a.status === 'down') || a.id.localeCompare(b.id));
  const list = all
    .filter((m) => (dept === 'retired' ? m.retired : !m.retired && (dept === 'all' || m.dept === dept)))
    .filter((m) => { const s = q.trim().toLowerCase(); return !s || `${m.id} ${m.name} ${m.location ?? ''} ${m.make ?? ''} ${m.serial ?? ''}`.toLowerCase().includes(s); });
  const openReq = (id: string) => Object.values(requests).find((r) => r.type === 'machine' && r.machineId === id && (r.status === 'open' || r.status === 'accepted'));

  return (
    <div data-testid="machine-admin">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Btn variant="brand" onClick={() => setAdding(true)} testId="machine-add"><Plus className="h-4 w-4" />Add machine</Btn>
        <Btn onClick={() => setPrint(list.filter((m) => !m.retired))} disabled={!list.length} testId="print-machines"><Printer className="h-4 w-4" />Print stickers ({list.filter((m) => !m.retired).length})</Btn>
        <div className="flex h-11 min-w-[200px] flex-1 items-center rounded-lg border border-line bg-white focus-within:border-ink">
          <Search className="mx-3 h-4 w-4 text-ink/45" aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search machine, place, serial" className="h-full flex-1 bg-transparent text-[14px] outline-none" aria-label="Search machines" />
        </div>
      </div>
      <div className="mb-4 flex flex-wrap gap-1.5">
        {(['all', ...DEPTS, 'retired'] as const).map((d) => (
          <button key={d} type="button" onClick={() => setDept(d)} aria-pressed={dept === d} data-testid={`mfilter-${d}`}
            className={cx('inline-flex h-9 items-center gap-2 rounded-full px-3.5 text-[13px]', dept === d ? 'bg-ink text-white' : 'bg-white text-ink/75 ring-1 ring-[#e4e2dc]')}>
            {d !== 'all' && d !== 'retired' && <span className="h-2 w-2 rounded-full" style={{ background: DEPT_COLOUR[d] }} />}
            {d === 'all' ? 'All' : d === 'retired' ? 'Off the floor' : DEPT_NAME[d]}
            <span className="text-ink/45">{d === 'all' ? all.filter((m) => !m.retired).length : d === 'retired' ? all.filter((m) => m.retired).length : all.filter((m) => !m.retired && m.dept === d).length}</span>
          </button>
        ))}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="machine-list">
        {list.map((m) => {
          const due = serviceDue(m);
          const overdue = due && due.getTime() < now;
          const req = openReq(m.id);
          return (
            <div key={m.id} className={cx('rounded-xl border p-4', m.status === 'down' ? 'border-[#f2b8b8] bg-[#fff7f7]' : 'border-[#ebe9e4] bg-white', m.retired && 'opacity-55')} style={{ borderLeft: `4px solid ${DEPT_COLOUR[m.dept]}` }} data-testid={`mt-${m.id}`}>
              <div className="flex items-start gap-3">
                <button type="button" onClick={() => setPrint([m])} title="Print sticker" aria-label={`Print sticker for ${m.id}`}><Qr text={qrText.machine(m.id)} size={64} /></button>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-[15px] leading-tight text-ink">{m.name}</div>
                    {m.retired ? <span className="shrink-0 rounded-full bg-[#f1f0ee] px-2.5 text-[12px] leading-[22px] text-ink/60">Off the floor</span>
                      : m.status === 'down' ? <span className="shrink-0 rounded-full bg-[#dc3c3d] px-2.5 text-[12px] leading-[22px] text-white">Stopped</span>
                        : <span className="shrink-0 rounded-full bg-[#e4f6e7] px-2.5 text-[12px] leading-[22px] text-[#0a6b1a]">Running</span>}
                  </div>
                  <div className="mt-0.5 text-[12px] text-ink/55">{m.id} · {DEPT_NAME[m.dept]}{m.location ? ` · ${m.location}` : ''}</div>
                  {(m.make || m.serial) && <div className="text-[12px] text-ink/55">{m.make}{m.serial ? ` · S/N ${m.serial}` : ''}</div>}
                </div>
              </div>
              {m.status === 'down' && <div className="mt-2 text-[13px] text-[#9b2c1f]">Stopped {m.downSince ? `since ${time(m.downSince)}` : ''}{req?.text ? ` · ${req.text}` : ''}{req ? ` · by ${req.fromName}` : ''}</div>}
              <div className={cx('mt-2 text-[12px]', overdue ? 'text-[#c22f30]' : 'text-ink/60')}>
                {m.lastService ? `Serviced ${day(m.lastService)}` : 'No service yet'}{due ? ` · next ${day(due)}${overdue ? ' (overdue)' : ''}` : ''}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {m.status === 'down' && (
                  <Btn size="sm" variant="solid" testId={`mt-fix-${m.id}`} onClick={() => (req ? handleRequest(req, 'done', user.name, 'Fixed') : setMachine(m.id, { status: 'ok', downSince: null }))}>
                    <CircleCheck className="h-3.5 w-3.5" />Fixed
                  </Btn>
                )}
                {!m.retired && <Btn size="sm" onClick={() => logService(m, user.name)} testId={`mt-service-${m.id}`}><Wrench className="h-3.5 w-3.5" />Log service</Btn>}
                <Btn size="sm" onClick={() => setPrint([m])} testId={`mt-print-${m.id}`}><QrCode className="h-3.5 w-3.5" />Sticker</Btn>
                <Btn size="sm" variant="text" onClick={() => setEdit(m)} testId={`mt-edit-${m.id}`}><Pencil className="h-3.5 w-3.5" />Edit</Btn>
              </div>
            </div>
          );
        })}
        {!list.length && <p className="text-[14px] text-ink/55">No machines here.</p>}
      </div>

      <MachineForm open={adding} onClose={() => setAdding(false)} onSaved={(m) => { setAdding(false); setAdded(m); }} />
      <MachineForm open={!!edit} machine={edit ?? undefined} onClose={() => setEdit(null)} onSaved={() => setEdit(null)} />

      <Sheet open={!!added} onClose={() => setAdded(null)} title="Machine added" testId="machine-added">
        {added && (
          <div className="text-center">
            <Qr text={qrText.machine(added.id)} size={200} className="mx-auto" testId="machine-added-qr" />
            <div className="mt-3 text-[26px] font-semibold tracking-[-0.02em] text-ink">{added.id}</div>
            <div className="text-[14px] text-ink/65">{added.name} · {DEPT_NAME[added.dept]}{added.location ? ` · ${added.location}` : ''}</div>
            <p className="mx-auto mt-4 max-w-[340px] text-[13px] text-ink/60">Print the sticker and put it where the operator can scan it. Scanning it reports a problem or asks for a needle, and it comes to maintenance.</p>
            <Btn variant="brand" size="lg" className="mt-5" onClick={() => setPrint([added])} testId="machine-added-print"><Printer className="h-5 w-5" />Print sticker</Btn>
          </div>
        )}
      </Sheet>

      {print && (
        <PrintPortal onDone={() => setPrint(null)}>
          <div className="grid grid-cols-3 gap-[5mm] font-sans text-black">
            {print.map((m) => (
              <div key={m.id} className="flex h-[62mm] flex-col items-center justify-center rounded-[3mm] border-2 border-black p-[3mm] text-center" style={{ breakInside: 'avoid' }}>
                <div className="text-[7pt] tracking-[0.3em]">EUDAEMON · MACHINE</div>
                <Qr text={qrText.machine(m.id)} size={120} className="mt-[1.5mm]" />
                <div className="mt-[1.5mm] text-[15pt] font-semibold">{m.id}</div>
                <div className="text-[7.5pt] leading-tight">{m.name}{m.location ? ` · ${m.location}` : ''}</div>
                <div className="mt-[1.5mm] bg-black px-[2mm] py-[0.8mm] text-[6.5pt] font-medium tracking-[0.08em] text-white">SCAN: PROBLEM · NEEDLE · SUPPLIES</div>
              </div>
            ))}
          </div>
        </PrintPortal>
      )}
    </div>
  );
}

function MachineForm({ open, onClose, onSaved, machine }: { open: boolean; onClose: () => void; onSaved: (m: Machine) => void; machine?: Machine }) {
  const user = useAuth((s) => s.user)!;
  const blank = { name: '', dept: 'sewing' as Dept, location: '', make: '', serial: '', serviceDays: '30' };
  const [f, setF] = useState(blank);
  const [busy, setBusy] = useState(false);
  const [seen, setSeen] = useState<string | null>(null);
  const key = machine?.id ?? (open ? 'new' : null);
  if (key !== seen) {
    setSeen(key);
    setF(machine ? { name: machine.name, dept: machine.dept, location: machine.location ?? '', make: machine.make ?? '', serial: machine.serial ?? '', serviceDays: String(machine.serviceDays ?? 30) } : blank);
  }
  if (!open) return null;
  const set = (k: keyof typeof blank, v: string) => setF((x) => ({ ...x, [k]: v }));
  return (
    <Sheet open onClose={onClose} title={machine ? `Edit ${machine.id}` : 'Add machine'} testId="machine-form">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><Field label="Machine"><input value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Lockstitch, Juki DDL-8700 (4)" className={inputCls} data-testid="mf-name" /></Field></div>
        <Field label="Department">
          <select value={f.dept} onChange={(e) => set('dept', e.target.value)} className={inputCls} data-testid="mf-dept">{DEPTS.map((d) => <option key={d} value={d}>{DEPT_NAME[d]}</option>)}</select>
        </Field>
        <Field label="Where"><input value={f.location} onChange={(e) => set('location', e.target.value)} placeholder="Line A, seat 4" className={inputCls} data-testid="mf-location" /></Field>
        <Field label="Make and model"><input value={f.make} onChange={(e) => set('make', e.target.value)} className={inputCls} data-testid="mf-make" /></Field>
        <Field label="Serial number"><input value={f.serial} onChange={(e) => set('serial', e.target.value)} className={inputCls} data-testid="mf-serial" /></Field>
        <Field label="Service every (days)" hint="Shows as due, then overdue"><input type="number" min="0" value={f.serviceDays} onChange={(e) => set('serviceDays', e.target.value)} className={inputAuto} data-testid="mf-service" /></Field>
      </div>
      <div className="mt-6 flex flex-wrap gap-2">
        <Btn variant="brand" size="lg" disabled={!f.name.trim() || busy} testId="mf-save" onClick={async () => {
          setBusy(true);
          const data = {
            name: f.name.trim(), dept: f.dept, serviceDays: Number(f.serviceDays) || 0,
            ...(f.location.trim() ? { location: f.location.trim() } : {}), ...(f.make.trim() ? { make: f.make.trim() } : {}), ...(f.serial.trim() ? { serial: f.serial.trim() } : {}),
          };
          if (machine) { await setMachine(machine.id, data); onSaved({ ...machine, ...data }); }
          else onSaved(await addMachine({ ...data, lastService: new Date().toISOString(), addedBy: user.name }));
          setBusy(false);
        }}>{machine ? 'Save' : <><QrCode className="h-5 w-5" />Add and make QR</>}</Btn>
        {machine && (
          <Btn size="lg" onClick={async () => { await setMachine(machine.id, { retired: !machine.retired }); onSaved(machine); }} testId="mf-retire">
            {machine.retired ? 'Put back on the floor' : 'Take off the floor'}
          </Btn>
        )}
      </div>
    </Sheet>
  );
}
