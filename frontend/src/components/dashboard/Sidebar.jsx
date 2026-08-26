import { NavLink, useNavigate } from 'react-router-dom';
import { LayoutDashboard, CheckSquare, Activity, ChevronLeft, Bot, Users, LogOut, MessageCircle, ClipboardList } from 'lucide-react';
import { useStore }     from '../../store/useStore';
import { useAuthStore } from '../../store/useAuthStore';
import { AGENT_CONFIG } from '../../lib/constants';

const navItems = [
  { path: '/',           icon: LayoutDashboard, label: 'Dashboard'  },
  { path: '/tasks',      icon: CheckSquare,     label: 'Tasks'      },
  { path: '/team',       icon: Users,           label: 'Team'       },
  { path: '/attendance', icon: ClipboardList,   label: 'Attendance' },
  { path: '/activity',   icon: Activity,        label: 'Activity'   },
  { path: '/whatsapp',   icon: MessageCircle,   label: 'WhatsApp'   },
];

export default function Sidebar() {
  const { agents, sidebarOpen, toggleSidebar, pendingCount } = useStore();
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const pending = pendingCount();

  function handleLogout() { logout(); navigate('/login'); }

  if (!sidebarOpen) {
    return (
      <div className="w-14 flex flex-col items-center py-4 bg-gray-900 border-r border-gray-800 gap-3">
        <button onClick={toggleSidebar} className="p-2 hover:bg-gray-800 rounded-lg transition-colors">
          <Bot size={20} className="text-violet-400" />
        </button>
        {navItems.map(({ path, icon: Icon }) => (
          <NavLink key={path} to={path} className={({ isActive }) =>
            `p-2 rounded-lg transition-colors ${isActive ? 'bg-violet-600/20 text-violet-400' : 'text-gray-500 hover:text-gray-300 hover:bg-gray-800'}`
          }><Icon size={20} /></NavLink>
        ))}
        <div className="flex-1" />
        <button onClick={handleLogout} className="p-2 hover:bg-gray-800 rounded-lg text-gray-600 hover:text-gray-400">
          <LogOut size={18} />
        </button>
      </div>
    );
  }

  return (
    <aside className="w-64 flex flex-col bg-gray-900 border-r border-gray-800 overflow-y-auto">
      {/* Logo */}
      <div className="flex items-center justify-between px-4 py-4 border-b border-gray-800">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-violet-600 flex items-center justify-center">
            <Bot size={16} className="text-white" />
          </div>
          <div>
            <p className="text-sm font-semibold text-white">Business OS</p>
            <p className="text-xs text-gray-500">Admin Panel</p>
          </div>
        </div>
        <button onClick={toggleSidebar} className="p-1.5 hover:bg-gray-800 rounded-lg text-gray-500">
          <ChevronLeft size={16} />
        </button>
      </div>

      {/* Nav */}
      <nav className="px-3 py-4 space-y-1">
        {navItems.map(({ path, icon: Icon, label }) => (
          <NavLink key={path} to={path} end={path === '/'} className={({ isActive }) =>
            `flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${
              isActive ? 'bg-violet-600/20 text-violet-400 font-medium' : 'text-gray-400 hover:text-gray-200 hover:bg-gray-800'
            }`
          }>
            <Icon size={16} />
            {label}
            {label === 'Tasks' && pending > 0 && (
              <span className="ml-auto bg-amber-500 text-white text-xs font-bold px-1.5 py-0.5 rounded-full">{pending}</span>
            )}
          </NavLink>
        ))}
      </nav>

      {/* Agents */}
      <div className="px-3 py-2 flex-1">
        <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider px-3 mb-2">Agents</p>
        <div className="space-y-1">
          {agents.map(agent => {
            const cfg = AGENT_CONFIG[agent.role] || AGENT_CONFIG.ceo;
            return (
              <NavLink key={agent.id} to={`/agents/${agent.id}`} className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${
                  isActive ? `${cfg.bgClass} border ${cfg.textClass} font-medium` : 'text-gray-400 hover:text-gray-200 hover:bg-gray-800'
                }`
              }>
                <span className="text-base leading-none">{cfg.emoji}</span>
                <span className="flex-1 truncate">{agent.name}</span>
                <span className={`w-2 h-2 rounded-full ${agent.status === 'working' ? 'bg-emerald-400 status-dot-working' : 'bg-gray-600'}`} />
              </NavLink>
            );
          })}
        </div>
      </div>

      {/* User footer */}
      <div className="px-4 py-3 border-t border-gray-800 flex items-center gap-3">
        <div className="w-7 h-7 rounded-full flex items-center justify-center text-white text-xs font-bold"
          style={{ background: user?.avatar_color || '#6D28D9' }}>
          {user?.name?.charAt(0).toUpperCase()}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-medium text-gray-300 truncate">{user?.name}</p>
          <p className="text-xs text-gray-600">Admin</p>
        </div>
        <button onClick={handleLogout} className="p-1.5 hover:bg-gray-800 rounded text-gray-600 hover:text-gray-400">
          <LogOut size={14} />
        </button>
      </div>
    </aside>
  );
}
