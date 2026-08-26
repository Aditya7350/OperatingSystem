import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bot, Loader2, Eye, EyeOff, CheckCircle } from 'lucide-react';
import axios from 'axios';

const DEPARTMENTS = [
  'Sales', 'Marketing', 'Finance', 'HR', 'Operations',
  'Engineering', 'Legal', 'Support', 'Design', 'Product', 'Other'
];

export default function RegisterPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState({
    name: '', email: '', phone: '', password: '', department: 'Sales'
  });
  const [showPw,   setShowPw]   = useState(false);
  const [loading,  setLoading]  = useState(false);
  const [error,    setError]    = useState('');
  const [success,  setSuccess]  = useState(false);

  function update(field, value) {
    setForm(f => ({ ...f, [field]: value }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError(''); setLoading(true);
    try {
      await axios.post('/api/auth/self-register', form);
      setSuccess(true);
    } catch (err) {
      setError(err.response?.data?.error || 'Registration failed. Please try again.');
    } finally { setLoading(false); }
  }

  if (success) {
    return (
      <div className="min-h-screen bg-gray-950 flex items-center justify-center p-4">
        <div className="w-full max-w-md text-center">
          <div className="w-16 h-16 rounded-full bg-emerald-500/20 flex items-center justify-center mx-auto mb-4">
            <CheckCircle size={32} className="text-emerald-400" />
          </div>
          <h1 className="text-xl font-bold text-white mb-2">Registration Successful!</h1>
          <p className="text-gray-400 text-sm mb-6">
            Your account is pending approval from admin. You will receive a WhatsApp message on <span className="text-white">{form.phone}</span> once approved.
          </p>
          <div className="card p-4 text-left space-y-3 mb-6">
            <p className="text-sm font-medium text-white">While you wait — set up WhatsApp notifications:</p>
            <div className="space-y-2 text-sm text-gray-400">
              <div className="flex gap-2">
                <span className="text-violet-400 font-mono w-4">1.</span>
                <span>Save this number in your WhatsApp contacts: <span className="text-white font-mono">{import.meta.env.VITE_TWILIO_NUMBER || '+14155238886'}</span></span>
              </div>
              <div className="flex gap-2">
                <span className="text-violet-400 font-mono w-4">2.</span>
                <span>Send this message to that number: <span className="text-white font-mono bg-gray-800 px-2 py-0.5 rounded">{import.meta.env.VITE_SANDBOX_KEYWORD || 'join seldom-aboard'}</span></span>
              </div>
              <div className="flex gap-2">
                <span className="text-violet-400 font-mono w-4">3.</span>
                <span>Wait for admin approval — you'll get a WhatsApp confirmation!</span>
              </div>
            </div>
          </div>
          <button onClick={() => navigate('/login')} className="btn-primary w-full py-2.5">
            Go to Login
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-950 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        {/* Logo */}
        <div className="flex flex-col items-center mb-8">
          <div className="w-14 h-14 rounded-2xl bg-violet-600 flex items-center justify-center mb-4">
            <Bot size={28} className="text-white" />
          </div>
          <h1 className="text-2xl font-bold text-white">Join Business OS</h1>
          <p className="text-gray-500 text-sm mt-1">Create your employee account</p>
        </div>

        <div className="card p-8">
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Name */}
            <div>
              <label className="block text-sm font-medium text-gray-400 mb-1.5">Full Name *</label>
              <input
                value={form.name} onChange={e => update('name', e.target.value)}
                className="input w-full" placeholder="Rahul Singh" required autoFocus
              />
            </div>

            {/* Email */}
            <div>
              <label className="block text-sm font-medium text-gray-400 mb-1.5">Work Email *</label>
              <input
                type="email" value={form.email} onChange={e => update('email', e.target.value)}
                className="input w-full" placeholder="rahul@company.com" required
              />
            </div>

            {/* Phone */}
            <div>
              <label className="block text-sm font-medium text-gray-400 mb-1.5">
                WhatsApp Number * <span className="text-gray-600 font-normal">(for task notifications)</span>
              </label>
              <input
                type="tel" value={form.phone} onChange={e => update('phone', e.target.value)}
                className="input w-full" placeholder="+919876543210 or 9876543210" required
              />
              <p className="text-xs text-gray-600 mt-1">Indian numbers: enter with or without +91</p>
            </div>

            {/* Department */}
            <div>
              <label className="block text-sm font-medium text-gray-400 mb-1.5">Department *</label>
              <select
                value={form.department} onChange={e => update('department', e.target.value)}
                className="input w-full"
              >
                {DEPARTMENTS.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>

            {/* Password */}
            <div>
              <label className="block text-sm font-medium text-gray-400 mb-1.5">Password *</label>
              <div className="relative">
                <input
                  type={showPw ? 'text' : 'password'} value={form.password}
                  onChange={e => update('password', e.target.value)}
                  className="input w-full pr-10" placeholder="Min 6 characters" required minLength={6}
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

            <button type="submit" disabled={loading} className="btn-primary w-full flex items-center justify-center gap-2 py-2.5 mt-2">
              {loading && <Loader2 size={16} className="animate-spin" />}
              {loading ? 'Creating account...' : 'Create Account'}
            </button>
          </form>

          <p className="text-center text-xs text-gray-600 mt-6">
            Already have an account?{' '}
            <button onClick={() => navigate('/login')} className="text-violet-400 hover:text-violet-300">
              Sign in
            </button>
          </p>
        </div>

        <p className="text-center text-xs text-gray-700 mt-4">
          Your account needs admin approval before you can login
        </p>
      </div>
    </div>
  );
}
