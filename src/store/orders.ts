// Orders and customers, kept in the browser for now. Shapes match Firebase
// /orders and /customers so Modules 2–5 can extend status and events later.
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Customer, MeasurementRecord, Order, OrderItem } from '../types';

interface OrdersState {
  orders: Order[];
  customers: Record<string, Customer>;
  counters: Record<string, number>;
  findCustomerByPhone: (phone: string) => Customer | undefined;
  createOrder: (input: {
    customer: { name: string; phone: string; email?: string };
    measurement: Omit<MeasurementRecord, 'id' | 'takenAt'>;
    item: Omit<OrderItem, 'measurementId'>;
    advancePaid: number;
    delivery: Order['delivery'];
    notes?: string;
    by: string;
  }) => Order;
}

export const normalizePhone = (p: string) => p.replace(/\D/g, '').slice(-10);
const uid = () => Math.random().toString(36).slice(2, 10);

export function orderIdFor(date: Date, n: number): string {
  const yymm = `${String(date.getFullYear()).slice(2)}${String(date.getMonth() + 1).padStart(2, '0')}`;
  return `EUD-${yymm}-${String(n).padStart(4, '0')}`;
}

export const useOrders = create<OrdersState>()(
  persist(
    (set, get) => ({
      orders: [],
      customers: {},
      counters: {},

      findCustomerByPhone: (phone) => {
        const p = normalizePhone(phone);
        return p.length === 10 ? Object.values(get().customers).find((c) => c.phone === p) : undefined;
      },

      createOrder: ({ customer, measurement, item, advancePaid, delivery, notes, by }) => {
        const now = new Date();
        const nowIso = now.toISOString();
        const phone = normalizePhone(customer.phone);
        const existing = get().findCustomerByPhone(phone);
        const m: MeasurementRecord = { ...measurement, id: `m-${uid()}`, takenAt: nowIso };
        const cust: Customer = existing
          ? { ...existing, name: customer.name, email: customer.email || existing.email, measurements: [...existing.measurements, m] }
          : { id: `c-${uid()}`, name: customer.name, phone, email: customer.email, createdAt: nowIso, measurements: [m] };

        const yymm = orderIdFor(now, 0).slice(4, 8);
        const n = (get().counters[yymm] ?? 0) + 1;
        const order: Order = {
          id: orderIdFor(now, n),
          customerId: cust.id,
          createdBy: by,
          createdAt: nowIso,
          items: [{ ...item, measurementId: m.id }],
          pricing: { subtotal: item.price, discount: 0, total: item.price, advancePaid },
          delivery,
          notes,
          status: 'CONFIRMED',
          events: [{ type: 'ORDER_CREATED', by, at: nowIso }],
        };
        set((s) => ({
          orders: [order, ...s.orders],
          customers: { ...s.customers, [cust.id]: cust },
          counters: { ...s.counters, [yymm]: n },
        }));
        return order;
      },
    }),
    { name: 'eos-orders', version: 1 },
  ),
);
