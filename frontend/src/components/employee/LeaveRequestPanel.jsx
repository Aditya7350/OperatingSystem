import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, Loader2, Send } from 'lucide-react';
import { getLeaveBalance, getMyLeaves, requestLeave } from '../../lib/api';

const initialForm = { leave_type: 'casual', start_date: '', end_date: '', days: 1, reason: '' };

export default function LeaveRequestPanel() {
  const [balance, setBalance] = useState(null);
  const [history, setHistory] = useState([]);
  const [form, setForm] = useState(initialForm);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const refresh = useCallback(async () => {
    try { const [b, h] = await Promise.all([getLeaveBalance(), getMyLeaves()]); setBalance(b); setHistory(h); }
    catch (err) { setError(err.response?.data?.detail || 'Leave details could not be loaded.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  async function submit(event) {
    event.preventDefault(); setSaving(true); setError(''); setMessage('');
    if (form.end_date < form.start_date) { setError('The end date must be on or after the start date.'); setSaving(false); return; }
    try { await requestLeave({ ...form, days: Number(form.days) }); setForm(initialForm); setMessage('Your leave request has been sent to your manager.'); await refresh(); }
    catch (err) { setError(err.response?.data?.detail || 'Leave request could not be submitted.'); }
    finally { setSaving(false); }
  }

  return <section className="employee-leave-panel"><div className="employee-leave-heading"><span className="employee-leave-icon"><CalendarDays size={18} /></span><div><h3>Time off</h3><p>Check your balance or request leave.</p></div></div>
    {loading ? <p className="employee-leave-muted">Loading leave balance…</p> : <div className="leave-balance-row">{['casual', 'sick', 'earned'].map(type => <div key={type}><strong>{balance?.[type]?.available ?? 0}</strong><small>{type} days left</small></div>)}</div>}
    {error && <p className="employee-leave-error" role="alert">{error}</p>}{message && <p className="employee-leave-success" role="status">{message}</p>}
    <form className="employee-leave-form" onSubmit={submit}><label>Type<select value={form.leave_type} onChange={e => setForm({ ...form, leave_type: e.target.value })}><option value="casual">Casual</option><option value="sick">Sick</option><option value="earned">Earned</option><option value="comp_off">Comp off</option></select></label><label>Days<input type="number" min="0.5" step="0.5" required value={form.days} onChange={e => setForm({ ...form, days: e.target.value })} /></label><label>From<input type="date" required value={form.start_date} onChange={e => setForm({ ...form, start_date: e.target.value })} /></label><label>To<input type="date" required value={form.end_date} onChange={e => setForm({ ...form, end_date: e.target.value })} /></label><label className="leave-reason-field">Reason (optional)<input maxLength="250" value={form.reason} onChange={e => setForm({ ...form, reason: e.target.value })} placeholder="Add a note for your manager" /></label><button className="employee-leave-submit" type="submit" disabled={saving}>{saving ? <Loader2 size={15} className="spin" /> : <Send size={15} />} Send request</button></form>
    <div className="employee-leave-history"><h4>Recent requests</h4>{history.length === 0 ? <p className="employee-leave-muted">No leave requests yet.</p> : history.slice(0, 3).map(item => <div className="employee-leave-history-row" key={item.id}><span>{item.leave_type?.replace('_', ' ')} · {item.days} days</span><span className={`employee-leave-status leave-status-${item.status}`}>{item.status}</span></div>)}</div>
  </section>;
}
