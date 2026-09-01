import { useNavigate } from 'react-router-dom';
import { useStore } from '../../store/useStore';
import { AGENT_CONFIG, STATUS_CONFIG, TASK_STATUS_CONFIG } from '../../lib/constants';
import { formatDistanceToNow } from 'date-fns';
import { CheckCircle, Clock, AlertCircle, TrendingUp } from 'lucide-react';
import OrchestrationPanel from '../admin/OrchestrationPanel';
import LiveWarRoom from '../admin/LiveWarRoom';
import EmployeeUpdates from '../admin/EmployeeUpdates';

function StatCard({ icon: Icon, label, value, color }) {
  return (
    <div className="card p-4 flex items-center gap-4">
      <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${color}`}>
        <Icon size={20} />
      </div>
      <div>
        <p className="text-2xl font-semibold text-white">{value}</p>
        <p className="text-xs text-gray-500">{label}</p>
      </div>
    </div>
  );
}

function AgentCard({ agent }) {
  const navigate = useNavigate();
  const cfg    = AGENT_CONFIG[agent.role] || AGENT_CONFIG.ceo;
  const status = STATUS_CONFIG[agent.status] || STATUS_CONFIG.idle;

  return (
    <div
      onClick={() => navigate(`/agents/${agent.id}`)}
      className={`card p-4 cursor-pointer hover:bg-gray-800 transition-all group border ${cfg.bgClass}`}
    >
      <div className="flex items-start justify-between mb-3">
        <div className="text-2xl">{cfg.emoji}</div>
        <div className="flex items-center gap-1.5">
          <span className={`w-2 h-2 rounded-full ${status.dotClass}`} />
          <span className="text-xs text-gray-400">{status.label}</span>
        </div>
      </div>
      <p className={`font-semibold text-sm mb-0.5 ${cfg.textClass}`}>{agent.name}</p>
      <p className="text-xs text-gray-500 mb-3">{cfg.label}</p>
      <div className="flex items-center justify-between text-xs text-gray-500">
        <span>{agent.completed_tasks || 0} done</span>
        {Number(agent.pending_tasks) > 0 && (
          <span className="bg-amber-500/20 text-amber-400 px-2 py-0.5 rounded-full">
            {agent.pending_tasks} pending
          </span>
        )}
      </div>
    </div>
  );
}

export default function DashboardHome() {
  const { agents, tasks, activityLogs } = useStore();

  const completed = tasks.filter(t => t.status === 'completed').length;
  const pending   = tasks.filter(t => t.status === 'pending_approval').length;
  const active    = tasks.filter(t => t.status === 'in_progress').length;
  const working   = agents.filter(a => a.status === 'working').length;

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard icon={TrendingUp}   label="Active Agents"     value={`${working}/${agents.length}`} color="bg-violet-500/10 text-violet-400" />
        <StatCard icon={Clock}        label="Awaiting Approval" value={pending}   color="bg-amber-500/10 text-amber-400" />
        <StatCard icon={AlertCircle}  label="In Progress"       value={active}    color="bg-blue-500/10 text-blue-400" />
        <StatCard icon={CheckCircle}  label="Tasks Completed"   value={completed} color="bg-emerald-500/10 text-emerald-400" />
      </div>

      <EmployeeUpdates />

      {/* Agent Grid */}
      <div>
        <h2 className="text-sm font-semibold text-gray-400 uppercase tracking-wider mb-3">Department Agents</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {agents.map(a => <AgentCard key={a.id} agent={a} />)}
        </div>
      </div>

      {/* Recent Activity */}
      <div>
        <h2 className="text-sm font-semibold text-gray-400 uppercase tracking-wider mb-3">Recent Activity</h2>
        <div className="card divide-y divide-gray-800">
          {activityLogs.slice(0, 8).map(log => (
            <div key={log.id} className="flex items-start gap-3 px-4 py-3">
              <span className="text-lg leading-none mt-0.5">
                {AGENT_CONFIG[log.agent_role]?.emoji || '🤖'}
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-sm text-gray-300 truncate">{log.description}</p>
                <p className="text-xs text-gray-600 mt-0.5">
                  {log.agent_name} · {formatDistanceToNow(new Date(log.created_at), { addSuffix: true })}
                </p>
              </div>
            </div>
          ))}
          {activityLogs.length === 0 && (
            <p className="px-4 py-8 text-center text-gray-600 text-sm">No activity yet. Give the CEO a goal above ↑</p>
          )}
        </div>
      </div>
    </div>
  );
}
