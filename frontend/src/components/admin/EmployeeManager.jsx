import { useState, useEffect } from 'react';
import { Plus, Users, Loader2, X, ChevronDown, ChevronUp, Trash2, UserCheck } from 'lucide-react';
import { getUsers, register, updateUser, deactivateUser, createAssignment, bulkAssign, getUserAssignments } from '../../lib/api';
import { format, parseISO } from 'date-fns';
import PendingApprovals from './PendingApprovals';

function AddEmployeeModal({ onClose, onAdded }) {
  const [form, setForm] = useState({ name: '', email: '', password: '', department: '', position: '', role: 'employee' });
  const [loading, setLoading] = useState(false);
  const [error,   setError]   = useState('');

  async function handleSubmit(e) {
    e.preventDefault(); setError(''); setLoading(true);
    try {
      const user = await register(form);
      onAdded(user); onClose();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to create employee');
    } finally { setLoading(false); }
  }

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="card w-full max-w-md p-6">
        <div className="flex items-center justify-between mb-5">
          <h2 className="font-semibold text-white">Add Employee</h2>
          <button onClick={onClose} className="p-1 hover:bg-gray-800 rounded text-gray-500"><X size={16} /></button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-gray-500 mb-1 block">Full Name *</label>
              <input value={form.name} onChange={e => setForm(f => ({...f, name: e.target.value}))}
                className="input w-full text-sm" placeholder="John Doe" required />
            </div>
            <div>
              <label className="text-xs text-gray-500 mb-1 block">Department or domain *</label>
              <input value={form.department} onChange={e => setForm(f => ({...f, department: e.target.value}))}
                className="input w-full text-sm" placeholder="e.g. Data Science" required maxLength={120} />
            </div>
          </div>
          <div>
            <label className="text-xs text-gray-500 mb-1 block">Role or position *</label>
            <input value={form.position} onChange={e => setForm(f => ({...f, position: e.target.value}))}
              className="input w-full text-sm" placeholder="e.g. Data Analyst" required maxLength={120} />
          </div>
          <div>
            <label className="text-xs text-gray-500 mb-1 block">Email *</label>
            <input type="email" value={form.email} onChange={e => setForm(f => ({...f, email: e.target.value}))}
              className="input w-full text-sm" placeholder="john@company.com" required />
          </div>
          <div>
            <label className="text-xs text-gray-500 mb-1 block">Password *</label>
            <input type="password" value={form.password} onChange={e => setForm(f => ({...f, password: e.target.value}))}
              className="input w-full text-sm" placeholder="Min 6 characters" required minLength={6} />
          </div>
          <div>
            <label className="text-xs text-gray-500 mb-1 block">Account access</label>
            <select value={form.role} onChange={e => setForm(f => ({...f, role: e.target.value}))}
              className="input w-full text-sm">
              <option value="employee">Employee</option>
              <option value="admin">Admin</option>
            </select>
          </div>
          {error && <p className="text-red-400 text-xs">{error}</p>}
          <div className="flex gap-2 pt-1">
            <button type="submit" disabled={loading} className="btn-primary flex-1 flex items-center justify-center gap-2 text-sm">
              {loading && <Loader2 size={14} className="animate-spin" />} Add Employee
            </button>
            <button type="button" onClick={onClose} className="btn-secondary text-sm">Cancel</button>
          </div>
        </form>
      </div>
    </div>
  );
}

function AssignTaskModal({ user, onClose, onAssigned }) {
  const [form, setForm] = useState({ title: '', description: '', dueDate: '', priority: 'normal' });
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault(); setLoading(true);
    try {
      await createAssignment({ assignedTo: user.id, ...form });
      onAssigned(); onClose();
    } finally { setLoading(false); }
  }

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="card w-full max-w-md p-6">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="font-semibold text-white">Assign Task</h2>
            <p className="text-xs text-gray-500 mt-0.5">To: {user.name}</p>
          </div>
          <button onClick={onClose} className="p-1 hover:bg-gray-800 rounded text-gray-500"><X size={16} /></button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="text-xs text-gray-500 mb-1 block">Task Title *</label>
            <input value={form.title} onChange={e => setForm(f => ({...f, title: e.target.value}))}
              className="input w-full text-sm" placeholder="What needs to be done?" required />
          </div>
          <div>
            <label className="text-xs text-gray-500 mb-1 block">Description</label>
            <textarea value={form.description} onChange={e => setForm(f => ({...f, description: e.target.value}))}
              className="input w-full text-sm" rows={3} placeholder="Detailed instructions…" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-gray-500 mb-1 block">Due Date</label>
              <input type="date" value={form.dueDate} onChange={e => setForm(f => ({...f, dueDate: e.target.value}))}
                className="input w-full text-sm" min={new Date().toISOString().split('T')[0]} />
            </div>
            <div>
              <label className="text-xs text-gray-500 mb-1 block">Priority</label>
              <select value={form.priority} onChange={e => setForm(f => ({...f, priority: e.target.value}))}
                className="input w-full text-sm">
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
          </div>
          <div className="flex gap-2 pt-1">
            <button type="submit" disabled={loading} className="btn-primary flex-1 text-sm flex items-center justify-center gap-2">
              {loading && <Loader2 size={14} className="animate-spin" />} Assign Task
            </button>
            <button type="button" onClick={onClose} className="btn-secondary text-sm">Cancel</button>
          </div>
        </form>
      </div>
    </div>
  );
}

