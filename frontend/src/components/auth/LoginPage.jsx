import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Eye, EyeOff, Loader2, ShieldCheck, Users, Sparkles, AlertCircle } from 'lucide-react';
import { login } from '../../lib/api';
import { useAuthStore } from '../../store/useAuthStore';

export default function LoginPage() {
  const navigate = useNavigate();
  const storeLogin = useAuthStore(s => s.login);
  const [mode, setMode] = useState(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const explainError = err => {
    const detail = err.response?.data?.detail || err.response?.data?.error;
    return typeof detail === 'string' ? detail : 'We could not sign you in. Check your email and password.';
  };

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      const result = await login(email.trim(), password);
      if (result.user.role !== mode) {
        setError(`This is not an ${mode} account. Choose the correct sign-in option.`);
        return;
      }
      storeLogin(result.user, result.token);
      navigate(result.user.role === 'admin' ? '/' : '/my-tasks', { replace: true });
    } catch (err) {
      setError(explainError(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="signin-page">
      <div className="signin-glow signin-glow-one" />
      <div className="signin-glow signin-glow-two" />
      <div className="signin-layout">
        <section className="signin-story">
          <div className="brand-lockup"><span className="brand-mark"><Sparkles size={19} /></span><span>Daymark</span></div>
          <div className="story-copy">
            <span className="eyebrow">A calmer way to work</span>
            <h1>Good work starts with a <span>clear view.</span></h1>
            <p>Bring your people, priorities, and progress into one thoughtful workspace.</p>
          </div>
          <div className="story-note"><span className="live-indicator" /> Your workday, in one place</div>
        </section>

        <section className="signin-card">
          {!mode ? (
            <>
              <span className="eyebrow">Welcome to Daymark</span>
              <h2>How do you use Daymark?</h2>
              <p className="signin-subtitle">Choose your workspace to continue securely.</p>
              <div className="role-options">
                <button className="role-option" onClick={() => { setMode('admin'); setError(''); }}>
                  <span className="role-icon role-icon-admin"><ShieldCheck size={21} /></span>
                  <span className="role-copy"><strong>Admin or manager</strong><small>Manage your team and operations</small></span>
                  <ArrowRight size={18} className="role-arrow" />
                </button>
                <button className="role-option" onClick={() => { setMode('employee'); setError(''); }}>
                  <span className="role-icon role-icon-employee"><Users size={21} /></span>
                  <span className="role-copy"><strong>Employee</strong><small>View tasks, attendance, and updates</small></span>
                  <ArrowRight size={18} className="role-arrow" />
                </button>
              </div>
              <div className="signin-footer">Secure sign-in for your organization</div>
            </>
          ) : (
            <>
              <button className="back-link" onClick={() => { setMode(null); setError(''); setPassword(''); }}><ArrowLeft size={16} /> Change workspace</button>
              <span className={`role-icon signin-role-icon ${mode === 'admin' ? 'role-icon-admin' : 'role-icon-employee'}`}>{mode === 'admin' ? <ShieldCheck size={22} /> : <Users size={22} />}</span>
              <span className="eyebrow">{mode === 'admin' ? 'Management workspace' : 'Team workspace'}</span>
              <h2>Welcome back</h2>
              <p className="signin-subtitle">Sign in to your {mode} account to continue.</p>
              <form className="signin-form" onSubmit={handleSubmit}>
                <label>Email address<input type="email" autoComplete="username" autoFocus required value={email} onChange={e => setEmail(e.target.value)} placeholder="you@company.com" /></label>
                <label>Password<div className="password-wrap"><input type={showPassword ? 'text' : 'password'} autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} placeholder="Enter your password" /><button type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword(v => !v)}>{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></div></label>
                {error && <div className="signin-error" role="alert"><AlertCircle size={17} />{error}</div>}
                <button className="signin-submit" type="submit" disabled={loading}>{loading ? <><Loader2 size={18} className="spin" /> Signing you in…</> : <>Sign in <ArrowRight size={18} /></>}</button>
              </form>
              {mode === 'employee' && <p className="register-hint">New to the team? <button onClick={() => navigate('/register')}>Create an employee account</button></p>}
              <div className="signin-footer">Your account permissions are checked at sign-in.</div>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
