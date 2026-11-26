import { create } from 'zustand';

let nextId = 1;

export const useUiStore = create((set) => ({
  toasts: [],
  toast(message, tone = 'info', ms = 3200) {
    const id = nextId++;
    set((s) => ({ toasts: [...s.toasts, { id, message, tone }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), ms);
  },
}));

export const toast = (message, tone) => useUiStore.getState().toast(message, tone);
