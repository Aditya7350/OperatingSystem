import { useEffect, useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import { getRecentEmployeeNotes } from '../../lib/api';
import { useSocket } from '../../hooks/useSocket';

const statusStyles = {
  completed: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
  in_progress: 'bg-blue-500/15 text-blue-400 border-blue-500/30',
};

function statusLabel(status) {
  return (status || 'updated').replaceAll('_', ' ');
}

export default function EmployeeUpdates() {
  const [updates, setUpdates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [hasNew, setHasNew] = useState(false);
  const socket = useSocket();

  useEffect(() => {
    getRecentEmployeeNotes()
      .then(setUpdates)
      .catch((error) => console.error('Failed to load employee updates', error))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!socket) return undefined;

    const handleUpdate = (update) => {
      setUpdates((current) => [
        update,
        ...current.filter((item) => item.id !== update.id),
      ].slice(0, 20));
      setHasNew(true);
    };

    socket.on('assignment:note_update', handleUpdate);
    return () => socket.off('assignment:note_update', handleUpdate);
  }, [socket]);

  return (
    <div className="card p-5">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-sm font-semibold text-gray-300 uppercase tracking-wider">
            Employee Updates
          </h2>
          <p className="text-xs text-gray-500 mt-1">Notes and task completion progress</p>
        </div>
        {hasNew && (
          <button
            type="button"
            onClick={() => setHasNew(false)}
            className="flex items-center gap-1.5 text-xs text-emerald-400"
          >
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            New update
          </button>
        )}
      </div>

      {loading ? (
        <p className="py-6 text-center text-sm text-gray-600">Loading updates...</p>
      ) : updates.length === 0 ? (
        <p className="py-6 text-center text-sm text-gray-600">No employee updates yet.</p>
      ) : (
        <div className="space-y-3 max-h-96 overflow-y-auto">
          {updates.map((update) => (
            <div key={`${update.id}-${update.updated_at}`} className="border border-gray-800 rounded-lg p-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm text-white truncate">{update.employee_name}</p>
                  <p className="text-xs text-gray-500 truncate">{update.title}</p>
                </div>
                <span className={`text-[10px] px-2 py-0.5 rounded border whitespace-nowrap ${statusStyles[update.status] || 'bg-gray-500/15 text-gray-400 border-gray-500/30'}`}>
                  {statusLabel(update.status)}
                </span>
              </div>
              <p className="text-sm text-gray-300 mt-2 whitespace-pre-wrap break-words">{update.notes}</p>
              {update.description && (
                <p className="text-xs text-gray-500 mt-2 whitespace-pre-wrap break-words">
                  Description: {update.description}
                </p>
              )}
              <p className="text-[11px] text-gray-600 mt-2">
                {formatDistanceToNow(new Date(update.updated_at), { addSuffix: true })}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
