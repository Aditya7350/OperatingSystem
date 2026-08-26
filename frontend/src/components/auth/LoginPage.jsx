import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bot, Loader2, Eye, EyeOff, Shield, Users } from 'lucide-react';
import { login } from '../../lib/api';
import { useAuthStore } from '../../store/useAuthStore';

export default function LoginPage() {
  const navigate = useNavigate();
  const { login: storeLogin } = useAuthStore();

  const [mode,     setMode]     = useState(null); // null | 'admin' | 'employee'
  const [email,    setEmail]    = useState('');
  const [password, setPassword] = useState('');
  const [showPw,   setShowPw]   = useState(false);
  const [loading,  setLoading]  = useState(false);
  const [error,    setError]    = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError(''); setLoading(true);
    try {
      const { token, user } = await login(email, password);
      // Role check
      if (mode === 'admin' && user.role !== 'admin') {
        setError('This account does not have admin access.');
        setLoading(false); return;
      }
      storeLogin(user, token);
      navigate(user.role === 'admin' ? '/' : '/my-tasks');
    } catch (err) {
      setError(err.response?.data?.error || 'Invalid email or password');
    } finally { setLoading(false); }
  }

  // ── Landing — choose role ─────────────────────────────────
  if (!mode) {
    return (
      <div className="min-h-screen bg-gray-950 flex items-center justify-center p-4">
        <div className="w-full max-w-md">
          {/* Logo */}
          <div className="flex flex-col items-center mb-10">
            <div className="w-16 h-16 rounded-2xl bg-violet-600 flex items-center justify-center mb-4 shadow-lg shadow-violet-500/20">
              <Bot size={32} className="text-white" />
            </div>
            <h1 className="text-3xl font-bold text-white">AI Business OS</h1>
            <p className="text-gray-500 text-sm mt-2">Who are you?</p>
          </div>

          <div className="space-y-4">
            {/* Admin */}
            <button
              onClick={() => setMode('admin')}
              className="w-full card p-5 flex items-center gap-4 hover:bg-gray-800 hover:border-violet-500/40 transition-all group text-left"
            >
              <div className="w-12 h-12 rounded-xl bg-violet-500/10 border border-violet-500/20 flex items-center justify-center flex-shrink-0 group-hover:bg-violet-500/20 transition-colors">
                <Shield size={22} className="text-violet-400" />
              </div>
              <div className="flex-1">
                <p className="font-semibold text-white text-base">Admin / Manager</p>
                <p className="text-xs text-gray-500 mt-0.5">Full dashboard, AI agents, team management</p>
              </div>
              <span className="text-gray-600 group-hover:text-violet-400 transition-colors text-xl">→</span>
            </button>

            {/* Employee */}
            <button
              onClick={() => setMode('employee')}
              className="w-full card p-5 flex items-center gap-4 hover:bg-gray-800 hover:border-teal-500/40 transition-all group text-left"
            >
              <div className="w-12 h-12 rounded-xl bg-teal-500/10 border border-teal-500/20 flex items-center justify-center flex-shrink-0 group-hover:bg-teal-500/20 transition-colors">
                <Users size={22} className="text-teal-400" />
              </div>
              <div className="flex-1">
                <p className="font-semibold text-white text-base">Employee</p>
                <p className="text-xs text-gray-500 mt-0.5">View your tasks, mark complete, get notifications</p>
              </div>
              <span className="text-gray-600 group-hover:text-teal-400 transition-colors text-xl">→</span>
            </button>
          </div>

          <p className="text-center text-xs text-gray-700 mt-8">
            Powered by Claude AI · AI Business OS
          </p>
        </div>
      </div>
    );
  }

  const isAdmin    = mode === 'admin';
  const accentColor = isAdmin ? 'violet' : 'teal';
  const Icon       = isAdmin ? Shield : Users;
  const title      = isAdmin ? 'Admin Login' : 'Employee Login';

  // ── Login form ────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-gray-950 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        {/* Header */}
        <div className="flex flex-col items-center mb-8">
          <div className={`w-14 h-14 rounded-2xl flex items-center justify-center mb-4 ${isAdmin ? 'bg-violet-600' : 'bg-teal-600'}`}>
            <Icon size={26} className="text-white" />
          </div>
          <h1 className="text-2xl font-bold text-white">{title}</h1>
          <p className="text-gray-500 text-sm mt-1">AI Business OS</p>
        </div>

        <div className="card p-8">
          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="block text-sm font-medium text-gray-400 mb-1.5">Email</label>
              <input
                type="email" value={email} onChange={e => setEmail(e.target.value)}
                className="input w-full" placeholder="you@company.com" required autoFocus
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-400 mb-1.5">Password</label>
              <div className="relative">
                <input
                  type={showPw ? 'text' : 'password'} value={password}
                  onChange={e => setPassword(e.target.value)}
                  className="input w-full pr-10" placeholder="••••••••" required
                />
                <button type="button" onClick={() => setShowPw(s => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-300">
                  {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            {error && (
              <div className="bg-red-500/10 border border-red-500/20 rounded-lg px-4 py-3 text-sm text-red-400">
                {error}
              </div>
            )}

            <button type="submit" disabled={loading}
              className={`w-full flex items-center justify-center gap-2 py-2.5 rounded-lg font-medium transition-all ${
                isAdmin
                  ? 'bg-violet-600 hover:bg-violet-500 text-white'
                  : 'bg-teal-600 hover:bg-teal-500 text-white'
              } disabled:opacity-50`}>
              {loading && <Loader2 size={16} className="animate-spin" />}
              {loading ? 'Signing in...' : 'Sign In'}
            </button>
          </form>

          {/* Employee register link */}
          {!isAdmin && (
            <div className="mt-6 pt-5 border-t border-gray-800 text-center">
              <p className="text-sm text-gray-500 mb-3">New employee? Create your account</p>
              <button
                onClick={() => navigate('/register')}
                className="w-full py-2.5 rounded-lg border border-teal-500/30 text-teal-400 text-sm font-medium hover:bg-teal-500/10 transition-colors"
              >
                Register as Employee
              </button>
            </div>
          )}
        </div>

        {/* Back button */}
        <button
          onClick={() => { setMode(null); setError(''); setEmail(''); setPassword(''); }}
          className="w-full mt-4 text-center text-sm text-gray-600 hover:text-gray-400 transition-colors"
        >
          ← Back to role selection
        </button>
      </div>
    </div>
  );
}
