import { useState, useEffect } from 'react';
import {
  CheckCircle, Clock, Loader2, ChevronDown, ChevronUp, LogOut, Bot,
  ExternalLink, Zap, Bell, Play, Pause, Search, Sparkles, Check,
  Flame, X, Layers, CalendarDays, ListTodo, Send,
} from 'lucide-react';
import { getAssignments, updateAssignment, getTodayWorkLog, submitWorkLog } from '../../lib/api';
import { useAuthStore } from '../../store/useAuthStore';
import { formatDistanceToNow, format, isToday, isPast, parseISO } from 'date-fns';
import { useNavigate, Link } from 'react-router-dom';
import AttendanceWidget from './AttendanceWidget';
import LeaveRequestPanel from './LeaveRequestPanel';
import { io } from 'socket.io-client';

const PRIORITY_CONFIG = {
  urgent: { cls: 'bg-rose-50 text-rose-700 border-rose-200', bar: '#e11d48' },
  high:   { cls: 'bg-orange-50 text-orange-700 border-orange-200', bar: '#ea580c' },
  normal: { cls: 'bg-indigo-50 text-indigo-700 border-indigo-200', bar: '#4f46e5' },
  low:    { cls: 'bg-slate-100 text-slate-600 border-slate-200', bar: '#94a3b8' },
};

const STATUS_CONFIG = {
  pending:     { cls: 'bg-amber-50 text-amber-800 border-amber-200', label: 'Pending' },
  in_progress: { cls: 'bg-indigo-50 text-indigo-700 border-indigo-200', label: 'In Progress' },
  completed:   { cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', label: 'Completed' },
  overdue:     { cls: 'bg-rose-50 text-rose-700 border-rose-200', label: 'Overdue' },
};

function TaskTimer({ startTime }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const start = startTime ? new Date(startTime).getTime() : Date.now();
    const timer = setInterval(() => {
      setSeconds(Math.max(0, Math.floor((Date.now() - start) / 1000)));
    }, 1000);
    return () => clearInterval(timer);
  }, [startTime]);
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  return (
    <span className="font-mono font-bold tracking-wider text-indigo-700 text-xs">
      {hrs > 0 ? `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}` : `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`}
    </span>
  );
}

