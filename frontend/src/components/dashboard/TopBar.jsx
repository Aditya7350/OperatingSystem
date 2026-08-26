import { useState, useEffect } from 'react';
import { Menu, Sparkles, Loader2, Clock, X, Check, Users, ArrowRight } from 'lucide-react';
import { orchestrateGoal, approveAndAssign, getTasks } from '../../lib/api';

export default function TopBar({ onMenuClick }) {
  const [goal,       setGoal]       = useState('');
  const [busy,       setBusy]       = useState(false);
  const [assigning,  setAssigning]  = useState(false);
  const [pending,    setPending]    = useState(0);
  const [showQueue,  setShowQueue]  = useState(false);
  const [queue,      setQueue]      = useState([]);
  const [session,    setSession]    = useState(null);   // active orchestration session
  const [result,     setResult]     = useState(null);   // auto-assignment result

  useEffect(() => { loadPending(); }, []);

  async function loadPending() {
    try {
      const tasks = await getTasks({ status: 'pending_approval', limit: 50 });
      setPending(tasks.length);
      setQueue(tasks);
    } catch (err) { console.error(err); }
  }

  // ── NEW FLOW: Give CEO a goal → get orchestration session ──
  async function submitGoal(e) {
    e?.preventDefault();
    if (!goal.trim() || busy) return;
    setBusy(true);
    setResult(null);
    try {
      const data = await orchestrateGoal(goal);        // ← calls /api/orchestration/start
      setSession(data);                                 // { session_id, plan, tasks }
      setGoal('');
      await loadPending();
    } catch (err) {
      console.error(err);
      alert('Failed to orchestrate — check your API key and backend.');
    } finally { setBusy(false); }
  }

  // ── NEW: One-click auto-assign all tasks to best employees ──
  async function autoAssignAll() {
    if (!session || assigning) return;
    setAssigning(true);
    try {
      const data = await approveAndAssign(session.session_id);   // ← calls /api/orchestration/approve-all/{id}
      setResult(data);
      setSession(null);
      await loadPending();
    } catch (err) {
      console.error(err);
      alert('Auto-assign failed — ' + (err.response?.data?.detail || err.message));
    } finally { setAssigning(false); }
  }

  const priorityDot = (p) => ({
    urgent: 'bg-red-500',
    high:   'bg-orange-500',
    normal: 'bg-blue-500',
    low:    'bg-gray-500',
  }[p] || 'bg-blue-500');

  return (
    <>
      <header className="bg-gray-900 border-b border-gray-800 px-4 py-3">
        <div className="flex items-center gap-3">
          <button onClick={onMenuClick} className="lg:hidden p-2 hover:bg-gray-800 rounded-lg text-gray-400">
            <Menu size={20} />
          </button>

          <form onSubmit={submitGoal} className="flex-1 flex gap-2">
            <input
              value={goal}
              onChange={e => setGoal(e.target.value)}
              placeholder="Give the CEO a goal… e.g. 'Launch a new product feature by Q3'"
              className="input flex-1 text-sm"
              disabled={busy}
            />
            <button type="submit" disabled={busy || !goal.trim()} className="btn-primary text-sm flex items-center gap-2 whitespace-nowrap">
              {busy ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
              {busy ? 'Planning…' : 'Send'}
            </button>
          </form>

          {pending > 0 && (
            <button
              onClick={() => setShowQueue(true)}
              className="hidden sm:flex items-center gap-2 px-3 py-2 bg-amber-500/10 border border-amber-500/20 rounded-lg text-amber-400 text-sm hover:bg-amber-500/20 transition-colors"
            >
              <Clock size={14} />
              <span>{pending} awaiting approval</span>
            </button>
          )}
        </div>
      </header>

      {/* ─────────── ORCHESTRATION SESSION MODAL ─────────── */}
      {session && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => setSession(null)}>
          <div className="bg-gray-900 border border-violet-500/30 rounded-2xl w-full max-w-3xl max-h-[85vh] overflow-hidden flex flex-col shadow-2xl" onClick={e => e.stopPropagation()}>
            <div className="p-5 border-b border-gray-800 bg-gradient-to-br from-violet-950/40 to-transparent">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center text-lg">👑</div>
                  <div>
                    <h3 className="text-lg font-bold text-white">Aria's Plan</h3>
                    <p className="text-xs text-gray-400 mt-0.5">Goal: <span className="text-violet-300">{session.goal}</span></p>
                  </div>
                </div>
                <button onClick={() => setSession(null)} className="p-2 hover:bg-gray-800 rounded-lg text-gray-400">
                  <X size={18} />
                </button>
              </div>
              {session.plan?.summary && (
                <p className="text-sm text-gray-300 mt-3 leading-relaxed">{session.plan.summary}</p>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              <div className="text-xs uppercase tracking-wider text-gray-500 mb-3">
                {session.tasks.length} tasks ready to assign
              </div>
              <div className="space-y-2">
                {session.tasks.map((t, i) => (
                  <div key={t.id} className="bg-gray-950/50 border border-gray-800 rounded-xl p-3 flex items-start gap-3">
                    <div className={`w-2 h-2 rounded-full mt-2 ${priorityDot(t.priority)}`} />
                    <div className="text-xs text-gray-500 mt-0.5 font-mono">#{i + 1}</div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium text-white mb-1">{t.title}</div>
                      {t.description && (
                        <div className="text-xs text-gray-400 line-clamp-2">{t.description}</div>
                      )}
                      <div className="mt-1.5 text-xs text-gray-500 uppercase tracking-wider">
                        {t.priority} · {t.agent_role || 'auto-routed'}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-5 border-t border-gray-800 flex gap-2 bg-gray-950/30">
              <button
                onClick={autoAssignAll}
                disabled={assigning}
                className="flex-1 bg-emerald-600 hover:bg-emerald-700 disabled:bg-gray-700 disabled:cursor-not-allowed text-white py-3 rounded-lg font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                {assigning ? (
                  <><Loader2 size={16} className="animate-spin" /> Auto-assigning to team...</>
                ) : (
                  <><Users size={16} /> Approve & Auto-Assign All ({session.tasks.length})</>
                )}
              </button>
              <button
                onClick={() => setSession(null)}
                disabled={assigning}
                className="px-4 py-3 bg-gray-800 hover:bg-gray-700 text-gray-300 rounded-lg transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─────────── ASSIGNMENT RESULT MODAL ─────────── */}
      {result && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => setResult(null)}>
          <div className="bg-gray-900 border border-emerald-500/30 rounded-2xl w-full max-w-3xl max-h-[85vh] overflow-hidden flex flex-col shadow-2xl" onClick={e => e.stopPropagation()}>
            <div className="p-5 border-b border-gray-800 bg-gradient-to-br from-emerald-950/40 to-transparent">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-500 flex items-center justify-center">
                    <Check size={22} className="text-white" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-white">{result.message}</h3>
                    <p className="text-xs text-gray-400 mt-0.5">
                      {result.assigned_count} assigned · {result.unassigned_count} skipped
                    </p>
                  </div>
                </div>
                <button onClick={() => setResult(null)} className="p-2 hover:bg-gray-800 rounded-lg text-gray-400">
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-2">
              {result.assigned.map(a => (
                <div key={a.assignment_id} className="bg-gray-950/50 border border-gray-800 rounded-xl p-4">
                  <div className="flex items-start justify-between mb-2">
                    <div className="text-sm font-medium text-white flex-1">{a.task_title}</div>
                    <div className="text-xs text-emerald-400 font-semibold whitespace-nowrap ml-3">
                      Match: {a.match_score}%
                    </div>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-gray-400 flex-wrap">
                    <span className="inline-flex items-center gap-1">🤖 {a.agent_name}</span>
                    <ArrowRight size={12} className="text-gray-600" />
                    <span className="inline-flex items-center gap-1 text-white font-medium">👤 {a.employee_name}</span>
                    <span className="text-gray-600">·</span>
                    <span>Due {a.due_date}</span>
                    <span className="uppercase tracking-wider text-gray-500 ml-auto">{a.priority}</span>
                  </div>
                  {a.briefing_preview && (
                    <div className="mt-2 text-xs text-gray-500 italic line-clamp-2">"{a.briefing_preview}"</div>
                  )}
                </div>
              ))}
            </div>

            <div className="p-5 border-t border-gray-800">
              <button
                onClick={() => setResult(null)}
                className="w-full bg-violet-600 hover:bg-violet-700 text-white py-2.5 rounded-lg font-medium transition-colors"
              >
                Done — Give Another Goal
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─────────── EXISTING PENDING QUEUE MODAL ─────────── */}
      {showQueue && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={() => setShowQueue(false)}>
          <div className="bg-gray-900 border border-gray-800 rounded-lg w-full max-w-2xl max-h-[80vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="p-4 border-b border-gray-800 flex items-center justify-between">
              <h3 className="text-lg font-semibold text-white">Pending Tasks ({pending})</h3>
              <button onClick={() => setShowQueue(false)} className="p-1 hover:bg-gray-800 rounded text-gray-400">
                <X size={18} />
              </button>
            </div>
            <div className="p-4 space-y-2">
              {queue.map(t => (
                <div key={t.id} className="p-3 bg-gray-950 rounded-lg">
                  <p className="font-medium text-white text-sm">{t.title}</p>
                  <p className="text-xs text-gray-500 mt-1">{t.agent_name} · {t.priority}</p>
                </div>
              ))}
              {queue.length === 0 && (
                <div className="text-center text-gray-500 py-8">All caught up!</div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}