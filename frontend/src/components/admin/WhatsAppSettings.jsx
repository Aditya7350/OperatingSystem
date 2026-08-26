import { useState, useEffect } from 'react';
import { MessageCircle, CheckCircle, AlertCircle, Send, Loader2, Bell, Clock } from 'lucide-react';
import api from '../../lib/api';
import SyncContactsButton from './SyncContactsButton';

export default function WhatsAppSettings() {
  const [status,  setStatus]  = useState(null);
  const [phone,   setPhone]   = useState('');
  const [testing, setTesting] = useState(false);
  const [sending, setSending] = useState('');
  const [result,  setResult]  = useState('');

  useEffect(() => {
    api.get('/api/whatsapp/status').then(r => setStatus(r.data)).catch(() => {});
  }, []);

  async function handleTest() {
    if (!phone) return;
    setTesting(true); setResult('');
    try {
      const r = await api.post('/api/whatsapp/test', { phone });
      setResult(r.data.success ? '✅ Test message sent! Check your WhatsApp.' : '❌ Failed to send.');
    } catch { setResult('❌ Error — check WATI credentials in .env'); }
    finally { setTesting(false); }
  }

  async function handleDigest() {
    setSending('digest');
    try {
      await api.post('/api/whatsapp/digest');
      setResult('✅ Morning digest sent to all admins!');
    } catch { setResult('❌ Failed to send digest'); }
    finally { setSending(''); }
  }

  async function handleOverdue() {
    setSending('overdue');
    try {
      await api.post('/api/whatsapp/overdue');
      setResult('✅ Overdue alert sent!');
    } catch { setResult('❌ Failed to send alert'); }
    finally { setSending(''); }
  }

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <h1 className="text-lg font-semibold text-white flex items-center gap-2">
        <MessageCircle size={20} className="text-green-400" /> WhatsApp Notifications
      </h1>

      {/* Status */}
      <div className="card p-4">
        <div className="flex items-center gap-3 mb-3">
          {status?.configured
            ? <CheckCircle size={18} className="text-emerald-400" />
            : <AlertCircle size={18} className="text-amber-400" />}
          <p className="text-sm font-medium text-white">
            {status?.configured ? 'WATI connected' : 'WATI not configured'}
          </p>
        </div>

        {!status?.configured && (
          <div className="bg-amber-500/10 border border-amber-500/20 rounded-lg p-3 text-xs text-amber-400 space-y-1">
            <p className="font-medium">Add these to backend/.env:</p>
            <p className="font-mono">WATI_API_ENDPOINT=https://live-mt-server.wati.io/xxxxx</p>
            <p className="font-mono">WATI_ACCESS_TOKEN=your_bearer_token</p>
            <p className="mt-2">Get credentials from your <span className="underline">WATI dashboard → API Docs</span></p>
          </div>
        )}

        {status?.configured && (
          <p className="text-xs text-gray-500">{status.tip}</p>
        )}
      </div>

      {/* Sync employees to WATI */}
      <SyncContactsButton />

      {/* Setup instructions */}
      <div className="card p-4">
        <p className="text-sm font-medium text-white mb-3">Employee setup (one time per employee)</p>
        <div className="space-y-2 text-xs text-gray-400">
          <div className="flex gap-2"><span className="text-violet-400 font-mono w-5">1.</span><span>Click "Sync Now" above to add all employees as WATI contacts</span></div>
          <div className="flex gap-2"><span className="text-violet-400 font-mono w-5">2.</span><span>Make sure each employee's phone number is correct in Team → edit employee</span></div>
          <div className="flex gap-2"><span className="text-violet-400 font-mono w-5">3.</span><span>Done — they'll get WhatsApp notifications for every task assigned</span></div>
        </div>
      </div>

      {/* Test message */}
      <div className="card p-4 space-y-3">
        <p className="text-sm font-medium text-white">Send test message</p>
        <div className="flex gap-2">
          <input
            value={phone} onChange={e => setPhone(e.target.value)}
            className="input flex-1 text-sm" placeholder="9876543210 (10-digit Indian number)"
          />
          <button onClick={handleTest} disabled={!phone || testing} className="btn-primary text-sm flex items-center gap-2">
            {testing ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
            {testing ? 'Sending...' : 'Test'}
          </button>
        </div>
        <p className="text-xs text-gray-500">Number must already be synced as a WATI contact (use "Sync Now" above first)</p>
      </div>

      {/* Manual triggers */}
      <div className="card p-4">
        <p className="text-sm font-medium text-white mb-3">Manual triggers</p>
        <div className="grid grid-cols-2 gap-3">
          <button onClick={handleDigest} disabled={!!sending} className="btn-secondary text-sm flex items-center justify-center gap-2 py-3">
            {sending === 'digest' ? <Loader2 size={14} className="animate-spin" /> : <Bell size={14} />}
            Send morning digest now
          </button>
          <button onClick={handleOverdue} disabled={!!sending} className="btn-secondary text-sm flex items-center justify-center gap-2 py-3">
            {sending === 'overdue' ? <Loader2 size={14} className="animate-spin" /> : <Clock size={14} />}
            Send overdue alert now
          </button>
        </div>
      </div>

      {/* Schedule info */}
      <div className="card p-4">
        <p className="text-sm font-medium text-white mb-3">Automatic schedule (IST)</p>
        <div className="space-y-2">
          {[
            { time: '9:00 AM', event: 'Morning digest → sent to all admins with today\'s task summary' },
            { time: 'On assign', event: 'Task notification → sent to employee when task is assigned' },
            { time: 'On complete', event: 'Completion alert → sent to admin when AI agent finishes a task' },
            { time: '6:00 PM', event: 'Overdue alert → sent to admin listing unfinished tasks' },
          ].map(s => (
            <div key={s.time} className="flex gap-3 text-sm">
              <span className="text-violet-400 font-mono text-xs w-20 flex-shrink-0 mt-0.5">{s.time}</span>
              <span className="text-gray-400 text-xs">{s.event}</span>
            </div>
          ))}
        </div>
      </div>

      {result && (
        <div className={`card p-3 text-sm text-center ${result.startsWith('✅') ? 'border-emerald-500/30 text-emerald-400' : 'border-red-500/30 text-red-400'}`}>
          {result}
        </div>
      )}
    </div>
  );
}