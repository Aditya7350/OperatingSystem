import { NavLink, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, CheckSquare, Activity, ChevronLeft, Layers, Users, LogOut,
  ClipboardList, Wallet, CalendarDays, BarChart3, Target, Mail, Sparkles,
} from 'lucide-react';
import { useStore } from '../../store/useStore';
import { useAuthStore } from '../../store/useAuthStore';
import { AGENT_CONFIG } from '../../lib/constants';

const navGroups = [
  {
    title: 'AI Operations',
    items: [
      { path: '/', icon: LayoutDashboard, label: 'Overview' },
      { path: '/command', icon: Sparkles, label: 'Command Bot' },
      { path: '/inbox', icon: Mail, label: 'Inbox' },
      { path: '/acquisition', icon: Target, label: 'Lead Pipeline' },
    ],
  },
  {
    title: 'Organization',
    items: [
      { path: '/tasks', icon: CheckSquare, label: 'Tasks' },
      { path: '/team', icon: Users, label: 'Team' },
      { path: '/attendance', icon: ClipboardList, label: 'Attendance' },
      { path: '/leave', icon: CalendarDays, label: 'Leave' },
      { path: '/reports', icon: BarChart3, label: 'Reports' },
      { path: '/payroll', icon: Wallet, label: 'Payroll' },
      { path: '/activity', icon: Activity, label: 'Activity' },
    ],
  },
];

export default function Sidebar() {
  const { agents, sidebarOpen, toggleSidebar, pendingCount } = useStore();
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const pending = pendingCount();

  function handleLogout() {
    logout();
    navigate('/login');
  }

  if (!sidebarOpen) {
    return (
      <div className="w-16 flex flex-col items-center py-4 gap-2 bg-white/90 backdrop-blur-xl border-r border-slate-200/80 flex-shrink-0 animate-slide-in-left">
        <button onClick={toggleSidebar} className="keep-white w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 flex items-center justify-center mb-2 shadow-md shadow-indigo-200 hover:scale-105 transition-transform">
          <Layers size={16} />
        </button>
        {navGroups.flatMap(g => g.items).map(({ path, icon: Icon, label }) => (
          <NavLink
            key={path}
            to={path}
            end={path === '/'}
            title={label}
            className={({ isActive }) =>
              `p-2.5 rounded-xl transition-all duration-200 ${isActive ? 'nav-active-pill' : 'text-slate-500 hover:text-indigo-700 hover:bg-slate-100'}`
            }
          >
            <Icon size={17} />
          </NavLink>
        ))}
        <div className="flex-1" />
        <button onClick={handleLogout} title="Sign out" className="p-2.5 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-all">
          <LogOut size={16} />
        </button>
      </div>
    );
  }

  return (
    <aside className="w-64 flex flex-col overflow-y-auto bg-white/92 backdrop-blur-xl border-r border-slate-200/80 flex-shrink-0 animate-slide-in-left shadow-[4px_0_24px_-18px_rgba(15,23,42,0.12)]">
      {/* Brand */}
      <div className="flex items-center justify-between px-4 py-4 border-b border-slate-100">
        <div className="flex items-center gap-2.5">
          <div className="keep-white w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 flex items-center justify-center shadow-md shadow-indigo-200">
            <Layers size={16} />
          </div>
          <div>
            <p className="text-[15px] font-extrabold text-slate-900 tracking-tight leading-none">Daymark</p>
            <p className="text-[10px] text-indigo-600 font-bold uppercase tracking-widest mt-0.5">Enterprise OS</p>
          </div>
        </div>
        <button onClick={toggleSidebar} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-all">
          <ChevronLeft size={16} />
        </button>
      </div>

      {/* Nav Groups */}
      <nav className="px-3 py-4 space-y-5">
        {navGroups.map(group => (
          <div key={group.title}>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest px-3 mb-2">
              {group.title}
            </p>
            <div className="space-y-0.5">
              {group.items.map(({ path, icon: Icon, label }) => (
                <NavLink
                  key={path}
                  to={path}
                  end={path === '/'}
                  className={({ isActive }) =>
                    `flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-[13px] transition-all duration-200 border border-transparent ${
                      isActive
                        ? 'nav-active-pill font-semibold'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <Icon size={15} className={isActive ? 'text-indigo-600' : 'text-slate-400'} />
                      <span>{label}</span>
                      {label === 'Tasks' && pending > 0 && (
                        <span className="ml-auto text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                          {pending}
                        </span>
                      )}
                      {label === 'Command Bot' && (
                        <span className="ml-auto text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded-md bg-indigo-100 text-indigo-700">
                          AI
                        </span>
                      )}
                    </>
                  )}
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>

      {/* Department Agents */}
      <div className="px-3 py-2 flex-1">
        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest px-3 mb-2">
          Department Agents
        </p>
        <div className="space-y-0.5">
          {agents.map(agent => {
            const cfg = AGENT_CONFIG[agent.role] || AGENT_CONFIG.ceo;
            return (
              <NavLink
                key={agent.id}
                to={`/agents/${agent.id}`}
                className={({ isActive }) =>
                  `department-nav-link flex items-center gap-3 px-3 py-1.5 rounded-xl text-sm transition-all border ${
                    isActive
                      ? `${cfg.bgClass} ${cfg.textClass} font-semibold shadow-sm`
                      : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
                  }`
                }
              >
                <span className="department-avatar">{cfg.label === 'CEO' ? 'L' : cfg.label.slice(0, 1)}</span>
                <span className="department-nav-copy">
                  <strong>{cfg.label === 'CEO' ? 'Leadership' : cfg.label}</strong>
                  <small>{agent.name}</small>
                </span>
                <span className={`w-2 h-2 rounded-full flex-shrink-0 ${agent.status === 'working' ? 'bg-emerald-500 status-dot-working' : 'bg-slate-300'}`} />
              </NavLink>
            );
          })}
        </div>
      </div>

      {/* Footer */}
      <div className="px-4 py-3.5 flex items-center gap-3 border-t border-slate-100 bg-slate-50/70">
        <div
          className="keep-white w-9 h-9 rounded-xl flex items-center justify-center text-xs font-bold flex-shrink-0 shadow-sm"
          style={{ background: user?.avatar_color || 'linear-gradient(135deg, #6358eb, #4f46e5)' }}
        >
          {user?.name?.charAt(0).toUpperCase()}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-bold text-slate-900 truncate">{user?.name}</p>
          <p className="text-[10px] text-slate-500 font-semibold uppercase tracking-wider">{user?.role === 'admin' ? 'Administrator' : 'Employee'}</p>
        </div>
        <button onClick={handleLogout} title="Sign out" className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-all">
          <LogOut size={14} />
        </button>
      </div>
    </aside>
  );
}
