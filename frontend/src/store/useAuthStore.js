import { create } from 'zustand';

const storedToken = localStorage.getItem('bos_token');
let stored = null;
try {
  stored = JSON.parse(localStorage.getItem('bos_user') || 'null');
} catch {
  localStorage.removeItem('bos_user');
  localStorage.removeItem('bos_token');
}
if (!storedToken || !stored) {
  localStorage.removeItem('bos_user');
  localStorage.removeItem('bos_token');
  stored = null;
}

export const useAuthStore = create((set, get) => ({
  user:  stored,
  token: storedToken || null,

  login: (user, token) => {
    localStorage.setItem('bos_user',  JSON.stringify(user));
    localStorage.setItem('bos_token', token);
    set({ user, token });
  },

  logout: () => {
    localStorage.removeItem('bos_user');
    localStorage.removeItem('bos_token');
    set({ user: null, token: null });
  },

  isAdmin:    () => get().user?.role === 'admin',
  isEmployee: () => get().user?.role === 'employee',
}));
