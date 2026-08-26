export const AGENT_CONFIG = {
  ceo:        { emoji: '👑', color: '#7C3AED', bgClass: 'bg-violet-500/10 border-violet-500/20', textClass: 'text-violet-400', label: 'CEO' },
  hr:         { emoji: '🫂', color: '#0D9488', bgClass: 'bg-teal-500/10 border-teal-500/20',    textClass: 'text-teal-400',   label: 'HR' },
  sales:      { emoji: '📈', color: '#2563EB', bgClass: 'bg-blue-500/10 border-blue-500/20',    textClass: 'text-blue-400',   label: 'Sales' },
  finance:    { emoji: '💰', color: '#16A34A', bgClass: 'bg-emerald-500/10 border-emerald-500/20', textClass: 'text-emerald-400', label: 'Finance' },
  operations: { emoji: '⚙️', color: '#D97706', bgClass: 'bg-amber-500/10 border-amber-500/20',  textClass: 'text-amber-400',  label: 'Operations' },
  marketing:  { emoji: '📣', color: '#DB2777', bgClass: 'bg-pink-500/10 border-pink-500/20',    textClass: 'text-pink-400',   label: 'Marketing' },
  developer:  { emoji: '💻', color: '#6D28D9', bgClass: 'bg-purple-500/10 border-purple-500/20', textClass: 'text-purple-400', label: 'Developer' },
  legal:      { emoji: '⚖️', color: '#DC2626', bgClass: 'bg-red-500/10 border-red-500/20',      textClass: 'text-red-400',    label: 'Legal' },
};

export const STATUS_CONFIG = {
  idle:             { label: 'Idle',     dotClass: 'bg-gray-500' },
  working:          { label: 'Working',  dotClass: 'bg-emerald-400 status-dot-working' },
  waiting_approval: { label: 'Awaiting', dotClass: 'bg-amber-400 status-dot-working' },
  error:            { label: 'Error',    dotClass: 'bg-red-500' },
};

export const TASK_STATUS_CONFIG = {
  pending_approval: { label: 'Pending Approval', cls: 'bg-amber-500/10 text-amber-400 border-amber-500/20' },
  approved:         { label: 'Approved',          cls: 'bg-blue-500/10 text-blue-400 border-blue-500/20' },
  in_progress:      { label: 'In Progress',       cls: 'bg-violet-500/10 text-violet-400 border-violet-500/20' },
  completed:        { label: 'Completed',          cls: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' },
  rejected:         { label: 'Rejected',           cls: 'bg-gray-500/10 text-gray-400 border-gray-500/20' },
  failed:           { label: 'Failed',             cls: 'bg-red-500/10 text-red-400 border-red-500/20' },
};
