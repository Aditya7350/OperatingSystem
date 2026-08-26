import { create } from 'zustand';

const stored = localStorage.getItem('bos_user');
const storedToken = localStorage.getItem('bos_token');

export const useAuthStore = create((set, get) => ({
  user:  stored ? JSON.parse(stored) : null,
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
