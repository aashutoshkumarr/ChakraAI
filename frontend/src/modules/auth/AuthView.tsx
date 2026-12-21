import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Code2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Mic,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  User,
  Zap,
} from 'lucide-react';
import { AmbientBackdrop } from '../../components/AmbientBackdrop';
import { ChakraLogo } from '../../components/ChakraLogo';
import { apiClient, type AuthUser } from '../../services/apiClient';

interface Props {
  initialMode?: 'login' | 'register';
  onAuthenticated: (user: AuthUser) => Promise<void> | void;
  onContinueGuest: () => void;
}

const TARGET_ROLES = [
  'Full Stack Engineer',
  'AI Engineer',
  'Data Scientist',
  'Business & Data Analyst',
  'UI / UX Designer',
  'Engineering Manager',
  'DevOps SRE Lead',
  'Security Engineer',
  'QA / SDET Lead',
];

function getPasswordStrength(pw: string): { label: string; pct: number; tone: string } {
  if (!pw) return { label: '', pct: 0, tone: 'bg-slate-200' };
  let score = 0;
  if (pw.length >= 6) score += 1;
  if (pw.length >= 10) score += 1;
  if (/[A-Z]/.test(pw) && /[0-9]/.test(pw)) score += 1;
  if (/[^a-zA-Z0-9]/.test(pw)) score += 1;
  if (score <= 1) return { label: 'Weak', pct: 25, tone: 'bg-rose-500' };
  if (score === 2) return { label: 'Fair', pct: 55, tone: 'bg-amber-500' };
  if (score === 3) return { label: 'Good', pct: 80, tone: 'bg-sky-500' };
  return { label: 'Strong', pct: 100, tone: 'bg-emerald-500' };
}

