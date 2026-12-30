import { useCallback, useEffect, useState } from 'react';
import {
  Mail, RefreshCw, Search, Sparkles, Send, Loader2, AlertCircle,
  UserPlus, CheckCircle2, Archive, Inbox as InboxIcon,
} from 'lucide-react';
import {
  getInboxEmails, getInboxSummary, syncInboxEmails,
  generateInboxReply, sendInboxReply, updateInboxEmail, promoteEmailToLead,
} from '../../lib/api';

const CAT_BADGE = {
  lead: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  client: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  urgent: 'bg-rose-50 text-rose-700 border-rose-200',
  billing: 'bg-amber-50 text-amber-700 border-amber-200',
  internal: 'bg-sky-50 text-sky-700 border-sky-200',
  newsletter: 'bg-slate-100 text-slate-600 border-slate-200',
  spam: 'bg-rose-50 text-rose-600 border-rose-200',
  general: 'bg-slate-100 text-slate-700 border-slate-200',
};

export default function InboxPage() {
  const [summary, setSummary] = useState({});
  const [emails, setEmails] = useState([]);
  const [selected, setSelected] = useState(null);
  const [draft, setDraft] = useState('');
  const [instruction, setInstruction] = useState('');
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = {};
      if (filter === 'urgent') params.priority = 'urgent';
      else if (filter === 'draft_ready') params.status = 'draft_ready';
      else if (filter === 'replied') params.status = 'replied';
      else if (filter !== 'all') params.category = filter;
      if (search.trim()) params.search = search.trim();
      const [sum, list] = await Promise.all([getInboxSummary(), getInboxEmails(params)]);
      setSummary(sum);
      setEmails(list);
      if (list.length > 0 && !selected) {
        setSelected(list[0]);
        setDraft(list[0].draft_reply || '');
      }
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not load inbox emails.');
    } finally {
      setLoading(false);
    }
  }, [filter, search]);

  useEffect(() => { load(); }, [load]);

  function selectEmail(item) {
    setSelected(item);
    setDraft(item.draft_reply || '');
    setNotice('');
    setError('');
    if (!item.is_read) {
      updateInboxEmail(item.id, { is_read: true }).then(() => {
        setEmails(prev => prev.map(e => e.id === item.id ? { ...e, is_read: true } : e));
      }).catch(() => {});
    }
  }

  async function handleSync() {
    setSyncing(true);
    setError('');
    setNotice('');
    try {
      const res = await syncInboxEmails(20);
      setNotice(res.message || 'Inbox synced.');
      await load();
    } catch (err) {
      setError(err.response?.data?.detail || 'IMAP sync failed.');
    } finally {
      setSyncing(false);
    }
  }

  async function handleRegenerate() {
    if (!selected) return;
    setBusy('regen');
    setError('');
    try {
      const updated = await generateInboxReply(selected.id, instruction);
      setSelected(updated);
      setDraft(updated.draft_reply || '');
      setInstruction('');
      setEmails(prev => prev.map(e => e.id === updated.id ? updated : e));
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to regenerate reply.');
    } finally {
      setBusy('');
    }
  }

  async function handleSend() {
    if (!selected || !draft.trim()) return;
    setBusy('send');
    setError('');
    setNotice('');
    try {
      const res = await sendInboxReply(selected.id, { body: draft });
      setSelected(res.email);
      setEmails(prev => prev.map(e => e.id === res.email.id ? res.email : e));
      setNotice(`Reply sent to ${selected.from_email}`);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to send reply.');
    } finally {
      setBusy('');
    }
  }

  async function handlePromoteLead() {
    if (!selected) return;
    setBusy('lead');
    try {
      const res = await promoteEmailToLead(selected.id);
      setNotice(res.already_linked ? 'Sender is already linked to a lead.' : `Added ${res.lead.name} to Live Leads pipeline!`);
      setSelected(prev => ({ ...prev, category: 'lead', linked_lead_id: res.lead.id }));
      setEmails(prev => prev.map(e => e.id === selected.id ? { ...e, category: 'lead', linked_lead_id: res.lead.id } : e));
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not promote to lead.');
    } finally {
      setBusy('');
    }
  }

  async function handleArchive() {
    if (!selected) return;
    setBusy('archive');
    try {
      await updateInboxEmail(selected.id, { status: 'archived' });
      const remaining = emails.filter(e => e.id !== selected.id);
      setEmails(remaining);
      setSelected(remaining[0] || null);
      setDraft(remaining[0]?.draft_reply || '');
    } finally {
      setBusy('');
    }
  }

  return (
    <div className="max-w-7xl mx-auto space-y-5 page-enter">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="eyebrow text-indigo-600">AI Mail Triage</span>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">Inbox</h1>
          <p className="text-sm text-slate-500 mt-1">
            Reads your IMAP/Gmail inbox, detects leads & urgent threads, and prepares replies for approval.
          </p>
        </div>
        <button onClick={handleSync} disabled={syncing} className="button button-primary min-h-[40px] px-4">
          {syncing ? <Loader2 size={15} className="spin" /> : <RefreshCw size={15} />}
          {syncing ? 'Syncing inbox…' : 'Sync & AI Triage'}
        </button>
      </div>

      {!summary.configured && !loading && (
        <div className="rounded-xl px-4 py-3 text-xs text-amber-800 bg-amber-50 border border-amber-200 flex items-center gap-2.5">
          <AlertCircle size={15} className="flex-shrink-0 text-amber-600" />
          <span>IMAP sync uses your existing <code className="px-1.5 py-0.5 rounded bg-white border border-amber-200">SMTP_USER</code> / <code className="px-1.5 py-0.5 rounded bg-white border border-amber-200">SMTP_PASSWORD</code> (Gmail app password) or optional <code className="px-1.5 py-0.5 rounded bg-white border border-amber-200">IMAP_HOST</code> in <code className="px-1.5 py-0.5 rounded bg-white border border-amber-200">backend/.env</code>.</span>
        </div>
      )}

      {error && <div className="inline-alert"><AlertCircle size={15} /> {error}</div>}
      {notice && <div className="inline-success"><CheckCircle2 size={15} /> {notice}</div>}

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 stagger-children">
        {[
          { label: 'Total Synced', val: summary.total ?? 0, tone: 'text-slate-900' },
          { label: 'Unread', val: summary.unread ?? 0, tone: 'text-sky-600' },
          { label: 'Urgent', val: summary.urgent ?? 0, tone: 'text-rose-600' },
          { label: 'Leads Spotted', val: summary.leads ?? 0, tone: 'text-indigo-600' },
          { label: 'Drafts Ready', val: summary.drafts_ready ?? 0, tone: 'text-emerald-600' },
        ].map(k => (
          <div key={k.label} className="card card-interactive p-4">
            <p className="text-[10.5px] uppercase tracking-wider text-slate-500 font-bold">{k.label}</p>
            <p className={`text-2xl font-extrabold mt-1 ${k.tone}`}>{k.val}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-slate-100/90 border border-slate-200">
          {[['all', 'All'], ['lead', 'Leads'], ['urgent', 'Urgent'], ['client', 'Clients'], ['draft_ready', 'Drafts Ready'], ['replied', 'Replied']].map(([key, label]) => (
            <button
              key={key}
              onClick={() => setFilter(key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                filter === key ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="attendance-search">
          <Search size={14} />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search sender or subject…" />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4" style={{ minHeight: '500px' }}>
        {/* List */}
        <div className="lg:col-span-5 card overflow-hidden flex flex-col max-h-[610px]">
          <div className="overflow-y-auto divide-y divide-slate-100 flex-1">
            {loading ? (
              <div className="py-16 flex items-center justify-center text-slate-500 text-sm gap-2">
                <Loader2 size={16} className="spin text-indigo-600" /> Loading emails…
              </div>
            ) : emails.length === 0 ? (
              <div className="py-16 px-6 text-center">
                <InboxIcon size={30} className="mx-auto text-slate-300 mb-3" />
                <p className="text-sm text-slate-700 font-semibold">No emails in this view</p>
                <p className="text-xs text-slate-500 mt-1">Click “Sync & AI Triage” to fetch your latest inbox.</p>
              </div>
            ) : emails.map(item => (
              <button
                key={item.id}
                onClick={() => selectEmail(item)}
                className={`w-full text-left p-4 transition-all hover:bg-slate-50 ${
                  selected?.id === item.id ? 'bg-indigo-50/70 border-l-[3px] border-l-indigo-600' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className={`text-xs truncate ${item.is_read ? 'text-slate-600 font-medium' : 'text-slate-900 font-bold'}`}>
                    {item.from_name || item.from_email}
                  </span>
                  <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase border ${CAT_BADGE[item.category] || CAT_BADGE.general}`}>
                    {item.category}
                  </span>
                </div>
                <p className="text-xs font-semibold text-slate-800 truncate">{item.subject}</p>
                <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">{item.ai_summary || item.body_preview}</p>
              </button>
            ))}
          </div>
        </div>

        {/* Reading + Composer */}
        <div className="lg:col-span-7 card p-6 flex flex-col max-h-[610px] overflow-y-auto">
          {!selected ? (
            <div className="flex-1 flex flex-col items-center justify-center text-slate-400 text-sm">
              <Mail size={34} className="mb-3 opacity-50" />
              Select an email to inspect AI triage & send a reply.
            </div>
          ) : (
            <div className="space-y-4 animate-fade-in">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap mb-1.5">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border ${CAT_BADGE[selected.category] || CAT_BADGE.general}`}>
                      {selected.category}
                    </span>
                    <span className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">Priority: {selected.priority}</span>
                    <span className="text-[10px] uppercase tracking-wider text-slate-400">· {selected.status?.replace('_', ' ')}</span>
                  </div>
                  <h2 className="text-lg font-bold text-slate-900 leading-snug">{selected.subject}</h2>
                  <p className="text-xs text-slate-500 mt-1">
                    From <strong className="text-slate-800">{selected.from_name}</strong> &lt;{selected.from_email}&gt;
                  </p>
                </div>
                <div className="flex gap-2">
                  <button onClick={handlePromoteLead} disabled={!!busy} className="button button-small">
                    <UserPlus size={12} /> {selected.linked_lead_id ? 'Linked Lead' : 'Add to Leads'}
                  </button>
                  <button onClick={handleArchive} disabled={!!busy} className="button button-quiet button-small">
                    <Archive size={12} /> Archive
                  </button>
                </div>
              </div>

              {selected.ai_summary && (
                <div className="rounded-xl p-3.5 bg-indigo-50/80 border border-indigo-200/80">
                  <p className="text-[10px] uppercase tracking-wider font-bold text-indigo-700 flex items-center gap-1.5 mb-1">
                    <Sparkles size={11} /> AI Summary
                  </p>
                  <p className="text-xs text-indigo-950 leading-relaxed">{selected.ai_summary}</p>
                </div>
              )}

              <div className="rounded-xl p-4 bg-slate-50 border border-slate-200/80 text-xs text-slate-700 whitespace-pre-wrap leading-relaxed max-h-48 overflow-y-auto">
                {selected.body_text || selected.body_preview || '(Empty body)'}
              </div>

              <div className="space-y-2.5 pt-3 border-t border-slate-100">
                <label className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <Sparkles size={12} className="text-indigo-600" /> AI Reply Draft (editable)
                </label>
                <textarea value={draft} onChange={e => setDraft(e.target.value)} rows={5} placeholder="Write your reply or ask AI to generate one below…" className="input w-full text-xs leading-relaxed resize-y" />
                <div className="flex flex-wrap gap-2">
                  <input value={instruction} onChange={e => setInstruction(e.target.value)} placeholder="Optional instruction (e.g. 'propose a call Thursday 3 PM')" className="input flex-1 min-w-[200px] text-xs" />
                  <button onClick={handleRegenerate} disabled={!!busy} className="button">
                    {busy === 'regen' ? <Loader2 size={13} className="spin" /> : <Sparkles size={13} />}
                    Generate Draft
                  </button>
                  <button onClick={handleSend} disabled={!!busy || !draft.trim()} className="button button-primary">
                    {busy === 'send' ? <Loader2 size={13} className="spin" /> : <Send size={13} />}
                    Send Reply
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
