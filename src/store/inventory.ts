// Inventory store. For now it lives in the browser (localStorage) and syncs
// across open tabs; later it becomes a Firebase /inventory listener with
// transactions. Screens only use the hooks/actions below, so that swap is local.
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { initialFabricStock, initialTrimStock } from '../data/inventory';
import type { FabricStock, TrimStock } from '../types';

interface InventoryState {
  fabric: Record<string, FabricStock>;
  trims: Record<string, TrimStock>;
  setFabric: (colourId: string, patch: Partial<FabricStock>) => void;
  setTrim: (trimId: string, patch: Partial<TrimStock>) => void;
  /**
   * Reserve fabric and buttons for one order, all or nothing.
   * Mirrors the future RTDB transaction: re-checks stock at the moment of commit.
   */
  reserve: (colourId: string, metres: number, trimId: string | undefined, buttons: number) => { ok: true } | { ok: false; reason: 'fabric' | 'trim' };
  resetDemo: () => void;
}

const round = (n: number) => Math.round(n * 100) / 100;

/** Set by the live database sync: studio stock edits are saved there too. */
export const stockEdits: { onFabric?: (colourId: string, availableM: number) => void; onTrim?: (trimId: string, available: number) => void } = {};

export const useInventory = create<InventoryState>()(
  persist(
    (set, get) => ({
      fabric: initialFabricStock(),
      trims: initialTrimStock(),
      setFabric: (id, patch) => {
        set((s) => ({ fabric: { ...s.fabric, [id]: { ...s.fabric[id], ...patch } } }));
        if (patch.availableM !== undefined) stockEdits.onFabric?.(id, patch.availableM);
      },
      setTrim: (id, patch) => {
        set((s) => ({ trims: { ...s.trims, [id]: { ...s.trims[id], ...patch } } }));
        if (patch.available !== undefined) stockEdits.onTrim?.(id, patch.available);
      },
      reserve: (colourId, metres, trimId, buttons) => {
        // Re-read the latest stock (another tab may have sold it a moment ago).
        useInventory.persist.rehydrate();
        const { fabric, trims } = get();
        const f = fabric[colourId];
        if (!f || f.availableM < metres) return { ok: false, reason: 'fabric' };
        const t = trimId ? trims[trimId] : undefined;
        if (trimId && (!t || t.available < buttons)) return { ok: false, reason: 'trim' };
        set({
          fabric: { ...fabric, [colourId]: { ...f, availableM: round(f.availableM - metres), reservedM: round(f.reservedM + metres) } },
          trims: t && trimId ? { ...trims, [trimId]: { ...t, available: t.available - buttons, reserved: t.reserved + buttons } } : trims,
        });
        return { ok: true };
      },
      resetDemo: () => set({ fabric: initialFabricStock(), trims: initialTrimStock() }),
    }),
    { name: 'eos-inventory', version: 1 },
  ),
);

// "Live" stock across tablets/tabs: when another tab writes, reload ours.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === 'eos-inventory') useInventory.persist.rehydrate();
  });
}
