import { useState } from 'react';
import { useStore } from '../../store/useStore';
import { approveTask, rejectTask } from '../../lib/api';
import { AGENT_CONFIG, TASK_STATUS_CONFIG } from '../../lib/constants';
import { CheckCircle, XCircle, ChevronDown, ChevronUp, Loader2, Zap } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import ReactMarkdown from 'react-markdown';
import { Link } from 'react-router-dom';

const PRIORITY_STYLES = {
  urgent: { cls: 'bg-red-500/10 text-red-400 border-red-500/20',       dot: '#EF4444' },
  high:   { cls: 'bg-orange-500/10 text-orange-400 border-orange-500/20', dot: '#F97316' },
  normal: { cls: 'bg-blue-500/10 text-blue-400 border-blue-500/20',     dot: '#3B82F6' },
  low:    { cls: 'bg-gray-500/10 text-gray-400 border-gray-500/20',     dot: '#6B7280' },
};

function TaskCard({ task, index }) {
  const { upsertTask } = useStore();
  const [expanded,  setExpanded]  = useState(false);
  const [approving, setApproving] = useState(false);
  const [rejecting, setRejecting] = useState(false);

  const cfg    = AGENT_CONFIG[task.agent_role] || AGENT_CONFIG.ceo;
  const status = TASK_STATUS_CONFIG[task.status] || TASK_STATUS_CONFIG.pending_approval;
  const ps     = PRIORITY_STYLES[task.priority] || PRIORITY_STYLES.normal;
  const isPending = task.status === 'pending_approval';

  async function handleApprove() {
    setApproving(true);
    try {
      const updated = await approveTask(task.id);
      upsertTask(updated);
    } finally { setApproving(false); }
  }

  async function handleReject() {
    setRejecting(true);
    try {
      const updated = await rejectTask(task.id, 'Rejected by user');
      upsertTask(updated);
    } finally { setRejecting(false); }
  }

  return (
    <div
      className="rounded-xl overflow-hidden transition-all duration-200 hover:shadow-lg animate-fade-in-up"
      style={{
        animationDelay: `${index * 40}ms`,
        background: '#ffffff',
        border: `1px solid ${isPending ? '#fde68a' : '#e4e8f2'}`,
        boxShadow: '0 1px 3px rgba(15,23,42,0.04), 0 8px 24px -16px rgba(15,23,42,0.09)',
      }}>
      {/* Priority left accent */}
      <div className="flex">
        <div className="w-0.5 flex-shrink-0" style={{ background: ps.dot, boxShadow: `0 0 8px ${ps.dot}90` }} />
        <div className="flex-1">
          <div className="px-4 py-3 flex items-start gap-3">
            {/* Agent emoji */}
            <div className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 text-base"
              style={{ background: '#f1f5f9', border: '1px solid #e2e8f0' }}>
              {cfg.emoji}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap mb-1">
                <span className={`badge border text-xs ${status.cls}`}>{status.label}</span>
                <span className={`badge border text-xs ${cfg.bgClass} ${cfg.textClass}`}>{cfg.label}</span>
                {task.priority !== 'normal' && (
                  <span className={`badge border text-xs capitalize ${ps.cls}`}>{task.priority}</span>
                )}
              </div>
              <Link to={`/task/${task.id}`}
                className="font-semibold text-white text-sm hover:text-violet-300 transition-colors">
                {task.title}
              </Link>
              <p className="text-xs text-gray-600 mt-0.5">
                {task.agent_name} · {formatDistanceToNow(new Date(task.created_at), { addSuffix: true })}
              </p>
            </div>
            <button
              onClick={() => setExpanded(e => !e)}
              className="p-1.5 hover:bg-gray-800/60 rounded-lg text-gray-600 hover:text-gray-400 transition-all flex-shrink-0">
              {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
          </div>

          {expanded && (
            <div className="px-4 pb-4 space-y-3 animate-fade-in"
              style={{ borderTop: '1px solid #eef2f7' }}>
              <div className="pt-3" />
              {task.description && (
                <div>
                  <p className="text-xs font-semibold text-gray-600 mb-1.5 uppercase tracking-wider">Task description</p>
                  <p className="text-sm text-gray-300 whitespace-pre-wrap leading-relaxed">{task.description}</p>
                </div>
              )}
              {task.result && (
                <div>
                  <p className="text-xs font-semibold text-gray-600 mb-1.5 uppercase tracking-wider">Result</p>
                  <div className="text-sm text-gray-300 prose prose-sm prose-invert max-w-none">
                    <ReactMarkdown>{task.result}</ReactMarkdown>
                  </div>
                </div>
              )}
              {task.error_message && (
                <div className="rounded-lg px-3 py-2.5"
                  style={{ background: 'rgba(220,38,38,0.08)', border: '1px solid rgba(220,38,38,0.2)' }}>
                  <p className="text-xs text-red-400">{task.error_message}</p>
                </div>
              )}
              {isPending && (
                <div className="flex gap-2 pt-1">
                  <button onClick={handleApprove} disabled={approving}
                    className="btn-success flex items-center gap-2 text-sm">
                    {approving ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle size={13} />}
                    Approve & Execute
                  </button>
                  <button onClick={handleReject} disabled={rejecting}
                    className="btn-danger flex items-center gap-2 text-sm">
                    {rejecting ? <Loader2 size={13} className="animate-spin" /> : <XCircle size={13} />}
                    Reject
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const FILTERS = ['all', 'pending_approval', 'in_progress', 'completed', 'rejected', 'failed'];

export default function TasksView() {
  const { tasks } = useStore();
  const [filter, setFilter] = useState('all');

  const filtered = filter === 'all' ? tasks : tasks.filter(t => t.status === filter);

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between animate-fade-in-up">
        <div>
          <h1 className="text-lg font-bold text-white flex items-center gap-2">
            <Zap size={16} className="text-violet-400" />
            Task Queue
          </h1>
          <p className="text-xs text-gray-600 mt-0.5">{filtered.length} tasks</p>
        </div>
      </div>

      {/* Filter tabs */}
      <div className="flex gap-1.5 overflow-x-auto pb-1 animate-fade-in-up">
        {FILTERS.map(f => {
          const count = f === 'all' ? tasks.length : tasks.filter(t => t.status === f).length;
          const isPending = f === 'pending_approval';
          return (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className="px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all duration-200 flex items-center gap-1.5"
              style={filter === f ? {
                background: isPending
                  ? 'linear-gradient(135deg, #D97706, #B45309)'
                  : 'linear-gradient(135deg, #7C3AED, #6D28D9)',
                color: 'white',
                boxShadow: isPending
                  ? '0 2px 10px rgba(217,119,6,0.35)'
                  : '0 2px 10px rgba(124,58,237,0.35)',
              } : {
                background: '#f1f5f9',
                color: '#475569',
                border: '1px solid #e2e8f0',
              }}>
              {f === 'all' ? 'All' : TASK_STATUS_CONFIG[f]?.label || f}
              <span className="opacity-60 font-normal">{count}</span>
            </button>
          );
        })}
      </div>

      {/* Task list */}
      <div className="space-y-2">
        {filtered.map((t, i) => <TaskCard key={t.id} task={t} index={i} />)}
        {filtered.length === 0 && (
          <div className="glass-card px-4 py-14 text-center">
            <p className="text-3xl mb-3">✨</p>
            <p className="text-gray-600 text-sm">No tasks in this category</p>
          </div>
        )}
      </div>
    </div>
  );
}
