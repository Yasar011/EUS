// Inventory: every fabric roll and trim box has a code and a QR label. New
// orders set stock aside and their pick list blinks here until stores hands
// it over; scanning a box takes it off stock and records who took it.
import { Boxes, IndianRupee, PackageOpen, Plus, Printer, QrCode, Search, TrendingUp, TriangleAlert } from 'lucide-react';
import { useMemo, useState, useRef } from 'react';
import { useAuth } from '../../auth';
import { catalogue } from '../../data/catalogue';
import { addItem, adjust, issue, receive } from '../actions';
import { parseQr, qrText, type PickLine, type StockItem, type Unit, garmentLabel } from '../model';
import { useFactory } from '../live';
import { Btn, Field, PageHead, PrintPortal, Qr, Scanner, Section, Sheet, Stat, cx, inputCls, inr, time } from './kit';
import { useDashMotion } from './motion';
import { can } from './Workspace';

type Pending = { jobId: string; orderId: string; line: PickLine; item?: StockItem };

export default function Inventory() {
  const user = useAuth((s) => s.user)!;
  const edit = can.editStock(user.role);
  const { items, picks, jobs } = useFactory();
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<'all' | 'fabric' | 'trim' | 'low'>('all');
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [handing, setHanding] = useState<Pending | null>(null);
  const [printing, setPrinting] = useState<StockItem[] | null>(null);
  const [msg, setMsg] = useState('');

  const list = Object.values(items).sort((a, b) => a.code.localeCompare(b.code));
  const low = list.filter((i) => i.qty - i.reserved <= i.reorderAt);
  const shown = list.filter((i) => {
    if (kind === 'fabric' || kind === 'trim') { if (i.kind !== kind) return false; }
    if (kind === 'low' && i.qty - i.reserved > i.reorderAt) return false;
    const s = q.trim().toLowerCase();
    return !s || `${i.code} ${i.name} ${i.category} ${i.location ?? ''} ${i.supplier ?? ''}`.toLowerCase().includes(s);
  });

  // What new orders still need from stores, oldest order first.
  const pending: Pending[] = useMemo(() => Object.entries(picks)
    .filter(([jobId]) => jobs[jobId] && jobs[jobId].stage !== 'delivered')
    .flatMap(([jobId, lines]) => Object.values(lines).filter((l) => l.taken < l.qty - 1e-9).map((line) => ({ jobId, orderId: jobs[jobId].orderId, line, item: items[line.code] })))
    .sort((a, b) => (jobs[a.jobId].createdAt).localeCompare(jobs[b.jobId].createdAt)), [picks, jobs, items]);
  const pendingJobs = Array.from(new Set(pending.map((p) => p.jobId)));

  const value = list.reduce((s, i) => s + i.qty * i.costPrice, 0);
  const retail = list.reduce((s, i) => s + i.qty * (i.sellPrice || i.costPrice), 0);

  function onCode(text: string) {
    const c = parseQr(text);
    if (!c || c.kind !== 'stock') { setMsg('Scan a stock label (FAB- or TRM-).'); return; }
    if (!items[c.id]) { setMsg(`No item ${c.id}.`); return; }
    setMsg('');
    // If an order is waiting for this box, go straight to handing it over.
    const waiting = pending.find((p) => p.line.code === c.id);
    if (waiting && edit) setHanding(waiting); else setOpen(c.id);
  }

  const root = useRef<HTMLDivElement>(null);
  useDashMotion(root);

  return (
    <div data-testid="inventory" ref={root}>
      <PageHead title="Inventory" sub="Fabric and trims, live for every department."
        actions={<>
          <Btn onClick={() => setPrinting(shown)} testId="print-labels"><Printer className="h-4 w-4" strokeWidth={1.5} />Print labels ({shown.length})</Btn>
          {edit && <Btn variant="solid" onClick={() => setAdding(true)} testId="add-item"><Plus className="h-4 w-4" />Add stock</Btn>}
        </>} />

      <div className="mb-5 grid grid-cols-2 gap-4 md:grid-cols-5">
        <Stat label="Items" value={list.length} icon={Boxes} color="#257de0" />
        <Stat label="Stock value at cost" value={inr(value)} testId="stock-value" icon={IndianRupee} color="#6a4ce2" />
        <Stat label="At selling price" value={inr(retail)} icon={TrendingUp} color="#008a17" />
        <Stat label="Low or out" value={low.length} tone={low.length ? 'warning' : undefined} note={low.length ? 'Reorder soon' : 'All fine'} icon={TriangleAlert} />
        <Stat label="Orders to hand over" value={pendingJobs.length} tone={pendingJobs.length ? 'critical' : undefined} note={pendingJobs.length ? 'Blinking below' : 'Nothing waiting'} icon={PackageOpen} />
      </div>

      <Section title="Scan a box or roll">
        <Scanner onCode={onCode} label="Scan label" testId="inv-scan" />
        {msg && <p className="mt-2 text-[13px] text-[#9b2c1f]" role="alert">{msg}</p>}
      </Section>

      {pending.length > 0 && (
        <Section title="New orders: hand these over" aside="Tap a line, or scan the box" className="mt-5">
          <div className="space-y-5" data-testid="picks">
            {pendingJobs.map((jobId) => {
              const j = jobs[jobId];
              return (
                <div key={jobId}>
                  <div className="mb-1.5 text-[13px] text-ink/70">{jobId} · {garmentLabel(j)} · {j.customerName}</div>
                  <ul className="border-y border-rule">
                    {pending.filter((p) => p.jobId === jobId).map((p) => (
                      <li key={p.line.code}>
                        <button type="button" disabled={!edit} onClick={() => setHanding(p)} data-testid={`pick-${jobId}-${p.line.code}`}
                          className={cx('grid w-full grid-cols-[110px_1fr_auto] items-center gap-3 border-b border-rule px-3 py-2.5 text-left text-[14px] last:border-0', !p.line.missing && 'ops-blink')}>
                          <span className="tabular-nums text-ink/75">{p.line.missing ? 'Not stocked' : p.line.code}</span>
                          <span className="text-ink">{p.line.name}{p.item?.location ? <span className="text-ink/55"> · {p.item.location}</span> : null}</span>
                          <span className="tabular-nums">{fmtQty(p.line.qty - p.line.taken)} {p.line.unit}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </Section>
      )}

      <Section title="All stock" className="mt-5">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div className="flex h-11 min-w-[240px] flex-1 items-center rounded-lg border border-line focus-within:border-ink">
            <Search className="mx-3 h-4 w-4 text-ink/45" strokeWidth={1.5} aria-hidden />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search code, name, rack, supplier" className="h-full flex-1 bg-transparent text-[14px] outline-none" data-testid="inv-search" aria-label="Search stock" />
          </div>
          {(['all', 'fabric', 'trim', 'low'] as const).map((k) => (
            <button key={k} type="button" onClick={() => setKind(k)} aria-pressed={kind === k} data-testid={`inv-filter-${k}`}
              className={cx('h-10 rounded-full border px-4 text-[13px]', kind === k ? 'border-ink bg-ink text-white' : 'border-[#e4e2dc] bg-white text-ink/75')}>
              {{ all: 'All', fabric: 'Fabric', trim: 'Trims', low: 'Low stock' }[k]}
            </button>
          ))}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-[14px]" data-testid="stock-table">
            <thead className="text-left text-[12px] text-ink/55">
              <tr className="border-b border-rule">
                <th className="py-2 font-normal">Code</th><th className="font-normal">Item</th><th className="text-right font-normal">In stock</th>
                <th className="text-right font-normal">Set aside</th><th className="text-right font-normal">Free</th>
                <th className="text-right font-normal">Cost</th><th className="text-right font-normal">Selling</th><th className="pl-4 font-normal">Place</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((i) => {
                const free = i.qty - i.reserved;
                return (
                  <tr key={i.code} className="cursor-pointer border-b border-rule hover:bg-[#faf9f7]" onClick={() => setOpen(i.code)} data-testid={`item-${i.code}`}>
                    <td className="py-2.5 tabular-nums text-ink/80">{i.code}</td>
                    <td><div className="text-ink">{i.name}</div><div className="text-[12px] text-ink/55">{i.category}</div></td>
                    <td className="text-right tabular-nums">{fmtQty(i.qty)} {i.unit}</td>
                    <td className="text-right tabular-nums text-ink/60">{i.reserved ? fmtQty(i.reserved) : '—'}</td>
                    <td className={cx('text-right tabular-nums', free <= 0 ? 'text-[#9b2c1f]' : free <= i.reorderAt ? 'text-[#8a6100]' : '')}>{fmtQty(free)}{free <= i.reorderAt ? (free <= 0 ? ' · out' : ' · low') : ''}</td>
                    <td className="text-right tabular-nums">{inr(i.costPrice)}</td>
                    <td className="text-right tabular-nums">{i.sellPrice ? inr(i.sellPrice) : '—'}</td>
                    <td className="pl-4 text-ink/65">{i.location ?? ''}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!shown.length && <p className="py-6 text-[14px] text-ink/55">Nothing matches.</p>}
        </div>
      </Section>

      <ItemSheet code={open} onClose={() => setOpen(null)} edit={edit} onPrint={(i) => setPrinting([i])} />
      <AddSheet open={adding} onClose={() => setAdding(false)} onAdded={(i) => { setAdding(false); setOpen(i.code); }} />
      <HandSheet p={handing} onClose={() => setHanding(null)} />
      {printing && <PrintPortal onDone={() => setPrinting(null)}><Labels items={printing} /></PrintPortal>}
    </div>
  );
}

const fmtQty = (n: number) => String(Math.round(n * 100) / 100);

function ItemSheet({ code, onClose, edit, onPrint }: { code: string | null; onClose: () => void; edit: boolean; onPrint: (i: StockItem) => void }) {
  const user = useAuth((s) => s.user)!;
  const { items, moves, workers } = useFactory();
  const i = code ? items[code] : undefined;
  const [mode, setMode] = useState<'in' | 'out' | 'edit' | null>(null);
  const [qty, setQty] = useState('');
  const [who, setWho] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const [draft, setDraft] = useState<Partial<StockItem>>({});
  if (!i) return null;
  const history = Object.values(moves).filter((m) => m.code === i.code).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 25);
  const reset = () => { setMode(null); setQty(''); setWho(''); setNote(''); setErr(''); setDraft({}); };
  const submit = async () => {
    const n = Number(qty);
    const e = mode === 'in' ? await receive(i, n, user.name, note || undefined) : await issue(i, n, { by: user.name, takenBy: who || undefined });
    if (e) setErr(e); else reset();
  };
  return (
    <Sheet open onClose={() => { reset(); onClose(); }} title={i.code} wide testId="item-sheet">
      <div className="grid gap-6 md:grid-cols-[1fr_auto]">
        <div>
          <div className="font-sans font-semibold tracking-[-0.02em] text-[26px] leading-tight text-ink">{i.name}</div>
          <dl className="mt-4 grid grid-cols-[130px_1fr] gap-y-1.5 text-[14px]">
            <dt className="text-ink/60">In stock</dt><dd className="tabular-nums" data-testid="item-qty">{fmtQty(i.qty)} {i.unit}</dd>
            <dt className="text-ink/60">Set aside</dt><dd className="tabular-nums">{fmtQty(i.reserved)} {i.unit}</dd>
            <dt className="text-ink/60">Reorder at</dt><dd>{i.reorderAt} {i.unit}</dd>
            <dt className="text-ink/60">Cost / selling</dt><dd>{inr(i.costPrice)} / {i.sellPrice ? inr(i.sellPrice) : '—'} per {i.unit}</dd>
            <dt className="text-ink/60">Value at cost</dt><dd>{inr(i.qty * i.costPrice)}</dd>
            <dt className="text-ink/60">Category</dt><dd>{i.category}</dd>
            {i.supplier && <><dt className="text-ink/60">Supplier</dt><dd>{i.supplier}</dd></>}
            {i.location && <><dt className="text-ink/60">Place</dt><dd>{i.location}</dd></>}
          </dl>
        </div>
        <div className="text-center">
          <Qr text={qrText.stock(i.code)} size={140} testId="item-qr" />
          <Btn size="sm" className="mt-2" onClick={() => onPrint(i)} testId="item-print"><Printer className="h-3.5 w-3.5" />Print label</Btn>
        </div>
      </div>
      {edit && (
        <div className="mt-6 flex flex-wrap gap-2">
          <Btn variant={mode === 'in' ? 'solid' : 'line'} onClick={() => setMode('in')} testId="item-in">Stock in</Btn>
          <Btn variant={mode === 'out' ? 'solid' : 'line'} onClick={() => setMode('out')} testId="item-out">Take out</Btn>
          <Btn variant={mode === 'edit' ? 'solid' : 'line'} onClick={() => { setMode('edit'); setDraft({ qty: i.qty, reorderAt: i.reorderAt, costPrice: i.costPrice, sellPrice: i.sellPrice, location: i.location ?? '', supplier: i.supplier ?? '' }); }} testId="item-edit">Edit</Btn>
        </div>
      )}
      {(mode === 'in' || mode === 'out') && (
        <div className="mt-4 grid gap-3 border border-rule p-4 md:grid-cols-3">
          <Field label={`How much (${i.unit})`}><input type="number" inputMode="decimal" min="0" step="0.1" value={qty} onChange={(e) => setQty(e.target.value)} className={inputCls} data-testid="move-qty" /></Field>
          {mode === 'out'
            ? <Field label="Who took it"><select value={who} onChange={(e) => setWho(e.target.value)} className={inputCls} data-testid="move-who"><option value="">Choose…</option>{Object.values(workers).filter((w) => w.active).map((w) => <option key={w.id} value={w.name}>{w.name} · {w.dept}</option>)}</select></Field>
            : <Field label="Note (bill, supplier)"><input value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} /></Field>}
          <div className="flex items-end"><Btn variant="solid" onClick={submit} disabled={!qty || (mode === 'out' && !who)} testId="move-save">{mode === 'in' ? 'Add to stock' : 'Take out'}</Btn></div>
          {err && <p className="text-[13px] text-[#9b2c1f] md:col-span-3" role="alert">{err}</p>}
        </div>
      )}
      {mode === 'edit' && (
        <div className="mt-4 grid gap-3 border border-rule p-4 md:grid-cols-3">
          {([['qty', `Counted stock (${i.unit})`, 'number'], ['reorderAt', 'Reorder at', 'number'], ['costPrice', 'Cost price ₹', 'number'], ['sellPrice', 'Selling price ₹', 'number'], ['location', 'Place (rack / box)', 'text'], ['supplier', 'Supplier', 'text']] as const).map(([k, l, t]) => (
            <Field key={k} label={l}><input type={t} value={String(draft[k] ?? '')} onChange={(e) => setDraft((d) => ({ ...d, [k]: t === 'number' ? Number(e.target.value) : e.target.value }))} className={inputCls} data-testid={`edit-${k}`} /></Field>
          ))}
          <div className="md:col-span-3"><Btn variant="solid" testId="edit-save" onClick={async () => { await adjust(i, draft, user.name); reset(); }}>Save</Btn></div>
        </div>
      )}
      <Section title="History" className="mt-5">
        <ul className="text-[13px]">
          {history.map((m, k) => (
            <li key={k} className="grid grid-cols-[120px_1fr_auto] gap-3 border-b border-rule py-2">
              <span className="text-ink/55">{time(m.at)}</span>
              <span>{{ receive: 'In', issue: 'Out', adjust: 'Count', reserve: 'Set aside', unreserve: 'Released' }[m.type]}{m.orderId ? ` · ${m.orderId}` : ''}{m.takenBy ? ` · taken by ${m.takenBy}` : ''}{m.note ? ` · ${m.note}` : ''} <span className="text-ink/50">({m.by})</span></span>
              <span className={cx('tabular-nums', m.qty < 0 ? 'text-ink' : 'text-[#0a5d17]')}>{m.qty > 0 ? '+' : ''}{fmtQty(m.qty)}</span>
            </li>
          ))}
          {!history.length && <li className="text-ink/55">No movements yet.</li>}
        </ul>
      </Section>
    </Sheet>
  );
}

function HandSheet({ p, onClose }: { p: Pending | null; onClose: () => void }) {
  const user = useAuth((s) => s.user)!;
  const workers = useFactory((s) => s.workers);
  const items = useFactory((s) => s.items);
  const [who, setWho] = useState('');
  const [qty, setQty] = useState('');
  const [err, setErr] = useState('');
  if (!p) return null;
  const item = items[p.line.code];
  const left = p.line.qty - p.line.taken;
  return (
    <Sheet open onClose={() => { setWho(''); setQty(''); setErr(''); onClose(); }} title="Hand over" testId="hand-sheet">
      <p className="text-[15px] text-ink">{p.line.name}</p>
      <p className="mt-1 text-[13px] text-ink/60">{p.jobId} needs {fmtQty(left)} {p.line.unit}{item ? `. ${fmtQty(item.qty)} ${item.unit} in stock at ${item.location ?? 'stores'}.` : '.'}</p>
      {p.line.missing || !item ? (
        <p className="mt-4 text-[14px] text-[#9b2c1f]">This item is not in stock under any code. Buy it, add it with Add stock, then hand it over.</p>
      ) : (
        <div className="mt-6 space-y-4">
          <Field label={`How much (${p.line.unit})`}><input type="number" inputMode="decimal" value={qty || String(left)} onChange={(e) => setQty(e.target.value)} className={inputCls} data-testid="hand-qty" /></Field>
          <Field label="Who is taking it">
            <div className="flex flex-wrap gap-2" data-testid="hand-who">
              {Object.values(workers).filter((w) => w.active).map((w) => (
                <button key={w.id} type="button" onClick={() => setWho(w.name)} aria-pressed={who === w.name} data-testid={`hand-who-${w.id}`}
                  className={cx('h-10 border px-3 text-[13px]', who === w.name ? 'border-ink bg-ink text-white' : 'border-line')}>{w.name}</button>
              ))}
            </div>
          </Field>
          {err && <p className="text-[13px] text-[#9b2c1f]" role="alert">{err}</p>}
          <Btn variant="solid" disabled={!who} testId="hand-save" onClick={async () => {
            const e = await issue(item, Number(qty || left), { jobId: p.jobId, orderId: p.orderId, pick: p.line, takenBy: who, by: user.name });
            if (e) setErr(e); else { setWho(''); setQty(''); onClose(); }
          }}>Hand over</Btn>
        </div>
      )}
    </Sheet>
  );
}

function AddSheet({ open, onClose, onAdded }: { open: boolean; onClose: () => void; onAdded: (i: StockItem) => void }) {
  const user = useAuth((s) => s.user)!;
  const items = useFactory((s) => s.items);
  const blank = { kind: 'fabric' as StockItem['kind'], name: '', category: 'Shirting', unit: 'm' as Unit, qty: '', reorderAt: '5', costPrice: '', sellPrice: '', supplier: '', location: '', colourId: '', bomItem: '' };
  const [f, setF] = useState(blank);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof blank, v: string) => setF((x) => ({ ...x, [k]: v }));
  const linked = new Set(Object.values(items).map((i) => i.colourId).filter(Boolean));
  const ok = f.name.trim() && Number(f.qty) >= 0 && f.qty !== '' && Number(f.costPrice) > 0;
  return (
    <Sheet open={open} onClose={onClose} title="Add stock" testId="add-sheet">
      <p className="mb-5 text-[14px] text-ink/65">A new code and QR label are made for it. Print the label and stick it on the roll or box.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Type">
          <select value={f.kind} onChange={(e) => setF((x) => ({ ...x, kind: e.target.value as StockItem['kind'], unit: e.target.value === 'fabric' ? 'm' : 'pcs', category: e.target.value === 'fabric' ? 'Shirting' : 'Trims' }))} className={inputCls} data-testid="add-kind">
            <option value="fabric">Fabric</option><option value="trim">Trim</option>
          </select>
        </Field>
        <Field label="Category"><input value={f.category} onChange={(e) => set('category', e.target.value)} className={inputCls} list="cats" data-testid="add-category" /></Field>
        <datalist id="cats">{['Shirting', 'Suiting', 'Trousering', 'Buttons', 'Interlining', 'Lining', 'Thread', 'Trims', 'Packaging'].map((c) => <option key={c} value={c} />)}</datalist>
        <div className="sm:col-span-2"><Field label="Name"><input value={f.name} onChange={(e) => set('name', e.target.value)} placeholder={f.kind === 'fabric' ? 'e.g. Cotton poplin, sky blue' : 'e.g. Buttons, horn 18L'} className={inputCls} data-testid="add-name" /></Field></div>
        <Field label="Quantity"><input type="number" inputMode="decimal" value={f.qty} onChange={(e) => set('qty', e.target.value)} className={inputCls} data-testid="add-qty" /></Field>
        <Field label="Unit">
          <select value={f.unit} onChange={(e) => set('unit', e.target.value)} className={inputCls} data-testid="add-unit">
            {(['m', 'pcs', 'pair', 'cone', 'set'] as Unit[]).map((u) => <option key={u} value={u}>{u}</option>)}
          </select>
        </Field>
        <Field label="Cost price per unit ₹"><input type="number" inputMode="decimal" value={f.costPrice} onChange={(e) => set('costPrice', e.target.value)} className={inputCls} data-testid="add-cost" /></Field>
        <Field label="Selling price per unit ₹" hint="Leave 0 if it is not sold on its own"><input type="number" inputMode="decimal" value={f.sellPrice} onChange={(e) => set('sellPrice', e.target.value)} className={inputCls} data-testid="add-sell" /></Field>
        <Field label="Reorder when below"><input type="number" value={f.reorderAt} onChange={(e) => set('reorderAt', e.target.value)} className={inputCls} /></Field>
        <Field label="Place (rack / box)"><input value={f.location} onChange={(e) => set('location', e.target.value)} className={inputCls} data-testid="add-location" /></Field>
        <div className="sm:col-span-2"><Field label="Supplier"><input value={f.supplier} onChange={(e) => set('supplier', e.target.value)} className={inputCls} /></Field></div>
        {f.kind === 'fabric' && (
          <div className="sm:col-span-2">
            <Field label="Show in the studio as" hint="Link it to a catalogue colour so the studio sells from this roll">
              <select value={f.colourId} onChange={(e) => set('colourId', e.target.value)} className={inputCls}>
                <option value="">Not in the studio yet</option>
                {catalogue.colours.filter((c) => !linked.has(c.id)).map((c) => <option key={c.id} value={c.id}>{catalogue.fabrics.find((x) => x.id === c.fabricId)?.name}, {c.name}</option>)}
              </select>
            </Field>
          </div>
        )}
      </div>
      <Btn variant="solid" className="mt-6" disabled={!ok || busy} testId="add-save" onClick={async () => {
        setBusy(true);
        const item = await addItem({
          kind: f.kind, name: f.name.trim(), category: f.category.trim() || 'Other', unit: f.unit, qty: Number(f.qty), reorderAt: Number(f.reorderAt) || 0,
          costPrice: Number(f.costPrice), sellPrice: Number(f.sellPrice) || 0,
          ...(f.supplier.trim() ? { supplier: f.supplier.trim() } : {}), ...(f.location.trim() ? { location: f.location.trim() } : {}),
          ...(f.colourId ? { colourId: f.colourId } : {}),
        }, user.name);
        setBusy(false);
        setF(blank);
        onAdded(item);
      }}><QrCode className="h-4 w-4" />Save and make QR</Btn>
    </Sheet>
  );
}

/** A4 sheet of labels, 3 across. */
function Labels({ items }: { items: StockItem[] }) {
  return (
    <div className="grid grid-cols-3 gap-[4mm] font-sans text-black">
      {items.map((i) => (
        <div key={i.code} className="flex h-[36mm] items-center gap-[3mm] border border-[#bbb] p-[3mm]" style={{ breakInside: 'avoid' }}>
          <Qr text={qrText.stock(i.code)} size={96} />
          <div className="min-w-0 text-[9pt] leading-tight">
            <div className="text-[13pt] font-medium tracking-[0.04em]">{i.code}</div>
            <div className="mt-1">{i.name}</div>
            <div className="mt-1 text-[8pt] text-[#555]">{i.category}{i.location ? ` · ${i.location}` : ''}</div>
            <div className="mt-1 text-[7pt] tracking-[0.2em] text-[#555]">EUDAEMON · EOS</div>
          </div>
        </div>
      ))}
    </div>
  );
}
