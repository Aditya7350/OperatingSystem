// ============================================================
// OrchestrationPanel.jsx — The "Give CEO a Goal" hero component
// Path: frontend/src/components/admin/OrchestrationPanel.jsx
// ============================================================
import { useState } from 'react';
import { api } from '../../lib/api';

export default function OrchestrationPanel() {
  const [goal, setGoal] = useState('');
  const [loading, setLoading] = useState(false);
  const [session, setSession] = useState(null);
  const [assigning, setAssigning] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const examples = [
    "Launch a new product feature by end of month",
    "Grow Instagram followers to 50K in 60 days",
    "Recruit 2 senior developers within 30 days",
    "Prepare investor pitch deck for Friday",
    "Set up automated invoicing workflow this week",
  ];

  const handleOrchestrate = async () => {
    if (!goal.trim()) return;
    setLoading(true);
    setError('');
    setResult(null);
    try {
      const { data } = await api.post('/api/orchestration/start', { goal });
      setSession(data);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to orchestrate goal');
    } finally {
      setLoading(false);
    }
  };

  const handleApproveAll = async () => {
    if (!session) return;
    setAssigning(true);
    setError('');
    try {
      const { data } = await api.post(`/api/orchestration/approve-all/${session.session_id}`);
      setResult(data);
      setSession(null);
      setGoal('');
    } catch (err) {
      setError(err.response?.data?.detail || 'Auto-assign failed');
    } finally {
      setAssigning(false);
    }
  };

  const priorityColor = (p) => ({
    urgent: 'bg-red-500/15 text-red-400 border-red-500/30',
    high:   'bg-orange-500/15 text-orange-400 border-orange-500/30',
    normal: 'bg-blue-500/15 text-blue-400 border-blue-500/30',
    low:    'bg-gray-500/15 text-gray-400 border-gray-500/30',
  }[p] || 'bg-blue-500/15 text-blue-400 border-blue-500/30');

  return (
    <div className="bg-gradient-to-br from-violet-950/30 via-slate-900 to-slate-900 border border-violet-500/20 rounded-2xl p-6 mb-6">
      <div className="flex items-center gap-3 mb-4">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center text-lg">
          👑
        </div>
        <div>
          <h2 className="text-lg font-semibold text-white">CEO Orchestration</h2>
          <p className="text-xs text-slate-400">Give Aria a business goal — she'll delegate to the team</p>
        </div>
      </div>

      {/* ── GOAL INPUT ── */}
      {!session && !result && (
        <>
          <div className="flex gap-2 mb-3">
            <input
              type="text"
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleOrchestrate()}
              placeholder="e.g. Launch a new product feature by Q3..."
              className="flex-1 bg-slate-950/50 border border-slate-700 rounded-lg px-4 py-3 text-white placeholder:text-slate-500 focus:outline-none focus:border-violet-500 transition"
              disabled={loading}
            />
            <button
              onClick={handleOrchestrate}
              disabled={loading || !goal.trim()}
              className="bg-violet-600 hover:bg-violet-700 disabled:bg-slate-700 disabled:cursor-not-allowed text-white px-6 py-3 rounded-lg font-medium transition flex items-center gap-2"
            >
              {loading ? (
                <>
                  <span className="animate-spin">⚙️</span> Planning...
                </>
              ) : (
                <>⚡ Orchestrate</>
              )}
            </button>
          </div>

          {/* Example chips */}
          <div className="flex flex-wrap gap-2">
            {examples.map((ex, i) => (
              <button
                key={i}
                onClick={() => setGoal(ex)}
                className="text-xs text-slate-400 hover:text-white bg-slate-800/50 hover:bg-slate-800 border border-slate-700 rounded-full px-3 py-1 transition"
              >
                {ex}
              </button>
            ))}
          </div>
        </>
      )}

      {/* ── CEO'S PLAN (before approval) ── */}
      {session && (
        <div className="space-y-4">
          <div className="bg-slate-950/50 rounded-lg p-4 border border-slate-700">
            <div className="text-xs uppercase tracking-wider text-violet-400 mb-1">CEO's Plan</div>
            <div className="text-sm text-slate-300 mb-1">Goal: <span className="text-white">{session.goal}</span></div>
            {session.plan?.summary && (
              <div className="text-sm text-slate-400 mt-2">{session.plan.summary}</div>
            )}
          </div>

          <div className="text-xs uppercase tracking-wider text-slate-400 mb-2">
            {session.tasks.length} Tasks Awaiting Approval
          </div>

          <div className="space-y-2 max-h-96 overflow-y-auto pr-2">
            {session.tasks.map((task, i) => (
              <div key={task.id} className="bg-slate-950/50 rounded-lg p-3 border border-slate-700 hover:border-slate-600 transition">
                <div className="flex items-start gap-3">
                  <div className="text-xs text-slate-500 mt-1 font-mono">#{i + 1}</div>
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <span className={`text-xs font-semibold px-2 py-0.5 rounded border ${priorityColor(task.priority)}`}>
                        {task.priority?.toUpperCase()}
                      </span>
                      <span className="text-sm font-medium text-white">{task.title}</span>
                    </div>
                    {task.description && (
                      <div className="text-xs text-slate-400 line-clamp-2">{task.description}</div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="flex gap-2">
            <button
              onClick={handleApproveAll}
              disabled={assigning}
              className="flex-1 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-700 text-white py-3 rounded-lg font-semibold transition flex items-center justify-center gap-2"
            >
              {assigning ? (
                <><span className="animate-spin">⚙️</span> Assigning to team...</>
              ) : (
                <>✓ Approve & Auto-Assign All ({session.tasks.length})</>
              )}
            </button>
            <button
              onClick={() => setSession(null)}
              disabled={assigning}
              className="px-4 py-3 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg transition"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* ── RESULT (after auto-assign) ── */}
      {result && (
        <div className="space-y-4">
          <div className="bg-emerald-950/30 border border-emerald-500/30 rounded-lg p-4">
            <div className="flex items-center gap-2 mb-1">
              <span className="text-emerald-400">✓</span>
              <span className="text-sm font-semibold text-white">{result.message}</span>
            </div>
            <div className="text-xs text-slate-400">
              {result.assigned_count} tasks assigned · {result.unassigned_count} skipped
            </div>
          </div>

          <div className="space-y-2 max-h-96 overflow-y-auto pr-2">
            {result.assigned.map((a) => (
              <div key={a.assignment_id} className="bg-slate-950/50 rounded-lg p-3 border border-slate-700">
                <div className="flex items-center justify-between mb-2">
                  <div className="text-sm font-medium text-white">{a.task_title}</div>
                  <span className={`text-xs font-semibold px-2 py-0.5 rounded border ${priorityColor(a.priority)}`}>
                    {a.priority?.toUpperCase()}
                  </span>
                </div>
                <div className="flex items-center gap-3 text-xs text-slate-400">
                  <span>🤖 {a.agent_name}</span>
                  <span>→</span>
                  <span className="text-white">👤 {a.employee_name}</span>
                  <span className="ml-auto text-emerald-400">Match: {a.match_score}</span>
                </div>
                <div className="text-xs text-slate-500 mt-1">Due: {a.due_date}</div>
              </div>
            ))}
          </div>

          <button
            onClick={() => { setResult(null); setGoal(''); }}
            className="w-full bg-violet-600 hover:bg-violet-700 text-white py-2 rounded-lg font-medium transition"
          >
            Give Another Goal
          </button>
        </div>
      )}

      {error && (
        <div className="mt-3 bg-red-950/30 border border-red-500/30 rounded-lg p-3 text-sm text-red-400">
          {error}
        </div>
      )}
    </div>
  );
}