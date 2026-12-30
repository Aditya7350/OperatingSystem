import { useEffect, useRef, useState } from 'react';
import {
  Sparkles, Send, Loader2, CheckCircle2, AlertCircle, Users, Mail,
  Target, ClipboardList, FileText, ArrowUpRight, RefreshCw, Bot,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import { askCommandAgent, getCommandHistory, getOrgSnapshot } from '../../lib/api';

const QUICK_COMMANDS = [
  'Give me today’s full organization status report',
  'Sync and triage my email inbox for urgent messages & leads',
  'Qualify all new LinkedIn leads and draft outreach emails',
  'Who is present today, and which tasks are overdue?',
  'Generate today’s executive report and email it to admin',
];

export default function CommandCenterPage() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [snapshot, setSnapshot] = useState(null);
  const [loadingSnap, setLoadingSnap] = useState(true);
  const [error, setError] = useState('');
  const bottomRef = useRef(null);

  async function loadInitial() {
    setLoadingSnap(true);
    try {
      const [hist, snap] = await Promise.all([getCommandHistory(20), getOrgSnapshot()]);
      const chronological = [...hist].reverse().flatMap(item => ([
        { id: `${item.id}-u`, role: 'user', content: item.command, created_at: item.created_at },
        { id: `${item.id}-a`, role: 'assistant', content: item.response, tools_used: item.tools_used || [], created_at: item.created_at },
      ]));
      setMessages(chronological);
      setSnapshot(snap);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load Command Center data.');
    } finally {
      setLoadingSnap(false);
    }
  }

  useEffect(() => { loadInitial(); }, []);
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages, sending]);

  async function runCommand(cmdText) {
    const command = (cmdText ?? input).trim();
    if (!command || sending) return;
    setError('');
    setInput('');
    setMessages(prev => [...prev, { id: `u-${Date.now()}`, role: 'user', content: command, created_at: new Date().toISOString() }]);
    setSending(true);
    try {
      const res = await askCommandAgent(command);
      setMessages(prev => [
        ...prev,
        { id: res.id || `a-${Date.now()}`, role: 'assistant', content: res.response, tools_used: res.tools_used || [], created_at: res.created_at },
      ]);
      getOrgSnapshot().then(setSnapshot).catch(() => {});
    } catch (err) {
      const detail = err.response?.data?.detail || 'Command failed. Check backend logs.';
      setError(detail);
      setMessages(prev => [
        ...prev,
        { id: `err-${Date.now()}`, role: 'assistant', content: `I encountered an error: ${detail}`, tools_used: [], error: true },
      ]);
    } finally {
      setSending(false);
    }
  }

  const team = snapshot?.team || {};
  const tasks = snapshot?.tasks || {};
  const inbox = snapshot?.inbox || {};
  const acq = snapshot?.acquisition || {};

  return (
    <div className="max-w-7xl mx-auto space-y-5 page-enter">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="eyebrow flex items-center gap-1.5 text-indigo-600">
            <Sparkles size={12} /> Autonomous Operations Agent
          </span>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">Command Center</h1>
          <p className="text-sm text-slate-500 mt-1">
            One executive bot to manage your team, triage emails, source leads, and deliver daily briefings.
          </p>
        </div>
        <button onClick={loadInitial} disabled={loadingSnap} className="button">
          <RefreshCw size={14} className={loadingSnap ? 'spin' : ''} /> Refresh snapshot
        </button>
      </div>

      {error && (
        <div className="inline-alert">
          <AlertCircle size={15} /> {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Chat Console */}
        <section className="lg:col-span-8 flex flex-col card overflow-hidden" style={{ minHeight: '610px', maxHeight: '72vh' }}>
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/60">
            <div className="flex items-center gap-3">
              <div className="keep-white w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 flex items-center justify-center shadow-md shadow-indigo-200">
                <Bot size={17} />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-900">Daymark Chief of Staff</p>
                <p className="text-[11px] text-emerald-700 font-semibold flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 status-dot-working" />
                  10 live org tools connected
                </p>
              </div>
            </div>
            <span className="text-[11px] text-slate-500 font-semibold bg-white border border-slate-200 px-2.5 py-1 rounded-full hidden sm:inline">
              Dashboard + Email Ready
            </span>
          </div>

          <div className="flex-1 overflow-y-auto px-5 py-5 space-y-4 bg-gradient-to-b from-white to-slate-50/40">
            {messages.length === 0 && !sending && (
              <div className="h-full flex flex-col items-center justify-center text-center py-8 px-4 animate-fade-in-up">
                <div className="w-14 h-14 rounded-2xl bg-indigo-50 border border-indigo-200 flex items-center justify-center mb-4 shadow-sm">
                  <Sparkles size={24} className="text-indigo-600" />
                </div>
                <h2 className="text-lg font-bold text-slate-900 mb-1.5">How can I run your organization today?</h2>
                <p className="text-xs text-slate-500 max-w-md mb-6 leading-relaxed">
                  Ask me to check attendance, assign tasks to employees, sync your inbox, discover & qualify LinkedIn leads, or compile and email your daily executive report.
                </p>
                <div className="grid sm:grid-cols-2 gap-2.5 w-full max-w-xl stagger-children">
                  {QUICK_COMMANDS.map((cmd) => (
                    <button
                      key={cmd}
                      onClick={() => runCommand(cmd)}
                      className="text-left px-4 py-3 rounded-xl text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/60 hover:text-indigo-800 shadow-sm hover:-translate-y-0.5 transition-all"
                    >
                      {cmd}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((msg) => (
              <div key={msg.id} className={`flex animate-fade-in-up ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                  msg.role === 'user'
                    ? 'keep-white bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-200/80'
                    : msg.error
                    ? 'bg-rose-50 border border-rose-200 text-rose-800'
                    : 'bg-white border border-slate-200 text-slate-800 shadow-sm'
                }`}>
                  {msg.role === 'assistant' ? (
                    <>
                      <div className="prose prose-slate prose-sm max-w-none prose-p:my-1.5 prose-ul:my-1.5 prose-li:my-0.5 prose-headings:text-slate-900 prose-headings:text-sm prose-strong:text-slate-900">
                        <ReactMarkdown>{msg.content}</ReactMarkdown>
                      </div>
                      {msg.tools_used?.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mt-3 pt-2.5 border-t border-slate-100">
                          {msg.tools_used.map((t, idx) => (
                            <span
                              key={`${t.tool}-${idx}`}
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                                t.ok
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-amber-50 text-amber-700 border-amber-200'
                              }`}
                            >
                              {t.ok ? <CheckCircle2 size={10} /> : <AlertCircle size={10} />}
                              {t.tool.replaceAll('_', ' ')}
                            </span>
                          ))}
                        </div>
                      )}
                    </>
                  ) : (
                    msg.content
                  )}
                </div>
              </div>
            ))}

            {sending && (
              <div className="flex justify-start animate-fade-in">
                <div className="rounded-2xl px-4 py-3 bg-white border border-indigo-100 shadow-sm flex items-center gap-2.5 text-xs font-medium text-indigo-700">
                  <Loader2 size={14} className="spin" />
                  Planning actions & querying your organization…
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          <form onSubmit={(e) => { e.preventDefault(); runCommand(); }} className="p-3.5 border-t border-slate-100 bg-white">
            <div className="flex items-center gap-2 rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2 focus-within:border-indigo-400 focus-within:bg-white focus-within:ring-4 focus-within:ring-indigo-100 transition-all">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                disabled={sending}
                placeholder="Ask anything or command the bot… e.g. 'Check urgent emails and assign Aditya to follow up'"
                className="flex-1 bg-transparent text-sm text-slate-900 placeholder-slate-400 outline-none"
              />
              <button type="submit" disabled={sending || !input.trim()} className="btn-primary px-4 py-2 text-xs rounded-lg">
                {sending ? <Loader2 size={14} className="spin" /> : <Send size={14} />}
                Send
              </button>
            </div>
          </form>
        </section>

        {/* Live Context Rail */}
        <aside className="lg:col-span-4 space-y-4 stagger-children">
          <div className="card p-5 space-y-3">
            <h2 className="text-[11px] font-bold uppercase tracking-widest text-slate-400">Live Context</h2>
            {[
              { icon: Users, label: 'Team Present', val: `${team.present ?? 0}/${team.total_employees ?? 0}`, sub: `${team.pending_leaves ?? 0} pending leaves`, to: '/attendance', tone: 'text-emerald-600 bg-emerald-50 border-emerald-100' },
              { icon: ClipboardList, label: 'Active Tasks', val: `${tasks.in_progress ?? 0}`, sub: `${tasks.overdue ?? 0} overdue · ${tasks.pending_assignments ?? 0} queued`, to: '/tasks', tone: 'text-amber-600 bg-amber-50 border-amber-100' },
              { icon: Mail, label: 'Inbox Triage', val: `${inbox.unread ?? 0}`, sub: `${inbox.urgent ?? 0} urgent · ${inbox.drafts_ready ?? 0} drafts ready`, to: '/inbox', tone: 'text-sky-600 bg-sky-50 border-sky-100' },
              { icon: Target, label: 'Live Leads', val: `${acq.live_found ?? 0}`, sub: `${acq.live_drafts ?? 0} drafts · ${acq.live_replied ?? 0} replies`, to: '/acquisition', tone: 'text-indigo-600 bg-indigo-50 border-indigo-100' },
            ].map(({ icon: Icon, label, val, sub, to, tone }) => (
              <Link key={label} to={to} className="flex items-center gap-3 p-3 rounded-xl bg-slate-50/70 border border-slate-200/70 hover:border-indigo-300 hover:bg-indigo-50/40 hover:-translate-y-0.5 transition-all group">
                <div className={`w-9 h-9 rounded-xl border flex items-center justify-center flex-shrink-0 ${tone}`}>
                  <Icon size={17} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-600">{label}</span>
                    <strong className="text-base text-slate-900 font-extrabold">{val}</strong>
                  </div>
                  <p className="text-[11px] text-slate-500 truncate">{sub}</p>
                </div>
                <ArrowUpRight size={14} className="text-slate-400 group-hover:text-indigo-600 transition-colors" />
              </Link>
            ))}
          </div>

          <div className="card p-5 space-y-2.5">
            <h2 className="text-[11px] font-bold uppercase tracking-widest text-slate-400 mb-2">Quick Actions</h2>
            {QUICK_COMMANDS.slice(0, 4).map((cmd) => (
              <button
                key={cmd}
                disabled={sending}
                onClick={() => runCommand(cmd)}
                className="w-full text-left px-3.5 py-2.5 rounded-xl text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200/70 hover:border-indigo-300 hover:bg-indigo-50/50 hover:text-indigo-800 transition-all"
              >
                → {cmd}
              </button>
            ))}
            <Link to="/reports" className="mt-2 flex items-center justify-center gap-2 w-full py-2.5 rounded-xl text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 transition-all">
              <FileText size={14} /> Open Daily Reports Hub
            </Link>
          </div>
        </aside>
      </div>
    </div>
  );
}
