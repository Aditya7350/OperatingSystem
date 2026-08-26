import { create } from 'zustand';

export const useStore = create((set, get) => ({
  // ── Agents ────────────────────────────────────────────────
  agents: [],
  setAgents: (agents) => set({ agents }),
  updateAgentStatus: (agentId, status) =>
    set(s => ({ agents: s.agents.map(a => a.id === agentId ? { ...a, status } : a) })),

  // ── Tasks ─────────────────────────────────────────────────
  tasks: [],
  setTasks: (tasks) => set({ tasks }),
  upsertTask: (task) =>
    set(s => {
      const exists = s.tasks.find(t => t.id === task.id);
      return {
        tasks: exists
          ? s.tasks.map(t => t.id === task.id ? { ...t, ...task } : t)
          : [task, ...s.tasks],
      };
    }),

  // ── Activity Logs ─────────────────────────────────────────
  activityLogs: [],
  setActivityLogs: (logs) => set({ activityLogs: logs }),
  prependLog: (log) => set(s => ({ activityLogs: [log, ...s.activityLogs].slice(0, 200) })),

  // ── UI state ──────────────────────────────────────────────
  activeAgentId: null,
  setActiveAgentId: (id) => set({ activeAgentId: id }),
  sidebarOpen: true,
  toggleSidebar: () => set(s => ({ sidebarOpen: !s.sidebarOpen })),

  // ── Pending approvals count ───────────────────────────────
  pendingCount: () => get().tasks.filter(t => t.status === 'pending_approval').length,
}));