export const AuthView: React.FC<Props> = ({
  initialMode = 'login',
  onAuthenticated,
  onContinueGuest,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [targetRole, setTargetRole] = useState('AI Engineer');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [showForgotInfo, setShowForgotInfo] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const strength = useMemo(() => getPasswordStrength(password), [password]);

  const switchMode = (next: 'login' | 'register') => {
    setMode(next);
    setError(null);
    setShowForgotInfo(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    if (mode === 'register') {
      if (!name.trim()) {
        setError('Please enter your full name.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setBusy(true);
    try {
      if (mode === 'login') {
        const res = await apiClient.login(cleanEmail, password);
        if (!rememberMe) {
          sessionStorage.setItem('chakra-session-temp', '1');
        }
        await onAuthenticated(res.user);
      } else {
        localStorage.setItem('chakra-preferred-role', targetRole);
        const res = await apiClient.register(name.trim(), cleanEmail, password);
        await onAuthenticated(res.user);
      }
    } catch (err: any) {
      setError(err?.message || (mode === 'login' ? 'Sign in failed' : 'Registration failed'));
    } finally {
      setBusy(false);
    }
  };

  const handleDemoLogin = async () => {
    setError(null);
    setBusy(true);
    try {
      let res;
      try {
        res = await apiClient.login('candidate@chakra.ai', 'chakra-demo-pass');
      } catch {
        res = await apiClient.register('Candidate Demo', 'candidate@chakra.ai', 'chakra-demo-pass');
      }
      await onAuthenticated(res.user);
    } catch (err: any) {
      setError(err?.message || 'Demo login failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative flex min-h-[calc(100dvh-64px)] items-center justify-center overflow-hidden px-4 py-8 sm:px-6">
      <AmbientBackdrop />

      <div className="relative z-10 grid w-full max-w-5xl overflow-hidden rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-card)]/95 shadow-2xl backdrop-blur-md lg:grid-cols-[1.05fr_0.95fr]">
        {/* Left: Login / Create Account Form */}
        <div className="flex flex-col justify-between p-7 sm:p-10">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <ChakraLogo size={24} />
                <span className="text-base font-bold tracking-tight text-[var(--secondary)]">
                  Chakra<span className="font-normal text-[var(--text-muted)]">AI</span>
                </span>
              </div>

              {/* Clean Segmented Mode Switcher */}
              <div className="inline-flex rounded-full border border-[var(--border-soft)] bg-[var(--bg-main)] p-1">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className={`rounded-full px-3.5 py-1 text-xs font-semibold transition ${
                    mode === 'login'
                      ? 'bg-[var(--primary)] text-white shadow-2xs'
                      : 'text-[var(--text-muted)] hover:text-[var(--secondary)]'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className={`rounded-full px-3.5 py-1 text-xs font-semibold transition ${
                    mode === 'register'
                      ? 'bg-[var(--primary)] text-white shadow-2xs'
                      : 'text-[var(--text-muted)] hover:text-[var(--secondary)]'
                  }`}
                >
                  Create Account
                </button>
              </div>
            </div>

            <div className="mt-7">
              <h1 className="text-2xl font-bold tracking-tight text-[var(--secondary)] sm:text-3xl">
                {mode === 'login' ? 'Welcome back' : 'Create your account'}
              </h1>
              <p className="mt-1.5 text-sm text-[var(--text-muted)]">
                {mode === 'login'
                  ? 'Sign in to access your voice interviews, custom rubrics, saved resumes, and score reports.'
                  : 'Start practicing realistic voice, code, and system design interviews with Chakra AI.'}
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              {mode === 'register' && (
                <div className="grid gap-3.5 sm:grid-cols-2">
                  <label className="space-y-1.5 text-xs">
                    <span className="font-semibold text-[var(--secondary)]">Full Name</span>
                    <div className="relative">
                      <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                      <input
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Ashu Sharma"
                        className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] py-2.5 pl-9 pr-3 text-sm text-[var(--secondary)] outline-none focus:border-[var(--primary)]"
                      />
                    </div>
                  </label>

                  <label className="space-y-1.5 text-xs">
                    <span className="font-semibold text-[var(--secondary)]">Target Role</span>
                    <select
                      value={targetRole}
                      onChange={(e) => setTargetRole(e.target.value)}
                      className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] px-3 py-2.5 text-sm text-[var(--secondary)] outline-none focus:border-[var(--primary)]"
                    >
                      {TARGET_ROLES.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}

              <label className="block space-y-1.5 text-xs">
                <span className="font-semibold text-[var(--secondary)]">Email Address</span>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                    className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] py-2.5 pl-9 pr-3 text-sm text-[var(--secondary)] outline-none focus:border-[var(--primary)]"
                  />
                </div>
              </label>

              <label className="block space-y-1.5 text-xs">
                <span className="font-semibold text-[var(--secondary)]">Password</span>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'login' ? 'Enter your password' : 'Minimum 6 characters'}
                    className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] py-2.5 pl-9 pr-10 text-sm text-[var(--secondary)] outline-none focus:border-[var(--primary)]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--secondary)]"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </label>

              {mode === 'register' && (
                <>
                  {password.length > 0 && (
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-[var(--text-muted)]">Password strength</span>
                        <span className="font-semibold text-[var(--secondary)]">{strength.label}</span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-[var(--bg-main)]">
                        <div
                          className={`h-full rounded-full transition-all ${strength.tone}`}
                          style={{ width: `${strength.pct}%` }}
                        />
                      </div>
                    </div>
                  )}

                  <label className="block space-y-1.5 text-xs">
                    <span className="font-semibold text-[var(--secondary)]">Confirm Password</span>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter password"
                        className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] py-2.5 pl-9 pr-3 text-sm text-[var(--secondary)] outline-none focus:border-[var(--primary)]"
                      />
                    </div>
                  </label>
                </>
              )}

              {mode === 'login' && (
                <div className="flex items-center justify-between text-xs">
                  <label className="flex cursor-pointer items-center gap-2 text-[var(--text-main)]">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="h-3.5 w-3.5 accent-[var(--primary)]"
                    />
                    <span>Keep me signed in</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowForgotInfo((s) => !s)}
                    className="font-semibold text-[var(--primary)] hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
              )}

              {showForgotInfo && (
                <div className="rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-[11px] text-sky-900 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-200">
                  Local accounts store salted bcrypt credentials cleanly on your server. You can sign in instantly with{' '}
                  <strong>Quick Demo Candidate</strong> below or create a new account.
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#0B0F17] py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#245BDB] disabled:opacity-50 dark:bg-white dark:text-slate-950 dark:hover:bg-sky-200"
              >
                <span>
                  {busy
                    ? mode === 'login'
                      ? 'Signing in...'
                      : 'Creating account...'
                    : mode === 'login'
                      ? 'Sign In to Chakra'
                      : 'Create Account & Start'}
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>

            {/* Quick Demo Candidate + Guest Divider */}
            <div className="mt-5 space-y-3">
              <div className="relative flex items-center justify-center">
                <span className="h-px w-full bg-[var(--border-soft)]" />
                <span className="shrink-0 bg-[var(--bg-card)] px-3 text-[11px] text-[var(--text-muted)]">
                  or quick access
                </span>
                <span className="h-px w-full bg-[var(--border-soft)]" />
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleDemoLogin}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] px-3 py-2 text-xs font-semibold text-[var(--secondary)] transition hover:border-[var(--primary)] hover:text-[var(--primary)]"
                >
                  <Zap className="h-3.5 w-3.5 text-[var(--primary)]" />
                  <span>Quick Demo Account</span>
                </button>
                <button
                  type="button"
                  onClick={onContinueGuest}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-main)] px-3 py-2 text-xs font-semibold text-[var(--text-muted)] transition hover:text-[var(--secondary)]"
                >
                  <span>Continue as Guest</span>
                </button>
              </div>
            </div>
          </div>

          <div className="mt-6 flex items-center justify-between border-t border-[var(--border-soft)] pt-4 text-[11px] text-[var(--text-muted)]">
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" /> Salted bcrypt &amp; HS256 JWT
            </span>
            <button
              type="button"
              onClick={() => switchMode(mode === 'login' ? 'register' : 'login')}
              className="font-semibold text-[var(--primary)] hover:underline"
            >
              {mode === 'login' ? 'New here? Create account' : 'Already have an account? Sign in'}
            </button>
          </div>
        </div>

        {/* Right: Dark Flagship Chakra Showcase Panel */}
        <div className="hidden flex-col justify-between bg-gradient-to-br from-[#070B14] via-[#0D1730] to-[#081020] p-9 text-white lg:flex">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-medium text-sky-200">
              <Sparkles className="h-3 w-3 text-sky-300" />
              <span>Chakra AI · Voice &amp; Code Studio</span>
            </div>

            <h2 className="mt-5 font-serif text-3xl leading-snug text-white">
              Practice interviews like the real engineering loop.
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-slate-300">
              Natural barge-in voice interviews, live Python/SQL/Architecture code reviews, customizable scoring rubrics, and smart calendar alarms.
            </p>

            {/* Sample Live Voice Exchange Card */}
            <div className="mt-6 rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur-xs">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span className="inline-flex items-center gap-1.5 font-medium text-sky-300">
                  <Mic className="h-3.5 w-3.5" /> Live Interview Preview
                </span>
                <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                  21ms latency
                </span>
              </div>

              <div className="mt-3 space-y-2.5 text-xs">
                <div className="rounded-xl bg-white/10 px-3 py-2 text-slate-100">
                  Since you mentioned hybrid BM25 and vector retrieval, how do RRF weights and cross-encoder reranking hold p99 under 800ms?
                </div>
                <div className="flex items-center gap-1 rounded-xl border border-sky-400/20 bg-sky-500/10 px-3 py-2">
                  {[28, 60, 88, 45, 95, 62, 40, 78, 52, 85, 36, 68].map((h, i) => (
                    <span
                      key={i}
                      className="wave-bar flex-1 rounded-full bg-gradient-to-t from-blue-400 to-sky-200"
                      style={{ height: `${Math.round((h / 100) * 20)}px`, animationDelay: `${i * 0.08}s` }}
                    />
                  ))}
                  <span className="ml-2 text-[11px] font-medium text-sky-200">Listening...</span>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-6 space-y-2.5 border-t border-white/10 pt-5 text-xs text-slate-300">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>15 role interviews (AI/LLM, UI/UX, Analyst, Manager, SRE)</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Code2 className="h-4 w-4 shrink-0 text-sky-400" />
              <span>Real-time Code &amp; SQL review inside the Voice Room</span>
            </div>
            <div className="flex items-center gap-2.5">
              <SlidersHorizontal className="h-4 w-4 shrink-0 text-sky-400" />
              <span>Transcript-grounded reports with editable criteria weights</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
