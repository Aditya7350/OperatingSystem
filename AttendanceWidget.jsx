import { useState, useEffect, useCallback } from 'react';
import { LogIn, LogOut, Clock, CheckCircle, Loader2, Play, Square, Timer } from 'lucide-react';
import { format, formatDistanceToNow } from 'date-fns';
import axios from 'axios';

function authHeaders() {
  return { Authorization: `Bearer ${localStorage.getItem('bos_token')}` };
}

function minsToDisplay(mins) {
  if (!mins) return '0m';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function LiveTimer({ startTime }) {
  const [elapsed, setElapsed] = useState('');
  useEffect(() => {
    function update() {
      const diff = Math.floor((Date.now() - new Date(startTime)) / 1000);
      const h = Math.floor(diff / 3600);
      const m = Math.floor((diff % 3600) / 60);
      const s = diff % 60;
      setElapsed(h > 0
        ? `${h}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`
        : `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`
      );
    }
    update();
    const t = setInterval(update, 1000);
    return () => clearInterval(t);
  }, [startTime]);
  return <span className="font-mono text-emerald-400">{elapsed}</span>;
}

export default function AttendanceWidget({ assignments = [] }) {
  const [data,        setData]        = useState(null);
  const [loading,     setLoading]     = useState(true);
  const [acting,      setActing]      = useState(false);
  const [message,     setMessage]     = useState('');
  const [note,        setNote]        = useState('');
  const [showNote,    setShowNote]    = useState(false);
  const [showSessions, setShowSessions] = useState(false);
  const [activeTimer, setActiveTimer] = useState(null);
  const [time,        setTime]        = useState(new Date());
  const [sessionType, setSessionType] = useState('work');

  // Live clock
  useEffect(() => {
    const t = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  const loadToday = useCallback(async () => {
    try {
      const [todayRes, timerRes] = await Promise.all([
        axios.get('/api/attendance/today', { headers: authHeaders() }),
        axios.get('/api/attendance/task/active', { headers: authHeaders() }),
      ]);
      setData(todayRes.data);
      setActiveTimer(timerRes.data.activeTimer || null);
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { loadToday(); }, [loadToday]);

  async function handleCheckIn() {
    setActing(true); setMessage('');
    try {
      const r = await axios.post('/api/attendance/checkin',
        { note, sessionType }, { headers: authHeaders() });
      setMessage(r.data.message);
      setNote(''); setShowNote(false);
      await loadToday();
    } catch (err) {
      setMessage(err.response?.data?.error || 'Check-in failed');
    } finally { setActing(false); }
  }

  async function handleCheckOut() {
    setActing(true); setMessage('');
    try {
      const r = await axios.post('/api/attendance/checkout',
        { note }, { headers: authHeaders() });
      setMessage(r.data.message);
      setNote(''); setShowNote(false);
      await loadToday();
    } catch (err) {
      setMessage(err.response?.data?.error || 'Check-out failed');
    } finally { setActing(false); }
  }

  async function startTaskTimer(assignment) {
    try {
      const r = await axios.post('/api/attendance/task/start',
        { assignmentId: assignment?.id, taskTitle: assignment?.title || 'Manual task' },
        { headers: authHeaders() });
      setActiveTimer(r.data.log);
      setMessage(r.data.message);
    } catch (err) { setMessage(err.response?.data?.error || 'Failed to start timer'); }
  }

  async function stopTaskTimer() {
    try {
      const r = await axios.post('/api/attendance/task/stop', { note }, { headers: authHeaders() });
      setActiveTimer(null);
      setMessage(r.data.message);
    } catch (err) { setMessage(err.response?.data?.error || 'Failed to stop timer'); }
  }

  if (loading) return (
    <div className="card p-4 flex justify-center">
      <Loader2 size={20} className="animate-spin text-gray-600" />
    </div>
  );

  const { daily, sessions = [], isCheckedIn } = data || {};

  const STATUS_CONFIG = {
    present:  { label: 'Present',  cls: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' },
    late:     { label: 'Late',     cls: 'bg-amber-500/10 text-amber-400 border-amber-500/20' },
    half_day: { label: 'Half Day', cls: 'bg-blue-500/10 text-blue-400 border-blue-500/20' },
    absent:   { label: 'Absent',   cls: 'bg-red-500/10 text-red-400 border-red-500/20' },
  };

  const currentSession = sessions.find(s => !s.check_out);

  return (
    <div className="space-y-3">
      {/* ── Attendance Card ── */}
      <div className="card p-4 space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-semibold text-white">Attendance</p>
            <p className="text-xs text-gray-500">{format(time, 'EEE, dd MMM yyyy')}</p>
          </div>
          <div className="text-right">
            <p className="text-lg font-mono font-bold text-white">{format(time, 'HH:mm:ss')}</p>
            {daily?.total_work_mins > 0 && (
              <p className="text-xs text-violet-400">
                {minsToDisplay(daily.total_work_mins)} worked
              </p>
            )}
          </div>
        </div>

        {/* Status row */}
        {daily?.status && (
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`badge border text-xs ${STATUS_CONFIG[daily.status]?.cls}`}>
              {STATUS_CONFIG[daily.status]?.label}
            </span>
            {daily.sessions_count > 0 && (
              <span className="text-xs text-gray-500">
                {daily.sessions_count} session{daily.sessions_count > 1 ? 's' : ''}
              </span>
            )}
            {isCheckedIn && currentSession && (
              <span className="text-xs text-emerald-400 flex items-center gap-1">
                <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full status-dot-working" />
                <LiveTimer startTime={currentSession.check_in} />
              </span>
            )}
          </div>
        )}

        {/* Today summary */}
        {daily && (
          <div className="grid grid-cols-3 gap-2">
            <div className="bg-gray-800 rounded-lg p-2 text-center">
              <p className="text-xs text-gray-500">First In</p>
              <p className="text-xs font-medium text-white mt-0.5">
                {daily.first_check_in ? format(new Date(daily.first_check_in), 'hh:mm a') : '—'}
              </p>
            </div>
            <div className="bg-gray-800 rounded-lg p-2 text-center">
              <p className="text-xs text-gray-500">Work Time</p>
              <p className="text-xs font-medium text-emerald-400 mt-0.5">
                {minsToDisplay(daily.total_work_mins)}
              </p>
            </div>
            <div className="bg-gray-800 rounded-lg p-2 text-center">
              <p className="text-xs text-gray-500">Last Out</p>
              <p className="text-xs font-medium text-white mt-0.5">
                {daily.last_check_out ? format(new Date(daily.last_check_out), 'hh:mm a') : '—'}
              </p>
            </div>
          </div>
        )}

        {/* Session type selector (only when checking in) */}
        {!isCheckedIn && (
          <div className="flex gap-2">
            {['work', 'break', 'emergency'].map(t => (
              <button key={t} onClick={() => setSessionType(t)}
                className={`flex-1 py-1.5 rounded-lg text-xs font-medium capitalize transition-colors ${
                  sessionType === t
                    ? t === 'work' ? 'bg-emerald-600 text-white'
                      : t === 'break' ? 'bg-blue-600 text-white'
                      : 'bg-amber-600 text-white'
                    : 'bg-gray-800 text-gray-400 hover:text-gray-200'
                }`}>
                {t === 'work' ? '💼 Work' : t === 'break' ? '☕ Break' : '🚨 Emergency'}
              </button>
            ))}
          </div>
        )}

        {/* Note */}
        {showNote && (
          <textarea value={note} onChange={e => setNote(e.target.value)}
            className="input w-full text-sm" rows={2}
            placeholder="Optional note..." />
        )}

        {/* Action button */}
        <div className="space-y-2">
          {!isCheckedIn ? (
            <button onClick={handleCheckIn} disabled={acting}
              className={`w-full flex items-center justify-center gap-2 py-3 rounded-lg font-semibold transition-all ${
                sessionType === 'work' ? 'bg-emerald-600 hover:bg-emerald-500' :
                sessionType === 'break' ? 'bg-blue-600 hover:bg-blue-500' :
                'bg-amber-600 hover:bg-amber-500'
              } text-white disabled:opacity-50`}>
              {acting ? <Loader2 size={18} className="animate-spin" /> : <LogIn size={18} />}
              {acting ? 'Checking in...' :
                sessionType === 'work' ? '✅ Check In' :
                sessionType === 'break' ? '☕ Start Break' : '🚨 Emergency Check-in'}
            </button>
          ) : (
            <button onClick={handleCheckOut} disabled={acting}
              className="w-full btn-danger flex items-center justify-center gap-2 py-3 font-semibold">
              {acting ? <Loader2 size={18} className="animate-spin" /> : <LogOut size={18} />}
              {acting ? 'Checking out...' : '🚪 Check Out'}
            </button>
          )}
          <button onClick={() => setShowNote(s => !s)}
            className="w-full text-xs text-gray-600 hover:text-gray-400 transition-colors">
            {showNote ? 'Hide note' : '+ Add note'}
          </button>
        </div>

        {/* Sessions history toggle */}
        {sessions.length > 0 && (
          <button onClick={() => setShowSessions(s => !s)}
            className="w-full text-xs text-gray-500 hover:text-gray-300 transition-colors flex items-center justify-center gap-1">
            <Clock size={12} />
            {showSessions ? 'Hide' : 'Show'} today's sessions ({sessions.length})
          </button>
        )}

        {/* Sessions list */}
        {showSessions && (
          <div className="space-y-2 border-t border-gray-800 pt-3">
            {sessions.map((s, i) => (
              <div key={s.id} className="flex items-center gap-2 text-xs">
                <span className={`w-2 h-2 rounded-full flex-shrink-0 ${
                  s.session_type === 'work' ? 'bg-emerald-400' :
                  s.session_type === 'break' ? 'bg-blue-400' : 'bg-amber-400'
                }`} />
                <span className="text-gray-400 capitalize">{s.session_type}</span>
                <span className="text-gray-300">{format(new Date(s.check_in), 'hh:mm a')}</span>
                <span className="text-gray-600">→</span>
                <span className="text-gray-300">
                  {s.check_out ? format(new Date(s.check_out), 'hh:mm a') : <span className="text-emerald-400">Active</span>}
                </span>
                {s.duration_mins && (
                  <span className="ml-auto text-violet-400">{minsToDisplay(s.duration_mins)}</span>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Message */}
        {message && (
          <p className={`text-xs text-center ${message.toLowerCase().includes('fail') || message.toLowerCase().includes('already') || message.toLowerCase().includes('not') ? 'text-red-400' : 'text-emerald-400'}`}>
            {message}
          </p>
        )}
      </div>

      {/* ── Task Timer Card ── */}
      <div className="card p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Timer size={16} className="text-violet-400" />
          <p className="text-sm font-semibold text-white">Task Timer</p>
          {activeTimer && (
            <span className="ml-auto text-xs text-emerald-400 flex items-center gap-1">
              <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full status-dot-working" />
              <LiveTimer startTime={activeTimer.started_at} />
            </span>
          )}
        </div>

        {activeTimer ? (
          <div className="space-y-2">
            <div className="bg-gray-800 rounded-lg px-3 py-2">
              <p className="text-xs text-gray-500">Working on:</p>
              <p className="text-sm text-white font-medium">{activeTimer.task_title}</p>
            </div>
            <button onClick={stopTaskTimer}
              className="w-full btn-danger flex items-center justify-center gap-2 text-sm py-2">
              <Square size={14} /> Stop Timer
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            <p className="text-xs text-gray-500">Start a timer for the task you're working on:</p>
            {assignments.filter(a => a.status !== 'completed').slice(0, 4).map(a => (
              <button key={a.id} onClick={() => startTaskTimer(a)}
                className="w-full flex items-center gap-2 px-3 py-2 bg-gray-800 hover:bg-gray-700 rounded-lg text-sm text-left transition-colors">
                <Play size={12} className="text-emerald-400 flex-shrink-0" />
                <span className="text-gray-300 truncate">{a.title}</span>
              </button>
            ))}
            {assignments.filter(a => a.status !== 'completed').length === 0 && (
              <p className="text-xs text-gray-600 text-center py-2">No active tasks</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
