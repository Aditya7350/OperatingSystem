import { useCallback, useEffect, useState } from 'react';
import {
  RefreshCw, Play, Search, CheckCircle2, Send, Reply, CalendarCheck,
  Loader2, ExternalLink, Plus, Trash2, Sparkles, X, FileEdit,
} from 'lucide-react';
import {
  getAcquisitionSummary, getAcquisitionLeads, getAcquisitionRuns,
  runAcquisitionDemo, purgeAcquisitionDemo, runLeadFinder, runLeadChecker,
  runDmWriter, runAcquisitionFollowUp, runAcquisitionCallBooker,
  createAcquisitionLead, sendAcquisitionDraft, deleteAcquisitionLead,
} from '../../lib/api';

const cards = [
  { key: 'found', label: 'Found', icon: Search, color: '#4F46E5', bg: 'bg-indigo-50' },
  { key: 'checked', label: 'Qualified', icon: CheckCircle2, color: '#7C3AED', bg: 'bg-violet-50' },
  { key: 'draft', label: 'Drafts Queue', icon: FileEdit, color: '#0284C7', bg: 'bg-sky-50' },
  { key: 'sent', label: 'Sent', icon: Send, color: '#D97706', bg: 'bg-amber-50' },
  { key: 'replied_positive', label: 'Positive', icon: Reply, color: '#059669', bg: 'bg-emerald-50' },
  { key: 'booked', label: 'Booked', icon: CalendarCheck, color: '#DB2777', bg: 'bg-pink-50' },
];

const STATUS_STYLE = {
  new: 'bg-slate-100 text-slate-700 border-slate-200',
  checked: 'bg-violet-50 text-violet-700 border-violet-200',
  draft: 'bg-sky-50 text-sky-700 border-sky-200',
  sent: 'bg-amber-50 text-amber-800 border-amber-200',
  'replied-positive': 'bg-emerald-50 text-emerald-700 border-emerald-200',
  booked: 'bg-pink-50 text-pink-700 border-pink-200',
  'do-not-contact': 'bg-rose-50 text-rose-700 border-rose-200',
};

function DraftModal({ lead, onClose, onSent }) {
  const [email, setEmail] = useState(lead.email || '');
  const [subject, setSubject] = useState(lead.draft_subject || `Quick idea for ${lead.company || lead.name}`);
  const [body, setBody] = useState(lead.draft_body || '');
  const [sending, setSending] = useState('');
  const [err, setErr] = useState('');

  async function submit(manual) {
    setSending(manual ? 'manual' : 'email');
    setErr('');
    try {
      await sendAcquisitionDraft(lead.id, { subject, body, email: email.trim() || undefined, manual_channel: manual });
      onSent();
      onClose();
    } catch (e) {
      setErr(e.response?.data?.detail || 'Failed to send outreach.');
    } finally {
      setSending('');
    }
  }

  return (
    <div className="fixed inset-0 modal-backdrop z-50 flex items-center justify-center p-4 animate-fade-in" onClick={onClose}>
      <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white shadow-2xl p-6 space-y-4 animate-scale-in" onClick={e => e.stopPropagation()}>
        <div className="flex items-start justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-900">Review & Send Outreach</h3>
            <p className="text-xs text-slate-500 mt-0.5">{lead.name} · {lead.company || 'Company unknown'} · Score {lead.lead_score}</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400"><X size={16} /></button>
        </div>
        {err && <div className="inline-alert">{err}</div>}
        <div className="space-y-3">
          <label className="block text-xs text-slate-600 font-semibold">
            Recipient Email (optional for LinkedIn DM)
            <input value={email} onChange={e => setEmail(e.target.value)} placeholder="founder@company.com" className="input w-full mt-1" />
          </label>
          <label className="block text-xs text-slate-600 font-semibold">
            Subject
            <input value={subject} onChange={e => setSubject(e.target.value)} className="input w-full mt-1" />
          </label>
          <label className="block text-xs text-slate-600 font-semibold">
            Message Body
            <textarea value={body} onChange={e => setBody(e.target.value)} rows={6} className="input w-full mt-1 resize-y" />
          </label>
        </div>
        <div className="flex flex-wrap justify-between gap-2 pt-2">
          <button onClick={() => submit(true)} disabled={!!sending || !body.trim()} className="button">
            {sending === 'manual' ? <Loader2 size={14} className="spin" /> : <CheckCircle2 size={14} />}
            Mark Sent (LinkedIn DM)
          </button>
          <div className="flex gap-2">
            {lead.linkedin_url && (
              <a href={lead.linkedin_url} target="_blank" rel="noreferrer" className="button button-quiet">
                <ExternalLink size={13} /> Open LinkedIn
              </a>
            )}
            <button onClick={() => submit(false)} disabled={!!sending || !body.trim()} className="button button-primary">
              {sending === 'email' ? <Loader2 size={14} className="spin" /> : <Send size={14} />}
              Send Email
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function AddLeadModal({ onClose, onCreated }) {
  const [form, setForm] = useState({ name: '', title: '', company: '', city: '', email: '', linkedin_url: '', ig_handle: '', platform: 'linkedin' });
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    setErr('');
    try {
      await createAcquisitionLead(form);
      onCreated();
      onClose();
    } catch (e2) {
      setErr(e2.response?.data?.detail || 'Failed to add lead');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 modal-backdrop z-50 flex items-center justify-center p-4 animate-fade-in" onClick={onClose}>
      <form onSubmit={submit} className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl p-6 space-y-4 animate-scale-in" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900">Add Lead Manually</h3>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400"><X size={16} /></button>
        </div>
        {err && <div className="inline-alert">{err}</div>}
        <div className="grid grid-cols-2 gap-3">
          <input required placeholder="Full Name *" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} className="input" />
          <input placeholder="Company" value={form.company} onChange={e => setForm({ ...form, company: e.target.value })} className="input" />
          <input placeholder="Title (e.g. CEO)" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} className="input" />
          <input placeholder="City" value={form.city} onChange={e => setForm({ ...form, city: e.target.value })} className="input" />
          <input type="email" placeholder="Email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} className="input" />
          <select value={form.platform} onChange={e => setForm({ ...form, platform: e.target.value })} className="input">
            <option value="linkedin">LinkedIn</option>
            <option value="instagram">Instagram</option>
            <option value="web">Web / Other</option>
            <option value="manual">Manual</option>
          </select>
          <input placeholder="LinkedIn URL" value={form.linkedin_url} onChange={e => setForm({ ...form, linkedin_url: e.target.value })} className="input col-span-2" />
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="button button-quiet">Cancel</button>
          <button type="submit" disabled={saving} className="button button-primary">
            {saving ? <Loader2 size={14} className="spin" /> : <Plus size={14} />} Add Lead
          </button>
        </div>
      </form>
    </div>
  );
}

