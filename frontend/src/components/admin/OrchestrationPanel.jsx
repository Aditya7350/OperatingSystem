// ============================================================
// OrchestrationPanel.jsx — The "Give CEO a Goal" hero component
// ============================================================
import { useState } from 'react';
import { api } from '../../lib/api';
import { Sparkles, Zap, Users, Check, X, Loader2 } from 'lucide-react';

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

  const priorityConfig = (p) => ({
    urgent: 'bg-red-500/10 text-red-400 border-red-500/25',
    high:   'bg-orange-500/10 text-orange-400 border-orange-500/25',
    normal: 'bg-blue-500/10 text-blue-400 border-blue-500/25',
    low:    'bg-gray-500/10 text-gray-400 border-gray-500/25',
  }[p] || 'bg-blue-500/10 text-blue-400 border-blue-500/25');

  return (
    <div className="glass-card-violet p-6 mb-2 animate-fade-in-up">

      {/* Header */}
      <div className="flex items-center gap-3.5 mb-5">
        <div className="keep-white w-11 h-11 rounded-2xl flex items-center justify-center text-xl flex-shrink-0 bg-gradient-to-br from-indigo-600 to-violet-600 shadow-lg shadow-indigo-200">
          👑
        </div>
        <div>
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            CEO Orchestration
            <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full uppercase tracking-wider text-indigo-700 bg-indigo-100 border border-indigo-200">
              AI-Powered
            </span>
          </h2>
          <p className="text-xs text-slate-500">Give Aria a business goal — she’ll delegate to the team</p>
        </div>
      </div>

      {/* ── GOAL INPUT ── */}
      {!session && !result && (
        <div className="animate-fade-in">
          <div className="flex flex-col sm:flex-row gap-2.5 mb-4">
            <div className="flex-1 relative">
              <Sparkles size={14} className={`absolute left-3.5 top-1/2 -translate-y-1/2 ${loading ? 'text-indigo-600 animate-pulse' : 'text-slate-400'}`} />
              <input
                type="text"
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleOrchestrate()}
                placeholder="e.g. Launch a new product feature by Q3..."
                className="input w-full pl-10 py-3"
                disabled={loading}
              />
            </div>
            <button
              onClick={handleOrchestrate}
              disabled={loading || !goal.trim()}
              className="btn-primary px-6 py-3 rounded-xl font-bold flex items-center justify-center gap-2">
              {loading ? (
                <><Loader2 size={14} className="animate-spin" /> Planning...</>
              ) : (
                <><Zap size={14} /> Orchestrate</>
              )}
            </button>
          </div>

          {/* Example chips */}
          <div className="flex flex-wrap gap-2">
            {examples.map((ex, i) => (
              <button
                key={i}
                onClick={() => setGoal(ex)}
                className="text-xs font-medium text-slate-600 hover:text-indigo-700 bg-white hover:bg-indigo-50 border border-slate-200 hover:border-indigo-300 rounded-full px-3.5 py-1.5 transition-all duration-200 shadow-sm hover:-translate-y-0.5">
                {ex}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ── CEO'S PLAN ── */}
      {session && (
        <div className="space-y-4 animate-fade-in">
          <div className="rounded-xl p-4 bg-white border border-indigo-200/80 shadow-sm">
            <div className="text-[10px] uppercase tracking-widest text-indigo-600 mb-1 font-bold">CEO’s Strategic Plan</div>
            <div className="text-sm text-slate-700 mb-1">Goal: <span className="text-slate-900 font-bold">{session.goal}</span></div>
            {session.plan?.summary && (
              <div className="text-sm text-slate-500 mt-2 leading-relaxed">{session.plan.summary}</div>
            )}
          </div>

          <div className="text-[10px] uppercase tracking-widest text-slate-500 font-bold flex items-center gap-2">
            <div className="w-4 h-px bg-slate-200" />
            {session.tasks.length} Tasks Awaiting Approval
            <div className="flex-1 h-px bg-slate-200" />
          </div>

          <div className="space-y-2 max-h-80 overflow-y-auto pr-1 stagger-children">
            {session.tasks.map((task, i) => (
              <div key={task.id}
                className="rounded-xl p-3.5 transition-all duration-200 animate-fade-in-up bg-white border border-slate-200 hover:border-indigo-300 shadow-sm">
                <div className="flex items-start gap-3">
                  <div className="text-xs text-gray-600 mt-0.5 font-mono flex-shrink-0">#{i + 1}</div>
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded border uppercase tracking-wider ${priorityConfig(task.priority)}`}>
                        {task.priority}
                      </span>
                      <span className="text-sm font-medium text-white">{task.title}</span>
                    </div>
                    {task.description && (
                      <div className="text-xs text-gray-500 line-clamp-2">{task.description}</div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="flex gap-2 pt-1">
            <button
              onClick={handleApproveAll}
              disabled={assigning}
              className="flex-1 text-white py-3 rounded-xl font-semibold transition-all duration-200 flex items-center justify-center gap-2 btn-glow"
              style={{
                background: assigning ? '#374151' : 'linear-gradient(135deg, #059669, #047857)',
                boxShadow: assigning ? 'none' : '0 4px 15px rgba(16,185,129,0.3)',
              }}>
              {assigning ? (
                <><Loader2 size={14} className="animate-spin" /> Assigning to team...</>
              ) : (
                <><Check size={14} /> Approve & Auto-Assign All ({session.tasks.length})</>
              )}
            </button>
            <button
              onClick={() => setSession(null)}
              disabled={assigning}
              className="px-5 py-3 rounded-xl font-semibold transition-all duration-200 text-slate-600 hover:text-slate-900 bg-white border border-slate-200 hover:bg-slate-50">
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* ── RESULT ── */}
      {result && (
        <div className="space-y-4 animate-fade-in">
          <div className="rounded-xl p-4 flex items-start gap-3"
            style={{ background: 'rgba(5,150,105,0.08)', border: '1px solid rgba(16,185,129,0.2)' }}>
            <div className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0"
              style={{ background: 'rgba(16,185,129,0.15)' }}>
              <Check size={16} className="text-emerald-400" />
            </div>
            <div>
              <div className="text-sm font-semibold text-white">{result.message}</div>
              <div className="text-xs text-gray-500 mt-0.5">
                <span className="text-emerald-400">{result.assigned_count} tasks assigned</span> · {result.unassigned_count} skipped
              </div>
            </div>
          </div>

          <div className="space-y-2 max-h-80 overflow-y-auto pr-1 stagger-children">
            {result.assigned.map((a, i) => (
              <div key={a.assignment_id}
                className="rounded-xl p-3.5 animate-fade-in-up bg-white border border-slate-200 hover:border-indigo-300 shadow-sm">
                <div className="flex items-center justify-between mb-2">
                  <div className="text-sm font-medium text-white">{a.task_title}</div>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${priorityConfig(a.priority)}`}>
                    {a.priority?.toUpperCase()}
                  </span>
                </div>
                <div className="flex items-center gap-3 text-xs text-gray-500">
                  <span>🤖 {a.agent_name}</span>
                  <span className="text-gray-700">→</span>
                  <span className="text-white">👤 {a.employee_name}</span>
                  <span className="ml-auto text-emerald-400 font-semibold">Match: {a.match_score}</span>
                </div>
                <div className="text-xs text-gray-600 mt-1">Due: {a.due_date}</div>
              </div>
            ))}
          </div>

          <button
            onClick={() => { setResult(null); setGoal(''); }}
            className="w-full py-3 rounded-xl text-white font-semibold transition-all duration-200 btn-glow"
            style={{ background: 'linear-gradient(135deg, #7C3AED, #6D28D9)', boxShadow: '0 4px 15px rgba(124,58,237,0.3)' }}>
            Give Another Goal
          </button>
        </div>
      )}

      {error && (
        <div className="mt-3 rounded-xl p-3 text-sm text-red-400 animate-fade-in"
          style={{ background: 'rgba(220,38,38,0.08)', border: '1px solid rgba(220,38,38,0.2)' }}>
          {error}
        </div>
      )}
    </div>
  );
}