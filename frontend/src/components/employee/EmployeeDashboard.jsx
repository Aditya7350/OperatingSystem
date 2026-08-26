import { useState, useEffect } from 'react';
import { CheckCircle, Clock, AlertCircle, Loader2, ChevronDown, ChevronUp, LogOut, Bot, ExternalLink } from 'lucide-react';
import { getAssignments, getTodayAssignments, updateAssignment } from '../../lib/api';
import { useAuthStore } from '../../store/useAuthStore';
import { formatDistanceToNow, format, isToday, isPast, parseISO } from 'date-fns';
import { useNavigate, Link } from 'react-router-dom';
import AttendanceWidget from './AttendanceWidget';


const PRIORITY_CLASS = {
  urgent: 'bg-red-500/10 text-red-400 border-red-500/20',
  high:   'bg-orange-500/10 text-orange-400 border-orange-500/20',
  normal: 'bg-blue-500/10 text-blue-400 border-blue-500/20',
  low:    'bg-gray-500/10 text-gray-400 border-gray-500/20',
};

const STATUS_CLASS = {
  pending:     'bg-amber-500/10 text-amber-400 border-amber-500/20',
  in_progress: 'bg-violet-500/10 text-violet-400 border-violet-500/20',
  completed:   'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
  overdue:     'bg-red-500/10 text-red-400 border-red-500/20',
};

