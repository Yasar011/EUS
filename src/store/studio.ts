// Configurator state. Autosaved as a draft so a refresh or tablet swap keeps the work.
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { catalogue } from '../data/catalogue';
import { applyStyle, revalidate } from '../logic/compatibility';
import type { GarmentTypeId, MeasurementExtras, Selection } from '../types';
import { en } from '../i18n/en';
import { toast } from './toast';

export type Unit = 'in' | 'cm';

export interface MeasureState extends MeasurementExtras {
  unit: Unit;
  valuesCm: Record<string, number>;
  posture: string[];
  notes: string;
  baseSize?: string;
  /** Set when measurements were loaded from a returning customer. */
  loadedFrom?: { customerId: string; takenAt: string };
}

export interface CustomerForm {
  name: string;
  phone: string;
  email: string;
  mode: 'pickup' | 'delivery';
  address: string;
  advance: string;
  notes: string;
}

const emptyMeasure = (): MeasureState => ({ unit: 'in', valuesCm: {}, posture: [], notes: '' });
const emptyCustomer = (): CustomerForm => ({ name: '', phone: '', email: '', mode: 'pickup', address: '', advance: '', notes: '' });

interface StudioState {
  step: string;
  /** Furthest step index reached; any step up to it can be tapped. */
  furthest: number;
  selection: Selection;
  measure: MeasureState;
  customer: CustomerForm;
  lastOrderId?: string;
  updatedAt: number;

  goTo: (step: string) => void;
  setGarment: (id: GarmentTypeId) => void;
  setStyle: (id: string) => void;
  setFabric: (id: string) => void;
  setColour: (id: string, fabricId?: string) => void;
  setOption: (groupKey: string, optionId: string) => void;
  setMonogram: (m: Selection['monogram']) => void;
  setMeasure: (patch: Partial<MeasureState>) => void;
  setCustomer: (patch: Partial<CustomerForm>) => void;
  finish: (orderId: string) => void;
  reset: () => void;
}

/** Ordered step keys for the chosen garment (shirt layout before one is chosen). */
export function stepKeys(garmentTypeId?: GarmentTypeId): string[] {
  const gt = catalogue.garmentTypes.find((g) => g.id === (garmentTypeId ?? 'shirt'))!;
  return ['garment', 'style', 'fabric', 'colour', ...gt.steps.map((s) => s.key), 'review', 'measure', 'confirm'];
}

export const useStudio = create<StudioState>()(
  persist(
    (set, get) => {
      const touch = () => ({ updatedAt: Date.now() });
      const select = (selection: Selection) => set({ selection, ...touch() });

      return {
        step: 'garment',
        furthest: 0,
        selection: { options: {} },
        measure: emptyMeasure(),
        customer: emptyCustomer(),
        updatedAt: Date.now(),

        goTo: (step) => {
          const idx = stepKeys(get().selection.garmentTypeId).indexOf(step);
          set((s) => ({ step, furthest: Math.max(s.furthest, idx) }));
        },

        setGarment: (id) => {
          const s = get().selection;
          if (s.garmentTypeId === id) return;
          // New garment = fresh configuration (fabrics and options differ).
          set({ selection: { garmentTypeId: id, options: {} }, furthest: 1, measure: emptyMeasure(), ...touch() });
        },

        setStyle: (id) => {
          const s = get().selection;
          if (s.styleId === id) return;
          // A style comes with its own construction: options start from its defaults.
          select(applyStyle(catalogue, s, id));
        },

        setFabric: (id) => {
          const s = get().selection;
          const colour = catalogue.colours.find((c) => c.id === s.colourId);
          select({ ...s, fabricId: id, colourId: colour?.fabricId === id ? s.colourId : undefined });
        },

        setColour: (id, fabricId) => {
          const s = get().selection;
          select({ ...s, fabricId: fabricId ?? s.fabricId, colourId: id });
        },

        setOption: (groupKey, optionId) => {
          const s = get().selection;
          const r = revalidate(catalogue, { ...s, options: { ...s.options, [groupKey]: optionId } }, groupKey);
          select(r.selection);
          if (r.reset.length) toast(en.toast.reset(r.reset), 'warn');
        },

        setMonogram: (m) => select({ ...get().selection, monogram: m }),
        setMeasure: (patch) => set((st) => ({ measure: { ...st.measure, ...patch }, ...touch() })),
        setCustomer: (patch) => set((st) => ({ customer: { ...st.customer, ...patch }, ...touch() })),
        finish: (orderId) => set({ lastOrderId: orderId, step: 'done' }),
        reset: () =>
          set({
            step: 'garment', furthest: 0, selection: { options: {} }, measure: emptyMeasure(),
            customer: emptyCustomer(), lastOrderId: undefined, ...touch(),
          }),
      };
    },
    { name: 'eos-draft', version: 1 },
  ),
);
