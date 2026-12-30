// ============================================================
// LiveWarRoom.jsx — Real-time "who's doing what" dashboard
// ============================================================
import { useState, useEffect } from 'react';
import { api } from '../../lib/api';
import { useSocket } from '../../hooks/useSocket';
import { RefreshCw, Zap } from 'lucide-react';

export default function LiveWarRoom() {
  const [assignments, setAssignments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');
  const socket = useSocket();

  const loadData = async () => {
    try {
      const { data } = await api.get('/api/orchestration/live');
      setAssignments(data);
    } catch (err) {
      console.error('Failed to load war room data', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    if (socket) {
      socket.on('orchestration:assigned', loadData);
      socket.on('assignment:reviewed', loadData);
      socket.on('assignment:new', loadData);
      return () => {
        socket.off('orchestration:assigned');
        socket.off('assignment:reviewed');
        socket.off('assignment:new');
      };
    }
  }, [socket]);

  const filtered = filter === 'all' ? assignments : assignments.filter((a) => a.status === filter);

  const stats = {
    total:       assignments.length,
    pending:     assignments.filter((a) => a.status === 'pending').length,
    in_progress: assignments.filter((a) => a.status === 'in_progress').length,
    review:      assignments.filter((a) => a.status === 'needs_admin_review').length,
  };

  const priorityBar = (p) => ({
    urgent: { color: '#EF4444', glow: 'rgba(239,68,68,0.6)' },
    high:   { color: '#F97316', glow: 'rgba(249,115,22,0.6)' },
    normal: { color: '#3B82F6', glow: 'rgba(59,130,246,0.6)' },
    low:    { color: '#6B7280', glow: 'rgba(107,114,128,0.4)' },
  }[p] || { color: '#6B7280', glow: 'rgba(107,114,128,0.4)' });

  const statusPill = (s) => ({
    pending:            { label: 'Pending',      cls: 'bg-yellow-500/10 text-yellow-400 border-yellow-500/25' },
    in_progress:        { label: 'Working',      cls: 'bg-blue-500/10 text-blue-400 border-blue-500/25' },
    needs_admin_review: { label: 'Admin Review', cls: 'bg-purple-500/10 text-purple-400 border-purple-500/25' },
  }[s] || { label: s, cls: 'bg-gray-700/50 text-gray-400 border-gray-600/30' });

  const timeAgo = (dateStr) => {
    if (!dateStr) return '';
    const diff = Date.now() - new Date(dateStr).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return 'just now';
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    return `${Math.floor(hrs / 24)}d ago`;
  };

  const TABS = [
    { id: 'all',                label: 'All',     count: stats.total       },
    { id: 'pending',            label: 'Pending', count: stats.pending     },
    { id: 'in_progress',        label: 'Working', count: stats.in_progress },
    { id: 'needs_admin_review', label: 'Review',  count: stats.review      },
  ];

  return (
    <div className="card p-6 animate-fade-in-up">
      {/* Header */}
      <div className="flex items-center justify-between mb-5">
        <div>
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <span className="live-badge">
              <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
              LIVE
            </span>
            War Room
          </h2>
          <p className="text-xs text-slate-500 mt-1">Real-time view of every agent-to-employee task</p>
        </div>
        <button onClick={loadData} className="button button-small">
          <RefreshCw size={12} />
          Refresh
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
        {[
          { label: 'Active',   value: stats.total,       color: '#4F46E5', bg: 'bg-indigo-50/70 border-indigo-100' },
          { label: 'Pending',  value: stats.pending,     color: '#B45309', bg: 'bg-amber-50/70 border-amber-100'   },
          { label: 'Working',  value: stats.in_progress, color: '#0369A1', bg: 'bg-sky-50/70 border-sky-100'       },
          { label: 'Review',   value: stats.review,      color: '#7E22CE', bg: 'bg-purple-50/70 border-purple-100' },
        ].map(s => (
          <div key={s.label} className={`rounded-xl p-3.5 text-center border transition-all hover:-translate-y-0.5 ${s.bg}`}>
            <div className="text-2xl font-extrabold" style={{ color: s.color }}>{s.value}</div>
            <div className="text-[10px] uppercase tracking-widest text-slate-500 mt-1 font-bold">{s.label}</div>
          </div>
        ))}
      </div>

      {/* Filter tabs */}
      <div className="flex flex-wrap gap-1.5 mb-4 pb-4 border-b border-slate-100">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setFilter(tab.id)}
            className={`text-xs px-3.5 py-1.5 rounded-lg font-semibold transition-all duration-200 flex items-center gap-1.5 ${
              filter === tab.id ? 'button-primary' : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
            }`}>
            {tab.label}
            <span className="opacity-70 text-[10px]">{tab.count}</span>
          </button>
        ))}
      </div>

      {/* Assignment list */}
      {loading ? (
        <div className="text-center py-8">
          <Zap size={20} className="text-indigo-500 animate-pulse mx-auto mb-2" />
          <p className="text-slate-500 text-sm">Loading live data...</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-12 bg-slate-50/70 rounded-2xl border border-dashed border-slate-200">
          <div className="text-3xl mb-2">✨</div>
          <p className="text-slate-600 text-sm font-medium">No active work. Give the CEO a goal above.</p>
        </div>
      ) : (
        <div className="space-y-2.5 max-h-[500px] overflow-y-auto pr-1 stagger-children">
          {filtered.map((a) => {
            const status = statusPill(a.status);
            const pbar = priorityBar(a.priority);
            return (
              <div
                key={a.assignment_id}
                className="rounded-xl p-4 transition-all duration-200 bg-slate-50/70 hover:bg-white border border-slate-200/80 hover:border-indigo-200 hover:shadow-sm animate-fade-in-up relative overflow-hidden">
                <div className="absolute left-0 top-0 bottom-0 w-1" style={{ background: pbar.color }} />

                <div className="flex items-start gap-3 pl-1">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-3 mb-2">
                      <div className="text-sm font-bold text-slate-900 truncate">{a.title}</div>
                      <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border whitespace-nowrap flex-shrink-0 ${status.cls}`}>
                        {status.label}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 text-xs mb-1.5">
                      {a.agent_name && (
                        <>
                          <span
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium"
                            style={{ backgroundColor: `${a.agent_color}18`, color: a.agent_color, border: `1px solid ${a.agent_color}30` }}>
                            🤖 {a.agent_name}
                          </span>
                          <span className="text-gray-700">→</span>
                        </>
                      )}
                      <span
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium"
                        style={{ backgroundColor: `${a.employee_color}18`, color: a.employee_color, border: `1px solid ${a.employee_color}30` }}>
                        👤 {a.employee_name}
                      </span>
                      {a.employee_score && (
                        <span className="text-gray-600 text-[11px]">
                          · {Math.round(a.employee_score)}/100
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-3 text-[11px] text-gray-600">
                      <span>Due {a.due_date}</span>
                      <span>·</span>
                      <span>Started {timeAgo(a.created_at)}</span>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}