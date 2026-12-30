import { useState, useEffect } from 'react';
import { UserCheck, UserX, Loader2, Clock } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import axios from 'axios';

export default function PendingApprovals() {
  const [pending,  setPending]  = useState([]);
  const [loading,  setLoading]  = useState(true);
  const [actioning, setActioning] = useState('');

  async function load() {
    try {
      const r = await axios.get('/api/auth/pending', {
        headers: { Authorization: `Bearer ${localStorage.getItem('bos_token')}` }
      });
      setPending(r.data);
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  }

  useEffect(() => { load(); }, []);

  async function approve(id) {
    setActioning(id);
    try {
      await axios.put(`/api/auth/approve/${id}`, {}, {
        headers: { Authorization: `Bearer ${localStorage.getItem('bos_token')}` }
      });
      setPending(p => p.filter(u => u.id !== id));
    } catch (err) { alert(err.response?.data?.error || 'Failed to approve'); }
    finally { setActioning(''); }
  }

  async function reject(id, name) {
    if (!confirm(`Reject ${name}'s registration?`)) return;
    setActioning(id);
    try {
      await axios.put(`/api/auth/reject/${id}`, {}, {
        headers: { Authorization: `Bearer ${localStorage.getItem('bos_token')}` }
      });
      setPending(p => p.filter(u => u.id !== id));
    } catch (err) { alert('Failed to reject'); }
    finally { setActioning(''); }
  }

  if (loading) return (
    <div className="flex justify-center py-6">
      <Loader2 size={20} className="animate-spin text-gray-600" />
    </div>
  );

  if (!pending.length) return (
    <div className="card p-4 text-center text-gray-600 text-sm">
      No pending registrations
    </div>
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Clock size={16} className="text-amber-400" />
        <p className="text-sm font-medium text-white">{pending.length} pending approval{pending.length > 1 ? 's' : ''}</p>
      </div>

      {pending.map(user => (
        <div key={user.id} className="card p-4 border-amber-500/20">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-full flex items-center justify-center text-white text-sm font-bold flex-shrink-0"
              style={{ background: user.avatar_color || '#6D28D9' }}>
              {user.name.charAt(0).toUpperCase()}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-white">{user.name}</p>
              <p className="text-xs text-gray-500">{user.email}</p>
              <div className="flex gap-3 mt-1 text-xs text-gray-500">
                <span>📱 {user.phone}</span>
                <span>🏢 {user.department}</span>
                {user.position && <span>{user.position}</span>}
                <span>⏰ {formatDistanceToNow(new Date(user.created_at), { addSuffix: true })}</span>
              </div>
            </div>
            <div className="flex gap-2 flex-shrink-0">
              <button
                onClick={() => approve(user.id)}
                disabled={actioning === user.id}
                className="btn-success text-xs flex items-center gap-1.5 px-3 py-1.5"
              >
                {actioning === user.id
                  ? <Loader2 size={12} className="animate-spin" />
                  : <UserCheck size={12} />}
                Approve
              </button>
              <button
                onClick={() => reject(user.id, user.name)}
                disabled={actioning === user.id}
                className="btn-danger text-xs flex items-center gap-1.5 px-3 py-1.5"
              >
                <UserX size={12} /> Reject
              </button>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