function DailyStandupCard({ completedTodayCount }) {
  const [content, setContent] = useState('');
  const [blockers, setBlockers] = useState('');
  const [planTomorrow, setPlanTomorrow] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    getTodayWorkLog()
      .then((res) => {
        if (res?.work_log) {
          setContent(res.work_log.content || '');
          setBlockers(res.work_log.blockers || '');
          setPlanTomorrow(res.work_log.plan_tomorrow || '');
        }
      })
      .catch(() => {});
  }, []);

  async function handleSave(e) {
    e.preventDefault();
    if (!content.trim()) return;
    setSaving(true);
    setErr('');
    setSavedMsg('');
    try {
      const res = await submitWorkLog({
        content: content.trim(),
        tasks_done: completedTodayCount,
        blockers: blockers.trim(),
        plan_tomorrow: planTomorrow.trim(),
      });
      setSavedMsg(res.message || 'Standup submitted.');
    } catch (e2) {
      setErr(e2.response?.data?.detail || 'Could not submit standup.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSave} className="card p-6 space-y-4 animate-fade-in-up">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Sparkles size={15} className="text-indigo-600" /> Daily Standup Update
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">Included automatically in the leadership daily executive report.</p>
        </div>
        <span className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full font-bold">
          {completedTodayCount} done today
        </span>
      </div>

      {err && <div className="inline-alert">{err}</div>}
      {savedMsg && <div className="inline-success">{savedMsg}</div>}

      <textarea required rows={3} value={content} onChange={e => setContent(e.target.value)} placeholder="What did you accomplish today?" className="input w-full text-sm resize-y" />
      <div className="grid sm:grid-cols-2 gap-3">
        <input value={blockers} onChange={e => setBlockers(e.target.value)} placeholder="Any blockers? (optional)" className="input w-full text-sm" />
        <input value={planTomorrow} onChange={e => setPlanTomorrow(e.target.value)} placeholder="Top priority for tomorrow (optional)" className="input w-full text-sm" />
      </div>
      <div className="flex justify-end">
        <button type="submit" disabled={saving || !content.trim()} className="button button-primary px-5 py-2.5">
          {saving ? <Loader2 size={14} className="spin" /> : <Send size={13} />}
          Submit Daily Update
        </button>
      </div>
    </form>
  );
}

function TaskCard({ task, onUpdate }) {
  const [expanded, setExpanded] = useState(false);
  const [notes, setNotes] = useState(task.notes || '');
  const [saving, setSaving] = useState(false);
  const navigate = useNavigate();

  const isOverdue = task.due_date && isPast(parseISO(task.due_date)) && task.status !== 'completed';
  const status = isOverdue ? 'overdue' : task.status;
  const pc = PRIORITY_CONFIG[task.priority] || PRIORITY_CONFIG.normal;
  const sc = STATUS_CONFIG[status] || STATUS_CONFIG.pending;

  async function setStatus(newStatus) {
    setSaving(true);
    try {
      const updated = await updateAssignment(task.id, { status: newStatus, notes });
      onUpdate(updated);
    } finally {
      setSaving(false);
    }
  }

  async function saveNotes() {
    setSaving(true);
    try {
      await updateAssignment(task.id, { notes });
      onUpdate({ ...task, notes });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={`card overflow-hidden transition-all relative ${isOverdue ? 'border-rose-200' : expanded ? 'border-indigo-300 shadow-lg' : 'card-interactive'}`}>
      <div className="absolute left-0 top-0 bottom-0 w-1" style={{ background: pc.bar }} />

      <div className="px-5 py-4 pl-6 flex items-start gap-4 cursor-pointer" onClick={() => setExpanded(e => !e)}>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap mb-1.5">
            <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${sc.cls}`}>{sc.label}</span>
            <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${pc.cls}`}>{task.priority}</span>
            {task.due_date && (
              <span className={`text-[11px] font-semibold flex items-center gap-1 ${isOverdue ? 'text-rose-600' : 'text-slate-500'}`}>
                Due {format(parseISO(task.due_date), 'MMM d')}
                {isToday(parseISO(task.due_date)) && (
                  <span className="text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded text-[10px] font-bold">Today</span>
                )}
              </span>
            )}
          </div>

          <Link to={`/task/${task.id}`} onClick={(e) => e.stopPropagation()} className="font-bold text-slate-900 text-sm hover:text-indigo-700 transition-colors inline-flex items-center gap-1.5 group">
            {task.title}
            <ExternalLink size={13} className="opacity-0 group-hover:opacity-100 transition-opacity text-indigo-600" />
          </Link>

          <p className="text-[11.5px] text-slate-500 mt-1">
            Assigned by <strong className="text-slate-700 font-semibold">{task.assigned_by_name || 'AI Orchestrator'}</strong>
            {task.created_at && ` · ${formatDistanceToNow(new Date(task.created_at), { addSuffix: true })}`}
          </p>
        </div>

        <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center text-slate-500 flex-shrink-0">
          {expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
        </div>
      </div>

      {expanded && (
        <div className="px-6 py-5 space-y-4 bg-slate-50/70 border-t border-slate-100 animate-fade-in">
          {task.description && (
            <p className="text-xs text-slate-700 whitespace-pre-wrap leading-relaxed bg-white p-4 rounded-xl border border-slate-200/80">
              {task.description}
            </p>
          )}

          <div>
            <label className="text-[10.5px] text-indigo-700 font-bold uppercase tracking-wider mb-1.5 block">Progress Notes</label>
            <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2} placeholder="Share your update, links, or deliverables…" className="input w-full text-xs resize-y" />
          </div>

          <div className="flex gap-2 flex-wrap items-center">
            <button onClick={(e) => { e.stopPropagation(); navigate(`/task/${task.id}`); }} className="button button-small">
              <Bot size={13} className="text-indigo-600" /> AI Briefing & Submit
            </button>
            {task.status !== 'in_progress' && task.status !== 'completed' && (
              <button onClick={() => setStatus('in_progress')} disabled={saving} className="button button-small button-primary">
                {saving ? <Loader2 size={12} className="spin" /> : <Play size={12} />} Start Working
              </button>
            )}
            {task.status === 'in_progress' && (
              <button onClick={() => setStatus('pending')} disabled={saving} className="button button-small">
                {saving ? <Loader2 size={12} className="spin" /> : <Pause size={12} />} Pause
              </button>
            )}
            {task.status !== 'completed' && (
              <button onClick={() => setStatus('completed')} disabled={saving} className="btn-success px-3 py-1.5 rounded-lg text-[11px] font-bold">
                {saving ? <Loader2 size={12} className="spin" /> : <CheckCircle size={12} />} Mark Complete
              </button>
            )}
            {notes !== (task.notes || '') && (
              <button onClick={saveNotes} disabled={saving} className="button button-small ml-auto">
                <Check size={12} /> Save Notes
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function ActiveFocusHub({ tasks, onUpdate, completionPct, total, completed }) {
  const navigate = useNavigate();
  const activeTask = tasks.find(t => t.status === 'in_progress');
  const nextTask = tasks.find(t => t.status === 'pending');

  const [notes, setNotes] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  useEffect(() => { setNotes(activeTask?.notes || ''); }, [activeTask?.id]);

  async function saveQuickNote() {
    if (!activeTask) return;
    setSavingNote(true);
    try {
      await updateAssignment(activeTask.id, { notes });
      onUpdate({ ...activeTask, notes });
    } finally {
      setSavingNote(false);
    }
  }

  return (
    <div className="w-full h-full rounded-2xl p-6 border border-indigo-200/80 bg-gradient-to-br from-white via-indigo-50/45 to-teal-50/35 shadow-[0_12px_32px_-16px_rgba(79,70,229,0.22)] flex flex-col justify-between relative overflow-hidden">
      <div className="pointer-events-none absolute -top-12 -right-12 w-44 h-44 rounded-full bg-indigo-200/35 blur-3xl animate-float" />
      {activeTask ? (
        <div className="space-y-4 flex flex-col h-full justify-between relative z-10">
          <div>
            <div className="flex items-center justify-between gap-3 mb-3">
              <span className="text-[11px] font-extrabold uppercase tracking-widest text-indigo-700 flex items-center gap-1.5">
                <Flame size={14} className="text-indigo-600" /> Active Focus
              </span>
              <div className="flex items-center gap-1.5 bg-white px-3 py-1 rounded-full border border-indigo-200 shadow-sm">
                <Clock size={12} className="text-indigo-600" />
                <TaskTimer startTime={activeTask.started_at || activeTask.updated_at} />
              </div>
            </div>
            <h3 onClick={() => navigate(`/task/${activeTask.id}`)} className="text-lg font-extrabold text-slate-900 hover:text-indigo-700 cursor-pointer flex items-center gap-2">
              {activeTask.title} <ExternalLink size={14} className="text-slate-400" />
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              {activeTask.assigned_by_name || 'AI Orchestrator'} · {activeTask.priority} priority
              {activeTask.due_date ? ` · Due ${format(parseISO(activeTask.due_date), 'MMM d')}` : ''}
            </p>
            <div className="mt-4 bg-white/90 rounded-xl p-3.5 border border-slate-200/80 shadow-sm">
              <div className="flex items-center justify-between mb-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Live Progress Log</span>
                <button onClick={saveQuickNote} disabled={savingNote} className="text-[11px] text-indigo-600 hover:text-indigo-800 font-bold flex items-center gap-1">
                  {savingNote ? <Loader2 size={11} className="spin" /> : <Check size={11} />} Save
                </button>
              </div>
              <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2} placeholder="Log what you are currently working on…" className="w-full bg-transparent text-xs text-slate-800 resize-none outline-none placeholder-slate-400" />
            </div>
          </div>
          <div className="flex flex-wrap gap-2.5 pt-2">
            <button onClick={async () => { const u = await updateAssignment(activeTask.id, { status: 'completed', notes }); onUpdate(u); }} className="flex-1 min-w-[140px] button button-primary">
              <CheckCircle size={14} /> Complete Task
            </button>
            <button onClick={() => navigate(`/task/${activeTask.id}`)} className="button">
              <Bot size={14} className="text-indigo-600" /> AI Briefing
            </button>
          </div>
        </div>
      ) : nextTask ? (
        <div className="space-y-4 flex flex-col h-full justify-between relative z-10">
          <div>
            <div className="flex items-center justify-between mb-3">
              <span className="text-[11px] font-extrabold uppercase tracking-widest text-indigo-700 flex items-center gap-1.5">
                <Sparkles size={13} /> Up Next
              </span>
              <span className="text-xs font-semibold text-slate-500">{completed}/{total} completed ({completionPct}%)</span>
            </div>
            <div className="p-4 rounded-xl bg-white/95 border border-slate-200/80 shadow-sm">
              <span className="text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">{nextTask.priority}</span>
              <h4 className="text-base font-bold text-slate-900 mt-2">{nextTask.title}</h4>
              <p className="text-xs text-slate-500 mt-1 line-clamp-2">{nextTask.description || 'Review details and start working.'}</p>
            </div>
          </div>
          <div className="space-y-3">
            <div>
              <div className="flex justify-between text-xs text-slate-500 mb-1.5 font-medium">
                <span>Completion Progress</span>
                <span className="font-bold text-indigo-700">{completionPct}%</span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-slate-200/70 overflow-hidden">
                <div className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-violet-500 to-emerald-500 transition-all duration-700" style={{ width: `${completionPct}%` }} />
              </div>
            </div>
            <button onClick={async () => { const u = await updateAssignment(nextTask.id, { status: 'in_progress' }); onUpdate(u); }} className="w-full button button-primary py-3">
              <Play size={14} /> Start Working
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center text-center h-full py-6 space-y-3 relative z-10">
          <div className="w-12 h-12 rounded-2xl bg-indigo-100 border border-indigo-200 flex items-center justify-center text-indigo-600 shadow-sm">
            <Sparkles size={22} />
          </div>
          <h4 className="text-base font-bold text-slate-900">You’re all caught up</h4>
          <p className="text-xs text-slate-500 max-w-sm leading-relaxed">
            New assignments from your manager or department AI agents appear here automatically in real time and by email.
          </p>
        </div>
      )}
    </div>
  );
}

export default function EmployeeDashboard() {
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('tasks');
  const [filter, setFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [liveNotification, setLiveNotification] = useState(null);

  useEffect(() => {
    getAssignments()
      .then(setTasks)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!user?.id) return;
    const socket = io({ transports: ['websocket'] });
    socket.on('connect', () => socket.emit('join_user', user.id));
    socket.on('assignment:new', (newAssignment) => {
      setTasks(prev => {
        const id = newAssignment.id || newAssignment.assignment_id;
        return prev.some(t => t.id === id) ? prev : [newAssignment, ...prev];
      });
      setLiveNotification(`New task assigned: ${newAssignment.title}`);
      setTimeout(() => setLiveNotification(null), 8000);
    });
    socket.on('assignment:update', (updated) => {
      setTasks(prev => prev.map(t => (t.id === updated.id ? { ...t, ...updated } : t)));
    });
    return () => socket.disconnect();
  }, [user?.id]);

  const handleUpdate = (updated) => setTasks(ts => ts.map(t => (t.id === updated.id ? { ...t, ...updated } : t)));
  const handleLogout = () => { logout(); navigate('/login'); };

  const today = tasks.filter(t => t.due_date && isToday(parseISO(t.due_date)));
  const pending = tasks.filter(t => t.status === 'pending').length;
  const inProg = tasks.filter(t => t.status === 'in_progress').length;
  const completedTasks = tasks.filter(t => t.status === 'completed');
  const completed = completedTasks.length;
  const overdue = tasks.filter(t => t.due_date && isPast(parseISO(t.due_date)) && t.status !== 'completed').length;
  const total = tasks.length;
  const completionPct = total > 0 ? Math.round((completed / total) * 100) : 0;

  const filtered = tasks
    .filter(t => {
      if (filter === 'today') return t.due_date && isToday(parseISO(t.due_date));
      if (filter === 'overdue') return t.due_date && isPast(parseISO(t.due_date)) && t.status !== 'completed';
      if (filter === 'in_progress') return t.status === 'in_progress';
      if (filter === 'pending') return t.status === 'pending';
      if (filter === 'completed') return t.status === 'completed';
      return true;
    })
    .filter(t => {
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (t.title?.toLowerCase().includes(q) || t.description?.toLowerCase().includes(q));
    });

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  return (
    <div className="daymark-light min-h-screen bg-[#f5f7fc] text-slate-900 font-sans relative overflow-x-hidden">
      {/* Subtle ambient light washes */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-0">
        <div className="animate-float absolute -top-32 -left-24 w-[480px] h-[480px] rounded-full bg-indigo-200/35 blur-[100px]" />
        <div className="animate-float-slow absolute -bottom-32 -right-24 w-[520px] h-[520px] rounded-full bg-teal-200/30 blur-[110px]" />
      </div>

      {/* Header */}
      <header className="sticky top-0 z-50 px-4 sm:px-6 py-3.5 flex items-center justify-between bg-white/88 border-b border-slate-200/80 backdrop-blur-xl shadow-sm">
        <div className="flex items-center gap-3">
          <div className="keep-white w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 flex items-center justify-center shadow-md shadow-indigo-200">
            <Layers size={16} />
          </div>
          <div>
            <p className="text-[15px] font-extrabold text-slate-900 tracking-tight leading-none">Daymark</p>
            <p className="text-[10px] text-indigo-600 uppercase tracking-widest font-bold mt-0.5">Team Workspace</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-xl">
            <span className="w-2 h-2 rounded-full bg-emerald-500 status-dot-working" />
            {format(new Date(), 'EEE, MMM d')}
          </span>
          <div className="text-right hidden sm:block">
            <p className="text-xs font-bold text-slate-900">{user?.name || 'Employee'}</p>
            <p className="text-[10px] text-slate-500 uppercase tracking-wider font-semibold">{user?.position || user?.department || 'Team member'}</p>
          </div>
          <div className="keep-white w-9 h-9 rounded-xl flex items-center justify-center text-xs font-bold shadow-sm" style={{ background: user?.avatar_color || 'linear-gradient(135deg, #6358eb, #4f46e5)' }}>
            {user?.name?.charAt(0).toUpperCase() || 'E'}
          </div>
          <button onClick={handleLogout} title="Sign out" className="w-9 h-9 rounded-xl bg-slate-50 border border-slate-200 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 flex items-center justify-center text-slate-500 transition-all">
            <LogOut size={15} />
          </button>
        </div>
      </header>

      <main className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6 page-enter">
        {liveNotification && (
          <div className="bg-indigo-50 border border-indigo-200 text-indigo-900 px-4 py-3 rounded-xl flex items-center justify-between text-sm shadow-sm animate-scale-in">
            <span className="flex items-center gap-2 font-semibold"><Bell size={15} className="text-indigo-600" /> {liveNotification}</span>
            <button onClick={() => setLiveNotification(null)} className="text-indigo-500 hover:text-indigo-800"><X size={15} /></button>
          </div>
        )}

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="eyebrow text-indigo-600">{format(new Date(), 'EEEE, MMMM d, yyyy')}</span>
            <h1 className="text-3xl font-extrabold text-slate-900 tracking-tight">
              {greeting}, <span className="gradient-text">{user?.name?.split(' ')[0] || 'Team'}</span>
            </h1>
            <p className="text-sm text-slate-500 mt-1">Track your shift, focus on active work, submit daily updates, and manage leave.</p>
          </div>

          <div className="inline-flex p-1 rounded-xl border border-slate-200 bg-slate-100/90 shadow-sm">
            {[
              ['tasks', 'My Tasks', ListTodo],
              ['standup', 'Daily Standup', Sparkles],
              ['leave', 'Time Off', CalendarDays],
            ].map(([key, label, Icon]) => (
              <button
                key={key}
                onClick={() => setTab(key)}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
                  tab === key ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon size={13} /> {label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <div className="lg:col-span-5 flex flex-col">
            <AttendanceWidget />
          </div>
          <div className="lg:col-span-7 flex flex-col">
            <ActiveFocusHub tasks={tasks} onUpdate={handleUpdate} completionPct={completionPct} total={total} completed={completed} />
          </div>
        </div>

        {tab === 'leave' && <LeaveRequestPanel />}
        {tab === 'standup' && <DailyStandupCard completedTodayCount={completedTasks.filter(t => t.completed_at && isToday(new Date(t.completed_at))).length} />}

        {tab === 'tasks' && (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5 stagger-children">
              {[
                { key: 'today', label: 'Due Today', value: today.length, tone: 'text-amber-600' },
                { key: 'in_progress', label: 'In Progress', value: inProg, tone: 'text-indigo-600' },
                { key: 'completed', label: 'Completed', value: completed, tone: 'text-emerald-600' },
                { key: 'overdue', label: 'Overdue', value: overdue, tone: 'text-rose-600' },
              ].map(s => (
                <button
                  key={s.key}
                  onClick={() => setFilter(s.key)}
                  className={`card card-interactive p-5 text-left ${filter === s.key ? 'border-indigo-400 ring-2 ring-indigo-100' : ''}`}
                >
                  <p className="text-[11px] uppercase tracking-wider text-slate-500 font-bold">{s.label}</p>
                  <p className={`text-3xl font-extrabold mt-1 ${s.tone}`}>{s.value}</p>
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3.5">
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                Assigned Tasks
                <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">{filtered.length}</span>
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <div className="attendance-search">
                  <Search size={13} />
                  <input value={searchQuery} onChange={e => setSearchQuery(e.target.value)} placeholder="Search tasks…" />
                </div>
                <div className="flex flex-wrap gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200">
                  {[['all', 'All'], ['today', 'Today'], ['in_progress', 'Working'], ['pending', 'Pending'], ['completed', 'Done'], ['overdue', 'Overdue']].map(([k, l]) => (
                    <button key={k} onClick={() => setFilter(k)} className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all ${filter === k ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}>
                      {l}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {loading ? (
              <div className="py-16 text-center text-slate-500 text-sm flex flex-col items-center gap-2">
                <Zap size={24} className="text-indigo-500 animate-pulse" />
                Loading assignments…
              </div>
            ) : (
              <div className="space-y-3 stagger-children">
                {filtered.map(t => <TaskCard key={t.id} task={t} onUpdate={handleUpdate} />)}
                {filtered.length === 0 && (
                  <div className="py-14 rounded-2xl border border-dashed border-slate-300 bg-white/80 text-center">
                    <p className="text-sm font-bold text-slate-700">No tasks in this view</p>
                    <p className="text-xs text-slate-500 mt-1">Switch filters or check back when new work is assigned.</p>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
