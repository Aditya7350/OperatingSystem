import { useCallback, useEffect, useState } from 'react';
import {
  FileText, Sparkles, Mail, Loader2, RefreshCw, CheckCircle2,
  Users, ClipboardList, Target, CalendarDays,
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { getDailyReports, generateDailyReport } from '../../lib/api';
import WeeklyReport from './WeeklyReport';

export default function ExecutiveReportsPage() {
  const [tab, setTab] = useState('daily');
  const [reports, setReports] = useState([]);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const list = await getDailyReports(25);
      setReports(list);
      if (list.length > 0 && !selected) setSelected(list[0]);
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not load executive reports.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function handleGenerate(sendEmail) {
    setGenerating(sendEmail ? 'email' : 'local');
    setNotice('');
    setError('');
    try {
      const report = await generateDailyReport({ period: 'manual', send_email: sendEmail });
      setReports(prev => [report, ...prev]);
      setSelected(report);
      setNotice(
        sendEmail
          ? (report.emailed_to ? `Executive report generated and emailed to ${report.emailed_to}.` : 'Report generated. Email was not sent (check SMTP credentials).')
          : 'Executive report generated.'
      );
    } catch (err) {
      setError(err.response?.data?.detail || 'Report generation failed.');
    } finally {
      setGenerating('');
    }
  }

  const m = selected?.metrics || {};

  return (
    <div className="max-w-7xl mx-auto space-y-5 page-enter">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="eyebrow text-indigo-600">Executive Intelligence</span>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">Reports Hub</h1>
          <p className="text-sm text-slate-500 mt-1">
            Automated daily briefings covering team attendance, tasks, email inbox, and lead pipeline.
          </p>
        </div>
        <div className="inline-flex p-1 rounded-xl border border-slate-200 bg-slate-100/90">
          <button onClick={() => setTab('daily')} className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${tab === 'daily' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}>
            <Sparkles size={12} /> Daily AI Briefings
          </button>
          <button onClick={() => setTab('weekly')} className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${tab === 'weekly' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}>
            <CalendarDays size={12} /> Weekly Attendance
          </button>
        </div>
      </div>

      {tab === 'weekly' ? (
        <WeeklyReport />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => handleGenerate(false)} disabled={!!generating} className="button button-primary">
              {generating === 'local' ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} />}
              Generate Report Now
            </button>
            <button onClick={() => handleGenerate(true)} disabled={!!generating} className="button">
              {generating === 'email' ? <Loader2 size={14} className="spin" /> : <Mail size={14} className="text-indigo-600" />}
              Generate & Email Admins
            </button>
            <button onClick={load} disabled={loading} className="button button-quiet ml-auto">
              <RefreshCw size={14} className={loading ? 'spin' : ''} /> Refresh
            </button>
          </div>

          {error && <div className="inline-alert">{error}</div>}
          {notice && <div className="inline-success"><CheckCircle2 size={14} /> {notice}</div>}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <aside className="lg:col-span-4 card overflow-hidden max-h-[600px] flex flex-col">
              <div className="px-4 py-3.5 border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-500 bg-slate-50/70">
                Report Archive ({reports.length})
              </div>
              <div className="overflow-y-auto divide-y divide-slate-100 flex-1">
                {loading ? (
                  <div className="py-12 text-center text-slate-500 text-xs flex items-center justify-center gap-2">
                    <Loader2 size={14} className="spin text-indigo-600" /> Loading…
                  </div>
                ) : reports.length === 0 ? (
                  <p className="p-6 text-xs text-slate-500 text-center">No daily reports yet. Generate your first briefing above.</p>
                ) : reports.map(r => (
                  <button
                    key={r.id}
                    onClick={() => setSelected(r)}
                    className={`w-full text-left p-4 transition-all hover:bg-slate-50 ${
                      selected?.id === r.id ? 'bg-indigo-50/70 border-l-[3px] border-l-indigo-600' : ''
                    }`}
                  >
                    <p className="text-xs font-bold text-slate-900">{r.title}</p>
                    <p className="text-[11px] text-slate-500 mt-1">{new Date(r.created_at).toLocaleString()} · {r.period}</p>
                    {r.emailed_to && (
                      <span className="inline-flex items-center gap-1 mt-1.5 text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                        <Mail size={10} /> Emailed
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </aside>

            <section className="lg:col-span-8 card p-6 space-y-5">
              {!selected ? (
                <div className="py-16 text-center text-slate-400 text-sm">
                  <FileText size={32} className="mx-auto mb-3 opacity-50" />
                  Select or generate a daily executive report.
                </div>
              ) : (
                <div className="space-y-5 animate-fade-in">
                  <div className="border-b border-slate-100 pb-4">
                    <span className="text-[10px] uppercase tracking-widest text-indigo-600 font-extrabold">Executive Briefing</span>
                    <h2 className="text-xl font-extrabold text-slate-900 mt-0.5">{selected.title}</h2>
                    <p className="text-xs text-slate-500 mt-1">
                      Generated {new Date(selected.created_at).toLocaleString()}
                      {selected.emailed_to ? ` · Emailed to ${selected.emailed_to}` : ''}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    <div className="rounded-xl p-4 bg-emerald-50/70 border border-emerald-100">
                      <div className="flex items-center justify-between text-emerald-600 mb-1"><Users size={15} /><strong className="text-lg text-slate-900">{m.team?.present ?? 0}/{m.team?.total_employees ?? 0}</strong></div>
                      <p className="text-[10px] text-emerald-800 uppercase font-bold">Present Today</p>
                    </div>
                    <div className="rounded-xl p-4 bg-amber-50/70 border border-amber-100">
                      <div className="flex items-center justify-between text-amber-600 mb-1"><ClipboardList size={15} /><strong className="text-lg text-slate-900">{m.tasks?.overdue ?? 0}</strong></div>
                      <p className="text-[10px] text-amber-800 uppercase font-bold">Overdue Tasks</p>
                    </div>
                    <div className="rounded-xl p-4 bg-sky-50/70 border border-sky-100">
                      <div className="flex items-center justify-between text-sky-600 mb-1"><Mail size={15} /><strong className="text-lg text-slate-900">{m.inbox?.unread ?? 0}</strong></div>
                      <p className="text-[10px] text-sky-800 uppercase font-bold">Unread Emails</p>
                    </div>
                    <div className="rounded-xl p-4 bg-indigo-50/70 border border-indigo-100">
                      <div className="flex items-center justify-between text-indigo-600 mb-1"><Target size={15} /><strong className="text-lg text-slate-900">{m.acquisition?.live_found ?? 0}</strong></div>
                      <p className="text-[10px] text-indigo-800 uppercase font-bold">Live Leads</p>
                    </div>
                  </div>

                  <div className="rounded-xl p-5 bg-slate-50 border border-slate-200/80">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-indigo-700 mb-3 flex items-center gap-1.5">
                      <Sparkles size={13} /> Chief of Staff Summary
                    </h3>
                    <div className="prose prose-slate prose-sm max-w-none prose-p:my-1.5 prose-ul:my-1.5 prose-li:my-0.5 leading-relaxed">
                      <ReactMarkdown>{selected.executive_summary || ''}</ReactMarkdown>
                    </div>
                  </div>
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