function TaskCard({ task, onUpdate }) {
  const [expanded, setExpanded] = useState(false);
  const [notes,    setNotes]    = useState(task.notes || '');
  const [saving,   setSaving]   = useState(false);
  const navigate = useNavigate();

  const isOverdue = task.due_date && isPast(parseISO(task.due_date)) && task.status !== 'completed';
  const status    = isOverdue ? 'overdue' : task.status;

  async function setStatus(newStatus) {
    setSaving(true);
    try {
      const updated = await updateAssignment(task.id, { status: newStatus, notes });
      onUpdate(updated);
    } finally { setSaving(false); }
  }

  async function saveNotes() {
    setSaving(true);
    try { await updateAssignment(task.id, { notes }); }
    finally { setSaving(false); }
  }

  // Open the full AI briefing view — don't collapse/expand
  function openBriefing(e) {
    e.stopPropagation();
    navigate(`/task/${task.id}`);
  }

  return (
    <div className={`card overflow-hidden ${status === 'overdue' ? 'border-red-500/30' : ''}`}>
      <div className="px-4 py-3 flex items-start gap-3 cursor-pointer" onClick={() => setExpanded(e => !e)}>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <span className={`badge border text-xs ${STATUS_CLASS[status]}`}>
              {status.replace('_', ' ')}
            </span>
            <span className={`badge border text-xs capitalize ${PRIORITY_CLASS[task.priority]}`}>
              {task.priority}
            </span>
            {task.due_date && (
              <span className={`text-xs ${isOverdue ? 'text-red-400' : 'text-gray-500'}`}>
                📅 {format(parseISO(task.due_date), 'MMM d')}
                {isToday(parseISO(task.due_date)) && <span className="text-amber-400 ml-1">· Today!</span>}
              </span>
            )}
          </div>
          {/* Clickable title → opens full AI briefing */}
          <Link
            to={`/task/${task.id}`}
            onClick={(e) => e.stopPropagation()}
            className="font-medium text-white text-sm hover:text-violet-400 transition-colors inline-flex items-center gap-1.5 group"
          >
            {task.title}
            <ExternalLink size={12} className="opacity-0 group-hover:opacity-100 transition-opacity" />
          </Link>
          <p className="text-xs text-gray-500 mt-0.5">
            Assigned by {task.assigned_by_name} · {formatDistanceToNow(new Date(task.created_at), { addSuffix: true })}
          </p>
        </div>
        {expanded ? <ChevronUp size={16} className="text-gray-500 flex-shrink-0 mt-1" /> : <ChevronDown size={16} className="text-gray-500 flex-shrink-0 mt-1" />}
      </div>

      {expanded && (
        <div className="border-t border-gray-800 px-4 py-3 space-y-3">
          {task.description && (
            <p className="text-sm text-gray-300 whitespace-pre-wrap">{task.description}</p>
          )}

          <div>
            <label className="text-xs text-gray-500 mb-1 block">Your notes</label>
            <textarea
              value={notes} onChange={e => setNotes(e.target.value)}
              className="input w-full text-sm" rows={2} placeholder="Add progress notes…"
            />
          </div>

          <div className="flex gap-2 flex-wrap">
            {/* NEW: Open full AI briefing button */}
            <button
              onClick={openBriefing}
              className="btn-secondary text-xs flex items-center gap-1.5 bg-violet-600/20 text-violet-300 hover:bg-violet-600/30 border-violet-500/30"
            >
              📋 View AI Briefing
            </button>

            {task.status !== 'in_progress' && task.status !== 'completed' && (
              <button onClick={() => setStatus('in_progress')} disabled={saving}
                className="btn-secondary text-xs flex items-center gap-1.5">
                {saving ? <Loader2 size={12} className="animate-spin" /> : <Clock size={12} />}
                Start Working
              </button>
            )}
            {task.status !== 'completed' && (
              <button onClick={() => setStatus('completed')} disabled={saving}
                className="btn-success text-xs flex items-center gap-1.5">
                {saving ? <Loader2 size={12} className="animate-spin" /> : <CheckCircle size={12} />}
                Mark Complete
              </button>
            )}
            {notes !== task.notes && (
              <button onClick={saveNotes} disabled={saving} className="btn-secondary text-xs">
                Save Notes
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function EmployeeDashboard() {
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const [tasks,   setTasks]   = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter,  setFilter]  = useState('all');

  useEffect(() => {
    getAssignments().then(setTasks).catch(console.error).finally(() => setLoading(false));
  }, []);

  function handleUpdate(updated) {
    setTasks(ts => ts.map(t => t.id === updated.id ? { ...t, ...updated } : t));
  }

  function handleLogout() { logout(); navigate('/login'); }

  const today     = tasks.filter(t => t.due_date && isToday(parseISO(t.due_date)));
  const pending   = tasks.filter(t => t.status === 'pending').length;
  const inProg    = tasks.filter(t => t.status === 'in_progress').length;
  const completed = tasks.filter(t => t.status === 'completed').length;
  const overdue   = tasks.filter(t => t.due_date && isPast(parseISO(t.due_date)) && t.status !== 'completed').length;

  const filtered = filter === 'all' ? tasks
    : filter === 'today' ? today
    : tasks.filter(t => t.status === filter ||
        (filter === 'overdue' && t.due_date && isPast(parseISO(t.due_date)) && t.status !== 'completed'));

  return (
    <div className="min-h-screen bg-gray-950">
      {/* Header */}
      <header className="bg-gray-900 border-b border-gray-800 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-violet-600 flex items-center justify-center">
            <Bot size={16} className="text-white" />
          </div>
          <div>
            <p className="text-sm font-semibold text-white">Business OS</p>
            <p className="text-xs text-gray-500">{user?.department || 'Employee'}</p>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-full flex items-center justify-center text-white text-xs font-bold"
              style={{ background: user?.avatar_color || '#6D28D9' }}>
              {user?.name?.charAt(0).toUpperCase()}
            </div>
            <span className="text-sm text-gray-300 hidden sm:block">{user?.name}</span>
          </div>
          <button onClick={handleLogout} className="p-2 hover:bg-gray-800 rounded-lg text-gray-500 hover:text-gray-300 transition-colors">
            <LogOut size={16} />
          </button>
        </div>
      </header>

      <main className="max-w-2xl mx-auto p-6 space-y-6">
        {/* Greeting */}
        <div>
          <h1 className="text-xl font-bold text-white">Good {new Date().getHours() < 12 ? 'morning' : 'afternoon'}, {user?.name?.split(' ')[0]}! 👋</h1>
          <p className="text-gray-500 text-sm mt-1">{format(new Date(), 'EEEE, MMMM d, yyyy')}</p>
        </div>
        {/* Attendance */}
        <AttendanceWidget />
        {/* Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: "Today's Tasks", value: today.length,  icon: '📅', color: 'text-amber-400' },
            { label: 'In Progress',   value: inProg,         icon: '▶️', color: 'text-violet-400' },
            { label: 'Completed',     value: completed,      icon: '✅', color: 'text-emerald-400' },
            { label: 'Overdue',       value: overdue,        icon: '⚠️', color: 'text-red-400' },
          ].map(s => (
            <div key={s.label} className="card p-3 text-center">
              <p className="text-lg">{s.icon}</p>
              <p className={`text-2xl font-bold ${s.color}`}>{s.value}</p>
              <p className="text-xs text-gray-500 mt-0.5">{s.label}</p>
            </div>
          ))}
        </div>

        {/* Filter tabs */}
        <div className="flex gap-2 overflow-x-auto pb-1">
          {[
            { key: 'all',         label: `All (${tasks.length})` },
            { key: 'today',       label: `Today (${today.length})` },
            { key: 'pending',     label: `Pending (${pending})` },
            { key: 'in_progress', label: `In Progress (${inProg})` },
            { key: 'completed',   label: `Done (${completed})` },
            { key: 'overdue',     label: `Overdue (${overdue})` },
          ].map(f => (
            <button key={f.key} onClick={() => setFilter(f.key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                filter === f.key ? 'bg-violet-600 text-white' : 'bg-gray-800 text-gray-400 hover:text-gray-200'
              }`}>
              {f.label}
            </button>
          ))}
        </div>

        {/* Tasks */}
        {loading ? (
          <div className="flex justify-center py-12"><Loader2 size={24} className="animate-spin text-gray-600" /></div>
        ) : (
          <div className="space-y-2">
            {filtered.map(t => <TaskCard key={t.id} task={t} onUpdate={handleUpdate} />)}
            {filtered.length === 0 && (
              <div className="card px-4 py-12 text-center text-gray-600 text-sm">
                {filter === 'today' ? "No tasks due today 🎉" : "No tasks here"}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}