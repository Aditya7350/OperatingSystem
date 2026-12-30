import { useCallback, useEffect, useState } from 'react';
import { BarChart3, CalendarDays, Clock3, Loader2, RefreshCw, Umbrella } from 'lucide-react';
import { format, startOfWeek, subWeeks } from 'date-fns';
import { getWeeklyAttendanceReport } from '../../lib/api';

const dateKey = date => format(date, 'yyyy-MM-dd');

export default function WeeklyReport() {
  const [week, setWeek] = useState(() => dateKey(startOfWeek(new Date(), { weekStartsOn: 1 })));
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    setLoading(true); setError('');
    try { setReport(await getWeeklyAttendanceReport(week)); }
    catch (err) { setError(err.response?.data?.detail || 'The weekly report could not be loaded. Please try again.'); }
    finally { setLoading(false); }
  }, [week]);
  useEffect(() => { refresh(); }, [refresh]);

  const summary = report?.summary || {};
  const range = report ? `${format(new Date(`${report.week_start}T12:00:00`), 'MMM d')} – ${format(new Date(`${report.week_end}T12:00:00`), 'MMM d, yyyy')}` : '';

  return <section className="page-enter payroll-page">
    <div className="page-heading"><div><span className="eyebrow">Team insights</span><h1>Weekly report</h1><p>Review attendance, working hours, and approved leave for your team.</p></div><label className="month-picker">Week starting Monday<input type="date" value={week} onChange={event => { if (event.target.value) setWeek(dateKey(startOfWeek(new Date(`${event.target.value}T12:00:00`), { weekStartsOn: 1 }))); }} /></label></div>
    {error && <div className="inline-alert" role="alert">{error}</div>}
    <div className="report-period"><CalendarDays size={16} /> Week of {range || week}<button className="button button-quiet" onClick={() => setWeek(dateKey(startOfWeek(subWeeks(new Date(), 1), { weekStartsOn: 1 })))}>Previous week</button><button className="button button-quiet" onClick={refresh} disabled={loading}><RefreshCw size={14} /> Refresh</button></div>
    <div className="payroll-stats report-stats"><article className="surface-card payroll-stat"><span className="metric-icon metric-blue"><BarChart3 size={19} /></span><div><small>Present days</small><strong>{summary.present_days ?? '—'}</strong></div></article><article className="surface-card payroll-stat"><span className="metric-icon metric-violet"><Clock3 size={19} /></span><div><small>Hours recorded</small><strong>{summary.total_hours ?? '—'}</strong></div></article><article className="surface-card payroll-stat"><span className="metric-icon metric-green"><Umbrella size={19} /></span><div><small>Approved leave days</small><strong>{summary.approved_leave_days ?? '—'}</strong></div></article><article className="surface-card payroll-stat"><span className="metric-icon metric-violet"><CalendarDays size={19} /></span><div><small>Leave requests waiting</small><strong>{summary.pending_leave_requests ?? '—'}</strong></div></article></div>
    <div className="payroll-note"><BarChart3 size={19} /><p><strong>Weekly team summary.</strong> Attendance and tracked hours come from employee check-in records. Leave totals include approved leave days overlapping the selected week; pending requests are shown separately.</p></div>
    <div className="surface-card payroll-table-card report-table"><div className="section-toolbar"><div><h2>Employee breakdown</h2><p>{report?.employees?.length || 0} team members · {range}</p></div></div><div className="table-scroll"><table className="data-table"><thead><tr><th>Employee</th><th>Present</th><th>Late</th><th>Half days</th><th>Absent</th><th>Hours</th><th>Approved leave</th><th>Pending leave</th></tr></thead><tbody>{loading ? <tr><td colSpan="8" className="table-message"><Loader2 size={18} className="spin" /> Loading report…</td></tr> : !report?.employees?.length ? <tr><td colSpan="8" className="table-message">No employee records found for this week.</td></tr> : report.employees.map(row => <tr key={row.id}><td><strong>{row.name}</strong><small>{row.department || 'Team member'}</small></td><td>{row.present_days}</td><td>{row.late_days}</td><td>{row.half_days}</td><td>{row.absent_days}</td><td>{row.total_hours} h</td><td>{row.approved_leave_days}</td><td>{row.pending_leave_requests}</td></tr>)}</tbody></table></div></div>
  </section>;
}
