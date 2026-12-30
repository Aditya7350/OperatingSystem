import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, CalendarDays, CheckCircle, Clock3, Coffee, Loader2, RefreshCw, Search, Users, XCircle } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { getAttendanceReport, getLiveAttendance } from '../../lib/api';

const TODAY = new Date().toISOString().slice(0, 10);
const STATUS = {
  present: { label: 'Present', tone: 'green' },
  late: { label: 'Late', tone: 'amber' },
  half_day: { label: 'Half day', tone: 'blue' },
  absent: { label: 'Absent', tone: 'red' },
  checked_in: { label: 'Working', tone: 'green' },
  tea_break: { label: 'On break', tone: 'blue' },
  emergency_break: { label: 'On break', tone: 'amber' },
  checked_out: { label: 'Shift ended', tone: 'gray' },
};

function StatusBadge({ status }) {
  const config = STATUS[status] || STATUS.absent;
  return <span className={`attendance-status attendance-status-${config.tone}`}><i />{config.label}</span>;
}

function SummaryCard({ icon: Icon, label, value, tint }) {
  return <article className="attendance-summary-card"><span className={`attendance-summary-icon attendance-icon-${tint}`}><Icon size={18} /></span><div><small>{label}</small><strong>{value}</strong></div></article>;
}

function EmployeeMark({ employee }) {
  const initials = employee.name?.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase() || 'T';
  return <span className="attendance-avatar" style={{ '--avatar-color': employee.avatar_color || '#786cf0' }}>{initials}</span>;
}

function time(value) {
  if (!value) return '—';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? '—' : format(parsed, 'h:mm a');
}

