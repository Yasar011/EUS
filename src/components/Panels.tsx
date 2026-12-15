import { useTechPack } from './TechPack';
import { AnimatePresence, motion } from 'framer-motion';
import type { ReactNode } from 'react';
import { catalogue, settings } from '../data/catalogue';
import { en } from '../i18n/en';
import { formatINR } from '../logic/pricing';
import { fabricLevel } from '../logic/stock';
import { useInventory } from '../store/inventory';
import { useOrders } from '../store/orders';
import { StockBadge, Swatch } from './ui';
import { weaveDataUrl } from '../preview/textures';

export function Sheet({ open, onClose, title, children, testId }: { open: boolean; onClose: () => void; title: string; children: ReactNode; testId?: string }) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-40 flex justify-end bg-black/30" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.aside
            role="dialog"
            aria-label={title}
            data-testid={testId}
            className="flex h-full w-full max-w-2xl flex-col border-l border-rule bg-cream"
            initial={{ x: 40 }} animate={{ x: 0 }} exit={{ x: 40 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-rule px-5 py-4">
              <h2 className="font-serif text-2xl">{title}</h2>
              <button onClick={onClose} className="h-11 rounded-tag px-4 text-sm font-medium ring-1 ring-rule">{en.stockPanel.close}</button>
            </div>
            <div className="flex-1 overflow-y-auto p-5">{children}</div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function StockPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { fabric, trims, setFabric, setTrim, resetDemo } = useInventory();
  // Badge uses the shirt regular consumption as a neutral reference.
  const ref = settings.fabricConsumption.shirt.regular;
  return (
    <Sheet open={open} onClose={onClose} title={en.stockPanel.title} testId="stock-panel">
      <p className="mb-4 text-sm text-ink/75">{en.stockPanel.hint}</p>
      <h3 className="mb-2 text-sm font-medium text-ink">{en.stockPanel.buttons}</h3>
      <div className="mb-6 divide-y divide-rule rounded-tag bg-paper ring-1 ring-rule">
        {Object.entries(trims).map(([id, t]) => (
          <div key={id} className="flex items-center gap-3 px-4 py-2.5">
            <span className="flex-1 text-sm font-medium">{t.name}</span>
            <span className="text-xs text-ink/60">reserved {t.reserved}</span>
            <input type="number" min={0} value={t.available} aria-label={`${t.name} available`} data-testid={`trim-${id}`}
              onChange={(e) => setTrim(id, { available: Math.max(0, Number(e.target.value)) })}
              className="h-11 w-24 border border-line px-2 text-right tabular-nums" />
          </div>
        ))}
      </div>
      {catalogue.fabrics.map((f) => (
        <div key={f.id} className="mb-5">
          <h3 className="mb-2 text-sm font-medium text-ink">{f.name}</h3>
          <div className="divide-y divide-rule rounded-tag bg-paper ring-1 ring-rule">
            {catalogue.colours.filter((c) => c.fabricId === f.id).map((c) => {
              const s = fabric[c.id];
              return (
                <div key={c.id} className="flex items-center gap-3 px-4 py-2">
                  <Swatch hex={c.hex} weave={weaveDataUrl(f.textureKey)} size={28} />
                  <span className="flex-1 text-sm">{c.name}</span>
                  <StockBadge level={fabricLevel(s, ref)} />
                  {s.reservedM > 0 && <span className="text-xs text-ink/60">res. {s.reservedM} m</span>}
                  <input type="number" min={0} step={0.1} value={s.availableM} aria-label={`${f.name} ${c.name} metres available`} data-testid={`stock-${c.id}`}
                    onChange={(e) => setFabric(c.id, { availableM: Math.max(0, Number(e.target.value)) })}
                    className="h-11 w-24 border border-line px-2 text-right tabular-nums" />
                  <span className="text-xs text-ink/60">m</span>
                </div>
              );
            })}
          </div>
        </div>
      ))}
      <button onClick={resetDemo} className="h-11 rounded-tag px-5 text-sm font-medium ring-1 ring-rule">{en.stockPanel.reset}</button>
    </Sheet>
  );
}

export function OrdersPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { orders, customers } = useOrders();
  return (
    <Sheet open={open} onClose={onClose} title={en.ordersPanel.title} testId="orders-panel">
      {orders.length === 0 && <p className="text-ink/75">{en.ordersPanel.empty}</p>}
      <ul className="space-y-3">
        {orders.map((o) => {
          const it = o.items[0];
          const style = catalogue.styles.find((s) => s.id === it.styleId);
          const colour = catalogue.colours.find((c) => c.id === it.colourId);
          return (
            <li key={o.id} className="flex items-center gap-4 rounded-tag bg-paper p-3 ring-1 ring-rule">
              <img src={style?.image} alt="" className="h-16 w-12 bg-studio object-cover" />
              <div className="min-w-0 flex-1">
                <div className="font-medium">{o.id}, {customers[o.customerId]?.name}</div>
                <div className="truncate text-sm text-ink/75">{style?.name} in {colour?.name}</div>
                <div className="text-xs text-ink/60">{o.status.toLowerCase()}, {new Date(o.createdAt).toLocaleString('en-IN')}</div>
              </div>
              <div className="flex flex-col items-end gap-1.5">
                <div className="tabular-nums">{formatINR(o.pricing.total)}</div>
                <button type="button" onClick={() => useTechPack.getState().open(o.id)} data-testid={`techpack-${o.id}`}
                  className="min-h-[36px] border border-ink px-3 text-[13px] hover:bg-ink hover:text-white">Tech pack</button>
              </div>
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}
