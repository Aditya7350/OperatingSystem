import { useState } from 'react';
import { useStore } from '../../store/useStore';
import { approveTask, rejectTask } from '../../lib/api';
import { AGENT_CONFIG, TASK_STATUS_CONFIG } from '../../lib/constants';
import { CheckCircle, XCircle, ChevronDown, ChevronUp, Loader2 } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import ReactMarkdown from 'react-markdown';
import { Link } from 'react-router-dom';

function TaskCard({ task }) {
  const { upsertTask } = useStore();
  const [expanded, setExpanded]   = useState(false);
  const [approving, setApproving] = useState(false);
  const [rejecting, setRejecting] = useState(false);

  const cfg    = AGENT_CONFIG[task.agent_role] || AGENT_CONFIG.ceo;
  const status = TASK_STATUS_CONFIG[task.status] || TASK_STATUS_CONFIG.pending_approval;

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
    <div className="card overflow-hidden">
      <div className="px-4 py-3 flex items-start gap-3">
        <span className="text-xl leading-none mt-0.5">{cfg.emoji}</span>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <span className={`badge border ${status.cls}`}>{status.label}</span>
            <span className={`badge ${cfg.bgClass} border ${cfg.textClass}`}>{cfg.label}</span>
            {task.priority !== 'normal' && (
              <span className="badge bg-red-500/10 text-red-400 border-red-500/20 capitalize">{task.priority}</span>
            )}
          </div>
          <Link to={`/task/${task.id}`} className="font-medium text-white text-sm hover:text-violet-400 transition-colors">
            {task.title}
          </Link>
          <p className="text-xs text-gray-500 mt-0.5">
            {task.agent_name} · {formatDistanceToNow(new Date(task.created_at), { addSuffix: true })}
          </p>
        </div>
        <button
          onClick={() => setExpanded(e => !e)}
          className="p-1 hover:bg-gray-800 rounded text-gray-500 transition-colors"
        >
          {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>
      </div>

      {expanded && (
        <div className="border-t border-gray-800 px-4 py-3 space-y-3">
          {task.description && (
            <div>
              <p className="text-xs font-medium text-gray-500 mb-1">Task description</p>
              <p className="text-sm text-gray-300 whitespace-pre-wrap">{task.description}</p>
            </div>
          )}
          {task.result && (
            <div>
              <p className="text-xs font-medium text-gray-500 mb-1">Result</p>
              <div className="text-sm text-gray-300 prose prose-sm prose-invert max-w-none">
                <ReactMarkdown>{task.result}</ReactMarkdown>
              </div>
            </div>
          )}
          {task.error_message && (
            <div className="bg-red-500/10 border border-red-500/20 rounded-lg p-3">
              <p className="text-xs text-red-400">{task.error_message}</p>
            </div>
          )}
          {task.status === 'pending_approval' && (
            <div className="flex gap-2 pt-1">
              <button onClick={handleApprove} disabled={approving} className="btn-success flex items-center gap-2 text-sm">
                {approving ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle size={14} />}
                Approve & Execute
              </button>
              <button onClick={handleReject} disabled={rejecting} className="btn-danger flex items-center gap-2 text-sm">
                {rejecting ? <Loader2 size={14} className="animate-spin" /> : <XCircle size={14} />}
                Reject
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const FILTERS = ['all', 'pending_approval', 'in_progress', 'completed', 'rejected', 'failed'];

export default function TasksView() {
  const { tasks } = useStore();
  const [filter, setFilter] = useState('all');

  const filtered = filter === 'all' ? tasks : tasks.filter(t => t.status === filter);

  return (
    <div className="max-w-4xl mx-auto space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold text-white">Task Queue</h1>
        <p className="text-sm text-gray-500">{filtered.length} tasks</p>
      </div>

      {/* Filter tabs */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {FILTERS.map(f => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
              filter === f ? 'bg-violet-600 text-white' : 'bg-gray-800 text-gray-400 hover:text-gray-200'
            }`}
          >
            {f === 'all' ? 'All' : TASK_STATUS_CONFIG[f]?.label || f}
            {' '}
            <span className="opacity-60">{f === 'all' ? tasks.length : tasks.filter(t => t.status === f).length}</span>
          </button>
        ))}
      </div>

      {/* Task list */}
      <div className="space-y-2">
        {filtered.map(t => <TaskCard key={t.id} task={t} />)}
        {filtered.length === 0 && (
          <div className="card px-4 py-12 text-center text-gray-600 text-sm">No tasks yet</div>
        )}
      </div>
    </div>
  );
}