export default function AttendanceDashboard() {
  const [view, setView] = useState('live');
  const [live, setLive] = useState([]);
  const [report, setReport] = useState(null);
  const [date, setDate] = useState(TODAY);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [lastUpdate, setLastUpdate] = useState(null);

  const loadData = useCallback(async (quiet = false) => {
    if (quiet) setRefreshing(true); else setLoading(true);
    setError('');
    try {
      if (view === 'live') {
        setLive(await getLiveAttendance());
        setLastUpdate(new Date());
      } else {
        setReport(await getAttendanceReport(date));
      }
    } catch (err) {
      setError(err.response?.data?.detail || 'Attendance data could not be loaded. Check the server and try again.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [view, date]);

  useEffect(() => { loadData(); }, [loadData]);
  useEffect(() => {
    if (view !== 'live') return undefined;
    const interval = setInterval(() => loadData(true), 30000);
    return () => clearInterval(interval);
  }, [view, loadData]);

  const filteredLive = useMemo(() => live.filter(employee => {
    const search = query.trim().toLowerCase();
    return !search || employee.name?.toLowerCase().includes(search) || employee.department?.toLowerCase().includes(search);
  }), [live, query]);
  const filteredReport = useMemo(() => (report?.employees || []).filter(employee => {
    const search = query.trim().toLowerCase();
    return !search || employee.name?.toLowerCase().includes(search) || employee.department?.toLowerCase().includes(search);
  }), [report, query]);

  const working = live.filter(employee => employee.current_status === 'checked_in').length;
  const breaks = live.filter(employee => ['tea_break', 'emergency_break'].includes(employee.current_status)).length;
  const ended = live.filter(employee => employee.current_status === 'checked_out').length;
  const absent = live.filter(employee => employee.current_status === 'absent').length;

  return <section className="attendance-page page-enter">
    <header className="attendance-heading"><div><span className="eyebrow">People operations</span><h1>Attendance</h1><p>See who’s working today or review attendance for a past date.</p></div><button className="button button-quiet attendance-refresh" onClick={() => loadData(true)} disabled={refreshing}><RefreshCw size={15} className={refreshing ? 'spin' : ''} /> Refresh</button></header>

    <div className="attendance-toolbar">
      <div className="attendance-tabs" role="tablist" aria-label="Attendance view">
        <button className={view === 'live' ? 'active' : ''} role="tab" aria-selected={view === 'live'} onClick={() => { setView('live'); setQuery(''); }}><Activity size={15} /> Live status</button>
        <button className={view === 'report' ? 'active' : ''} role="tab" aria-selected={view === 'report'} onClick={() => { setView('report'); setQuery(''); }}><CalendarDays size={15} /> Daily report</button>
      </div>
      <div className="attendance-controls">
        {view === 'report' && <label className="attendance-date">Date<input type="date" value={date} max={TODAY} onChange={event => setDate(event.target.value || TODAY)} /></label>}
        <label className="attendance-search"><Search size={15} /><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Find an employee" aria-label="Find an employee" /></label>
      </div>
    </div>

    {error && <div className="attendance-alert" role="alert">{error}<button onClick={() => loadData()}>Try again</button></div>}
    {loading ? <div className="attendance-loading"><Loader2 size={22} className="spin" /> Loading attendance…</div> : view === 'live' ? <>
      <div className="attendance-context"><div><strong>Today’s team</strong><span>{lastUpdate ? `Updated at ${format(lastUpdate, 'h:mm a')} · refreshes every 30 seconds` : 'Live attendance'}</span></div><span className="attendance-live-pill"><i /> Live</span></div>
      <div className="attendance-summary-grid">
        <SummaryCard icon={Users} label="Team members" value={live.length} tint="violet" />
        <SummaryCard icon={CheckCircle} label="Working now" value={working} tint="green" />
        <SummaryCard icon={Coffee} label="On break" value={breaks} tint="blue" />
        <SummaryCard icon={Clock3} label="Shift ended" value={ended} tint="gray" />
        <SummaryCard icon={XCircle} label="Absent" value={absent} tint="red" />
      </div>
      <div className="attendance-list-card"><div className="attendance-list-heading"><div><h2>Team status</h2><p>{filteredLive.length} {filteredLive.length === 1 ? 'person' : 'people'}</p></div></div>
        {filteredLive.length === 0 ? <div className="attendance-empty">{live.length ? 'No employees match your search.' : 'No attendance records are available yet.'}</div> : <div className="attendance-people-list">{filteredLive.map(employee => <article className="attendance-person-row" key={employee.id}><EmployeeMark employee={employee} /><div className="attendance-person-main"><strong>{employee.name}</strong><small>{employee.department || 'Team member'}</small></div><div className="attendance-time-block"><small>Check in</small><span>{time(employee.check_in)}</span></div><div className="attendance-time-block attendance-checkout"><small>Check out</small><span>{time(employee.check_out)}</span></div><div className="attendance-hours">{employee.hours_so_far ? `${Number(employee.hours_so_far).toFixed(1)} h` : '—'}</div><StatusBadge status={employee.current_status} /></article>)}</div>}
      </div>
    </> : <>
      <div className="attendance-context"><div><strong>{date === TODAY ? 'Today’s report' : format(parseISO(date), 'EEEE, MMM d, yyyy')}</strong><span>Check-in and shift details by employee</span></div><span className="attendance-report-pill">Daily summary</span></div>
      {report && <>
        <div className="attendance-summary-grid attendance-report-summary">
          <SummaryCard icon={Users} label="Team members" value={report.summary.total} tint="violet" />
          <SummaryCard icon={CheckCircle} label="Present" value={report.summary.present} tint="green" />
          <SummaryCard icon={Clock3} label="Late" value={report.summary.late} tint="amber" />
          <SummaryCard icon={Activity} label="Half day" value={report.summary.half_day} tint="blue" />
          <SummaryCard icon={XCircle} label="Absent" value={report.summary.absent} tint="red" />
        </div>
        <div className="attendance-list-card"><div className="attendance-list-heading"><div><h2>Attendance details</h2><p>{filteredReport.length} {filteredReport.length === 1 ? 'person' : 'people'}</p></div></div>
          {filteredReport.length === 0 ? <div className="attendance-empty">{report.employees?.length ? 'No employees match your search.' : 'No employees are available for this date.'}</div> : <div className="attendance-table-wrap"><table className="attendance-table"><thead><tr><th>Employee</th><th>Check in</th><th>Check out</th><th>Hours</th><th>Status</th></tr></thead><tbody>{filteredReport.map(employee => <tr key={employee.id}><td><span className="attendance-table-person"><EmployeeMark employee={employee} /><span><strong>{employee.name}</strong><small>{employee.department || 'Team member'}</small></span></span></td><td>{time(employee.check_in)}</td><td>{time(employee.check_out)}</td><td>{employee.total_hours ? `${Number(employee.total_hours).toFixed(1)} h` : '—'}</td><td><StatusBadge status={employee.status} /></td></tr>)}</tbody></table></div>}
        </div>
      </>}
    </>}
  </section>;
}
