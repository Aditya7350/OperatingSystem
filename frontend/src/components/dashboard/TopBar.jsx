import { useState, useEffect } from 'react';
import { Menu, Clock, X, Sparkles, Mail, Target } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { getTasks } from '../../lib/api';

export default function TopBar({ onMenuClick }) {
  const [pending, setPending] = useState(0);
  const [showQueue, setShowQueue] = useState(false);
  const [queue, setQueue] = useState([]);
  const navigate = useNavigate();

  useEffect(() => { loadPending(); }, []);

  async function loadPending() {
    try {
      const tasks = await getTasks({ status: 'pending_approval', limit: 50 });
      setPending(tasks.length);
      setQueue(tasks);
    } catch (err) { console.error(err); }
  }

  return (
    <>
      <header className="px-4 sm:px-7 py-3.5 flex-shrink-0 bg-white/85 border-b border-slate-200/80 backdrop-blur-xl">
        <div className="flex items-center gap-3">
          <button onClick={onMenuClick} className="lg:hidden p-2 hover:bg-slate-100 rounded-lg text-slate-600 transition-all">
            <Menu size={18} />
          </button>

          <button
            onClick={() => navigate('/command')}
            className="hidden sm:flex items-center gap-2.5 px-4 py-2 rounded-xl text-xs text-slate-500 hover:text-indigo-700 bg-slate-50/90 border border-slate-200/90 hover:border-indigo-300 hover:bg-indigo-50/40 transition-all min-w-[280px] md:min-w-[360px] shadow-sm"
          >
            <Sparkles size={14} className="text-indigo-600" />
            <span className="font-medium">Ask Daymark Command Bot anything…</span>
            <span className="ml-auto text-[10px] font-bold text-slate-400 bg-white px-1.5 py-0.5 rounded border border-slate-200">AI</span>
          </button>

          <div className="flex-1" />

          <Link to="/inbox" className="hidden md:flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:text-sky-700 bg-white border border-slate-200/90 hover:border-sky-200 hover:bg-sky-50/60 transition-all shadow-sm">
            <Mail size={13} className="text-sky-600" /> Inbox
          </Link>
          <Link to="/acquisition" className="hidden md:flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:text-indigo-700 bg-white border border-slate-200/90 hover:border-indigo-200 hover:bg-indigo-50/60 transition-all shadow-sm">
            <Target size={13} className="text-indigo-600" /> Leads
          </Link>

          {pending > 0 && (
            <button
              onClick={() => setShowQueue(true)}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-amber-50 border border-amber-200 text-amber-800 hover:bg-amber-100 transition-all shadow-sm"
            >
              <Clock size={13} className="text-amber-600" />
              <span>{pending} approval{pending === 1 ? '' : 's'}</span>
            </button>
          )}
        </div>
      </header>

      {showQueue && (
        <div className="fixed inset-0 modal-backdrop z-50 flex items-center justify-center p-4 animate-fade-in" onClick={() => setShowQueue(false)}>
          <div className="w-full max-w-2xl max-h-[80vh] overflow-hidden flex flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl animate-scale-in" onClick={e => e.stopPropagation()}>
            <div className="p-5 flex items-center justify-between border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">Pending Approvals ({pending})</h3>
              <button onClick={() => setShowQueue(false)} className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-500">
                <X size={16} />
              </button>
            </div>
            <div className="overflow-y-auto p-5 space-y-2.5">
              {queue.map(t => (
                <div key={t.id} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 hover:border-indigo-200 transition-all">
                  <p className="font-semibold text-slate-900 text-sm">{t.title}</p>
                  <p className="text-xs text-slate-500 mt-0.5">{t.agent_name} · {t.priority}</p>
                </div>
              ))}
              {queue.length === 0 && (
                <div className="text-center text-slate-500 py-8 text-sm">All caught up!</div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
