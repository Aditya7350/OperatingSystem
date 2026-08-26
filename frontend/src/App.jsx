import { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import { useStore }     from './store/useStore';
import { useAuthStore } from './store/useAuthStore';
import { getAgents, getTasks, getActivity } from './lib/api';
import { useSocket }    from './hooks/useSocket';

import LoginPage        from './components/auth/LoginPage';
import RegisterPage     from './components/auth/RegisterPage';
import Sidebar          from './components/dashboard/Sidebar';
import TopBar           from './components/dashboard/TopBar';
import DashboardHome    from './components/dashboard/DashboardHome';
import AgentView        from './components/agents/AgentView';
import TasksView        from './components/dashboard/TasksView';
import ActivityView     from './components/dashboard/ActivityView';
import EmployeeManager  from './components/admin/EmployeeManager';
import WhatsAppSettings from './components/admin/WhatsAppSettings';
import EmployeeDashboard from './components/employee/EmployeeDashboard';
import AttendanceDashboard from './components/admin/AttendanceDashboard';
import './index.css';
import TaskBriefingView from './components/employee/TaskBriefingView';

// ── Protected route wrapper 
function RequireAuth({ children, adminOnly = false }) {
  const { user } = useAuthStore();
  if (!user) return <Navigate to="/login" replace />;
  if (adminOnly && user.role !== 'admin') return <Navigate to="/my-tasks" replace />;
  return children;
}

// ── Admin shell (with sidebar) ────────────────────────────────
function AdminShell() {
  const { setAgents, setTasks, setActivityLogs } = useStore();
  useSocket();

  useEffect(() => {
    Promise.all([getAgents(), getTasks({ limit: 100 }), getActivity(100)])
      .then(([agents, tasks, logs]) => { setAgents(agents); setTasks(tasks); setActivityLogs(logs); })
      .catch(console.error);
  }, []);

  return (
    <div className="flex h-screen bg-gray-950 overflow-hidden">
      <Sidebar />
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <TopBar />
        <main className="flex-1 overflow-y-auto p-6">
          <Routes>
            <Route path="/"           element={<DashboardHome />} />
            <Route path="/agents/:id" element={<AgentView />} />
            <Route path="/tasks"      element={<TasksView />} />
            <Route path="/activity"   element={<ActivityView />} />
            <Route path="/team"       element={<EmployeeManager />} />
            <Route path="/whatsapp"   element={<WhatsAppSettings />} />
            <Route path="*"           element={<Navigate to="/" />} />
          </Routes>
        </main>
      </div>
    </div>
  );
}

export default function App() {
  const { user } = useAuthStore();

  return (
    <BrowserRouter>
      <Routes>
        {/* ... existing routes ... */}
        <Route path="/task/:id" element={<TaskBriefingView />} />
        {/* Public */}
        <Route path="/login"    element={user ? <Navigate to={user.role === 'admin' ? '/' : '/my-tasks'} /> : <LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />

        {/* Employee */}
        <Route path="/my-tasks" element={
          <RequireAuth><EmployeeDashboard /></RequireAuth>
        } />
        <Route path="/attendance" element={<AttendanceDashboard />} />
        {/* Admin (catch-all) */}
        <Route path="/*" element={
          <RequireAuth adminOnly><AdminShell /></RequireAuth>
        } />
      </Routes>
    </BrowserRouter>
  );
}