export default function AcquisitionPage() {
  const [source, setSource] = useState('live');
  const [tab, setTab] = useState('leads');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [summary, setSummary] = useState({});
  const [leads, setLeads] = useState([]);
  const [runs, setRuns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [draftLead, setDraftLead] = useState(null);
  const [showAdd, setShowAdd] = useState(false);

  const [query, setQuery] = useState('Founder OR CEO OR Owner');
  const [location, setLocation] = useState('India');
  const [limit, setLimit] = useState(25);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const effectiveStatus = tab === 'drafts' ? 'draft' : status;
      const [sum, leadRows, runRows] = await Promise.all([
        getAcquisitionSummary(source === 'all' ? undefined : source),
        getAcquisitionLeads(effectiveStatus || undefined, source === 'all' ? undefined : source, search || undefined),
        getAcquisitionRuns(),
      ]);
      setSummary(sum);
      setLeads(leadRows);
      setRuns(runRows);
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not load acquisition pipeline.');
    } finally {
      setLoading(false);
    }
  }, [source, status, search, tab]);

  useEffect(() => { load(); }, [load]);

  async function execute(name, fn, successMsg) {
    setRunning(name);
    setError('');
    setNotice('');
    try {
      const res = await fn();
      setNotice(typeof successMsg === 'function' ? successMsg(res) : successMsg || `${name} complete.`);
      await load();
    } catch (err) {
      setError(err.response?.data?.detail || `${name} failed.`);
    } finally {
      setRunning('');
    }
  }

  const integrations = summary.integrations || {};

  return (
    <div className="max-w-7xl mx-auto space-y-5 page-enter">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="eyebrow text-indigo-600">Growth & Outreach Engine</span>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">Lead Pipeline</h1>
          <p className="text-sm text-slate-500 mt-1">
            Discover leads on LinkedIn & Instagram, qualify with AI, and approve personalized outreach in-app.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <div className="inline-flex p-1 rounded-xl border border-slate-200 bg-slate-100/90">
            {[['live', 'Live Only'], ['all', 'All'], ['demo', 'Demo']].map(([val, label]) => (
              <button
                key={val}
                onClick={() => setSource(val)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  source === val ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <button onClick={() => setShowAdd(true)} className="button">
            <Plus size={14} /> Add Lead
          </button>
          <button onClick={load} disabled={loading} className="button button-quiet">
            <RefreshCw size={14} className={loading ? 'spin' : ''} />
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 text-[11px] font-semibold">
        {[
          ['Apify LinkedIn', integrations.apify_configured],
          ['SMTP Email Send', integrations.smtp_configured],
          ['Google Calendar', integrations.calendar_configured],
        ].map(([name, ok]) => (
          <span key={name} className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border ${
            ok ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-white text-slate-500 border-slate-200'
          }`}>
            <span className={`w-1.5 h-1.5 rounded-full ${ok ? 'bg-emerald-500' : 'bg-slate-400'}`} />
            {name}: {ok ? 'Ready' : 'Not configured'}
          </span>
        ))}
        {summary.demo_total > 0 && (
          <button
            onClick={() => execute('Clear Demo', purgeAcquisitionDemo, (r) => `Removed ${r.deleted} demo leads.`)}
            disabled={!!running}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 transition-colors"
          >
            <Trash2 size={11} /> Clear {summary.demo_total} demo leads
          </button>
        )}
      </div>

      {error && <div className="inline-alert">{error}</div>}
      {notice && <div className="inline-success"><CheckCircle2 size={14} /> {notice}</div>}

      <div className="grid grid-cols-2 md:grid-cols-6 gap-3 stagger-children">
        {cards.map(({ key, label, icon: Icon, color, bg }) => (
          <div key={key} className="card card-interactive p-4">
            <div className="flex items-center justify-between">
              <span className={`w-8 h-8 rounded-lg flex items-center justify-center ${bg}`}>
                <Icon size={15} style={{ color }} />
              </span>
              <span className="text-2xl font-extrabold text-slate-900">{summary[key] || 0}</span>
            </div>
            <p className="mt-2.5 text-[10px] uppercase tracking-wider font-bold text-slate-500">{label}</p>
          </div>
        ))}
      </div>

      <div className="glass-card-violet p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Sparkles size={15} className="text-indigo-600" /> Lead Discovery & Pipeline Controls
          </h2>
          <span className="text-[11px] font-medium text-indigo-700">All drafts land in the in-app Approval Queue.</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search query (e.g. SaaS Founder)" className="input md:col-span-5 text-xs" />
          <input value={location} onChange={e => setLocation(e.target.value)} placeholder="Location (e.g. Mumbai, India)" className="input md:col-span-3 text-xs" />
          <input type="number" min={1} max={150} value={limit} onChange={e => setLimit(Number(e.target.value || 25))} className="input md:col-span-1 text-xs" title="Max leads" />
          <button
            onClick={() => execute(
              'Lead Finder',
              () => runLeadFinder({ limit, search_query: query, locations: [location] }),
              (r) => `Fetched ${r.fetched} profiles (${r.inserted} new live leads added).`
            )}
            disabled={!!running}
            className="button button-primary md:col-span-3"
          >
            {running === 'Lead Finder' ? <Loader2 size={14} className="spin" /> : <Search size={14} />}
            {running === 'Lead Finder' ? 'Searching LinkedIn…' : 'Find LinkedIn Leads'}
          </button>
        </div>

        <div className="flex flex-wrap gap-2 pt-1">
          <button onClick={() => execute('Qualify', () => runLeadChecker(50), (r) => `Qualified ${r.checked}/${r.total} new leads.`)} disabled={!!running} className="button">
            {running === 'Qualify' ? <Loader2 size={13} className="spin" /> : <CheckCircle2 size={13} className="text-emerald-600" />}
            Qualify New Leads (AI)
          </button>
          <button onClick={() => execute('Draft Writer', () => runDmWriter(60, 50), (r) => `Created ${r.drafted} drafts (${r.auto_sent} auto-sent).`)} disabled={!!running} className="button">
            {running === 'Draft Writer' ? <Loader2 size={13} className="spin" /> : <FileEdit size={13} className="text-sky-600" />}
            Draft Outreach (Score ≥ 60)
          </button>
          <button onClick={() => execute('Follow-up', runAcquisitionFollowUp, (r) => `Queued ${r.followups_queued} follow-up drafts.`)} disabled={!!running} className="button">
            {running === 'Follow-up' ? <Loader2 size={13} className="spin" /> : <Play size={13} className="text-indigo-600" />}
            Queue Follow-ups
          </button>
          <button onClick={() => execute('Call Booker', runAcquisitionCallBooker, (r) => r.reason || `Booked ${r.booked} calls.`)} disabled={!!running} className="button">
            {running === 'Call Booker' ? <Loader2 size={13} className="spin" /> : <CalendarCheck size={13} className="text-pink-600" />}
            Book Calls
          </button>
          <button onClick={() => execute('Demo', runAcquisitionDemo, 'Loaded demo fixture cycle.')} disabled={!!running} className="button button-quiet ml-auto">
            Load Demo Data
          </button>
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-slate-50/50">
          <div className="flex gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200/80">
            {[['leads', 'Pipeline'], ['drafts', `Draft Queue (${summary.draft || 0})`], ['calls', `Calls (${summary.calls?.length || 0})`], ['runs', 'Run Logs']].map(([k, l]) => (
              <button
                key={k}
                onClick={() => setTab(k)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  tab === k ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {l}
              </button>
            ))}
          </div>

          {(tab === 'leads' || tab === 'drafts') && (
            <div className="flex flex-wrap gap-2">
              <div className="attendance-search">
                <Search size={13} />
                <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search leads…" />
              </div>
              {tab === 'leads' && (
                <select value={status} onChange={e => setStatus(e.target.value)} className="input text-xs py-1.5">
                  <option value="">All statuses</option>
                  {['new', 'checked', 'draft', 'sent', 'replied-positive', 'booked', 'do-not-contact'].map(s => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              )}
            </div>
          )}
        </div>

        {(tab === 'leads' || tab === 'drafts') && (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Lead</th>
                  <th>Company / Role</th>
                  <th>City</th>
                  <th>Score</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={6} className="table-message"><Loader2 size={16} className="spin text-indigo-600" /> Loading leads…</td></tr>
                ) : leads.length === 0 ? (
                  <tr><td colSpan={6} className="table-message">No leads found. Try switching filter or running Lead Finder.</td></tr>
                ) : leads.map(lead => (
                  <tr key={lead.id}>
                    <td>
                      <strong className="flex items-center gap-1.5">
                        {lead.name}
                        {lead.linkedin_url && (
                          <a href={lead.linkedin_url} target="_blank" rel="noreferrer" className="text-indigo-600 hover:text-indigo-800" title="Open LinkedIn">
                            <ExternalLink size={11} />
                          </a>
                        )}
                      </strong>
                      <small>{lead.email || (lead.ig_handle ? `@${lead.ig_handle}` : lead.platform || 'linkedin')}</small>
                    </td>
                    <td>
                      <strong>{lead.company || '—'}</strong>
                      <small className="max-w-[240px] truncate">{lead.title || lead.headline || 'No title captured'}</small>
                    </td>
                    <td>{lead.city || '—'}</td>
                    <td>
                      <span className="font-extrabold" style={{ color: lead.lead_score >= 80 ? '#059669' : lead.lead_score >= 60 ? '#D97706' : '#64748B' }}>
                        {lead.lead_score}
                      </span>
                      {lead.score_reason && <small className="max-w-[180px] truncate">{lead.score_reason}</small>}
                    </td>
                    <td>
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${STATUS_STYLE[lead.status] || STATUS_STYLE.new}`}>
                        {lead.status}
                      </span>
                      <small className="mt-1">{lead.source} · {lead.touches} touch{lead.touches === 1 ? '' : 'es'}</small>
                    </td>
                    <td>
                      <div className="flex items-center gap-1.5">
                        <button onClick={() => setDraftLead(lead)} className="button button-small button-primary">
                          <Send size={11} /> {lead.status === 'draft' ? 'Review & Send' : 'Outreach'}
                        </button>
                        <button onClick={async () => { await deleteAcquisitionLead(lead.id); load(); }} className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50" title="Delete lead">
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'calls' && (
          <div className="p-5 space-y-2.5">
            {!summary.calls?.length ? (
              <p className="text-sm text-slate-500 py-8 text-center">No scheduled calls yet.</p>
            ) : summary.calls.map(c => (
              <div key={c.id || c.starts_at} className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
                <div>
                  <p className="text-sm font-bold text-slate-900">{c.name} — {c.company || 'Prospect'}</p>
                  <p className="text-xs text-slate-500">{new Date(c.starts_at).toLocaleString()} · {c.status}</p>
                </div>
                {c.meet_link && (
                  <a href={c.meet_link} target="_blank" rel="noreferrer" className="button button-small button-primary">
                    <ExternalLink size={12} /> Join Meet
                  </a>
                )}
              </div>
            ))}
          </div>
        )}

        {tab === 'runs' && (
          <div className="p-5 space-y-2">
            {runs.slice(0, 20).map(run => (
              <div key={run.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <div>
                  <span className="text-xs font-bold text-slate-900">{run.agent}</span>
                  <span className={`ml-2 text-[10px] uppercase font-extrabold ${run.status === 'failed' ? 'text-rose-600' : run.status === 'skipped' ? 'text-amber-600' : 'text-emerald-600'}`}>
                    {run.status}
                  </span>
                  {run.error && <p className="text-[11px] text-rose-600 mt-0.5">{run.error}</p>}
                </div>
                <div className="text-[11px] text-slate-500 font-medium">
                  {run.output_count}/{run.input_count} output
                  {run.completed_at ? ` · ${new Date(run.completed_at).toLocaleString()}` : ''}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {draftLead && <DraftModal lead={draftLead} onClose={() => setDraftLead(null)} onSent={load} />}
      {showAdd && <AddLeadModal onClose={() => setShowAdd(false)} onCreated={load} />}
    </div>
  );
}
