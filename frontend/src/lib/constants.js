export const AGENT_CONFIG = {
  ceo:        { emoji: '👑', color: '#5B50E6', bgClass: 'bg-indigo-50 border-indigo-200',  textClass: 'text-indigo-700',  label: 'CEO' },
  hr:         { emoji: '🫂', color: '#0D9488', bgClass: 'bg-teal-50 border-teal-200',      textClass: 'text-teal-700',    label: 'HR' },
  sales:      { emoji: '📈', color: '#2563EB', bgClass: 'bg-blue-50 border-blue-200',      textClass: 'text-blue-700',    label: 'Sales' },
  finance:    { emoji: '💰', color: '#059669', bgClass: 'bg-emerald-50 border-emerald-200',textClass: 'text-emerald-700', label: 'Finance' },
  operations: { emoji: '⚙️', color: '#D97706', bgClass: 'bg-amber-50 border-amber-200',    textClass: 'text-amber-700',   label: 'Operations' },
  marketing:  { emoji: '📣', color: '#DB2777', bgClass: 'bg-pink-50 border-pink-200',      textClass: 'text-pink-700',    label: 'Marketing' },
  developer:  { emoji: '💻', color: '#7C3AED', bgClass: 'bg-violet-50 border-violet-200',  textClass: 'text-violet-700',  label: 'Developer' },
  legal:      { emoji: '⚖️', color: '#DC2626', bgClass: 'bg-rose-50 border-rose-200',      textClass: 'text-rose-700',    label: 'Legal' },
};

export const STATUS_CONFIG = {
  idle:             { label: 'Ready',    dotClass: 'bg-slate-400' },
  working:          { label: 'Working',  dotClass: 'bg-emerald-500 status-dot-working' },
  waiting_approval: { label: 'Awaiting', dotClass: 'bg-amber-500 status-dot-working' },
  error:            { label: 'Error',    dotClass: 'bg-rose-500' },
};

export const TASK_STATUS_CONFIG = {
  pending_approval: { label: 'Pending Approval', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  approved:         { label: 'Approved',          cls: 'bg-sky-50 text-sky-700 border-sky-200' },
  in_progress:      { label: 'In Progress',       cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  completed:        { label: 'Completed',         cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  rejected:         { label: 'Rejected',          cls: 'bg-slate-100 text-slate-600 border-slate-200' },
  failed:           { label: 'Failed',            cls: 'bg-rose-50 text-rose-700 border-rose-200' },
};
