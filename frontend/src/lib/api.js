import axios from 'axios';
import { useAuthStore } from '../store/useAuthStore';

const API = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '',
  headers: { 'Content-Type': 'application/json' },
});

// Auto-attach JWT
API.interceptors.request.use((config) => {
  const token = useAuthStore.getState().token;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Auto-logout on 401
API.interceptors.response.use(
  (r) => r,
  (err) => {
    if (err.response?.status === 401) useAuthStore.getState().logout();
    return Promise.reject(err);
  }
);

// ==================== AUTH ====================
export const login             = (email, password) => API.post('/api/auth/login', { email, password }).then(r => r.data);
export const register          = (data)   => API.post('/api/auth/register', data).then(r => r.data);
export const selfRegister      = (data)   => API.post('/api/auth/self-register', data).then(r => r.data);
export const getMe             = ()       => API.get('/api/auth/me').then(r => r.data);

// ==================== AGENTS ====================
export const getAgents         = ()       => API.get('/api/agents/').then(r => r.data);
export const getAgent          = (id)     => API.get(`/api/agents/${id}`).then(r => r.data);
export const chatWithAgent     = (id, message, taskId=null) =>
  API.post(`/api/agents/${id}/chat`, { message, taskId }).then(r => r.data);

// ==================== ORCHESTRATION (NEW — auto-assign to employees) ====================
export const orchestrateGoal   = (goal)   => API.post('/api/orchestration/start', { goal }).then(r => r.data);
export const approveAndAssign  = (sessionId) => API.post(`/api/orchestration/approve-all/${sessionId}`).then(r => r.data);
export const submitTaskWork    = (assignmentId, content) => API.post(`/api/orchestration/submit/${assignmentId}`, { content }).then(r => r.data);
export const getLiveWarRoom    = ()       => API.get('/api/orchestration/live').then(r => r.data);
export const getOrchestrationSessions = () => API.get('/api/orchestration/sessions').then(r => r.data);
export const getSessionDetail  = (id)     => API.get(`/api/orchestration/sessions/${id}`).then(r => r.data);
export const getMyAssignmentBriefing = (id) => API.get(`/api/orchestration/my-assignment/${id}`).then(r => r.data);

// ==================== TASKS ====================
export const getTasks          = (filters={}) => API.get('/api/tasks/', { params: filters }).then(r => r.data);
export const createTask        = (data)   => API.post('/api/tasks/', data).then(r => r.data);
export const approveTask       = (id)     => API.put(`/api/tasks/${id}/approve`).then(r => r.data);
export const rejectTask        = (id, reason='') => API.put(`/api/tasks/${id}/reject`, { reason }).then(r => r.data);

// ==================== MESSAGES ====================
export const getMessages       = (agentId, limit=50) =>
  API.get(`/api/messages/${agentId}`, { params: { limit } }).then(r => r.data);
export const clearMessages     = (agentId) => API.delete(`/api/messages/${agentId}`).then(r => r.data);
// ==================== ANALYTICS ====================
export const getAnalyticsSummary  = ()       => API.get('/api/analytics/summary').then(r => r.data);
export const getActivityLogs      = (limit=50) => API.get('/api/analytics/activity', { params: { limit } }).then(r => r.data);

// ==================== USERS ====================
export const getUsers          = ()       => API.get('/api/users/').then(r => r.data);
export const updateUser        = (id, data) => API.put(`/api/users/${id}`, data).then(r => r.data);
export const deactivateUser    = (id) => API.put(`/api/users/${id}`, { is_active: false }).then(r => r.data);
export const deleteUser        = (id)     => API.delete(`/api/users/${id}`).then(r => r.data);

// ==================== ASSIGNMENTS ====================
export const getAssignments    = (filters={}) => API.get('/api/assignments/', { params: filters }).then(r => r.data);
export const getTodayAssignments  = (userId=null) =>
  API.get('/api/assignments/today', { params: userId ? { userId } : {} }).then(r => r.data);
export const getUserAssignments   = (userId) =>
  API.get(`/api/assignments/user/${userId}`).then(r => r.data);
export const createAssignment  = (data)   => API.post('/api/assignments/', data).then(r => r.data);
export const bulkAssign        = (data)   => API.post('/api/assignments/bulk', data).then(r => r.data);
export const updateAssignment  = (id, data) => API.put(`/api/assignments/${id}`, data).then(r => r.data);
export const deleteAssignment  = (id)     => API.delete(`/api/assignments/${id}`).then(r => r.data);
export const getRecentEmployeeNotes = () => API.get('/api/assignments/notes/recent').then(r => r.data);

// ==================== APPROVAL ====================
export const getPendingUsers   = ()       => API.get('/api/auth/pending').then(r => r.data);
export const approveUser       = (id)     => API.put(`/api/auth/approve/${id}`).then(r => r.data);
export const rejectUser        = (id)     => API.put(`/api/auth/reject/${id}`).then(r => r.data);
export const resetPassword     = (id, newPassword) => API.post(`/api/auth/reset-password/${id}`, { newPassword }).then(r => r.data);

// ==================== ATTENDANCE ====================
export const checkIn           = (data={}) => API.post('/api/attendance/checkin', data).then(r => r.data);
export const checkOut          = (data={}) => API.post('/api/attendance/checkout', data).then(r => r.data);
export const getTodayAttendance= ()       => API.get('/api/attendance/today').then(r => r.data);
export const getMyAttendance   = (month)  => API.get('/api/attendance/my', { params: month ? { month } : {} }).then(r => r.data);
export const getLiveAttendance = ()       => API.get('/api/attendance/live').then(r => r.data);
export const getAttendanceReport  = (date) => API.get('/api/attendance/report', { params: date ? { date } : {} }).then(r => r.data);
export const getWeeklyAttendanceReport = (weekStart) => API.get('/api/attendance/weekly-report', { params: { week_start: weekStart } }).then(r => r.data);
export const getUserAttendanceSummary = (userId, month) =>
  API.get(`/api/attendance/summary/${userId}`, { params: month ? { month } : {} }).then(r => r.data);

// ==================== PAYROLL ====================
export const getPayrollReport = (month) => API.get('/api/payroll/report', { params: { month } }).then(r => r.data);
export const generatePayroll = (month) => API.post('/api/payroll/generate', null, { params: { month } }).then(r => r.data);
export const finalizePayroll = (id) => API.put(`/api/payroll/${id}/finalize`).then(r => r.data);
export const exportPayroll = (month) => API.get('/api/payroll/export', { params: { month } }).then(r => r.data);

// ==================== LEAVE MANAGEMENT ====================
export const getPendingLeaves = () => API.get('/api/leaves/pending').then(r => r.data);
export const getTeamLeaves = (month) => API.get('/api/leaves/team', { params: { month } }).then(r => r.data);
export const approveLeave = (id) => API.put(`/api/leaves/${id}/approve`).then(r => r.data);
export const rejectLeave = (id) => API.put(`/api/leaves/${id}/reject`).then(r => r.data);
export const getLeaveBalance = () => API.get('/api/leaves/balance').then(r => r.data);
export const getMyLeaves = () => API.get('/api/leaves/my').then(r => r.data);
export const requestLeave = (data) => API.post('/api/leaves/', data).then(r => r.data);
export const getMyPayroll = () => API.get('/api/payroll/my').then(r => r.data);

// ==================== WORK LOGS (DAILY STANDUP) ====================
export const getTodayWorkLog = () => API.get('/api/work-logs/today').then(r => r.data);
export const submitWorkLog = (data) => API.post('/api/work-logs/', data).then(r => r.data);
export const getTeamWorkLogs = (date) => API.get('/api/work-logs/team', { params: date ? { date } : {} }).then(r => r.data);

// ==================== WHATSAPP ====================
export const getWhatsAppStatus    = ()       => API.get('/api/whatsapp/status').then(r => r.data);
export const testWhatsApp         = (phone)  => API.post('/api/whatsapp/test', { phone }).then(r => r.data);
export const triggerMorningDigest = ()       => API.post('/api/whatsapp/digest').then(r => r.data);
export const triggerOverdueAlert  = ()       => API.post('/api/whatsapp/overdue').then(r => r.data);

// ==================== ACQUISITION ====================
export const getAcquisitionSummary = (source) =>
  API.get('/api/acquisition/summary', { params: source ? { source } : {} }).then(r => r.data);
export const getAcquisitionLeads = (status, source, search) =>
  API.get('/api/acquisition/leads', {
    params: {
      ...(status ? { status } : {}),
      ...(source ? { source } : {}),
      ...(search ? { search } : {}),
    },
  }).then(r => r.data);
export const createAcquisitionLead = (data) =>
  API.post('/api/acquisition/leads', data).then(r => r.data);
export const updateAcquisitionLead = (id, data) =>
  API.put(`/api/acquisition/leads/${id}`, data).then(r => r.data);
export const deleteAcquisitionLead = (id) =>
  API.delete(`/api/acquisition/leads/${id}`).then(r => r.data);
export const sendAcquisitionDraft = (id, data = {}) =>
  API.post(`/api/acquisition/leads/${id}/send-draft`, data).then(r => r.data);
export const getAcquisitionRuns = () =>
  API.get('/api/acquisition/runs').then(r => r.data);
export const runAcquisitionDemo = () =>
  API.post('/api/acquisition/demo-cycle').then(r => r.data);
export const purgeAcquisitionDemo = () =>
  API.delete('/api/acquisition/demo-data').then(r => r.data);
export const runLeadFinder = (payload = { limit: 25 }) =>
  API.post('/api/acquisition/run/lead-finder', typeof payload === 'number' ? { limit: payload } : payload).then(r => r.data);
export const runLeadChecker = (limit = 50) =>
  API.post('/api/acquisition/run/lead-checker', { limit }).then(r => r.data);
export const runDmWriter = (min_score = 60, limit = 50) =>
  API.post('/api/acquisition/run/dm-writer', { min_score, limit }).then(r => r.data);
export const runAcquisitionFollowUp = () =>
  API.post('/api/acquisition/run/follow-up').then(r => r.data);
export const runAcquisitionCallBooker = () =>
  API.post('/api/acquisition/run/call-booker').then(r => r.data);

// ==================== INBOX (IMAP + AI TRIAGE) ====================
export const getInboxSummary = () =>
  API.get('/api/inbox/summary').then(r => r.data);
export const getInboxEmails = (params = {}) =>
  API.get('/api/inbox/', { params }).then(r => r.data);
export const syncInboxEmails = (limit = 20) =>
  API.post('/api/inbox/sync', { limit }).then(r => r.data);
export const updateInboxEmail = (id, data) =>
  API.put(`/api/inbox/${id}`, data).then(r => r.data);
export const generateInboxReply = (id, instruction = '') =>
  API.post(`/api/inbox/${id}/generate-reply`, { instruction }).then(r => r.data);
export const sendInboxReply = (id, data = {}) =>
  API.post(`/api/inbox/${id}/send-reply`, data).then(r => r.data);
export const promoteEmailToLead = (id) =>
  API.post(`/api/inbox/${id}/create-lead`).then(r => r.data);

// ==================== COMMAND AGENT & DAILY REPORTS ====================
export const askCommandAgent = (command) =>
  API.post('/api/command/ask', { command }).then(r => r.data);
export const getCommandHistory = (limit = 30) =>
  API.get('/api/command/history', { params: { limit } }).then(r => r.data);
export const getOrgSnapshot = () =>
  API.get('/api/command/snapshot').then(r => r.data);
export const getDailyReports = (limit = 30) =>
  API.get('/api/command/reports', { params: { limit } }).then(r => r.data);
export const getDailyReportDetail = (id) =>
  API.get(`/api/command/reports/${id}`).then(r => r.data);
export const generateDailyReport = (data = { period: 'manual', send_email: false }) =>
  API.post('/api/command/reports/generate', data).then(r => r.data);

// ==================== ALIASES ====================
export const getActivity          = getActivityLogs;
export const getAnalytics         = getAnalyticsSummary;
export const orchestrateCEO       = orchestrateGoal;
export const startOrchestration   = orchestrateGoal;
export const executeOrchestration = approveAndAssign;

export { API as api };
export default API;
