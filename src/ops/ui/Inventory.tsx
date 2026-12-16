// Stores: a full inventory module, the way professional apparel systems run a
// store. Dashboard (value, ABC classes, ageing, reorder suggestions), stock
// with fabric rolls and shades, purchase orders to suppliers, incoming goods
// (goods received notes with 4-point inspection and rolls), issue to orders and
// returns from the floor, stock counts, suppliers, and the full stock ledger.
// Every item and roll has a QR label; every movement says who and why.
import {
  AlertTriangle, ArrowDownToLine, ArrowRightLeft, ArrowUpFromLine, Boxes, ClipboardCheck, Download, FileText, IndianRupee, MapPin, PackageOpen,
  Plus, Printer, QrCode, Search, Send, ShoppingCart, Trash2, TrendingUp, Truck, Undo2, Users,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { useAuth } from '../../auth';
import { catalogue } from '../../data/catalogue';
import { addItem, addSupplier, adjust, createPo, issue, moveItem, postCount, postGrn, receive, returnStock, saveLocation, setPoStatus, setUpLocations } from '../actions';
import {
  parseQr, qrText, garmentLabel, LOCATION_KIND, type StoreLocation,
  type GrnLine, type PickLine, type PoLine, type PurchaseOrder, type RollIn, type StockItem, type Supplier, type Unit,
} from '../model';
import { useFactory } from '../live';
import { abc, ageing, freeQty, locationCode, onOrder, placeName, poOpenLines, poTotal, reorderSuggestions } from '../stockops';
import { BarChart, Btn, Donut, Field, PageHead, PrintPortal, Qr, Scanner, Section, Sheet, Stat, cx, day, inputAuto, inputCls, inr, time } from './kit';
import { useDashMotion } from './motion';
import { can } from './Workspace';

type Pending = { jobId: string; orderId: string; line: PickLine; item?: StockItem };
type Tab = 'dashboard' | 'stock' | 'locations' | 'pos' | 'grn' | 'issue' | 'count' | 'suppliers' | 'ledger';
const TABS: [Tab, string, typeof Boxes][] = [
  ['dashboard', 'Dashboard', TrendingUp], ['stock', 'Stock', Boxes], ['locations', 'Locations', MapPin], ['pos', 'Purchase orders', ShoppingCart], ['grn', 'Incoming goods', Truck],
  ['issue', 'Issue & returns', ArrowUpFromLine], ['count', 'Stock count', ClipboardCheck], ['suppliers', 'Suppliers', Users], ['ledger', 'Ledger', FileText],
];
const fmtQty = (n: number) => String(Math.round(n * 100) / 100);
const PO_STYLE: Record<PurchaseOrder['status'], string> = {
  draft: 'bg-[#f1f0ee] text-ink/70', sent: 'bg-[#e3efff] text-[#1d5fb0]', part: 'bg-[#fff1c2] text-[#7a5a00]', received: 'bg-[#e4f6e7] text-[#0a6b1a]', cancelled: 'bg-[#fdeeee] text-[#9b2c1f]',
};
const PO_NAME: Record<PurchaseOrder['status'], string> = { draft: 'Draft', sent: 'Sent', part: 'Part received', received: 'Received', cancelled: 'Cancelled' };
const MOVE_NAME: Record<string, string> = { receive: 'Received', issue: 'Issued', adjust: 'Adjusted', reserve: 'Set aside', unreserve: 'Released', return: 'Returned', reject: 'Rejected', move: 'Moved' };
const STATUS = (i: StockItem) => { const f = freeQty(i); return f <= 0 ? { t: 'Out', c: 'bg-[#fdeeee] text-[#9b2c1f]' } : f <= i.reorderAt ? { t: 'Low', c: 'bg-[#fff1c2] text-[#7a5a00]' } : { t: 'In stock', c: 'bg-[#e4f6e7] text-[#0a6b1a]' }; };

export default function Inventory() {
  const user = useAuth((s) => s.user)!;
  const edit = can.editStock(user.role);
  const [tab, setTab] = useState<Tab>('dashboard');
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [handing, setHanding] = useState<Pending | null>(null);
  const [printing, setPrinting] = useState<StockItem[] | null>(null);
  const [newPo, setNewPo] = useState<{ supplier?: Supplier; lines?: PoLine[] } | null>(null);
  const [receiving, setReceiving] = useState<{ po?: PurchaseOrder } | null>(null);
  const [msg, setMsg] = useState('');
  const [loc, setLoc] = useState<string | null>(null);
  const [addingLoc, setAddingLoc] = useState(false);
  const [printLocs, setPrintLocs] = useState<StoreLocation[] | null>(null);
  const { items, picks, jobs, locations } = useFactory();
  const root = useRef<HTMLDivElement>(null);
  useDashMotion(root, tab);

  const pending: Pending[] = useMemo(() => Object.entries(picks)
    .filter(([jobId]) => jobs[jobId] && jobs[jobId].stage !== 'delivered')
    .flatMap(([jobId, lines]) => Object.values(lines).filter((l) => l.taken < l.qty - 1e-9).map((line) => ({ jobId, orderId: jobs[jobId].orderId, line, item: items[line.code] })))
    .sort((a, b) => (jobs[a.jobId].createdAt).localeCompare(jobs[b.jobId].createdAt)), [picks, jobs, items]);

  function onCode(text: string) {
    const c = parseQr(text);
    if (c?.kind === 'location') {
      if (!locations[c.id]) { setMsg(`No location ${c.id}.`); return; }
      setMsg(''); setLoc(c.id); return;
    }
    if (!c || c.kind !== 'stock') { setMsg('Scan a stock label (FAB- or TRM-) or a location label (L-).'); return; }
    if (!items[c.id]) { setMsg(`No item ${c.id}.`); return; }
    setMsg('');
    const waiting = pending.find((p) => p.line.code === c.id);
    if (waiting && edit) setHanding(waiting); else setOpen(c.id);
  }

  return (
    <div data-testid="inventory" ref={root}>
      <PageHead title="Inventory" sub="The store: stock, suppliers, purchase orders, incoming goods and every movement."
        actions={edit && <>
          <Btn onClick={() => setNewPo({})} testId="new-po"><ShoppingCart className="h-4 w-4" />New purchase order</Btn>
          <Btn onClick={() => setReceiving({})} testId="receive-goods"><ArrowDownToLine className="h-4 w-4" />Receive goods</Btn>
          <Btn variant="brand" onClick={() => setAdding(true)} testId="add-item"><Plus className="h-4 w-4" />Add item</Btn>
        </>} />

      <nav className="mb-5 flex gap-1 overflow-x-auto rounded-xl bg-white p-1 ring-1 ring-[#e4e2dc]" aria-label="Inventory">
        {TABS.map(([k, label, Icon]) => (
          <button key={k} type="button" onClick={() => setTab(k)} aria-current={tab === k ? 'page' : undefined} data-testid={`inv-tab-${k}`}
            className={cx('inline-flex h-10 shrink-0 items-center gap-2 rounded-lg px-3.5 text-[13px]', tab === k ? 'bg-ink text-white' : 'text-ink/70 hover:bg-[#f3f1ec]')}>
            <Icon className="h-4 w-4" />{label}
            {k === 'issue' && pending.length > 0 && <span className="rounded-full bg-[#dc3c3d] px-1.5 text-[11px] leading-[18px] text-white">{new Set(pending.map((p) => p.jobId)).size}</span>}
          </button>
        ))}
      </nav>

      {tab === 'dashboard' && <DashboardTab edit={edit} pending={pending} onHand={setHanding} onCode={onCode} msg={msg} onOpen={setOpen} onPo={(supplier, lines) => setNewPo({ supplier, lines })} />}
      {tab === 'stock' && <StockTab onOpen={setOpen} onPrint={setPrinting} />}
      {tab === 'locations' && <LocationsTab edit={edit} onLoc={setLoc} onAdd={() => setAddingLoc(true)} onPrint={setPrintLocs} onCode={onCode} msg={msg} />}
      {tab === 'pos' && <PoTab edit={edit} onNew={() => setNewPo({})} onReceive={(po) => setReceiving({ po })} />}
      {tab === 'grn' && <GrnTab edit={edit} onReceive={() => setReceiving({})} />}
      {tab === 'issue' && <IssueTab edit={edit} pending={pending} onHand={setHanding} onCode={onCode} msg={msg} />}
      {tab === 'count' && <CountTab edit={edit} />}
      {tab === 'suppliers' && <SupplierTab edit={edit} />}
      {tab === 'ledger' && <LedgerTab />}

      <ItemSheet code={open} onClose={() => setOpen(null)} edit={edit} onPrint={(i) => setPrinting([i])} onLoc={(c) => { setOpen(null); setLoc(c); }} />
      {loc && locations[loc] && <LocationSheet code={loc} edit={edit} onClose={() => setLoc(null)} onItem={(c) => { setLoc(null); setOpen(c); }} onPrint={(l) => setPrintLocs([l])} />}
      {addingLoc && <AddLocationSheet onClose={() => setAddingLoc(false)} onAdded={(c) => { setAddingLoc(false); setLoc(c); }} />}
      {printLocs && <PrintPortal onDone={() => setPrintLocs(null)}><LocationLabels locs={printLocs} /></PrintPortal>}
      <AddSheet open={adding} onClose={() => setAdding(false)} onAdded={(i) => { setAdding(false); setOpen(i.code); }} />
      <HandSheet p={handing} onClose={() => setHanding(null)} />
      {newPo && <PoSheet init={newPo} onClose={() => setNewPo(null)} />}
      {receiving && <GrnSheet po={receiving.po} onClose={() => setReceiving(null)} />}
      {printing && <PrintPortal onDone={() => setPrinting(null)}><Labels items={printing} /></PrintPortal>}
    </div>
  );
}

// ── Dashboard ─────────────────────────────────────────────────────

function PicksBlock({ pending, onHand, edit }: { pending: Pending[]; onHand: (p: Pending) => void; edit: boolean }) {
  const { jobs, locations } = useFactory();
  const ids = Array.from(new Set(pending.map((p) => p.jobId)));
  if (!pending.length) return null;
  return (
    <Section title={`New orders: hand these over · ${ids.length}`} aside="Tap a line, or scan the box" accent="#dc3c3d" icon={<PackageOpen className="h-4 w-4 text-[#dc3c3d]" />}>
      <div className="grid gap-4 lg:grid-cols-2" data-testid="picks">
        {ids.map((jobId) => {
          const j = jobs[jobId];
          return (
            <div key={jobId}>
              <div className="mb-1.5 text-[13px] text-ink/70">{jobId} · {garmentLabel(j)} · {j.customerName}</div>
              <ul className="overflow-hidden rounded-lg border border-rule">
                {pending.filter((p) => p.jobId === jobId).map((p) => (
                  <li key={p.line.code}>
                    <button type="button" disabled={!edit} onClick={() => onHand(p)} data-testid={`pick-${jobId}-${p.line.code}`}
                      className={cx('grid w-full grid-cols-[110px_1fr_auto] items-center gap-3 border-b border-rule px-3 py-2.5 text-left text-[14px] last:border-0', !p.line.missing && 'ops-blink')}>
                      <span className="tabular-nums text-ink/75">{p.line.missing ? 'Not stocked' : p.line.code}</span>
                      <span className="text-ink">{p.line.name}{p.item?.location ? <span className="text-ink/55"> · <MapPin className="inline h-3 w-3" aria-hidden /> {placeName(p.item, locations)}</span> : null}</span>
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
  );
}

function DashboardTab({ edit, pending, onHand, onCode, msg, onOpen, onPo }: {
  edit: boolean; pending: Pending[]; onHand: (p: Pending) => void; onCode: (t: string) => void; msg: string; onOpen: (c: string) => void; onPo: (s: Supplier | undefined, l: PoLine[]) => void;
}) {
  const { items, moves, pos, suppliers, grns } = useFactory();
  const now = useMemo(() => new Date(), []);
  const list = Object.values(items);
  const value = list.reduce((s, i) => s + Math.max(0, i.qty) * i.costPrice, 0);
  const retail = list.reduce((s, i) => s + Math.max(0, i.qty) * (i.sellPrice || i.costPrice), 0);
  const poList = Object.values(pos);
  const openPos = poList.filter((p) => p.status === 'sent' || p.status === 'part');
  const openValue = openPos.reduce((s, p) => s + poTotal(p.lines.map((l) => ({ ...l, qty: l.qty - l.received }))), 0);
  const dueWeek = openPos.filter((p) => p.expected && new Date(p.expected).getTime() - now.getTime() < 7 * 86400000);
  const sugg = reorderSuggestions(list, poList, Object.values(suppliers));
  const classes = abc(list);
  const age = ageing(list, Object.values(moves), now);
  const byCat: Record<string, number> = {};
  list.forEach((i) => { byCat[i.category] = (byCat[i.category] ?? 0) + Math.max(0, i.qty) * i.costPrice; });
  const cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
  const top = cats.slice(0, 4);
  const rest = cats.slice(4).reduce((s, [, v]) => s + v, 0);
  const COLS = ['#257de0', '#f47230', '#00b894', '#6a4ce2', '#9a9a9a'];
  const recent = Object.values(moves).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8);
  const lowN = list.filter((i) => freeQty(i) <= i.reorderAt).length;
  return (
    <>
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-6">
        <Stat label="Stock value at cost" value={inr(value)} icon={IndianRupee} color="#6a4ce2" testId="stock-value" />
        <Stat label="At selling price" value={inr(retail)} icon={TrendingUp} color="#008a17" />
        <Stat label="Items" value={list.length} icon={Boxes} color="#257de0" note={`${Object.values(classes).filter((c) => c === 'A').length} are class A`} />
        <Stat label="Below reorder point" value={lowN} icon={AlertTriangle} tone={lowN ? 'warning' : 'good'} note={lowN ? 'See suggestions below' : 'All fine'} />
        <Stat label="On order" value={inr(openValue)} icon={ShoppingCart} color="#00b894" note={`${openPos.length} open, ${dueWeek.length} due this week`} />
        <Stat label="Orders to hand over" value={new Set(pending.map((p) => p.jobId)).size} icon={PackageOpen} tone={pending.length ? 'critical' : 'good'} note={pending.length ? 'Blinking below' : 'Nothing waiting'} />
      </div>
      <Section title="Scan a box or roll" className="mt-5"><Scanner onCode={onCode} label="Scan label" testId="inv-scan" />{msg && <p className="mt-2 text-[13px] text-[#9b2c1f]" role="alert">{msg}</p>}</Section>
      <div className="mt-5"><PicksBlock pending={pending} onHand={onHand} edit={edit} /></div>
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Section title="Stock value by category">
          <Donut data={[...top.map(([k, v], n) => ({ label: k, value: Math.round(v), color: COLS[n] })), ...(rest ? [{ label: 'Other', value: Math.round(rest), color: COLS[4] }] : [])]} format={inr} center={{ value: inr(value), label: 'at cost' }} testId="inv-donut" />
        </Section>
        <Section title="Stock age" aside="Value by days since the item last moved">
          <BarChart horizontal data={Object.entries(age.bands).map(([k, v], n) => ({ label: k, value: Math.round(v), color: ['#00b894', '#f2a600', '#f47230', '#dc3c3d'][n] }))} format={inr} testId="inv-ageing" />
        </Section>
      </div>
      <Section title={`Reorder suggestions · ${sugg.reduce((s, g) => s + g.lines.length, 0)}`} aside="Up to the maximum level, less what is already on order" className="mt-5">
        <div className="space-y-4" data-testid="reorder">
          {sugg.map((g) => (
            <div key={g.name} className="rounded-xl border border-[#ebe9e4]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#f1efea] px-4 py-2.5">
                <div className="text-[14px] font-medium text-ink">{g.name}{g.supplier ? <span className="font-normal text-ink/55"> · {g.supplier.leadDays} days to deliver</span> : null}</div>
                {edit && g.supplier && <Btn size="sm" variant="solid" testId={`reorder-po-${g.supplier.id}`} onClick={() => onPo(g.supplier!, g.lines.map((l) => ({ code: l.item.code, name: l.item.name, unit: l.item.unit, qty: l.suggest, unitCost: l.item.costPrice, received: 0 })))}><ShoppingCart className="h-3.5 w-3.5" />Make purchase order</Btn>}
              </div>
              <table className="w-full text-[13px]">
                <tbody>{g.lines.map((l) => (
                  <tr key={l.item.code} className="border-b border-[#f7f6f3] last:border-0">
                    <td className="px-4 py-2"><button type="button" className="hover:underline" onClick={() => onOpen(l.item.code)}>{l.item.code}</button></td>
                    <td>{l.item.name}</td>
                    <td className="text-right tabular-nums text-ink/60">{fmtQty(l.free)} free{l.ordered ? ` · ${fmtQty(l.ordered)} on order` : ''}</td>
                    <td className="px-4 text-right font-medium tabular-nums">Order {l.suggest} {l.item.unit}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          ))}
          {!sugg.length && <p className="text-[14px] text-ink/55">Nothing to reorder.</p>}
        </div>
      </Section>
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Section title="Due in from suppliers">
          <ul className="divide-y divide-[#f1efea] text-[14px]">
            {openPos.sort((a, b) => (a.expected ?? '').localeCompare(b.expected ?? '')).map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 py-2"><span>{p.id} · {p.supplierName}</span><span className={cx('text-[13px]', p.expected && p.expected < now.toISOString().slice(0, 10) ? 'font-medium text-[#c22f30]' : 'text-ink/60')}>{p.expected ? `Expected ${day(p.expected)}` : 'No date'}</span></li>
            ))}
            {!openPos.length && <li className="py-2 text-ink/55">Nothing on order.</li>}
          </ul>
        </Section>
        <Section title="Latest movements" aside={`${Object.keys(grns).length} goods receipts so far`}>
          <ul className="divide-y divide-[#f1efea] text-[13px]">
            {recent.map((m, i) => (
              <li key={i} className="grid grid-cols-[96px_1fr_auto] gap-3 py-2">
                <span className="text-ink/55">{time(m.at)}</span>
                <span>{MOVE_NAME[m.type]} · {m.code} {items[m.code]?.name ?? ''}{m.takenBy ? ` · ${m.takenBy}` : ''}</span>
                <span className={cx('tabular-nums', m.qty < 0 ? 'text-ink' : 'text-[#0a5d17]')}>{m.qty > 0 ? '+' : ''}{fmtQty(m.qty)}</span>
              </li>
            ))}
          </ul>
        </Section>
      </div>
    </>
  );
}

// ── Stock ─────────────────────────────────────────────────────────

function StockTab({ onOpen, onPrint }: { onOpen: (c: string) => void; onPrint: (i: StockItem[]) => void }) {
  const { items, pos, rolls, locations } = useFactory();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('all');
  const [kind, setKind] = useState<'all' | 'fabric' | 'trim' | 'low'>('all');
  const list = Object.values(items).sort((a, b) => a.code.localeCompare(b.code));
  const ordered = onOrder(Object.values(pos));
  const classes = abc(list);
  const cats = Array.from(new Set(list.map((i) => i.category))).sort();
  const shown = list.filter((i) => {
    if (kind === 'fabric' || kind === 'trim') { if (i.kind !== kind) return false; }
    if (kind === 'low' && freeQty(i) > i.reorderAt) return false;
    if (cat !== 'all' && i.category !== cat) return false;
    const s = q.trim().toLowerCase();
    return !s || `${i.code} ${i.name} ${i.category} ${i.location ?? ''} ${placeName(i, locations)} ${i.supplier ?? ''}`.toLowerCase().includes(s);
  });
  return (
    <Section>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex h-11 min-w-[240px] flex-1 items-center rounded-lg border border-line focus-within:border-ink">
          <Search className="mx-3 h-4 w-4 text-ink/45" aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search code, name, rack, supplier" className="h-full flex-1 bg-transparent text-[14px] outline-none" data-testid="inv-search" aria-label="Search stock" />
        </div>
        {(['all', 'fabric', 'trim', 'low'] as const).map((k) => (
          <button key={k} type="button" onClick={() => setKind(k)} aria-pressed={kind === k} data-testid={`inv-filter-${k}`}
            className={cx('h-10 rounded-full border px-4 text-[13px]', kind === k ? 'border-ink bg-ink text-white' : 'border-[#e4e2dc] bg-white text-ink/75')}>{{ all: 'All', fabric: 'Fabric', trim: 'Trims', low: 'Low or out' }[k]}</button>
        ))}
        <select value={cat} onChange={(e) => setCat(e.target.value)} className={cx(inputAuto, 'h-10 text-[13px]')} aria-label="Category">
          <option value="all">All categories</option>{cats.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <Btn size="sm" onClick={() => onPrint(shown)} testId="print-labels"><Printer className="h-3.5 w-3.5" />Labels ({shown.length})</Btn>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[980px] text-[13px]" data-testid="stock-table">
          <thead className="text-left text-[12px] text-ink/55">
            <tr className="border-b border-rule">
              <th className="py-2 font-normal">Code</th><th className="font-normal">Item</th><th className="font-normal">Status</th><th className="text-right font-normal">On hand</th>
              <th className="text-right font-normal">Set aside</th><th className="text-right font-normal">Free</th><th className="text-right font-normal">On order</th>
              <th className="text-right font-normal">Reorder at</th><th className="text-right font-normal">Avg cost</th><th className="text-right font-normal">Value</th><th className="pl-3 font-normal">ABC</th><th className="pl-3 font-normal">Place</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((i) => {
              const st = STATUS(i);
              const nRolls = Object.values(rolls[i.code] ?? {}).filter((r) => r.remaining > 0.05).length;
              return (
                <tr key={i.code} className="cursor-pointer border-b border-rule hover:bg-[#faf9f7]" onClick={() => onOpen(i.code)} data-testid={`item-${i.code}`}>
                  <td className="py-2.5 tabular-nums text-ink/80">{i.code}</td>
                  <td><div className="text-ink">{i.name}</div><div className="text-[11px] text-ink/55">{i.category}{i.supplier ? ` · ${i.supplier}` : ''}{nRolls ? ` · ${nRolls} rolls` : ''}</div></td>
                  <td><span className={cx('rounded-full px-2 text-[11px] leading-[20px]', st.c)}>{st.t}</span></td>
                  <td className="text-right tabular-nums">{fmtQty(i.qty)} {i.unit}</td>
                  <td className="text-right tabular-nums text-ink/60">{i.reserved ? fmtQty(i.reserved) : '—'}</td>
                  <td className="text-right font-medium tabular-nums">{fmtQty(freeQty(i))}</td>
                  <td className="text-right tabular-nums text-[#1d5fb0]">{ordered[i.code] ? fmtQty(ordered[i.code]) : '—'}</td>
                  <td className="text-right tabular-nums text-ink/60">{i.reorderAt}</td>
                  <td className="text-right tabular-nums">{inr(i.costPrice)}</td>
                  <td className="text-right tabular-nums">{inr(Math.max(0, i.qty) * i.costPrice)}</td>
                  <td className="pl-3"><span className={cx('grid h-6 w-6 place-items-center rounded text-[11px] font-semibold', classes[i.code] === 'A' ? 'bg-[#6a4ce2] text-white' : classes[i.code] === 'B' ? 'bg-[#d9d1fb] text-[#3d2a9a]' : 'bg-[#f1f0ee] text-ink/60')}>{classes[i.code]}</span></td>
                  <td className="pl-3 text-ink/65">{placeName(i, locations)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!shown.length && <p className="py-6 text-[14px] text-ink/55">Nothing matches.</p>}
      </div>
    </Section>
  );
}

// ── Purchase orders ───────────────────────────────────────────────

function PoTab({ edit, onNew, onReceive }: { edit: boolean; onNew: () => void; onReceive: (po: PurchaseOrder) => void }) {
  const { pos, suppliers } = useFactory();
  const [filter, setFilter] = useState<'open' | 'all'>('open');
  const [printPo, setPrintPo] = useState<PurchaseOrder | null>(null);
  const list = Object.values(pos).filter((p) => filter === 'all' || ['draft', 'sent', 'part'].includes(p.status)).sort((a, b) => b.id.localeCompare(a.id));
  return (
    <Section title="Purchase orders" aside={<div className="flex gap-2">{(['open', 'all'] as const).map((f) => <button key={f} type="button" onClick={() => setFilter(f)} aria-pressed={filter === f} className={cx('h-8 rounded-full px-3 text-[12px]', filter === f ? 'bg-ink text-white' : 'bg-[#f3f1ec] text-ink')}>{f === 'open' ? 'Open' : 'All'}</button>)}{edit && <Btn size="sm" variant="brand" onClick={onNew}><Plus className="h-3.5 w-3.5" />New</Btn>}</div>}>
      <div className="space-y-3" data-testid="po-list">
        {list.map((p) => {
          const sup = suppliers[p.supplierId];
          const total = poTotal(p.lines);
          return (
            <div key={p.id} className="rounded-xl border border-[#ebe9e4] p-4" data-testid={`po-${p.id}`}>
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-[15px] font-semibold text-ink">{p.id}</span>
                <span className={cx('rounded-full px-2 text-[11px] leading-[20px]', PO_STYLE[p.status])}>{PO_NAME[p.status]}</span>
                <span className="text-[14px] text-ink">{p.supplierName}</span>
                <span className="text-[13px] text-ink/55">{day(p.at)}{p.expected ? ` · expected ${day(p.expected)}` : ''}</span>
                <span className="ml-auto text-[15px] font-semibold tabular-nums">{inr(total)}</span>
              </div>
              <table className="mt-2 w-full text-[13px]">
                <tbody>{p.lines.map((l) => (
                  <tr key={l.code} className="border-t border-[#f3f1ec]">
                    <td className="py-1.5 pr-3 tabular-nums text-ink/70">{l.code}</td><td>{l.name}</td>
                    <td className="text-right tabular-nums">{fmtQty(l.qty)} {l.unit} × {inr(l.unitCost)}</td>
                    <td className="w-40 pl-4 text-right tabular-nums text-ink/60">{l.received ? `${fmtQty(l.received)} received` : ''}</td>
                  </tr>
                ))}</tbody>
              </table>
              <div className="mt-3 flex flex-wrap gap-2">
                <Btn size="sm" onClick={() => setPrintPo(p)} testId={`po-print-${p.id}`}><Printer className="h-3.5 w-3.5" />Print</Btn>
                {edit && p.status === 'draft' && <Btn size="sm" variant="solid" testId={`po-send-${p.id}`} onClick={async () => {
                  await setPoStatus(p, 'sent');
                  const phone = (sup?.phone ?? '').replace(/\D/g, '');
                  if (phone) window.open(`https://wa.me/91${phone}?text=${encodeURIComponent(`Purchase order ${p.id} from Eudaemon: ${p.lines.map((l) => `${l.name} ${fmtQty(l.qty)} ${l.unit}`).join(', ')}. Total ${inr(total)}.${p.expected ? ` Please deliver by ${day(p.expected)}.` : ''}`)}`, '_blank', 'noopener');
                }}><Send className="h-3.5 w-3.5" />Send to supplier</Btn>}
                {edit && (p.status === 'sent' || p.status === 'part') && <Btn size="sm" variant="brand" onClick={() => onReceive(p)} testId={`po-receive-${p.id}`}><ArrowDownToLine className="h-3.5 w-3.5" />Receive goods</Btn>}
                {edit && (p.status === 'draft' || p.status === 'sent') && <Btn size="sm" variant="text" onClick={() => setPoStatus(p, 'cancelled')}>Cancel</Btn>}
              </div>
            </div>
          );
        })}
        {!list.length && <p className="text-[14px] text-ink/55">No purchase orders.</p>}
      </div>
      {printPo && <PrintPortal onDone={() => setPrintPo(null)}><PoPrint po={printPo} supplier={suppliers[printPo.supplierId]} /></PrintPortal>}
    </Section>
  );
}

function PoPrint({ po, supplier }: { po: PurchaseOrder; supplier?: Supplier }) {
  return (
    <div className="font-sans text-[10pt] text-black">
      <div className="flex justify-between border-b-2 border-black pb-[3mm]">
        <div><div className="text-[16pt] font-medium tracking-[0.2em]">EUDAEMON</div><div className="text-[9pt]">Purchase order</div></div>
        <div className="text-right"><div className="text-[16pt] font-semibold">{po.id}</div><div>{day(po.at)}</div>{po.expected && <div>Deliver by {day(po.expected)}</div>}</div>
      </div>
      <div className="mt-[4mm]"><b>To:</b> {po.supplierName}{supplier?.phone ? ` · +91 ${supplier.phone}` : ''}{supplier?.email ? ` · ${supplier.email}` : ''}{supplier?.gst ? ` · GST ${supplier.gst}` : ''}</div>
      <table className="mt-[4mm] w-full border-collapse">
        <thead><tr>{['Code', 'Item', 'Quantity', 'Rate', 'Amount'].map((h) => <th key={h} className="border border-black px-2 py-1 text-left">{h}</th>)}</tr></thead>
        <tbody>{po.lines.map((l) => <tr key={l.code}><td className="border border-black px-2 py-1">{l.code}</td><td className="border border-black px-2">{l.name}</td><td className="border border-black px-2">{fmtQty(l.qty)} {l.unit}</td><td className="border border-black px-2">{inr(l.unitCost)}</td><td className="border border-black px-2 text-right">{inr(l.qty * l.unitCost)}</td></tr>)}</tbody>
        <tfoot><tr><td colSpan={4} className="border border-black px-2 py-1 text-right font-semibold">Total</td><td className="border border-black px-2 text-right font-semibold">{inr(poTotal(po.lines))}</td></tr></tfoot>
      </table>
      {po.note && <p className="mt-[3mm]">{po.note}</p>}
      <p className="mt-[6mm] text-[8pt]">Please quote {po.id} on your invoice and delivery note. Fabric is inspected on arrival (4-point system); rolls that fail are returned.</p>
    </div>
  );
}

function ItemPicker({ onPick, kind }: { onPick: (i: StockItem) => void; kind?: StockItem['kind'] }) {
  const items = useFactory((s) => s.items);
  const [q, setQ] = useState('');
  const hits = q.trim().length < 2 ? [] : Object.values(items).filter((i) => (!kind || i.kind === kind) && `${i.code} ${i.name}`.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 8);
  return (
    <div className="relative">
      <div className="flex h-11 items-center rounded-lg border border-line focus-within:border-ink"><Search className="mx-3 h-4 w-4 text-ink/45" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Add an item: type code or name" className="h-full flex-1 bg-transparent text-[14px] outline-none" data-testid="picker" aria-label="Find an item" /></div>
      {hits.length > 0 && (
        <ul className="absolute inset-x-0 top-12 z-20 max-h-64 overflow-y-auto rounded-lg border border-line bg-white shadow-lg">
          {hits.map((i) => <li key={i.code}><button type="button" className="w-full px-3 py-2 text-left text-[13px] hover:bg-[#f6f5f2]" onClick={() => { onPick(i); setQ(''); }} data-testid={`picker-${i.code}`}>{i.code} · {i.name} <span className="text-ink/50">({fmtQty(freeQty(i))} {i.unit} free)</span></button></li>)}
        </ul>
      )}
    </div>
  );
}

function PoSheet({ init, onClose }: { init: { supplier?: Supplier; lines?: PoLine[] }; onClose: () => void }) {
  const user = useAuth((s) => s.user)!;
  const suppliers = useFactory((s) => s.suppliers);
  const [supId, setSupId] = useState(init.supplier?.id ?? '');
  const [lines, setLines] = useState<PoLine[]>(init.lines ?? []);
  const sup = suppliers[supId];
  const [expected, setExpected] = useState(() => new Date(Date.now() + (init.supplier?.leadDays ?? 7) * 86400000).toISOString().slice(0, 10));
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Sheet open onClose={onClose} title="New purchase order" wide testId="po-sheet">
      <div className="grid gap-3 md:grid-cols-3">
        <Field label="Supplier">
          <select value={supId} onChange={(e) => { setSupId(e.target.value); const s = suppliers[e.target.value]; if (s) setExpected(new Date(Date.now() + s.leadDays * 86400000).toISOString().slice(0, 10)); }} className={inputCls} data-testid="po-supplier">
            <option value="">Choose…</option>{Object.values(suppliers).filter((s) => s.active).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
        <Field label="Deliver by" hint={sup ? `${sup.leadDays} days lead time` : undefined}><input type="date" value={expected} onChange={(e) => setExpected(e.target.value)} className={inputCls} data-testid="po-expected" /></Field>
        <Field label="Note"><input value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} /></Field>
      </div>
      <div className="mt-4"><ItemPicker onPick={(i) => setLines((l) => l.some((x) => x.code === i.code) ? l : [...l, { code: i.code, name: i.name, unit: i.unit, qty: Math.max(1, (i.maxLevel ?? i.reorderAt * 3) - Math.max(0, freeQty(i))), unitCost: i.costPrice, received: 0 }])} /></div>
      <table className="mt-3 w-full text-[13px]" data-testid="po-lines">
        <thead className="text-left text-[12px] text-ink/55"><tr><th className="py-1 font-normal">Item</th><th className="font-normal">Quantity</th><th className="font-normal">Rate ₹</th><th className="text-right font-normal">Amount</th><th /></tr></thead>
        <tbody>{lines.map((l, k) => (
          <tr key={l.code} className="border-t border-[#f1efea]">
            <td className="py-2 pr-2">{l.code} · {l.name}</td>
            <td className="pr-2"><input type="number" value={l.qty} onChange={(e) => setLines((x) => x.map((y, n) => (n === k ? { ...y, qty: Number(e.target.value) } : y)))} className={cx(inputAuto, 'w-24')} data-testid={`po-qty-${l.code}`} /> {l.unit}</td>
            <td className="pr-2"><input type="number" value={l.unitCost} onChange={(e) => setLines((x) => x.map((y, n) => (n === k ? { ...y, unitCost: Number(e.target.value) } : y)))} className={cx(inputAuto, 'w-28')} /></td>
            <td className="text-right tabular-nums">{inr(l.qty * l.unitCost)}</td>
            <td className="pl-2 text-right"><button type="button" onClick={() => setLines((x) => x.filter((_, n) => n !== k))} aria-label="Remove" className="grid h-8 w-8 place-items-center rounded text-ink/50 hover:bg-[#f6f5f2]"><Trash2 className="h-4 w-4" /></button></td>
          </tr>
        ))}</tbody>
      </table>
      <div className="mt-3 text-right text-[16px] font-semibold tabular-nums">Total {inr(poTotal(lines))}</div>
      <div className="mt-5 flex flex-wrap gap-2">
        <Btn disabled={!sup || !lines.length || busy} testId="po-save-draft" onClick={async () => { setBusy(true); await createPo({ supplier: sup!, lines, expected, note: note.trim() || undefined }, user.name); onClose(); }}>Save as draft</Btn>
        <Btn variant="brand" disabled={!sup || !lines.length || busy} testId="po-save-send" onClick={async () => { setBusy(true); await createPo({ supplier: sup!, lines, expected, note: note.trim() || undefined, send: true }, user.name); onClose(); }}><Send className="h-4 w-4" />Save and mark sent</Btn>
      </div>
    </Sheet>
  );
}

// ── Incoming goods (GRN) ──────────────────────────────────────────

function GrnTab({ edit, onReceive }: { edit: boolean; onReceive: () => void }) {
  const { grns } = useFactory();
  const list = Object.values(grns).sort((a, b) => b.at.localeCompare(a.at));
  return (
    <Section title="Goods received notes" aside={edit && <Btn size="sm" variant="brand" onClick={onReceive}><ArrowDownToLine className="h-3.5 w-3.5" />Receive goods</Btn>}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-[13px]" data-testid="grn-list">
          <thead className="text-left text-[12px] text-ink/55"><tr className="border-b border-rule"><th className="py-2 font-normal">GRN</th><th className="font-normal">Date</th><th className="font-normal">Supplier</th><th className="font-normal">Against</th><th className="font-normal">Invoice</th><th className="font-normal">Lines</th><th className="text-right font-normal">Value accepted</th></tr></thead>
          <tbody>{list.map((g) => (
            <tr key={g.id} className="border-b border-rule">
              <td className="py-2.5 font-medium">{g.id}</td><td>{time(g.at)}</td><td>{g.supplierName}</td><td>{g.poId ?? 'Direct'}</td><td>{g.invoice ?? '—'}</td>
              <td className="text-ink/70">{g.lines.map((l) => `${l.code} ${fmtQty(l.qty - l.rejected)}${l.rejected ? ` (+${fmtQty(l.rejected)} rejected)` : ''}${l.rolls?.length ? ` · ${l.rolls.length} rolls` : ''}`).join('; ')}</td>
              <td className="text-right tabular-nums">{inr(g.total)}</td>
            </tr>
          ))}</tbody>
        </table>
        {!list.length && <p className="py-6 text-[14px] text-ink/55">Nothing received yet.</p>}
      </div>
    </Section>
  );
}

function GrnSheet({ po: initial, onClose }: { po?: PurchaseOrder; onClose: () => void }) {
  const user = useAuth((s) => s.user)!;
  const { pos, suppliers, items } = useFactory();
  const [poId, setPoId] = useState(initial?.id ?? '');
  const po = poId ? pos[poId] : undefined;
  const [supId, setSupId] = useState(initial?.supplierId ?? '');
  const [invoice, setInvoice] = useState('');
  const [lines, setLines] = useState<GrnLine[]>(initial ? poOpenLines(initial) : []);
  const [labels, setLabels] = useState<{ code: string; roll: RollIn }[] | null>(null);
  const [rollPrint, setRollPrint] = useState<{ code: string; roll: RollIn }[] | null>(null);
  const [busy, setBusy] = useState(false);
  const openPos = Object.values(pos).filter((p) => p.status === 'sent' || p.status === 'part');
  const setLine = (k: number, patch: Partial<GrnLine>) => setLines((x) => x.map((y, n) => (n === k ? { ...y, ...patch } : y)));
  const addRoll = (k: number) => setLines((x) => x.map((y, n) => (n === k ? { ...y, rolls: [...(y.rolls ?? []), { rollNo: `${y.code.slice(4)}-${(y.rolls?.length ?? 0) + 1}`, length: 0, shade: 'A', width: 147, points: 0, pass: true }] } : y)));
  const setRoll = (k: number, r: number, patch: Partial<RollIn>) => setLines((x) => x.map((y, n) => {
    if (n !== k) return y;
    const rolls = (y.rolls ?? []).map((z, m) => (m === r ? { ...z, ...patch } : z));
    const good = rolls.filter((z) => z.pass !== false).reduce((s, z) => s + (z.length || 0), 0);
    const bad = rolls.filter((z) => z.pass === false).reduce((s, z) => s + (z.length || 0), 0);
    return { ...y, rolls, qty: Math.round((good + bad) * 100) / 100, rejected: Math.round(bad * 100) / 100 };
  }));
  const supplierName = po?.supplierName ?? suppliers[supId]?.name ?? '';
  const total = lines.reduce((s, l) => s + Math.max(0, l.qty - l.rejected) * l.unitCost, 0);
  return (
    <Sheet open onClose={onClose} title="Receive goods" wide testId="grn-sheet">
      <div className="grid gap-3 md:grid-cols-3">
        <Field label="Against purchase order">
          <select value={poId} onChange={(e) => { setPoId(e.target.value); const p = pos[e.target.value]; setLines(p ? poOpenLines(p) : []); if (p) setSupId(p.supplierId); }} className={inputCls} data-testid="grn-po">
            <option value="">No order (direct)</option>{openPos.map((p) => <option key={p.id} value={p.id}>{p.id} · {p.supplierName}</option>)}
          </select>
        </Field>
        {!po && <Field label="Supplier"><select value={supId} onChange={(e) => setSupId(e.target.value)} className={inputCls} data-testid="grn-supplier"><option value="">Choose…</option>{Object.values(suppliers).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>}
        <Field label="Supplier invoice / challan no."><input value={invoice} onChange={(e) => setInvoice(e.target.value)} className={inputCls} data-testid="grn-invoice" /></Field>
      </div>
      {!po && <div className="mt-4"><ItemPicker onPick={(i) => setLines((l) => [...l, { code: i.code, name: i.name, unit: i.unit, qty: 0, rejected: 0, unitCost: i.costPrice, inspection: 'not-checked' }])} /></div>}
      <div className="mt-4 space-y-3" data-testid="grn-lines">
        {lines.map((l, k) => {
          const fabric = items[l.code]?.kind === 'fabric';
          return (
            <div key={`${l.code}-${k}`} className="rounded-xl border border-[#ebe9e4] p-3">
              <div className="flex flex-wrap items-end gap-3">
                <div className="min-w-[200px] flex-1"><div className="text-[14px] text-ink">{l.code} · {l.name}</div><div className="text-[12px] text-ink/55">{po ? `Ordered, still to come: ${fmtQty(poOpenLines(po).find((x) => x.code === l.code)?.qty ?? 0)} ${l.unit}` : 'Direct receipt'}</div></div>
                <Field label={`Received (${l.unit})`}><input type="number" value={l.qty} onChange={(e) => setLine(k, { qty: Number(e.target.value) })} disabled={!!l.rolls?.length} className={cx(inputAuto, 'w-28')} data-testid={`grn-qty-${l.code}`} /></Field>
                <Field label="Rejected"><input type="number" value={l.rejected} onChange={(e) => setLine(k, { rejected: Number(e.target.value) })} disabled={!!l.rolls?.length} className={cx(inputAuto, 'w-24')} data-testid={`grn-rej-${l.code}`} /></Field>
                <Field label="Rate ₹"><input type="number" value={l.unitCost} onChange={(e) => setLine(k, { unitCost: Number(e.target.value) })} className={cx(inputAuto, 'w-28')} /></Field>
                <Field label="Inspection">
                  <select value={l.inspection} onChange={(e) => setLine(k, { inspection: e.target.value as GrnLine['inspection'] })} className={inputAuto} data-testid={`grn-insp-${l.code}`}>
                    <option value="not-checked">Not checked</option><option value="passed">Passed</option><option value="failed">Failed</option>
                  </select>
                </Field>
                <button type="button" onClick={() => setLines((x) => x.filter((_, n) => n !== k))} aria-label="Remove line" className="grid h-11 w-11 place-items-center rounded-lg text-ink/50 hover:bg-[#f6f5f2]"><Trash2 className="h-4 w-4" /></button>
              </div>
              {fabric && (
                <div className="mt-3 rounded-lg bg-[#f8f7f4] p-3">
                  <div className="mb-2 flex items-center justify-between text-[12px] text-ink/65"><span>Rolls: length, shade (dye lot), width, 4-point score. Failed rolls are rejected.</span><Btn size="sm" onClick={() => addRoll(k)} testId={`grn-addroll-${l.code}`}><Plus className="h-3.5 w-3.5" />Roll</Btn></div>
                  {(l.rolls ?? []).map((r, m) => (
                    <div key={m} className="mb-1.5 grid grid-cols-[90px_90px_70px_80px_80px_auto] items-center gap-2 text-[12px]">
                      <input value={r.rollNo} onChange={(e) => setRoll(k, m, { rollNo: e.target.value })} className={cx(inputAuto, 'h-9 text-[12px]')} aria-label="Roll number" />
                      <input type="number" value={r.length || ''} placeholder="metres" onChange={(e) => setRoll(k, m, { length: Number(e.target.value) })} className={cx(inputAuto, 'h-9 text-[12px]')} aria-label="Length" data-testid={`grn-roll-len-${l.code}-${m}`} />
                      <input value={r.shade ?? ''} placeholder="shade" onChange={(e) => setRoll(k, m, { shade: e.target.value })} className={cx(inputAuto, 'h-9 text-[12px]')} aria-label="Shade" />
                      <input type="number" value={r.width ?? ''} placeholder="width cm" onChange={(e) => setRoll(k, m, { width: Number(e.target.value) })} className={cx(inputAuto, 'h-9 text-[12px]')} aria-label="Width" />
                      <input type="number" value={r.points ?? ''} placeholder="points" onChange={(e) => setRoll(k, m, { points: Number(e.target.value) })} className={cx(inputAuto, 'h-9 text-[12px]')} aria-label="4-point score" />
                      <label className="flex items-center gap-1.5"><input type="checkbox" checked={r.pass !== false} onChange={(e) => setRoll(k, m, { pass: e.target.checked })} className="h-4 w-4" data-testid={`grn-roll-pass-${l.code}-${m}`} />Passed</label>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
        {!lines.length && <p className="text-[14px] text-ink/55">{po ? 'Everything on this order has been received.' : 'Choose an order, or add the items that came in.'}</p>}
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="text-[16px] font-semibold tabular-nums">Accepted value {inr(total)}</div>
        <Btn variant="brand" size="lg" disabled={busy || !supplierName || !lines.some((l) => l.qty > 0)} testId="grn-post" onClick={async () => {
          setBusy(true);
          await postGrn(items, { ...(po ? { poId: po.id, supplierId: po.supplierId } : supId ? { supplierId: supId } : {}), supplierName, ...(invoice.trim() ? { invoice: invoice.trim() } : {}), lines: lines.filter((l) => l.qty > 0), by: user.name }, po);
          setBusy(false);
          const rolls = lines.flatMap((l) => (l.rolls ?? []).filter((r) => r.pass !== false && r.length > 0).map((roll) => ({ code: l.code, roll })));
          if (rolls.length) setLabels(rolls); else onClose();
        }}><ArrowDownToLine className="h-5 w-5" />Post goods receipt</Btn>
      </div>
      {labels && (
        <div className="mt-5 rounded-xl bg-[#e4f6e7] p-4 text-[14px] text-[#0a5d17]" data-testid="grn-done">
          Received. Print a label for each roll and stick it on the roll.
          <div className="mt-3 flex gap-2"><Btn variant="solid" onClick={() => { const l = labels; setLabels(null); setRollPrint(l); }} testId="grn-print-rolls"><Printer className="h-4 w-4" />Print {labels.length} roll labels</Btn><Btn onClick={onClose}>Done</Btn></div>
        </div>
      )}
      {rollPrint && <PrintPortal onDone={() => { setRollPrint(null); onClose(); }}><RollLabels rolls={rollPrint} /></PrintPortal>}
    </Sheet>
  );
}

function RollLabels({ rolls }: { rolls: { code: string; roll: RollIn }[] }) {
  const items = useFactory.getState().items;
  return (
    <div className="grid grid-cols-3 gap-[4mm] font-sans text-black">
      {rolls.map(({ code, roll }, i) => (
        <div key={i} className="flex h-[40mm] items-center gap-[3mm] border border-[#999] p-[3mm]" style={{ breakInside: 'avoid' }}>
          <Qr text={qrText.stock(code)} size={96} />
          <div className="text-[8.5pt] leading-tight">
            <div className="text-[12pt] font-semibold">{code}</div>
            <div>{items[code]?.name}</div>
            <div className="mt-1">Roll {roll.rollNo} · {roll.length} m</div>
            <div>Shade {roll.shade ?? '—'} · {roll.width ?? '—'} cm</div>
            <div>4-point {roll.points ?? '—'}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Issue & returns ───────────────────────────────────────────────

function IssueTab({ edit, pending, onHand, onCode, msg }: { edit: boolean; pending: Pending[]; onHand: (p: Pending) => void; onCode: (t: string) => void; msg: string }) {
  const user = useAuth((s) => s.user)!;
  const { items, workers, jobs } = useFactory();
  const [mode, setMode] = useState<'issue' | 'return'>('issue');
  const [item, setItem] = useState<StockItem | null>(null);
  const [qty, setQty] = useState('');
  const [who, setWho] = useState('');
  const [jobId, setJobId] = useState('');
  const [reason, setReason] = useState('');
  const [done, setDone] = useState('');
  const [err, setErr] = useState('');
  const open = Object.values(jobs).filter((j) => j.stage !== 'delivered' && j.stage !== 'ready');
  return (
    <>
      <Section title="Scan a box or roll"><Scanner onCode={onCode} label="Scan label" testId="inv-scan" />{msg && <p className="mt-2 text-[13px] text-[#9b2c1f]" role="alert">{msg}</p>}</Section>
      <div className="mt-5"><PicksBlock pending={pending} onHand={onHand} edit={edit} /></div>
      {edit && (
        <Section title="Issue or take back by hand" className="mt-5">
          <div className="mb-3 flex gap-2">
            {(['issue', 'return'] as const).map((m) => <button key={m} type="button" onClick={() => setMode(m)} aria-pressed={mode === m} data-testid={`ir-${m}`} className={cx('inline-flex h-10 items-center gap-2 rounded-full px-4 text-[13px]', mode === m ? 'bg-ink text-white' : 'bg-[#f3f1ec]')}>{m === 'issue' ? <><ArrowUpFromLine className="h-4 w-4" />Issue to the floor</> : <><Undo2 className="h-4 w-4" />Return to stock</>}</button>)}
          </div>
          {item ? <div className="mb-3 flex items-center justify-between rounded-lg bg-[#f6f5f2] px-3 py-2 text-[14px]"><span>{item.code} · {item.name} · {fmtQty(items[item.code]?.qty ?? 0)} {item.unit} in stock</span><button type="button" className="text-[13px] underline" onClick={() => setItem(null)}>Change</button></div> : <ItemPicker onPick={setItem} />}
          <div className="mt-3 grid gap-3 md:grid-cols-4">
            <Field label={`Quantity${item ? ` (${item.unit})` : ''}`}><input type="number" value={qty} onChange={(e) => setQty(e.target.value)} className={inputCls} data-testid="ir-qty" /></Field>
            <Field label="For order (optional)"><select value={jobId} onChange={(e) => setJobId(e.target.value)} className={inputCls}><option value="">—</option>{open.map((j) => <option key={j.id} value={j.id}>{j.id} · {j.customerName.split(' ')[0]}</option>)}</select></Field>
            {mode === 'issue'
              ? <Field label="Taken by"><select value={who} onChange={(e) => setWho(e.target.value)} className={inputCls} data-testid="ir-who"><option value="">Choose…</option>{Object.values(workers).filter((w) => w.active).map((w) => <option key={w.id} value={w.name}>{w.name} · {w.dept}</option>)}</select></Field>
              : <Field label="Why"><select value={reason} onChange={(e) => setReason(e.target.value)} className={inputCls} data-testid="ir-reason"><option value="">Choose…</option>{['Left over after cutting', 'Not needed', 'Order cancelled', 'Wrong item issued'].map((r) => <option key={r}>{r}</option>)}</select></Field>}
            <div className="flex items-end">
              <Btn variant="solid" className="w-full" disabled={!item || !qty || (mode === 'issue' ? !who : !reason)} testId="ir-save" onClick={async () => {
                const it = items[item!.code];
                const e = mode === 'issue'
                  ? await issue(it, Number(qty), { by: user.name, takenBy: who, ...(jobId ? { jobId, orderId: jobs[jobId].orderId } : {}) })
                  : await returnStock(it, Number(qty), user.name, reason, jobId || undefined);
                if (e) { setErr(e); return; }
                setErr(''); setDone(`${mode === 'issue' ? 'Issued' : 'Returned'} ${qty} ${it.unit} of ${it.code}.`); setQty(''); setItem(null); setWho(''); setReason(''); setJobId('');
              }}>{mode === 'issue' ? 'Issue' : 'Take back'}</Btn>
            </div>
          </div>
          {err && <p className="mt-2 text-[13px] text-[#9b2c1f]" role="alert">{err}</p>}
          {done && <p className="mt-2 text-[13px] text-[#0a5d17]" role="status" data-testid="ir-done">{done}</p>}
        </Section>
      )}
    </>
  );
}

// ── Stock count ───────────────────────────────────────────────────

function CountTab({ edit }: { edit: boolean }) {
  const user = useAuth((s) => s.user)!;
  const { items, counts, locations } = useFactory();
  const cats = Array.from(new Set(Object.values(items).map((i) => i.category))).sort();
  const [scope, setScope] = useState(cats[0] ?? '');
  const [counted, setCounted] = useState<Record<string, string>>({});
  const [result, setResult] = useState<string>('');
  const list = Object.values(items).filter((i) => i.category === scope).sort((a, b) => placeName(a, locations).localeCompare(placeName(b, locations)) || a.code.localeCompare(b.code));
  const entered = Object.entries(counted).filter(([code, v]) => v !== '' && list.some((i) => i.code === code));
  const past = Object.values(counts).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 6);
  return (
    <div className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
      <Section title="Count the shelf" aside={<select value={scope} onChange={(e) => { setScope(e.target.value); setCounted({}); setResult(''); }} className={cx(inputAuto, 'h-9 text-[13px]')} aria-label="Category to count" data-testid="count-scope">{cats.map((c) => <option key={c}>{c}</option>)}</select>}>
        <p className="mb-3 text-[13px] text-ink/60">Count what is on the shelf and type it in. Leave blank what you did not count. Differences are corrected with the reason "Stock count".</p>
        <table className="w-full text-[13px]" data-testid="count-table">
          <thead className="text-left text-[12px] text-ink/55"><tr className="border-b border-rule"><th className="py-1.5 font-normal">Place</th><th className="font-normal">Item</th><th className="text-right font-normal">System</th><th className="text-right font-normal">Counted</th><th className="text-right font-normal">Difference</th></tr></thead>
          <tbody>{list.map((i) => {
            const v = counted[i.code];
            const diff = v === undefined || v === '' ? null : Math.round((Number(v) - i.qty) * 100) / 100;
            return (
              <tr key={i.code} className="border-b border-[#f1efea]">
                <td className="py-1.5 text-ink/60">{placeName(i, locations) || '—'}</td><td>{i.code} · {i.name}</td>
                <td className="text-right tabular-nums">{fmtQty(i.qty)} {i.unit}</td>
                <td className="text-right"><input type="number" value={v ?? ''} disabled={!edit} onChange={(e) => setCounted((c) => ({ ...c, [i.code]: e.target.value }))} className={cx(inputAuto, 'h-9 w-24 text-right text-[13px]')} data-testid={`count-${i.code}`} aria-label={`Counted ${i.code}`} /></td>
                <td className={cx('text-right font-medium tabular-nums', diff === null ? '' : diff < 0 ? 'text-[#c22f30]' : diff > 0 ? 'text-[#0a6b1a]' : 'text-ink/50')}>{diff === null ? '' : diff > 0 ? `+${diff}` : diff}</td>
              </tr>
            );
          })}</tbody>
        </table>
        {edit && <Btn variant="solid" className="mt-4" disabled={!entered.length} testId="count-post" onClick={async () => {
          const lines = await postCount(items, Object.fromEntries(entered.map(([c, v]) => [c, Number(v)])), scope, user.name);
          const off = lines.filter((l) => l.variance !== 0).length;
          setResult(`${lines.length} counted, ${off} corrected.`); setCounted({});
        }}><ClipboardCheck className="h-4 w-4" />Post count ({entered.length})</Btn>}
        {result && <p className="mt-2 text-[13px] text-[#0a5d17]" role="status" data-testid="count-done">{result}</p>}
      </Section>
      <Section title="Past counts">
        <ul className="divide-y divide-[#f1efea] text-[13px]">
          {past.map((c) => <li key={c.id} className="py-2"><b className="font-medium">{c.id}</b> · {c.scope} · {time(c.at)} · {c.by}<div className="text-ink/60">{c.lines.length} counted, {c.lines.filter((l) => l.variance).length} corrected</div></li>)}
          {!past.length && <li className="py-2 text-ink/55">No counts yet.</li>}
        </ul>
      </Section>
    </div>
  );
}

// ── Suppliers ─────────────────────────────────────────────────────

function SupplierTab({ edit }: { edit: boolean }) {
  const { suppliers, pos, items } = useFactory();
  const [f, setF] = useState({ name: '', phone: '', email: '', gst: '', leadDays: '7', supplies: '' });
  const list = Object.values(suppliers).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="grid gap-5 xl:grid-cols-[1.5fr_1fr]">
      <Section title={`Suppliers · ${list.length}`}>
        <div className="grid gap-3 sm:grid-cols-2" data-testid="supplier-list">
          {list.map((s) => {
            const theirPos = Object.values(pos).filter((p) => p.supplierId === s.id);
            const open = theirPos.filter((p) => p.status === 'sent' || p.status === 'part');
            const n = Object.values(items).filter((i) => i.supplier === s.name).length;
            return (
              <div key={s.id} className="rounded-xl border border-[#ebe9e4] p-4">
                <div className="flex items-start justify-between gap-2"><div className="text-[15px] font-medium text-ink">{s.name}</div><span className="text-[12px] text-ink/50">{s.id}</span></div>
                <div className="mt-0.5 text-[13px] text-ink/65">{s.supplies}</div>
                <div className="mt-2 text-[12px] text-ink/60">{s.phone ? `+91 ${s.phone}` : ''}{s.email ? ` · ${s.email}` : ''}</div>
                <div className="mt-2 flex flex-wrap gap-2 text-[12px]">
                  <span className="rounded-full bg-[#f3f1ec] px-2 leading-[20px]">{s.leadDays} days lead time</span>
                  <span className="rounded-full bg-[#f3f1ec] px-2 leading-[20px]">{n} items</span>
                  <span className="rounded-full bg-[#e3efff] px-2 leading-[20px] text-[#1d5fb0]">{open.length} open orders</span>
                </div>
              </div>
            );
          })}
        </div>
      </Section>
      {edit && (
        <Section title="Add a supplier">
          <div className="space-y-3">
            <Field label="Name"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={inputCls} data-testid="sup-name" /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Phone"><input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} className={inputCls} /></Field>
              <Field label="Lead time (days)"><input type="number" value={f.leadDays} onChange={(e) => setF({ ...f, leadDays: e.target.value })} className={inputCls} /></Field>
            </div>
            <Field label="Email"><input value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} className={inputCls} /></Field>
            <Field label="GST number"><input value={f.gst} onChange={(e) => setF({ ...f, gst: e.target.value })} className={inputCls} /></Field>
            <Field label="Supplies"><input value={f.supplies} onChange={(e) => setF({ ...f, supplies: e.target.value })} placeholder="e.g. linen, cotton shirting" className={inputCls} /></Field>
            <Btn variant="solid" disabled={!f.name.trim()} testId="sup-save" onClick={async () => {
              await addSupplier({ name: f.name.trim(), leadDays: Number(f.leadDays) || 7, ...(f.phone.trim() ? { phone: f.phone.replace(/\D/g, '') } : {}), ...(f.email.trim() ? { email: f.email.trim() } : {}), ...(f.gst.trim() ? { gst: f.gst.trim() } : {}), ...(f.supplies.trim() ? { supplies: f.supplies.trim() } : {}) });
              setF({ name: '', phone: '', email: '', gst: '', leadDays: '7', supplies: '' });
            }}><Plus className="h-4 w-4" />Add supplier</Btn>
          </div>
        </Section>
      )}
    </div>
  );
}

// ── Ledger ────────────────────────────────────────────────────────

function LedgerTab() {
  const { moves, items } = useFactory();
  const [type, setType] = useState('all');
  const [q, setQ] = useState('');
  const list = Object.values(moves).filter((m) => (type === 'all' || m.type === type) && (!q.trim() || `${m.code} ${items[m.code]?.name ?? ''} ${m.takenBy ?? ''} ${m.orderId ?? ''} ${m.ref ?? ''}`.toLowerCase().includes(q.trim().toLowerCase())))
    .sort((a, b) => b.at.localeCompare(a.at));
  const csv = () => {
    const rows = [['Date', 'Code', 'Item', 'Type', 'Qty', 'Unit', 'Order', 'Ref', 'Taken by', 'Reason', 'By'], ...list.map((m) => [m.at, m.code, items[m.code]?.name ?? '', MOVE_NAME[m.type], m.qty, items[m.code]?.unit ?? '', m.orderId ?? '', m.ref ?? '', m.takenBy ?? '', m.reason ?? m.note ?? '', m.by])];
    const blob = new Blob([rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')], { type: 'text/csv' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'eos-stock-ledger.csv'; a.click();
  };
  return (
    <Section title={`Stock ledger · ${list.length} movements`} aside={<Btn size="sm" onClick={csv} testId="ledger-csv"><Download className="h-3.5 w-3.5" />Export CSV</Btn>}>
      <div className="mb-3 flex flex-wrap gap-2">
        <div className="flex h-10 min-w-[220px] flex-1 items-center rounded-lg border border-line"><Search className="mx-3 h-4 w-4 text-ink/45" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Item, order, person, GRN" className="h-full flex-1 bg-transparent text-[13px] outline-none" aria-label="Search the ledger" data-testid="ledger-search" /></div>
        <select value={type} onChange={(e) => setType(e.target.value)} className={cx(inputAuto, 'h-10 text-[13px]')} aria-label="Movement type"><option value="all">All movements</option>{Object.entries(MOVE_NAME).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      </div>
      <div className="max-h-[560px] overflow-auto">
        <table className="w-full min-w-[820px] text-[13px]" data-testid="ledger">
          <thead className="sticky top-0 bg-white text-left text-[12px] text-ink/55"><tr className="border-b border-rule"><th className="py-2 font-normal">When</th><th className="font-normal">Item</th><th className="font-normal">Movement</th><th className="font-normal">Order / ref</th><th className="font-normal">Who</th><th className="text-right font-normal">Qty</th></tr></thead>
          <tbody>{list.slice(0, 300).map((m, i) => (
            <tr key={i} className="border-b border-[#f1efea]">
              <td className="py-1.5 text-ink/60">{time(m.at)}</td>
              <td>{m.code} <span className="text-ink/55">{items[m.code]?.name}</span></td>
              <td>{MOVE_NAME[m.type]}{m.reason ? <span className="text-ink/55"> · {m.reason}</span> : m.note ? <span className="text-ink/55"> · {m.note}</span> : null}</td>
              <td className="text-ink/70">{[m.orderId, m.ref].filter(Boolean).join(' · ') || '—'}</td>
              <td className="text-ink/70">{m.takenBy ? `${m.takenBy} (${m.by})` : m.by}</td>
              <td className={cx('text-right tabular-nums', m.qty < 0 ? 'text-ink' : 'text-[#0a5d17]')}>{m.qty > 0 ? '+' : ''}{fmtQty(m.qty)}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </Section>
  );
}

// ── Item card ─────────────────────────────────────────────────────

function ItemSheet({ code, onClose, edit, onPrint, onLoc }: { code: string | null; onClose: () => void; edit: boolean; onPrint: (i: StockItem) => void; onLoc: (code: string) => void }) {
  const user = useAuth((s) => s.user)!;
  const { items, moves, workers, rolls, pos, locations } = useFactory();
  const [to, setTo] = useState('');
  const [spot, setSpot] = useState('');
  const i = code ? items[code] : undefined;
  const [mode, setMode] = useState<'in' | 'out' | 'edit' | 'move' | null>(null);
  const [qty, setQty] = useState('');
  const [who, setWho] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const [draft, setDraft] = useState<Partial<StockItem>>({});
  if (!i) return null;
  const history = Object.values(moves).filter((m) => m.code === i.code).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 30);
  const myRolls = Object.values(rolls[i.code] ?? {}).filter((r) => r.remaining > 0.05).sort((a, b) => (a.shade ?? '').localeCompare(b.shade ?? '') || a.id.localeCompare(b.id));
  const ordered = onOrder(Object.values(pos))[i.code] ?? 0;
  const reset = () => { setMode(null); setQty(''); setWho(''); setNote(''); setErr(''); setDraft({}); };
  const submit = async () => {
    const n = Number(qty);
    const e = mode === 'in' ? await receive(i, n, user.name, note || undefined) : await issue(i, n, { by: user.name, takenBy: who || undefined });
    if (e) setErr(e); else reset();
  };
  const st = STATUS(i);
  return (
    <Sheet open onClose={() => { reset(); onClose(); }} title={i.code} wide testId="item-sheet">
      <div className="grid gap-6 md:grid-cols-[1fr_auto]">
        <div>
          <div className="flex items-center gap-2"><div className="font-sans text-[26px] font-semibold leading-tight tracking-[-0.02em] text-ink">{i.name}</div><span className={cx('rounded-full px-2 text-[11px] leading-[20px]', st.c)}>{st.t}</span></div>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[['On hand', `${fmtQty(i.qty)} ${i.unit}`], ['Set aside', `${fmtQty(i.reserved)} ${i.unit}`], ['Free', `${fmtQty(freeQty(i))} ${i.unit}`], ['On order', `${fmtQty(ordered)} ${i.unit}`]].map(([k, v]) => (
              <div key={k} className="rounded-lg bg-[#f6f5f2] p-3"><div className="text-[12px] text-ink/55">{k}</div><div className="text-[18px] font-semibold tabular-nums" data-testid={k === 'On hand' ? 'item-qty' : undefined}>{v}</div></div>
            ))}
          </div>
          <dl className="mt-4 grid grid-cols-[150px_1fr] gap-y-1.5 text-[14px]">
            <dt className="text-ink/60">Reorder at / max</dt><dd>{i.reorderAt} / {i.maxLevel ?? i.reorderAt * 3} {i.unit}</dd>
            <dt className="text-ink/60">Average cost / selling</dt><dd>{inr(i.costPrice)} / {i.sellPrice ? inr(i.sellPrice) : '—'} per {i.unit}</dd>
            <dt className="text-ink/60">Value at cost</dt><dd>{inr(Math.max(0, i.qty) * i.costPrice)}</dd>
            <dt className="text-ink/60">Category</dt><dd>{i.category}</dd>
            {i.supplier && <><dt className="text-ink/60">Supplier</dt><dd>{i.supplier}</dd></>}
            <dt className="text-ink/60">Stored at</dt><dd data-testid="item-place">{i.location ? (locations[i.location]
              ? <button type="button" className="inline-flex items-center gap-1 underline-offset-2 hover:underline" onClick={() => onLoc(i.location!)} data-testid="item-place-open"><MapPin className="h-3.5 w-3.5" />{placeName(i, locations)} <span className="text-ink/50">{i.location}</span></button>
              : <>{i.location} <span className="text-[12px] text-ink/50">(not a set-up location yet)</span></>) : <span className="text-ink/50">No place set</span>}</dd>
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
          <Btn variant={mode === 'move' ? 'solid' : 'line'} onClick={() => { setMode('move'); setTo(i.location && locations[i.location] ? i.location : ''); setSpot(i.spot ?? ''); }} testId="item-move"><ArrowRightLeft className="h-4 w-4" />Move</Btn>
          <Btn variant={mode === 'edit' ? 'solid' : 'line'} onClick={() => { setMode('edit'); setDraft({ qty: i.qty, reorderAt: i.reorderAt, maxLevel: i.maxLevel ?? i.reorderAt * 3, costPrice: i.costPrice, sellPrice: i.sellPrice, supplier: i.supplier ?? '' }); }} testId="item-edit">Edit</Btn>
        </div>
      )}
      {(mode === 'in' || mode === 'out') && (
        <div className="mt-4 grid gap-3 rounded-xl border border-rule p-4 md:grid-cols-3">
          <Field label={`How much (${i.unit})`}><input type="number" inputMode="decimal" min="0" step="0.1" value={qty} onChange={(e) => setQty(e.target.value)} className={inputCls} data-testid="move-qty" /></Field>
          {mode === 'out'
            ? <Field label="Who took it"><select value={who} onChange={(e) => setWho(e.target.value)} className={inputCls} data-testid="move-who"><option value="">Choose…</option>{Object.values(workers).filter((w) => w.active).map((w) => <option key={w.id} value={w.name}>{w.name} · {w.dept}</option>)}</select></Field>
            : <Field label="Note (bill, supplier)"><input value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} /></Field>}
          <div className="flex items-end"><Btn variant="solid" onClick={submit} disabled={!qty || (mode === 'out' && !who)} testId="move-save">{mode === 'in' ? 'Add to stock' : 'Take out'}</Btn></div>
          {err && <p className="text-[13px] text-[#9b2c1f] md:col-span-3" role="alert">{err}</p>}
        </div>
      )}
      {mode === 'move' && (
        <div className="mt-4 grid gap-3 rounded-xl border border-rule p-4 md:grid-cols-3" data-testid="move-panel">
          <Field label="Move to"><select value={to} onChange={(e) => setTo(e.target.value)} className={inputCls} data-testid="move-to">
            <option value="">Choose a location…</option>
            {Array.from(new Set(Object.values(locations).filter((l) => l.active).map((l) => l.zone))).sort().map((z) => (
              <optgroup key={z} label={z}>{Object.values(locations).filter((l) => l.active && l.zone === z).sort((a, b) => a.code.localeCompare(b.code)).map((l) => <option key={l.code} value={l.code}>{l.name} · {l.code}</option>)}</optgroup>
            ))}
          </select></Field>
          <Field label="Shelf or position (optional)"><input value={spot} onChange={(e) => setSpot(e.target.value)} placeholder="e.g. top shelf" className={inputCls} data-testid="move-spot" /></Field>
          <div className="flex items-end"><Btn variant="solid" disabled={!to || (to === i.location && spot === (i.spot ?? ''))} testId="move-confirm" onClick={async () => { await moveItem(i, to, user.name, { from: placeName(i, locations), to: locations[to].name }, spot, Object.keys(rolls[i.code] ?? {})); reset(); }}>Move here</Btn></div>
        </div>
      )}
      {mode === 'edit' && (
        <div className="mt-4 grid gap-3 rounded-xl border border-rule p-4 md:grid-cols-3">
          {([['qty', `Counted stock (${i.unit})`, 'number'], ['reorderAt', 'Reorder at', 'number'], ['maxLevel', 'Maximum level', 'number'], ['costPrice', 'Average cost ₹', 'number'], ['sellPrice', 'Selling price ₹', 'number'], ['supplier', 'Supplier', 'text']] as const).map(([k, l, t]) => (
            <Field key={k} label={l}><input type={t} value={String(draft[k] ?? '')} onChange={(e) => setDraft((d) => ({ ...d, [k]: t === 'number' ? Number(e.target.value) : e.target.value }))} className={inputCls} data-testid={`edit-${k}`} /></Field>
          ))}
          <div className="md:col-span-3"><Btn variant="solid" testId="edit-save" onClick={async () => { await adjust(i, draft, user.name); reset(); }}>Save</Btn></div>
        </div>
      )}
      {i.kind === 'fabric' && (
        <Section title={`Rolls · ${myRolls.length}`} className="mt-5" aside="Cut one shade per garment">
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]" data-testid="item-rolls">
              <thead className="text-left text-[12px] text-ink/55"><tr className="border-b border-rule"><th className="py-1 font-normal">Roll</th><th className="font-normal">Shade</th><th className="text-right font-normal">Left</th><th className="text-right font-normal">Of</th><th className="text-right font-normal">Width</th><th className="text-right font-normal">4-point</th><th className="pl-3 font-normal">Received</th></tr></thead>
              <tbody>{myRolls.map((r) => (
                <tr key={r.id} className="border-b border-[#f1efea]">
                  <td className="py-1.5">{r.rollNo} <span className="text-ink/45">{r.id}</span></td><td><span className="rounded bg-[#f3f1ec] px-1.5">{r.shade ?? '—'}</span></td>
                  <td className="text-right font-medium tabular-nums">{fmtQty(r.remaining)} m</td><td className="text-right tabular-nums text-ink/55">{fmtQty(r.length)} m</td>
                  <td className="text-right tabular-nums text-ink/70">{r.width ? `${r.width} cm` : '—'}</td><td className={cx('text-right tabular-nums', (r.points ?? 0) > 28 ? 'text-[#c22f30]' : 'text-ink/70')}>{r.points ?? '—'}</td>
                  <td className="pl-3 text-ink/60">{r.grnId}</td>
                </tr>
              ))}</tbody>
            </table>
            {!myRolls.length && <p className="py-2 text-[13px] text-ink/55">No rolls recorded.</p>}
          </div>
        </Section>
      )}
      <Section title="Ledger" className="mt-5">
        <ul className="text-[13px]">
          {history.map((m, k) => (
            <li key={k} className="grid grid-cols-[120px_1fr_auto] gap-3 border-b border-rule py-2">
              <span className="text-ink/55">{time(m.at)}</span>
              <span>{MOVE_NAME[m.type]}{m.ref ? ` · ${m.ref}` : ''}{m.orderId ? ` · ${m.orderId}` : ''}{m.takenBy ? ` · taken by ${m.takenBy}` : ''}{m.reason ? ` · ${m.reason}` : m.note ? ` · ${m.note}` : ''} <span className="text-ink/50">({m.by})</span></span>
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
  const locations = useFactory((s) => s.locations);
  const [who, setWho] = useState('');
  const [qty, setQty] = useState('');
  const [err, setErr] = useState('');
  if (!p) return null;
  const item = items[p.line.code];
  const left = p.line.qty - p.line.taken;
  return (
    <Sheet open onClose={() => { setWho(''); setQty(''); setErr(''); onClose(); }} title="Hand over" testId="hand-sheet">
      <p className="text-[15px] text-ink">{p.line.name}</p>
      <p className="mt-1 text-[13px] text-ink/60">{p.jobId} needs {fmtQty(left)} {p.line.unit}{item ? `. ${fmtQty(item.qty)} ${item.unit} in stock at ${placeName(item, locations) || 'stores'}.` : '.'}</p>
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
  const locations = useFactory((s) => s.locations);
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
        <Field label="Stored at" hint="Add new places under Locations"><select value={f.location} onChange={(e) => set('location', e.target.value)} className={inputCls} data-testid="add-location">
          <option value="">Choose a location…</option>
          {Object.values(locations).filter((l) => l.active).sort((a, b) => a.zone.localeCompare(b.zone) || a.code.localeCompare(b.code)).map((l) => <option key={l.code} value={l.code}>{l.zone} · {l.name} ({l.code})</option>)}
        </select></Field>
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
  const locations = useFactory((s) => s.locations);
  return (
    <div className="grid grid-cols-3 gap-[4mm] font-sans text-black">
      {items.map((i) => (
        <div key={i.code} className="flex h-[36mm] items-center gap-[3mm] border border-[#bbb] p-[3mm]" style={{ breakInside: 'avoid' }}>
          <Qr text={qrText.stock(i.code)} size={96} />
          <div className="min-w-0 text-[9pt] leading-tight">
            <div className="text-[13pt] font-medium tracking-[0.04em]">{i.code}</div>
            <div className="mt-1">{i.name}</div>
            <div className="mt-1 text-[8pt] text-[#555]">{i.category}{i.location ? ` · ${placeName(i, locations)}` : ''}</div>
            <div className="mt-1 text-[7pt] tracking-[0.2em] text-[#555]">EUDAEMON · EOS</div>
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Locations: where everything is kept ──────────────────────────

function useLocationStats() {
  const { items, locations, rolls } = useFactory();
  return useMemo(() => {
    const by: Record<string, { items: StockItem[]; value: number; low: number; rolls: number }> = {};
    Object.keys(locations).forEach((c) => { by[c] = { items: [], value: 0, low: 0, rolls: 0 }; });
    Object.values(items).forEach((i) => {
      const s = i.location ? by[i.location] : undefined;
      if (!s) return;
      s.items.push(i); s.value += Math.max(0, i.qty) * i.costPrice; if (freeQty(i) <= i.reorderAt) s.low++;
    });
    Object.values(rolls).forEach((rs) => Object.values(rs).forEach((r) => { if (r.remaining > 0.05 && r.location && by[r.location]) by[r.location].rolls++; }));
    const unplaced = Object.values(items).filter((i) => !i.location || !locations[i.location]);
    return { by, unplaced };
  }, [items, locations, rolls]);
}

function LocationsTab({ edit, onLoc, onAdd, onPrint, onCode, msg }: { edit: boolean; onLoc: (c: string) => void; onAdd: () => void; onPrint: (l: StoreLocation[]) => void; onCode: (t: string) => void; msg: string }) {
  const user = useAuth((s) => s.user)!;
  const { locations, items } = useFactory();
  const { by, unplaced } = useLocationStats();
  const [q, setQ] = useState('');
  const [note, setNote] = useState('');
  const list = Object.values(locations).filter((l) => l.active).sort((a, b) => a.code.localeCompare(b.code));
  const zones = Array.from(new Set(list.map((l) => l.zone))).sort();
  const legacy = unplaced.filter((i) => i.location);
  const match = (l: StoreLocation) => { const s = q.trim().toLowerCase(); return !s || `${l.code} ${l.name} ${l.zone} ${by[l.code]?.items.map((i) => `${i.code} ${i.name}`).join(' ')}`.toLowerCase().includes(s); };
  return (
    <div data-testid="locations-tab">
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Stat label="Locations" value={list.length} icon={MapPin} color="#257de0" note={`${zones.length} zones`} />
        <Stat label="Items with a place" value={Object.keys(items).length - unplaced.length} icon={Boxes} color="#00b894" note={`of ${Object.keys(items).length}`} />
        <Stat label="Without a place" value={unplaced.length} icon={AlertTriangle} tone={unplaced.length ? 'warning' : 'good'} note={unplaced.length ? 'Give them a location' : 'Everything has a home'} testId="loc-unplaced" />
        <Stat label="Empty locations" value={list.filter((l) => !by[l.code]?.items.length && !by[l.code]?.rolls).length} icon={PackageOpen} color="#6a4ce2" />
      </div>
      <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_320px]">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[240px] flex-1"><Search className="absolute left-3 top-3 h-4 w-4 text-ink/40" aria-hidden />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a location, or where an item is kept" className={cx(inputCls, 'pl-9')} data-testid="loc-search" /></div>
          {edit && <Btn variant="brand" onClick={onAdd} testId="loc-add"><Plus className="h-4 w-4" />Add location</Btn>}
          <Btn onClick={() => onPrint(list)} disabled={!list.length} testId="loc-print-all"><Printer className="h-4 w-4" />Print all labels</Btn>
        </div>
        <div className="rounded-xl bg-white p-3 ring-1 ring-[#e4e2dc]"><Scanner onCode={onCode} label="Scan a location or item" testId="loc-scan" />{msg && <p className="mt-1 text-[12px] text-[#9b2c1f]">{msg}</p>}</div>
      </div>
      {edit && legacy.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-[#fff6dc] px-4 py-3 text-[14px] text-[#7a5a00]" data-testid="loc-legacy">
          {legacy.length} items have a place written by hand ({Array.from(new Set(legacy.map((i) => i.location))).slice(0, 4).join(', ')}…) that is not a location yet.
          <Btn size="sm" testId="loc-setup" onClick={async () => { const n = await setUpLocations(Object.values(items), locations, user.name); setNote(`${n} locations made from the places already written on items.`); }}>Make them locations</Btn>
          {note && <span role="status">{note}</span>}
        </div>
      )}
      {zones.map((z) => {
        const ls = list.filter((l) => l.zone === z && match(l));
        if (!ls.length) return null;
        return (
          <Section key={z} title={`${z} · ${ls.length}`} className="mt-5" icon={<MapPin className="h-4 w-4 text-[#257de0]" />}>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {ls.map((l) => {
                const st = by[l.code];
                return (
                  <button key={l.code} type="button" onClick={() => onLoc(l.code)} data-testid={`loc-${l.code}`}
                    className="rounded-xl border border-[#e4e2dc] bg-white p-3 text-left transition-shadow hover:shadow-md">
                    <div className="flex items-start justify-between gap-2">
                      <div><div className="text-[15px] font-semibold text-ink">{l.name}</div><div className="text-[12px] text-ink/55">{l.code} · {LOCATION_KIND[l.kind]}</div></div>
                      <QrCode className="h-5 w-5 text-ink/40" aria-hidden />
                    </div>
                    <div className="mt-2 text-[13px] text-ink/75">{st.items.length ? `${st.items.length} item${st.items.length > 1 ? 's' : ''}` : 'Empty'}{st.rolls ? ` · ${st.rolls} rolls` : ''}{st.value ? ` · ${inr(st.value)}` : ''}</div>
                    {st.low > 0 && <div className="mt-1 text-[12px] text-[#7a5a00]">{st.low} running low</div>}
                    <div className="mt-1 truncate text-[12px] text-ink/50">{st.items.slice(0, 3).map((i) => i.name.replace(/^Buttons, /, '').split(',')[0]).join(' · ')}</div>
                  </button>
                );
              })}
            </div>
          </Section>
        );
      })}
      {unplaced.length > 0 && (
        <Section title={`No place set · ${unplaced.length}`} className="mt-5" aside="Open an item and press Move">
          <ul className="flex flex-wrap gap-2 text-[13px]" data-testid="loc-unplaced-list">{unplaced.slice(0, 40).map((i) => <li key={i.code} className="rounded-full bg-[#f3f1ec] px-2.5 py-1">{i.code} · {i.name}</li>)}</ul>
        </Section>
      )}
    </div>
  );
}

function LocationSheet({ code, edit, onClose, onItem, onPrint }: { code: string; edit: boolean; onClose: () => void; onItem: (c: string) => void; onPrint: (l: StoreLocation) => void }) {
  const user = useAuth((s) => s.user)!;
  const { locations, rolls } = useFactory();
  const l = locations[code];
  const { by } = useLocationStats();
  const [editing, setEditing] = useState<StoreLocation | null>(null);
  const [putting, setPutting] = useState(false);
  const zones = Array.from(new Set(Object.values(locations).map((x) => x.zone))).sort();
  const st = by[code] ?? { items: [], value: 0, low: 0, rolls: 0 };
  const here = Object.values(rolls).flatMap((rs) => Object.values(rs)).filter((r) => r.location === code && r.remaining > 0.05);
  return (
    <Sheet open onClose={onClose} title={l.name} wide testId="loc-sheet">
      <div className="grid gap-6 md:grid-cols-[1fr_auto]">
        <div>
          <div className="text-[14px] text-ink/70">{l.zone} · {LOCATION_KIND[l.kind]} · <b className="text-ink">{l.code}</b>{l.note ? ` · ${l.note}` : ''}</div>
          <div className="mt-4 grid grid-cols-3 gap-3">
            {[['Items', String(st.items.length)], ['Rolls', String(st.rolls)], ['Value at cost', inr(st.value)]].map(([k, v]) => <div key={k} className="rounded-lg bg-[#f6f5f2] p-3"><div className="text-[12px] text-ink/55">{k}</div><div className="text-[18px] font-semibold tabular-nums">{v}</div></div>)}
          </div>
        </div>
        <div className="text-center">
          <Qr text={qrText.location(l.code)} size={150} testId="loc-qr" />
          <Btn size="sm" className="mt-2" onClick={() => onPrint(l)} testId="loc-print"><Printer className="h-3.5 w-3.5" />Print label</Btn>
        </div>
      </div>
      <Section title={`Kept here · ${st.items.length}`} className="mt-5" aside={edit ? <Btn size="sm" onClick={() => setPutting((v) => !v)} testId="loc-put"><ArrowRightLeft className="h-3.5 w-3.5" />Put an item here</Btn> : undefined}>
        {putting && <div className="mb-3"><ItemPicker onPick={async (i) => { await moveItem(i, l.code, user.name, { from: placeName(i, locations), to: l.name }, undefined, Object.keys(rolls[i.code] ?? {})); setPutting(false); }} /></div>}
        <table className="w-full text-[13px]" data-testid="loc-items">
          <tbody>{st.items.sort((a, b) => a.code.localeCompare(b.code)).map((i) => { const s = STATUS(i); return (
            <tr key={i.code} className="cursor-pointer border-b border-[#f1efea] hover:bg-[#faf9f7]" onClick={() => onItem(i.code)}>
              <td className="py-1.5 tabular-nums">{i.code}</td><td>{i.name}{i.spot ? <span className="text-ink/50"> · {i.spot}</span> : null}</td>
              <td className="text-right tabular-nums">{fmtQty(freeQty(i))} {i.unit} free</td>
              <td className="pl-3 text-right"><span className={cx('rounded-full px-2 text-[11px] leading-[20px]', s.c)}>{s.t}</span></td>
            </tr>
          ); })}</tbody>
        </table>
        {!st.items.length && <p className="text-[13px] text-ink/55">Nothing is kept here yet.</p>}
        {here.length > 0 && <p className="mt-2 text-[12px] text-ink/60">Rolls here: {here.map((r) => `${r.rollNo} (${r.code}, ${fmtQty(r.remaining)} m${r.shade ? `, shade ${r.shade}` : ''})`).join(' · ')}</p>}
      </Section>
      {edit && !editing && <div className="mt-4"><Btn size="sm" onClick={() => setEditing({ ...l })} testId="loc-edit">Edit location</Btn></div>}
      {editing && (
        <div className="mt-4 grid gap-3 rounded-xl border border-rule p-4 md:grid-cols-2">
          <Field label="Name"><input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} className={inputCls} /></Field>
          <Field label="Zone"><input list="loc-zones" value={editing.zone} onChange={(e) => setEditing({ ...editing, zone: e.target.value })} className={inputCls} /><datalist id="loc-zones">{zones.map((z) => <option key={z} value={z} />)}</datalist></Field>
          <Field label="Kind"><select value={editing.kind} onChange={(e) => setEditing({ ...editing, kind: e.target.value as StoreLocation['kind'] })} className={inputCls}>{Object.entries(LOCATION_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          <Field label="Note"><input value={editing.note ?? ''} onChange={(e) => setEditing({ ...editing, note: e.target.value })} className={inputCls} /></Field>
          <div className="flex gap-2 md:col-span-2">
            <Btn variant="solid" disabled={!editing.name.trim() || !editing.zone.trim()} onClick={async () => { await saveLocation({ ...editing, name: editing.name.trim(), zone: editing.zone.trim(), note: editing.note?.trim() || undefined }); setEditing(null); }}>Save</Btn>
            <Btn onClick={() => setEditing(null)}>Cancel</Btn>
            {!st.items.length && !here.length && <Btn variant="text" className="ml-auto" onClick={async () => { await saveLocation({ ...l, active: false }); onClose(); }}>Stop using this location</Btn>}
          </div>
        </div>
      )}
    </Sheet>
  );
}

function AddLocationSheet({ onClose, onAdded }: { onClose: () => void; onAdded: (code: string) => void }) {
  const user = useAuth((s) => s.user)!;
  const locations = useFactory((s) => s.locations);
  const zones = Array.from(new Set(Object.values(locations).map((x) => x.zone))).sort();
  const [f, setF] = useState({ name: '', zone: zones[0] ?? 'Fabric store', kind: 'rack' as StoreLocation['kind'], code: '', note: '' });
  const auto = locationCode(f.name || 'X', new Set(Object.keys(locations)));
  const code = (f.code.trim() || auto).toUpperCase().replace(/[^A-Z0-9-]/g, '');
  const finalCode = code.startsWith('L-') ? code : `L-${code}`;
  const taken = !!locations[finalCode];
  return (
    <Sheet open onClose={onClose} title="Add a location" testId="loc-add-sheet">
      <div className="grid gap-3">
        <Field label="Name" hint="As written on the rack, e.g. Rack F7 or Box T9"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={inputCls} data-testid="loc-name" /></Field>
        <Field label="Zone"><input list="loc-zones-add" value={f.zone} onChange={(e) => setF({ ...f, zone: e.target.value })} className={inputCls} data-testid="loc-zone" /><datalist id="loc-zones-add">{zones.map((z) => <option key={z} value={z} />)}</datalist></Field>
        <Field label="Kind"><select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as StoreLocation['kind'] })} className={inputCls} data-testid="loc-kind">{Object.entries(LOCATION_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        <Field label="Code" hint={`Leave empty for ${auto}`}><input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} placeholder={auto} className={inputCls} data-testid="loc-code" /></Field>
        <Field label="Note (optional)"><input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} className={inputCls} /></Field>
        {taken && <p className="text-[13px] text-[#9b2c1f]" role="alert">{finalCode} is already used.</p>}
        <div><Btn variant="solid" disabled={!f.name.trim() || !f.zone.trim() || taken} testId="loc-save" onClick={async () => {
          await saveLocation({ code: finalCode, name: f.name.trim(), zone: f.zone.trim(), kind: f.kind, ...(f.note.trim() ? { note: f.note.trim() } : {}), active: true, createdAt: new Date().toISOString(), createdBy: user.name });
          onAdded(finalCode);
        }}>Add {finalCode}</Btn></div>
      </div>
    </Sheet>
  );
}

/** Location labels: big QR to stick on the rack, shelf or box. */
function LocationLabels({ locs }: { locs: StoreLocation[] }) {
  return (
    <div className="grid grid-cols-2 gap-[5mm] font-sans text-black">
      {locs.map((l) => (
        <div key={l.code} className="flex h-[62mm] items-center gap-[5mm] border-2 border-black p-[4mm]" style={{ breakInside: 'avoid' }}>
          <Qr text={qrText.location(l.code)} size={190} />
          <div className="min-w-0 leading-tight">
            <div className="text-[9pt] uppercase tracking-[0.15em] text-[#555]">{l.zone}</div>
            <div className="mt-1 text-[20pt] font-semibold">{l.name}</div>
            <div className="mt-1 text-[14pt] tracking-[0.06em]">{l.code}</div>
            <div className="mt-2 text-[7pt] tracking-[0.2em] text-[#555]">EUDAEMON · EOS · SCAN TO SEE WHAT IS HERE</div>
          </div>
        </div>
      ))}
    </div>
  );
}
