import { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useStore } from './store/useStore';
import { useAuthStore } from './store/useAuthStore';
import { getAgents, getTasks, getActivity } from './lib/api';
import { useSocket } from './hooks/useSocket';

import LoginPage from './components/auth/LoginPage';
import RegisterPage from './components/auth/RegisterPage';
import Sidebar from './components/dashboard/Sidebar';
import TopBar from './components/dashboard/TopBar';
import DashboardHome from './components/dashboard/DashboardHome';
import AgentView from './components/agents/AgentView';
import TasksView from './components/dashboard/TasksView';
import ActivityView from './components/dashboard/ActivityView';
import EmployeeManager from './components/admin/EmployeeManager';
import EmployeeDashboard from './components/employee/EmployeeDashboard';
import AttendanceDashboard from './components/admin/AttendanceDashboard';
import TaskBriefingView from './components/employee/TaskBriefingView';
import PayrollView from './components/admin/PayrollView';
import LeaveManagement from './components/admin/LeaveManagement';
import AcquisitionPage from './components/admin/AcquisitionPage';
import InboxPage from './components/admin/InboxPage';
import CommandCenterPage from './components/admin/CommandCenterPage';
import ExecutiveReportsPage from './components/admin/ExecutiveReportsPage';
import './index.css';

function RequireAuth({ children, adminOnly = false }) {
  const { user } = useAuthStore();
  if (!user) return <Navigate to="/login" replace />;
  if (adminOnly && user.role !== 'admin') return <Navigate to="/my-tasks" replace />;
  return children;
}

function AdminShell() {
  const { setAgents, setTasks, setActivityLogs, toggleSidebar } = useStore();
  useSocket();

  useEffect(() => {
    Promise.all([getAgents(), getTasks({ limit: 100 }), getActivity(100)])
      .then(([agents, tasks, logs]) => {
        setAgents(agents);
        setTasks(tasks);
        setActivityLogs(logs);
      })
      .catch(console.error);
  }, []);

  return (
    <div className="daymark-light flex h-screen bg-[#f5f7fc] text-slate-900 overflow-hidden relative">
      {/* Subtle ambient light washes */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-0">
        <div className="animate-float absolute -top-32 -left-24 w-[480px] h-[480px] rounded-full bg-indigo-200/30 blur-[100px]" />
        <div className="animate-float-slow absolute -bottom-32 -right-24 w-[520px] h-[520px] rounded-full bg-teal-200/25 blur-[110px]" />
      </div>
      <div className="relative z-10 flex h-full w-full overflow-hidden">
        <Sidebar />
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          <TopBar onMenuClick={toggleSidebar} />
          <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-7">
            <Routes>
              <Route path="/" element={<DashboardHome />} />
              <Route path="/command" element={<CommandCenterPage />} />
              <Route path="/inbox" element={<InboxPage />} />
              <Route path="/acquisition" element={<AcquisitionPage />} />
              <Route path="/agents/:id" element={<AgentView />} />
              <Route path="/tasks" element={<TasksView />} />
              <Route path="/activity" element={<ActivityView />} />
              <Route path="/payroll" element={<PayrollView />} />
              <Route path="/leave" element={<LeaveManagement />} />
              <Route path="/reports" element={<ExecutiveReportsPage />} />
              <Route path="/attendance" element={<AttendanceDashboard />} />
              <Route path="/team" element={<EmployeeManager />} />
              <Route path="*" element={<Navigate to="/" />} />
            </Routes>
          </main>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const { user } = useAuthStore();

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/task/:id" element={<RequireAuth><TaskBriefingView /></RequireAuth>} />
        <Route path="/login" element={user ? <Navigate to={user.role === 'admin' ? '/' : '/my-tasks'} /> : <LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/my-tasks" element={<RequireAuth><EmployeeDashboard /></RequireAuth>} />
        <Route path="/*" element={<RequireAuth adminOnly><AdminShell /></RequireAuth>} />
      </Routes>
    </BrowserRouter>
  );
}
