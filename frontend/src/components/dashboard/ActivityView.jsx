import { useStore } from '../../store/useStore';
import { AGENT_CONFIG } from '../../lib/constants';
import { format } from 'date-fns';

const EVENT_ICON = {
  task_created:   '📋',
  task_approved:  '✅',
  task_rejected:  '❌',
  task_started:   '▶️',
  task_completed: '🏁',
  task_failed:    '💥',
  agent_message:  '💬',
  inter_agent_call: '🔗',
};

export default function ActivityView() {
  const { activityLogs } = useStore();

  return (
    <div className="max-w-3xl mx-auto space-y-4">
      <h1 className="text-lg font-semibold text-white">Activity Log</h1>

      <div className="card divide-y divide-gray-800">
        {activityLogs.map(log => {
          const cfg = AGENT_CONFIG[log.agent_role];
          return (
            <div key={log.id} className="flex items-start gap-3 px-4 py-3">
              <span className="text-lg leading-none mt-0.5">{EVENT_ICON[log.event_type] || '📌'}</span>
              <div className="flex-1 min-w-0">
                <p className="text-sm text-gray-200">{log.description}</p>
                <p className="text-xs text-gray-600 mt-0.5">
                  {cfg?.emoji} {log.agent_name || 'System'} · {format(new Date(log.created_at), 'MMM d, HH:mm:ss')}
                </p>
              </div>
              <span className="text-xs text-gray-600 hidden sm:block whitespace-nowrap">
                {log.event_type.replace(/_/g, ' ')}
              </span>
            </div>
          );
        })}
        {activityLogs.length === 0 && (
          <p className="px-4 py-12 text-center text-gray-600 text-sm">No activity yet</p>
        )}
      </div>
    </div>
  );
}
