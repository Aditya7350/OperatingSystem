import { useState, useEffect } from 'react';
import { Users, Clock, CheckCircle, XCircle, AlertCircle, Calendar, Loader2, RefreshCw } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import axios from 'axios';

function authHeaders() {
  return { Authorization: `Bearer ${localStorage.getItem('bos_token')}` };
}

const STATUS_CONFIG = {
  present:     { label: 'Present',    cls: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20', dot: 'bg-emerald-400' },
  late:        { label: 'Late',       cls: 'bg-amber-500/10 text-amber-400 border-amber-500/20',   dot: 'bg-amber-400' },
  half_day:    { label: 'Half Day',   cls: 'bg-blue-500/10 text-blue-400 border-blue-500/20',     dot: 'bg-blue-400' },
  absent:      { label: 'Absent',     cls: 'bg-red-500/10 text-red-400 border-red-500/20',        dot: 'bg-red-400' },
  checked_in:  { label: 'Working',    cls: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20', dot: 'bg-emerald-400 status-dot-working' },
  checked_out: { label: 'Left',       cls: 'bg-gray-500/10 text-gray-400 border-gray-500/20',     dot: 'bg-gray-500' },
};

function StatCard({ icon: Icon, label, value, color }) {
  return (
    <div className="card p-4 flex items-center gap-3">
      <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${color}`}>
        <Icon size={18} />
      </div>
      <div>
        <p className="text-2xl font-bold text-white">{value}</p>
        <p className="text-xs text-gray-500">{label}</p>
      </div>
    </div>
  );
}

export default function AttendanceDashboard() {
  const [tab,       setTab]       = useState('live');
  const [live,      setLive]      = useState([]);
  const [report,    setReport]    = useState(null);
  const [date,      setDate]      = useState(new Date().toISOString().split('T')[0]);
  const [loading,   setLoading]   = useState(true);
  const [lastUpdate, setLastUpdate] = useState(new Date());

  useEffect(() => {
    loadData();
    // Auto-refresh live view every 30 seconds
    const interval = setInterval(() => {
      if (tab === 'live') loadLive();
    }, 30000);
    return () => clearInterval(interval);
  }, [tab, date]);

  async function loadData() {
    setLoading(true);
    if (tab === 'live') await loadLive();
    else await loadReport();
    setLoading(false);
  }

  async function loadLive() {
    try {
      const r = await axios.get('/api/attendance/live', { headers: authHeaders() });
      setLive(r.data);
      setLastUpdate(new Date());
    } catch (err) { console.error(err); }
  }

  async function loadReport() {
    try {
      const r = await axios.get(`/api/attendance/report?date=${date}`, { headers: authHeaders() });
      setReport(r.data);
    } catch (err) { console.error(err); }
  }

  const checkedInNow = live.filter(e => e.current_status === 'checked_in').length;
  const checkedOut   = live.filter(e => e.current_status === 'checked_out').length;
  const absent       = live.filter(e => e.current_status === 'absent').length;

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold text-white">Attendance</h1>
        <button onClick={loadData} className="btn-secondary text-xs flex items-center gap-2">
          <RefreshCw size={12} /> Refresh
        </button>
      </div>

      {/* Tabs */}
      <div className="flex gap-2">
        {[
          { key: 'live',   label: '🟢 Live Status' },
          { key: 'report', label: '📊 Daily Report' },
        ].map(t => (
          <button key={t.key} onClick={() => setTab(t.key)}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
              tab === t.key ? 'bg-violet-600 text-white' : 'bg-gray-800 text-gray-400 hover:text-gray-200'
            }`}>
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 size={24} className="animate-spin text-gray-600" />
        </div>
      ) : tab === 'live' ? (
        <>
          {/* Live stats */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <StatCard icon={Users}       label="Total Employees" value={live.length}    color="bg-gray-700 text-gray-300" />
            <StatCard icon={CheckCircle} label="Working Now"     value={checkedInNow}  color="bg-emerald-500/10 text-emerald-400" />
            <StatCard icon={Clock}       label="Checked Out"     value={checkedOut}    color="bg-blue-500/10 text-blue-400" />
            <StatCard icon={XCircle}     label="Absent"          value={absent}        color="bg-red-500/10 text-red-400" />
          </div>

          <p className="text-xs text-gray-600">Last updated: {format(lastUpdate, 'hh:mm:ss a')} · Auto-refreshes every 30s</p>

          {/* Live employee list */}
          <div className="card divide-y divide-gray-800">
            {live.map(emp => {
              const sc = STATUS_CONFIG[emp.current_status] || STATUS_CONFIG.absent;
              return (
                <div key={emp.id} className="flex items-center gap-3 px-4 py-3">
                  {/* Avatar */}
                  <div className="w-9 h-9 rounded-full flex items-center justify-center text-white text-sm font-bold flex-shrink-0"
                    style={{ background: emp.avatar_color || '#6D28D9' }}>
                    {emp.name.charAt(0).toUpperCase()}
                  </div>
                  {/* Info */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-medium text-white truncate">{emp.name}</p>
                      <span className={`w-2 h-2 rounded-full flex-shrink-0 ${sc.dot}`} />
                    </div>
                    <p className="text-xs text-gray-500">{emp.department}</p>
                  </div>
                  {/* Times */}
                  <div className="hidden sm:flex items-center gap-4 text-xs text-gray-500">
                    {emp.check_in && (
                      <span>In: {format(new Date(emp.check_in), 'hh:mm a')}</span>
                    )}
                    {emp.check_out && (
                      <span>Out: {format(new Date(emp.check_out), 'hh:mm a')}</span>
                    )}
                    {emp.hours_so_far && (
                      <span className="text-violet-400">{Number(emp.hours_so_far).toFixed(1)}h</span>
                    )}
                  </div>
                  {/* Status badge */}
                  <span className={`badge border text-xs flex-shrink-0 ${sc.cls}`}>{sc.label}</span>
                </div>
              );
            })}
            {live.length === 0 && (
              <p className="px-4 py-12 text-center text-gray-600 text-sm">No employees found</p>
            )}
          </div>
        </>
      ) : (
        <>
          {/* Date picker */}
          <div className="flex items-center gap-3">
            <input type="date" value={date} onChange={e => setDate(e.target.value)}
              className="input text-sm" max={new Date().toISOString().split('T')[0]} />
            <button onClick={loadReport} className="btn-primary text-sm">Load Report</button>
          </div>

          {report && (
            <>
              {/* Summary stats */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <StatCard icon={Users}       label="Total"    value={report.summary.total}    color="bg-gray-700 text-gray-300" />
                <StatCard icon={CheckCircle} label="Present"  value={report.summary.present}  color="bg-emerald-500/10 text-emerald-400" />
                <StatCard icon={AlertCircle} label="Late"     value={report.summary.late}     color="bg-amber-500/10 text-amber-400" />
                <StatCard icon={Clock}       label="Half Day" value={report.summary.half_day} color="bg-blue-500/10 text-blue-400" />
                <StatCard icon={XCircle}     label="Absent"   value={report.summary.absent}   color="bg-red-500/10 text-red-400" />
              </div>

              {/* Report table */}
              <div className="card divide-y divide-gray-800">
                <div className="grid grid-cols-5 px-4 py-2 text-xs font-medium text-gray-500 uppercase tracking-wider">
                  <span className="col-span-2">Employee</span>
                  <span>Check In</span>
                  <span>Check Out</span>
                  <span>Status</span>
                </div>
                {report.employees.map(emp => {
                  const sc = STATUS_CONFIG[emp.status] || STATUS_CONFIG.absent;
                  return (
                    <div key={emp.id} className="grid grid-cols-5 px-4 py-3 items-center">
                      <div className="col-span-2 flex items-center gap-2">
                        <div className="w-7 h-7 rounded-full flex items-center justify-center text-white text-xs font-bold"
                          style={{ background: emp.avatar_color || '#6D28D9' }}>
                          {emp.name.charAt(0)}
                        </div>
                        <div>
                          <p className="text-sm text-white">{emp.name}</p>
                          <p className="text-xs text-gray-500">{emp.department}</p>
                        </div>
                      </div>
                      <span className="text-sm text-gray-300">
                        {emp.check_in ? format(new Date(emp.check_in), 'hh:mm a') : '—'}
                      </span>
                      <span className="text-sm text-gray-300">
                        {emp.check_out ? format(new Date(emp.check_out), 'hh:mm a') : '—'}
                        {emp.total_hours ? <span className="text-xs text-violet-400 ml-1">({emp.total_hours}h)</span> : ''}
                      </span>
                      <span className={`badge border text-xs w-fit ${sc.cls}`}>{sc.label}</span>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
