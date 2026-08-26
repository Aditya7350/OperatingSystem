// ============================================================
// LiveWarRoom.jsx — Real-time "who's doing what" dashboard
// Path: frontend/src/components/admin/LiveWarRoom.jsx
// ============================================================
import { useState, useEffect } from 'react';
import { api } from '../../lib/api';
import { useSocket } from '../../hooks/useSocket';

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

    // Live updates via socket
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

  const filtered = filter === 'all'
    ? assignments
    : assignments.filter((a) => a.status === filter);

  const stats = {
    total: assignments.length,
    pending: assignments.filter((a) => a.status === 'pending').length,
    in_progress: assignments.filter((a) => a.status === 'in_progress').length,
    review: assignments.filter((a) => a.status === 'needs_admin_review').length,
  };

  const priorityDot = (p) => ({
    urgent: 'bg-red-500 shadow-red-500/50',
    high:   'bg-orange-500 shadow-orange-500/50',
    normal: 'bg-blue-500 shadow-blue-500/50',
    low:    'bg-slate-500 shadow-slate-500/50',
  }[p] || 'bg-slate-500');

  const statusPill = (s) => ({
    pending:              { label: 'Pending', cls: 'bg-yellow-500/15 text-yellow-400 border-yellow-500/30' },
    in_progress:          { label: 'Working', cls: 'bg-blue-500/15 text-blue-400 border-blue-500/30' },
    needs_admin_review:   { label: 'Admin Review', cls: 'bg-purple-500/15 text-purple-400 border-purple-500/30' },
  }[s] || { label: s, cls: 'bg-slate-700 text-slate-300' });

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

  return (
    <div className="bg-slate-900 border border-slate-700 rounded-2xl p-6">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-lg font-semibold text-white flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            Live War Room
          </h2>
          <p className="text-xs text-slate-400">Real-time view of every agent-to-employee task</p>
        </div>
        <button
          onClick={loadData}
          className="text-xs text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 px-3 py-1.5 rounded-lg transition"
        >
          🔄 Refresh
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-4 gap-3 mb-5">
        <StatBox label="Active" value={stats.total} color="text-white" />
        <StatBox label="Pending" value={stats.pending} color="text-yellow-400" />
        <StatBox label="In Progress" value={stats.in_progress} color="text-blue-400" />
        <StatBox label="Review" value={stats.review} color="text-purple-400" />
      </div>

      {/* Filter tabs */}
      <div className="flex gap-2 mb-4 border-b border-slate-800 pb-3">
        {[
          { id: 'all', label: 'All' },
          { id: 'pending', label: 'Pending' },
          { id: 'in_progress', label: 'Working' },
          { id: 'needs_admin_review', label: 'Review' },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setFilter(tab.id)}
            className={`text-xs px-3 py-1.5 rounded-lg transition ${
              filter === tab.id
                ? 'bg-violet-600 text-white'
                : 'bg-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Assignment list */}
      {loading ? (
        <div className="text-center py-8 text-slate-500 text-sm">Loading...</div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-12 text-slate-500 text-sm">
          <div className="text-4xl mb-2">🌊</div>
          No active work. Give the CEO a goal above ↑
        </div>
      ) : (
        <div className="space-y-2 max-h-[600px] overflow-y-auto pr-2">
          {filtered.map((a) => {
            const status = statusPill(a.status);
            return (
              <div
                key={a.assignment_id}
                className="bg-slate-950/50 hover:bg-slate-950 border border-slate-800 hover:border-slate-700 rounded-xl p-4 transition"
              >
                <div className="flex items-start gap-3">
                  <div className={`w-2 h-2 rounded-full mt-2 shadow-lg ${priorityDot(a.priority)}`}></div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-3 mb-2">
                      <div className="text-sm font-medium text-white truncate">{a.title}</div>
                      <span className={`text-[10px] font-semibold px-2 py-0.5 rounded border whitespace-nowrap ${status.cls}`}>
                        {status.label}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 text-xs mb-1">
                      {a.agent_name && (
                        <>
                          <span
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded"
                            style={{ backgroundColor: `${a.agent_color}22`, color: a.agent_color }}
                          >
                            🤖 {a.agent_name}
                          </span>
                          <span className="text-slate-600">→</span>
                        </>
                      )}
                      <span
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded"
                        style={{ backgroundColor: `${a.employee_color}22`, color: a.employee_color }}
                      >
                        👤 {a.employee_name}
                      </span>
                      {a.employee_score && (
                        <span className="text-slate-500 text-[11px]">
                          · {Math.round(a.employee_score)}/100
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-3 text-[11px] text-slate-500">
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

function StatBox({ label, value, color }) {
  return (
    <div className="bg-slate-950/50 border border-slate-800 rounded-lg p-3 text-center">
      <div className={`text-2xl font-bold ${color}`}>{value}</div>
      <div className="text-[10px] uppercase tracking-wider text-slate-500 mt-1">{label}</div>
    </div>
  );
}