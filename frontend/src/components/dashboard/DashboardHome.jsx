import { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useStore } from '../../store/useStore';
import { AGENT_CONFIG, STATUS_CONFIG } from '../../lib/constants';
import { formatDistanceToNow } from 'date-fns';
import {
  CheckCircle, TrendingUp, Sparkles, Mail, Target, FileText, ArrowRight,
} from 'lucide-react';
import { getOrgSnapshot } from '../../lib/api';
import OrchestrationPanel from '../admin/OrchestrationPanel';
import LiveWarRoom from '../admin/LiveWarRoom';
import EmployeeUpdates from '../admin/EmployeeUpdates';

function StatCard({ icon: Icon, label, value, sub, color, to }) {
  const inner = (
    <div className="card card-interactive p-5 flex items-center gap-4">
      <div className={`w-11 h-11 rounded-2xl flex items-center justify-center flex-shrink-0 ${color}`}>
        <Icon size={19} />
      </div>
      <div className="min-w-0">
        <p className="text-2xl font-extrabold text-slate-900 leading-none tracking-tight">{value}</p>
        <p className="text-xs font-semibold text-slate-600 mt-1">{label}</p>
        {sub && <p className="text-[11px] text-slate-400 mt-0.5 truncate">{sub}</p>}
      </div>
    </div>
  );
  return to ? <Link to={to}>{inner}</Link> : inner;
}

function AgentCard({ agent }) {
  const navigate = useNavigate();
  const cfg = AGENT_CONFIG[agent.role] || AGENT_CONFIG.ceo;
  const status = STATUS_CONFIG[agent.status] || STATUS_CONFIG.idle;

  return (
    <div
      onClick={() => navigate(`/agents/${agent.id}`)}
      className="card card-interactive p-4 cursor-pointer group"
    >
      <div className="flex items-start justify-between mb-3">
        <div className="w-10 h-10 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-center text-lg group-hover:scale-105 transition-transform">
          {cfg.emoji}
        </div>
        <div className="flex items-center gap-1.5">
          <span className={`w-2 h-2 rounded-full ${status.dotClass}`} />
          <span className="text-[11px] font-medium text-slate-500">{status.label}</span>
        </div>
      </div>
      <p className={`font-bold text-sm mb-0.5 ${cfg.textClass}`}>{agent.name}</p>
      <p className="text-xs text-slate-500 mb-3">{cfg.label}</p>
      <div className="flex items-center justify-between text-xs text-slate-500 pt-2 border-t border-slate-100">
        <span className="font-medium">{agent.completed_tasks || 0} done</span>
        {Number(agent.pending_tasks) > 0 && (
          <span className="bg-amber-50 text-amber-700 border border-amber-200 px-2 py-0.5 rounded-full text-[10px] font-bold">
            {agent.pending_tasks} pending
          </span>
        )}
      </div>
    </div>
  );
}

export default function DashboardHome() {
  const { agents, tasks, activityLogs } = useStore();
  const [snap, setSnap] = useState(null);

  useEffect(() => {
    getOrgSnapshot().then(setSnap).catch(() => {});
  }, []);

  const pending = tasks.filter(t => t.status === 'pending_approval').length;
  const working = agents.filter(a => a.status === 'working').length;

  return (
    <div className="space-y-6 max-w-7xl mx-auto page-enter">
      {/* Executive Welcome Hero */}
      <div className="rounded-3xl border border-indigo-200/70 bg-gradient-to-br from-white via-indigo-50/60 to-teal-50/50 p-6 sm:p-7 flex flex-wrap items-center justify-between gap-4 shadow-[0_14px_40px_-22px_rgba(79,70,229,0.28)] relative overflow-hidden">
        <div className="pointer-events-none absolute -right-14 -top-14 w-56 h-56 rounded-full bg-indigo-200/40 blur-3xl animate-float" />
        <div className="relative z-10">
          <span className="text-[10.5px] uppercase tracking-widest font-extrabold text-indigo-600 flex items-center gap-1.5">
            <Sparkles size={12} /> Daymark Executive Suite
          </span>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-1 tracking-tight">
            Organization Command
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1.5 max-w-xl">
            Manage your team, triage emails, generate qualified leads, and receive daily executive briefings all from one calm workspace.
          </p>
        </div>
        <div className="relative z-10 flex flex-wrap gap-2.5">
          <Link to="/command" className="button button-primary px-4 py-2.5">
            <Sparkles size={14} /> Open Command Bot <ArrowRight size={13} />
          </Link>
          <Link to="/reports" className="button px-4 py-2.5">
            <FileText size={14} className="text-indigo-600" /> Daily Reports
          </Link>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 stagger-children">
        <StatCard icon={TrendingUp} label="Active Agents" value={`${working}/${agents.length}`} sub={`${pending} awaiting approval`} color="bg-indigo-50 text-indigo-600" to="/tasks" />
        <StatCard icon={CheckCircle} label="Team Present" value={`${snap?.team?.present ?? 0}/${snap?.team?.total_employees ?? 0}`} sub={`${snap?.team?.pending_leaves ?? 0} leave requests`} color="bg-emerald-50 text-emerald-600" to="/attendance" />
        <StatCard icon={Mail} label="Unread Emails" value={snap?.inbox?.unread ?? 0} sub={`${snap?.inbox?.urgent ?? 0} urgent · ${snap?.inbox?.drafts_ready ?? 0} drafts`} color="bg-sky-50 text-sky-600" to="/inbox" />
        <StatCard icon={Target} label="Live Leads" value={snap?.acquisition?.live_found ?? 0} sub={`${snap?.acquisition?.live_drafts ?? 0} drafts · ${snap?.acquisition?.live_replied ?? 0} replies`} color="bg-amber-50 text-amber-600" to="/acquisition" />
      </div>

      {/* Orchestration + Live War Room + Updates */}
      <OrchestrationPanel />
      <LiveWarRoom />
      <EmployeeUpdates />

      {/* Department Agents */}
      <div>
        <h2 className="text-xs font-extrabold text-slate-400 uppercase tracking-widest mb-3">Department Agents</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5 stagger-children">
          {agents.map(a => <AgentCard key={a.id} agent={a} />)}
        </div>
      </div>

      {/* Recent Activity */}
      <div>
        <h2 className="text-xs font-extrabold text-slate-400 uppercase tracking-widest mb-3">Recent Activity</h2>
        <div className="card divide-y divide-slate-100 overflow-hidden">
          {activityLogs.slice(0, 8).map(log => (
            <div key={log.id} className="flex items-start gap-3.5 px-5 py-3.5 hover:bg-slate-50/80 transition-colors">
              <span className="w-8 h-8 rounded-lg bg-slate-50 border border-slate-200/70 flex items-center justify-center text-base flex-shrink-0">
                {AGENT_CONFIG[log.agent_role]?.emoji || '🤖'}
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-slate-800 truncate">{log.description}</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  {log.agent_name} · {formatDistanceToNow(new Date(log.created_at), { addSuffix: true })}
                </p>
              </div>
            </div>
          ))}
          {activityLogs.length === 0 && (
            <p className="px-4 py-10 text-center text-slate-400 text-sm">No activity yet. Give the CEO a goal above.</p>
          )}
        </div>
      </div>
    </div>
  );
}
