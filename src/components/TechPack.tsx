import { Printer, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { create } from 'zustand';
import { catalogue, measurementSets } from '../data/catalogue';
import {
  DEPARTMENTS, STANDARD_SPECS, billOfMaterials, construction, cuttingList, cuttingNotes, measurementSpec, patternAlterations, qcChecklist,
  type Department,
} from '../logic/techpack';
import { Flat } from '../preview/Flats';
import { useInventory } from '../store/inventory';
import { useOrders } from '../store/orders';
import type { Selection } from '../types';
import { FabricSwatch } from './TechSheet';
import { cx } from './ui';

/** Which order's tech pack is open (any screen can open it). */
export const useTechPack = create<{ orderId?: string; open: (id: string) => void; close: () => void }>((set) => ({
  orderId: undefined,
  open: (orderId) => set({ orderId }),
  close: () => set({ orderId: undefined }),
}));

const dateFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const PAGE_W = 1123; // A4 landscape at 96 dpi

type PageKey = 'cover' | 'design' | 'construction' | 'bom' | 'pattern' | 'cutting' | 'qc';
const PAGES: { key: PageKey; title: string; dept?: Department }[] = [
  { key: 'cover', title: 'Cover' },
  { key: 'pattern', title: 'Measurement spec and pattern', dept: 'pattern' },
  { key: 'cutting', title: 'Fabric and cutting', dept: 'cutting' },
  { key: 'design', title: 'Technical drawing', dept: 'sewing' },
  { key: 'construction', title: 'Construction', dept: 'sewing' },
  { key: 'bom', title: 'Bill of materials', dept: 'stores' },
  { key: 'qc', title: 'Quality check and sign-off', dept: 'qc' },
];

export function TechPackHost() {
  const { orderId, close } = useTechPack();
  if (!orderId) return null;
  return createPortal(<TechPack orderId={orderId} onClose={close} />, document.body);
}

function TechPack({ orderId, onClose }: { orderId: string; onClose: () => void }) {
  const order = useOrders((s) => s.orders.find((o) => o.id === orderId));
  const customer = useOrders((s) => (order ? s.customers[order.customerId] : undefined));
  const inv = useInventory();
  const [dept, setDept] = useState<'all' | Department>('all');
  const scroller = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);

  // Fit the A4 sheets to the screen; printing always uses real size.
  useLayoutEffect(() => {
    const fit = () => setZoom(Math.min(1, ((scroller.current?.clientWidth ?? PAGE_W) - 32) / PAGE_W));
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);
  // Reading a tech pack is not "idle": keep the brand film away while it is open.
  useEffect(() => {
    document.body.dataset.noIdle = '1';
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => { delete document.body.dataset.noIdle; window.removeEventListener('keydown', esc); };
  }, [onClose]);

  if (!order) return null;
  const item = order.items[0];
  const rec = customer?.measurements.find((m) => m.id === item.measurementId);
  const style = catalogue.styles.find((s) => s.id === item.styleId)!;
  const fabric = catalogue.fabrics.find((f) => f.id === item.fabricId);
  const colour = catalogue.colours.find((c) => c.id === item.colourId);
  const fitOpt = catalogue.options.find((o) => o.id === item.options.fit);
  const fit = fitOpt?.fitKey ?? 'regular';
  const sel: Selection = { garmentTypeId: item.garmentTypeId, styleId: item.styleId, fabricId: item.fabricId, colourId: item.colourId, options: item.options, monogram: item.monogram };
  const set = measurementSets[item.garmentTypeId];
  const spec = rec ? measurementSpec(set, rec, fit) : [];
  const alterations = rec ? patternAlterations(rec) : [];
  const issued = dateFmt.format(new Date(order.createdAt));
  const shown = PAGES.filter((p) => !p.dept || dept === 'all' || p.dept === dept);
  const deptLabel = (d?: Department) => DEPARTMENTS.find((x) => x.key === d)?.label ?? 'All departments';

  const page = (key: PageKey, i: number) => {
    const meta = PAGES.find((p) => p.key === key)!;
    let body: ReactNode = null;
    switch (key) {
      case 'cover':
        body = (
          <div className="grid h-full grid-cols-[1fr_1.15fr] gap-10">
            <div className="flex flex-col">
              <div className="text-[13px] text-ink/60">Tech pack, made to measure</div>
              <div className="mt-1 font-serif text-[44px] leading-[1.05]">{style.name}</div>
              <div className="mt-1 font-serif text-[18px] italic text-ink/70">{style.occasion}</div>
              <dl className="tp-dl mt-8">
                <dt>Order</dt><dd data-testid="tp-order">{order.id}</dd>
                <dt>Style code</dt><dd>{style.code}</dd>
                <dt>Garment</dt><dd className="capitalize">{item.garmentTypeId}</dd>
                <dt>Fit</dt><dd>{fitOpt?.name ?? 'Regular'}</dd>
                <dt>Fabric</dt><dd>{fabric?.name}, {colour?.name}</dd>
                <dt>Customer</dt><dd>{customer?.name ?? '—'}</dd>
                <dt>Measured by</dt><dd>{rec?.measuredBy || '—'}{rec?.signedAt ? ', signed by customer' : ''}</dd>
                <dt>Order date</dt><dd>{issued}</dd>
                <dt>Promised</dt><dd>{dateFmt.format(new Date(order.delivery.promisedDate))}, {order.delivery.mode}</dd>
                <dt>Status</dt><dd>{order.status.toLowerCase()}</dd>
                <dt>Revision</dt><dd>1, issued {issued}</dd>
              </dl>
              {order.notes && <p className="mt-5 text-[12px] text-ink/75"><span className="text-ink/50">Order notes: </span>{order.notes}</p>}
              <div className="mt-auto flex items-center gap-3 pt-6">
                <FabricSwatch sel={sel} size={56} />
                <div className="text-[12px] text-ink/70">{fabric?.composition}, {fabric?.gsm} gsm<br />Shell fabric swatch</div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              {(['front', 'back'] as const).map((v) => (
                <figure key={v} className="flex flex-col items-center">
                  <Flat sel={sel} view={v} inColour className="h-[420px] w-full" />
                  <figcaption className="mt-1 text-[12px] text-ink/60">{v === 'front' ? 'Front' : 'Back'}</figcaption>
                </figure>
              ))}
            </div>
          </div>
        );
        break;
      case 'design':
        body = (
          <div className="grid h-full grid-cols-[1fr_1fr_0.8fr] gap-6">
            {(['front', 'back'] as const).map((v) => (
              <figure key={v} className="flex flex-col items-center">
                <Flat sel={sel} view={v} className="h-[470px] w-full" />
                <figcaption className="mt-1 text-[12px] text-ink/60">{v === 'front' ? 'Front' : 'Back'}, line drawing</figcaption>
              </figure>
            ))}
            <div>
              <h3 className="tp-h">Key details</h3>
              <ol className="tp-ol">
                {construction(catalogue, item).map((r) => <li key={r.area}><span className="text-ink/55">{r.area}: </span>{r.choice}</li>)}
                {item.monogram?.text && <li><span className="text-ink/55">Monogram: </span>“{item.monogram.text}”, left cuff, thread <span className="inline-block h-2.5 w-2.5 align-middle" style={{ background: item.monogram.thread }} /></li>}
              </ol>
            </div>
          </div>
        );
        break;
      case 'construction':
        body = (
          <div className="grid grid-cols-[1.6fr_1fr] gap-8">
            <table className="tp-table">
              <thead><tr><th className="w-[22%]">Area</th><th className="w-[22%]">Choice</th><th>Construction</th></tr></thead>
              <tbody>{construction(catalogue, item).map((r) => <tr key={r.area}><td>{r.area}</td><td>{r.choice}</td><td>{r.spec}</td></tr>)}</tbody>
            </table>
            <div>
              <h3 className="tp-h">Standard specification</h3>
              <ul className="tp-ul">{STANDARD_SPECS[item.garmentTypeId].map((l) => <li key={l}>{l}</li>)}</ul>
              {item.monogram?.text && (<><h3 className="tp-h mt-6">Monogram</h3><p className="text-[12px]">“{item.monogram.text}” on the left cuff, 8 mm script, thread {item.monogram.thread}.</p></>)}
            </div>
          </div>
        );
        break;
      case 'bom': {
        const rows = billOfMaterials(catalogue, item, inv.trims, inv.fabric[item.colourId]?.availableM);
        body = (
          <table className="tp-table" data-testid="tp-bom">
            <thead><tr><th>Item</th><th>Description</th><th>Colour</th><th>Placement</th><th className="text-right">Qty</th><th>Unit</th><th>Stock</th><th className="w-[70px]">Issued</th></tr></thead>
            <tbody>{rows.filter((r) => r.qty > 0).map((r) => (
              <tr key={r.item}><td>{r.item}</td><td>{r.description}</td><td>{r.colour}</td><td>{r.placement}</td><td className="text-right tabular-nums">{r.qty}</td><td>{r.unit}</td><td className="text-ink/60">{r.stock ?? ''}</td><td className="tp-blank" /></tr>
            ))}</tbody>
          </table>
        );
        break;
      }
      case 'pattern':
        body = (
          <div className="grid grid-cols-[1.45fr_1fr] gap-8">
            <div>
              <table className="tp-table" data-testid="tp-spec">
                <thead><tr><th>Point of measure</th><th className="text-right">Body</th><th className="text-right">Base {rec?.baseSize ?? ''}</th><th className="text-right">Diff</th><th>Feel</th><th className="text-right">Ease</th><th className="text-right">Finished</th><th className="text-right">Tol ±</th></tr></thead>
                <tbody>{spec.map((r) => (
                  <tr key={r.key}><td>{r.label}</td><td className="text-right tabular-nums">{r.body || '—'}</td><td className="text-right tabular-nums text-ink/60">{r.base ?? '—'}</td>
                    <td className={cx('text-right tabular-nums', r.diff !== undefined && Math.abs(r.diff) >= 4 && 'font-semibold')}>{r.diff === undefined ? '—' : `${r.diff > 0 ? '+' : ''}${r.diff}`}</td>
                    <td className="text-ink/60">{r.preference === 'regular' ? '' : r.preference}</td><td className="text-right tabular-nums">{r.ease || ''}</td>
                    <td className="text-right font-semibold tabular-nums">{r.finished || '—'}</td><td className="text-right tabular-nums text-ink/60">{r.tolerance}</td></tr>
                ))}</tbody>
              </table>
              <p className="mt-2 text-[11px] text-ink/55">All values in cm. Finished = body + ease for {fit} fit, adjusted for the customer’s feel (snug −2, easy +2 on girths). Lengths are finished garment lengths.</p>
            </div>
            <div>
              <h3 className="tp-h">Base pattern</h3>
              <p className="text-[12px]">{style.code} {style.name}, size {rec?.baseSize ?? 'not chosen (draft from measurements)'}, {fit} fit.</p>
              <h3 className="tp-h mt-5">Alterations</h3>
              {alterations.length ? <ul className="tp-ul">{alterations.map((a) => <li key={a}>{a}</li>)}</ul> : <p className="text-[12px] text-ink/60">None: regular figure.</p>}
              {rec?.notes && (<><h3 className="tp-h mt-5">Stylist notes</h3><p className="text-[12px]">{rec.notes}</p></>)}
              {(rec?.photos?.front || rec?.photos?.side) && (
                <div className="mt-5 flex gap-3">
                  {rec.photos.front && <figure><img src={rec.photos.front} alt="Customer, front" className="h-[150px] w-[112px] object-cover" /><figcaption className="text-[11px] text-ink/60">Front</figcaption></figure>}
                  {rec.photos.side && <figure><img src={rec.photos.side} alt="Customer, side" className="h-[150px] w-[112px] object-cover" /><figcaption className="text-[11px] text-ink/60">Side</figcaption></figure>}
                </div>
              )}
            </div>
          </div>
        );
        break;
      case 'cutting':
        body = (
          <div className="grid grid-cols-[1fr_1.1fr] gap-8">
            <div>
              <div className="flex items-start gap-4">
                <FabricSwatch sel={sel} size={84} />
                <dl className="tp-dl flex-1">
                  <dt>Fabric</dt><dd>{fabric?.name}</dd>
                  <dt>Composition</dt><dd>{fabric?.composition}, {fabric?.gsm} gsm</dd>
                  <dt>Colour</dt><dd>{colour?.name} <span className="text-ink/50">({item.colourId})</span></dd>
                  <dt>Consumption</dt><dd className="font-semibold">{item.fabricM.toFixed(1)} m ({fit} fit)</dd>
                </dl>
              </div>
              <h3 className="tp-h mt-6">Cutting instructions</h3>
              <ul className="tp-ul">{cuttingNotes(fabric?.textureKey, item.garmentTypeId).map((n) => <li key={n}>{n}</li>)}</ul>
              <h3 className="tp-h mt-6">Cutting ticket</h3>
              <div className="tp-sign grid-cols-4"><span>Cut by</span><span>Date</span><span>Plies</span><span>Pieces counted</span></div>
            </div>
            <table className="tp-table self-start" data-testid="tp-cutting">
              <thead><tr><th>Pattern piece</th><th>Cut from</th><th className="text-right">Qty</th><th className="w-[60px]">✓</th></tr></thead>
              <tbody>{cuttingList(item).map((p) => <tr key={p.piece}><td>{p.piece}</td><td className="text-ink/60">{p.from}</td><td className="text-right tabular-nums">{p.qty}</td><td className="tp-blank" /></tr>)}</tbody>
            </table>
          </div>
        );
        break;
      case 'qc':
        body = (
          <div className="grid grid-cols-[1.2fr_1fr] gap-8">
            <table className="tp-table">
              <thead><tr><th>Check</th><th className="w-[60px]">Pass</th><th className="w-[60px]">Fail</th></tr></thead>
              <tbody>{qcChecklist(item.garmentTypeId, !!item.monogram?.text).map((c) => <tr key={c}><td>{c}</td><td className="tp-blank" /><td className="tp-blank" /></tr>)}</tbody>
            </table>
            <div>
              <h3 className="tp-h">Department sign-off</h3>
              <table className="tp-table">
                <thead><tr><th>Department</th><th>Name</th><th>Date</th><th>Signature</th></tr></thead>
                <tbody>{['Pattern', 'Cutting', 'Sewing', 'Finishing', 'Quality check'].map((d) => <tr key={d} className="h-9"><td>{d}</td><td /><td /><td /></tr>)}</tbody>
              </table>
              {rec?.signature && (
                <div className="mt-5 text-[12px]">
                  <div className="text-ink/60">Customer approved measurements{rec.signedAt ? `, ${dateFmt.format(new Date(rec.signedAt))}` : ''}</div>
                  <img src={rec.signature} alt="Customer signature" className="mt-1 h-14 border-b border-rule" />
                </div>
              )}
            </div>
          </div>
        );
        break;
    }
    return (
      <section key={key} className="tp-page" data-testid={`tp-page-${key}`}>
        <header className="tp-head">
          <span className="font-medium tracking-[0.16em]">EUDAEMON</span>
          <span className="font-serif text-[17px] tracking-normal">{meta.title}</span>
          <span className="tabular-nums">{order.id} · {style.code}</span>
        </header>
        <div className="tp-body">{body}</div>
        <footer className="tp-foot">
          <span>Rev 1 · {issued}</span>
          <span>{deptLabel(meta.dept)}</span>
          <span className="tabular-nums">Page {i + 1} of {shown.length}</span>
        </footer>
      </section>
    );
  };

  return (
    <div className="tp-root fixed inset-0 z-[90] flex flex-col bg-[#ecebea]" role="dialog" aria-label={`Tech pack ${order.id}`} data-testid="techpack">
      <div className="tp-toolbar flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-rule bg-white px-4 py-2.5 md:px-8">
        <button type="button" onClick={onClose} className="grid h-11 w-11 place-items-center -ml-2" aria-label="Close tech pack" data-testid="tp-close"><X className="h-5 w-5" strokeWidth={1.5} /></button>
        <div className="mr-2"><div className="font-serif text-[20px] leading-tight">Tech pack</div><div className="text-[12px] text-ink/60">{order.id}, {style.name}</div></div>
        <div className="no-scrollbar flex flex-1 gap-1 overflow-x-auto" role="tablist" aria-label="Department">
          {([{ key: 'all', label: 'All' }, ...DEPARTMENTS] as { key: 'all' | Department; label: string }[]).map((d) => (
            <button key={d.key} type="button" role="tab" aria-selected={dept === d.key} onClick={() => setDept(d.key)} data-testid={`tp-dept-${d.key}`}
              className={cx('min-h-[40px] shrink-0 border px-3.5 text-[13px]', dept === d.key ? 'border-ink text-ink' : 'border-transparent text-ink/60 hover:text-ink')}>
              {d.label}
            </button>
          ))}
        </div>
        <button type="button" onClick={() => window.print()} data-testid="tp-print"
          className="flex min-h-[44px] items-center gap-2 bg-ink px-5 text-[14px] text-white hover:bg-black">
          <Printer className="h-4 w-4" strokeWidth={1.5} /> Print {dept === 'all' ? 'all' : deptLabel(dept).toLowerCase()}
        </button>
      </div>
      <div ref={scroller} className="tp-scroll flex-1 overflow-auto py-6">
        <div className="tp-pages mx-auto flex flex-col items-center gap-6" style={{ zoom }}>
          {shown.map((p, i) => page(p.key, i))}
        </div>
      </div>
    </div>
  );
}
