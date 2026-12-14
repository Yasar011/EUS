import { create } from 'zustand';

interface Toast {
  id: number;
  text: string;
  tone: 'info' | 'warn' | 'error';
}

interface ToastState {
  toasts: Toast[];
  show: (text: string, tone?: Toast['tone']) => void;
  dismiss: (id: number) => void;
}

let next = 1;
export const useToast = create<ToastState>((set) => ({
  toasts: [],
  show: (text, tone = 'info') => {
    const id = next++;
    set((s) => ({ toasts: [...s.toasts, { id, text, tone }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 4500);
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

export const toast = (text: string, tone?: Toast['tone']) => useToast.getState().show(text, tone);
