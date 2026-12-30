import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, Check, Loader2, RefreshCw, X } from 'lucide-react';
import { approveLeave, getPendingLeaves, getTeamLeaves, rejectLeave } from '../../lib/api';

const monthNow = new Date().toISOString().slice(0, 7);
const readableDate = value => value ? new Date(`${String(value).slice(0, 10)}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '—';

export default function LeaveManagement() {
  const [month, setMonth] = useState(monthNow);
  const [pending, setPending] = useState([]);
  const [calendar, setCalendar] = useState([]);
  const [busyId, setBusyId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [requests, approved] = await Promise.all([getPendingLeaves(), getTeamLeaves(month)]);
      setPending(requests); setCalendar(approved);
    } catch (err) { setError(err.response?.data?.detail || 'Leave information could not be loaded. Please try again.'); }
    finally { setLoading(false); }
  }, [month]);
  useEffect(() => { refresh(); }, [refresh]);

  async function decide(id, action) {
    setBusyId(id); setError('');
    try { await action(id); await refresh(); }
    catch (err) { setError(err.response?.data?.detail || 'This leave request could not be updated.'); }
    finally { setBusyId(null); }
  }

  return <section className="page-enter payroll-page">
    <div className="page-heading"><div><span className="eyebrow">People operations</span><h1>Leave</h1><p>Review requests and see approved time away across your team.</p></div><label className="month-picker">Team calendar<input type="month" value={month} onChange={event => setMonth(event.target.value)} /></label></div>
    {error && <div className="inline-alert" role="alert">{error}</div>}
    <div className="leave-columns">
      <section className="surface-card leave-card"><div className="section-toolbar"><div><h2>Requests to review</h2><p>{pending.length} waiting for a decision</p></div><button className="button button-quiet" onClick={refresh} disabled={loading}><RefreshCw size={15} /> Refresh</button></div>
        {loading ? <div className="table-message"><Loader2 size={18} className="spin" /> Loading requests…</div> : pending.length === 0 ? <p className="leave-empty">You’re all caught up. New leave requests will appear here.</p> : <div className="leave-list">{pending.map(item => <article className="leave-request" key={item.id}><div className="leave-request-heading"><div className="leave-avatar">{item.name?.slice(0, 1)?.toUpperCase() || 'E'}</div><div><strong>{item.name || 'Team member'}</strong><small>{item.department || 'Employee'} · {item.leave_type?.replace('_', ' ') || 'Leave'}</small></div><span className="leave-days">{item.days} {Number(item.days) === 1 ? 'day' : 'days'}</span></div><p className="leave-dates">{readableDate(item.start_date)} – {readableDate(item.end_date)}</p><p className="leave-reason">{item.reason || 'No reason provided.'}</p><div className="leave-actions"><button className="button button-primary" disabled={busyId === item.id} onClick={() => decide(item.id, approveLeave)}>{busyId === item.id ? <Loader2 size={14} className="spin" /> : <Check size={14} />} Approve</button><button className="button button-quiet" disabled={busyId === item.id} onClick={() => decide(item.id, rejectLeave)}><X size={14} /> Decline</button></div></article>)}</div>}
      </section>
      <section className="surface-card leave-card"><div className="section-toolbar"><div><h2>Approved this month</h2><p><CalendarDays size={13} /> {month}</p></div></div>
        {loading ? <div className="table-message"><Loader2 size={18} className="spin" /> Loading schedule…</div> : calendar.length === 0 ? <p className="leave-empty">No approved leave is scheduled this month.</p> : <div className="leave-calendar">{calendar.map(item => <article key={item.id} className="calendar-row"><span className="calendar-date">{readableDate(item.start_date)}</span><div><strong>{item.name || 'Team member'}</strong><small>{item.department || 'Employee'} · {item.leave_type?.replace('_', ' ') || 'Leave'} · {item.days} days</small></div></article>)}</div>}
      </section>
    </div>
  </section>;
}
