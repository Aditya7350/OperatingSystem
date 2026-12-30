import { useCallback, useEffect, useState } from 'react';
import { BadgeCheck, CircleDollarSign, Download, Loader2, RefreshCw, Wallet } from 'lucide-react';
import { exportPayroll, finalizePayroll, generatePayroll, getPayrollReport } from '../../lib/api';

const thisMonth = new Date().toISOString().slice(0, 7);
const money = (value) => new Intl.NumberFormat(undefined, { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(Number(value || 0));

export default function PayrollView() {
  const [month, setMonth] = useState(thisMonth);
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true); setError('');
    try { const result = await getPayrollReport(month); setRecords(result.records || []); }
    catch (err) { setError(err.response?.data?.detail || 'Could not load payroll records. Check the server connection and try again.'); }
    finally { setLoading(false); }
  }, [month]);
  useEffect(() => { refresh(); }, [refresh]);

  async function handleGenerate() {
    setBusy(true); setError(''); setMessage('');
    try { const result = await generatePayroll(month); setMessage(`${result.generated} payroll record${result.generated === 1 ? '' : 's'} generated.`); await refresh(); }
    catch (err) { setError(err.response?.data?.detail || 'Payroll could not be generated.'); }
    finally { setBusy(false); }
  }
  async function handleFinalize(id) {
    setBusy(true); setError('');
    try { await finalizePayroll(id); await refresh(); }
    catch (err) { setError(err.response?.data?.detail || 'This payroll record could not be finalized.'); }
    finally { setBusy(false); }
  }
  async function handleExport() {
    setBusy(true); setError('');
    try {
      const result = await exportPayroll(month);
      const rows = result.data || [];
      if (!rows.length) { setMessage('There are no payroll records to export for this month.'); return; }
      const headers = Object.keys(rows[0]);
      const csv = [headers.join(','), ...rows.map(row => headers.map(key => `"${String(row[key] ?? '').replaceAll('"', '""')}"`).join(','))].join('\r\n');
      const link = document.createElement('a'); link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); link.download = `payroll-${month}.csv`; link.click(); URL.revokeObjectURL(link.href);
    } catch (err) { setError(err.response?.data?.detail || 'Payroll export failed.'); }
    finally { setBusy(false); }
  }

  const finalized = records.filter(row => row.status === 'finalized').length;
  const payable = records.reduce((sum, row) => sum + Number(row.payable_days || 0), 0);

  return <section className="page-enter payroll-page">
    <div className="page-heading"><div><span className="eyebrow">People operations</span><h1>Payroll</h1><p>Review attendance and payable days before finalizing monthly payroll.</p></div><label className="month-picker">Pay period<input type="month" value={month} onChange={e => setMonth(e.target.value)} /></label></div>
    <div className="payroll-note"><CircleDollarSign size={19} /><p><strong>Payroll is attendance based.</strong> This workspace calculates payable days and hours. Add each employee’s salary and your tax, deductions, and payment provider rules before using it to calculate take-home pay.</p></div>
    {error && <div className="inline-alert" role="alert">{error}</div>}{message && <div className="inline-success" role="status">{message}</div>}
    <div className="payroll-stats"><article className="surface-card payroll-stat"><span className="metric-icon metric-violet"><Wallet size={19} /></span><div><small>Team records</small><strong>{records.length}</strong></div></article><article className="surface-card payroll-stat"><span className="metric-icon metric-green"><BadgeCheck size={19} /></span><div><small>Finalized</small><strong>{finalized}</strong></div></article><article className="surface-card payroll-stat"><span className="metric-icon metric-blue"><CircleDollarSign size={19} /></span><div><small>Total payable days</small><strong>{payable.toFixed(1)}</strong></div></article></div>
    <div className="surface-card payroll-table-card">
      <div className="section-toolbar"><div><h2>Employee payroll</h2><p>Attendance and leave totals for {month}</p></div><div className="toolbar-actions"><button className="button button-quiet" disabled={busy} onClick={handleExport}><Download size={16} /> Export CSV</button><button className="button button-primary" disabled={busy} onClick={handleGenerate}>{busy ? <Loader2 size={16} className="spin" /> : <RefreshCw size={16} />} Generate records</button></div></div>
      <div className="table-scroll"><table className="data-table"><thead><tr><th>Employee</th><th>Working days</th><th>Present</th><th>Leave</th><th>Absent</th><th>Hours</th><th>Payable</th><th>Status</th><th /></tr></thead><tbody>
      {loading ? <tr><td colSpan="9" className="table-message"><Loader2 size={18} className="spin" /> Loading payroll…</td></tr> : records.length === 0 ? <tr><td colSpan="9" className="table-message">No payroll records for this period. Generate records after attendance has been reviewed.</td></tr> : records.map(row => <tr key={row.id}><td><strong>{row.name}</strong><small>{row.department || 'Team member'}</small></td><td>{row.total_working_days}</td><td>{row.present_days}</td><td>{row.leave_days}</td><td>{row.absent_days}</td><td>{Number(row.total_hours_worked || 0).toFixed(1)} h</td><td><strong>{Number(row.payable_days || 0).toFixed(1)} days</strong></td><td><span className={`status-pill ${row.status === 'finalized' ? 'status-done' : 'status-pending'}`}>{row.status || 'draft'}</span></td><td>{row.status !== 'finalized' && <button className="button button-small" disabled={busy} onClick={() => handleFinalize(row.id)}>Finalize</button>}</td></tr>)}
      </tbody></table></div>
    </div>
  </section>;
}
