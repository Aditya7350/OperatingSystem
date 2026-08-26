// ============================================================
// SyncContactsButton.jsx — "Sync Employees to WATI" button
// Add this to your WhatsAppSettings.jsx page
// ============================================================
import { useState } from 'react';
import { RefreshCw, CheckCircle, XCircle } from 'lucide-react';
import { api } from '../../lib/api';

export default function SyncContactsButton() {
  const [syncing, setSyncing] = useState(false);
  const [result, setResult] = useState(null);

  async function handleSync() {
    setSyncing(true);
    setResult(null);
    try {
      const { data } = await api.post('/api/whatsapp/sync-contacts');
      setResult(data);
    } catch (err) {
      setResult({
        message: 'Sync failed: ' + (err.response?.data?.detail || err.message),
        synced_count: 0,
        failed_count: 0,
      });
    } finally {
      setSyncing(false);
    }
  }

  return (
    <div className="card p-4">
      <div className="flex items-center justify-between mb-3">
        <div>
          <h3 className="text-sm font-semibold text-white">Sync Employees to WATI</h3>
          <p className="text-xs text-gray-500 mt-1">
            Required once so task notifications can reach employees on WhatsApp
          </p>
        </div>
        <button
          onClick={handleSync}
          disabled={syncing}
          className="btn-primary text-sm flex items-center gap-2 whitespace-nowrap"
        >
          <RefreshCw size={14} className={syncing ? 'animate-spin' : ''} />
          {syncing ? 'Syncing...' : 'Sync Now'}
        </button>
      </div>

      {result && (
        <div className="mt-3 p-3 bg-gray-950 rounded-lg text-sm">
          <p className="text-white font-medium mb-2">{result.message}</p>
          {result.synced?.length > 0 && (
            <div className="space-y-1 mb-2">
              {result.synced.map((c, i) => (
                <div key={i} className="flex items-center gap-2 text-xs text-emerald-400">
                  <CheckCircle size={12} /> {c.name} ({c.phone})
                </div>
              ))}
            </div>
          )}
          {result.failed?.length > 0 && (
            <div className="space-y-1">
              {result.failed.map((c, i) => (
                <div key={i} className="flex items-center gap-2 text-xs text-red-400">
                  <XCircle size={12} /> {c.name} ({c.phone}) — {c.error || 'failed'}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}