function EmployeeRow({ employee, onRefresh }) {
  const [expanded,   setExpanded]   = useState(false);
  const [tasks,      setTasks]      = useState([]);
  const [assigning,  setAssigning]  = useState(false);
  const [loadingTasks, setLoadingTasks] = useState(false);

  async function loadTasks() {
    if (tasks.length) return;
    setLoadingTasks(true);
    try { setTasks(await getUserAssignments(employee.id)); }
    finally { setLoadingTasks(false); }
  }

  function toggleExpand() {
    if (!expanded) loadTasks();
    setExpanded(e => !e);
  }

  const initials = employee.name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0,2);
  const pending  = Number(employee.pending_tasks) || 0;
  const done     = Number(employee.completed_tasks) || 0;

  return (
    <>
      <div className="flex items-center gap-4 px-4 py-3 hover:bg-gray-800/50 transition-colors">
        {/* Avatar */}
        <div className="w-9 h-9 rounded-full flex items-center justify-center text-white text-sm font-bold flex-shrink-0"
          style={{ background: employee.avatar_color || '#6D28D9' }}>
          {initials}
        </div>
        {/* Info */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <p className="text-sm font-medium text-white truncate">{employee.name}</p>
            {employee.role === 'admin' && <span className="badge bg-violet-500/10 text-violet-400 border-violet-500/20 text-xs">Admin</span>}
            {!employee.is_active && <span className="badge bg-gray-500/10 text-gray-400 border-gray-500/20 text-xs">Inactive</span>}
          </div>
          <p className="text-xs text-gray-500">{employee.email} · {employee.department || 'No domain'}{employee.position ? ` · ${employee.position}` : ''}</p>
        </div>
        {/* Stats */}
        <div className="hidden sm:flex items-center gap-4 text-xs text-gray-500">
          <span className="text-amber-400">{pending} pending</span>
          <span className="text-emerald-400">{done} done</span>
        </div>
        {/* Actions */}
        <div className="flex items-center gap-1">
          <button onClick={() => setAssigning(true)}
            className="p-1.5 hover:bg-gray-700 rounded-lg text-gray-400 hover:text-violet-400 transition-colors" title="Assign task">
            <UserCheck size={15} />
          </button>
          <button onClick={toggleExpand}
            className="p-1.5 hover:bg-gray-700 rounded-lg text-gray-400 transition-colors">
            {expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>
        </div>
      </div>

      {/* Expanded task list */}
      {expanded && (
        <div className="border-t border-gray-800 bg-gray-900/50 px-4 py-3">
          {loadingTasks ? (
            <div className="flex justify-center py-4"><Loader2 size={16} className="animate-spin text-gray-600" /></div>
          ) : tasks.length === 0 ? (
            <p className="text-xs text-gray-600 text-center py-3">No tasks assigned yet</p>
          ) : (
            <div className="space-y-2">
              {tasks.map(t => (
                <div key={t.id} className="flex items-center gap-3 text-sm">
                  <span className={`w-2 h-2 rounded-full flex-shrink-0 ${
                    t.status === 'completed' ? 'bg-emerald-400' :
                    t.status === 'in_progress' ? 'bg-violet-400' : 'bg-amber-400'
                  }`} />
                  <span className="flex-1 truncate text-gray-300">{t.title}</span>
                  {t.due_date && <span className="text-xs text-gray-500">{format(parseISO(t.due_date), 'MMM d')}</span>}
                  <span className={`badge text-xs border capitalize ${
                    t.status === 'completed' ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' :
                    t.status === 'in_progress' ? 'bg-violet-500/10 text-violet-400 border-violet-500/20' :
                    'bg-amber-500/10 text-amber-400 border-amber-500/20'
                  }`}>{t.status.replace('_', ' ')}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {assigning && (
        <AssignTaskModal user={employee} onClose={() => setAssigning(false)} onAssigned={() => { onRefresh(); setTasks([]); }} />
      )}
    </>
  );
}

export default function EmployeeManager() {
  const [employees, setEmployees] = useState([]);
  const [loading,   setLoading]   = useState(true);
  const [showAdd,   setShowAdd]   = useState(false);
  const [search,    setSearch]    = useState('');

  async function load() {
    try { setEmployees(await getUsers()); }
    finally { setLoading(false); }
  }

  useEffect(() => { load(); }, []);

  const filtered = employees.filter(e =>
    e.name.toLowerCase().includes(search.toLowerCase()) ||
    e.email.toLowerCase().includes(search.toLowerCase()) ||
    (e.department || '').toLowerCase().includes(search.toLowerCase()) ||
    (e.position || '').toLowerCase().includes(search.toLowerCase())
  );

  const active   = employees.filter(e => e.is_active).length;
  const admins   = employees.filter(e => e.role === 'admin').length;

  return (
    <div className="max-w-4xl mx-auto space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-white">Team</h1>
          <p className="text-sm text-gray-500">{active} active · {admins} admin · {employees.length - admins} employees</p>
        </div>
        <button onClick={() => setShowAdd(true)} className="btn-primary text-sm flex items-center gap-2">
          <Plus size={14} /> Add Employee
        </button>
      </div>

      {/* Search */}
      <input value={search} onChange={e => setSearch(e.target.value)}
        className="input w-full text-sm" placeholder="Search by name, email, domain or position…" />
      {/* Pending Approvals */}
      <PendingApprovals />
      {/* Employee list */}
      <div className="card divide-y divide-gray-800">
        {loading ? (
          
          <div className="flex justify-center py-12"><Loader2 size={20} className="animate-spin text-gray-600" /></div>
        ) : filtered.length === 0 ? (
          <p className="text-center text-gray-600 text-sm py-12">
            {employees.length === 0 ? 'No employees yet — add your first one!' : 'No results'}
          </p>
        ) : (
          filtered.map(emp => <EmployeeRow key={emp.id} employee={emp} onRefresh={load} />)
        )}
      </div>

      {showAdd && <AddEmployeeModal onClose={() => setShowAdd(false)} onAdded={u => { setEmployees(e => [...e, u]); }} />}
    </div>
  );
}
