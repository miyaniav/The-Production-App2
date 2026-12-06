import React, { useState, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { AppUser } from '../types';
import { APP_ROUTES, navigateToPath } from '../utils/router';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Crown,
  KeyRound,
  Lock,
  Mail,
  Shield,
  Sparkles,
  User,
  Zap,
} from 'lucide-react';

const IS_PROD = import.meta.env.PROD;

interface LoginPageProps {
  variant: 'crew' | 'admin';
}

export const LoginPage: React.FC<LoginPageProps> = ({ variant }) => {
  const {
    currentUser,
    activeRole,
    teamUsers,
    organizations,
    activeOrgId,
    orgsLoading,
    signInWithEmail,
    signUpWithEmail,
    resetPassword,
    signInWithGoogle,
    switchActiveUser,
    setSimulatedRole,
    logout,
  } = useApp();

  const isAdminPortal = variant === 'admin';

  const [mode, setMode] = useState<'signin' | 'signup' | 'forgot'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [destination, setDestination] = useState<'auto' | 'techs' | 'dashboard' | 'admin'>(
    isAdminPortal ? 'admin' : 'auto'
  );
  const [brokenAvatarIds, setBrokenAvatarIds] = useState<Record<string, boolean>>({});

  const visibleAccounts = useMemo(() => {
    if (IS_PROD) return [];
    if (isAdminPortal) {
      return teamUsers.filter((u) =>
        ['Admin', 'Production Manager', 'Finance & Billing'].includes(u.role)
      );
    }
    return teamUsers;
  }, [teamUsers, isAdminPortal]);

  const resolveRedirectPath = (role: string): string => {
    if (isAdminPortal || destination === 'admin') {
      return APP_ROUTES.admin;
    }
    if (destination === 'techs') return APP_ROUTES.techs;
    if (destination === 'dashboard') return APP_ROUTES.dashboard;
    if (['Technician', 'Lead Engineer', 'Warehouse Lead'].includes(role)) {
      return APP_ROUTES.techs;
    }
    return APP_ROUTES.dashboard;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setLoading(true);

    try {
      if (mode === 'signin') {
        await signInWithEmail(email, password);
        if (isAdminPortal) {
          const matched = teamUsers.find(
            (u) => (u.email || '').toLowerCase() === email.trim().toLowerCase()
          );
          if (
            matched &&
            !['Admin', 'Production Manager', 'Finance & Billing'].includes(matched.role)
          ) {
            setError(
              `Signed in as ${matched.displayName} (${matched.role}), which does not have Admin Console privileges.`
            );
            setLoading(false);
            return;
          }
          setSimulatedRole(null);
          navigateToPath(APP_ROUTES.admin);
        } else {
          const matched = teamUsers.find(
            (u) => (u.email || '').toLowerCase() === email.trim().toLowerCase()
          );
          navigateToPath(resolveRedirectPath(matched?.role || activeRole));
        }
      } else if (mode === 'signup') {
        if (password.length < 6) {
          setError('Password must be at least 6 characters.');
          setLoading(false);
          return;
        }
        await signUpWithEmail(email, password, displayName || undefined);
        navigateToPath(APP_ROUTES.onboarding);
      } else {
        await resetPassword(email);
        setSuccessMsg('Password reset link sent to your email.');
      }
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
        setError('Invalid credentials. Please verify your email and password.');
      } else {
        setError(err?.message || 'Authentication failed. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setLoading(true);
    try {
      await signInWithGoogle();
      navigateToPath(isAdminPortal ? APP_ROUTES.admin : APP_ROUTES.dashboard);
    } catch (err: any) {
      setError(err?.message || 'Google sign-in could not complete.');
    } finally {
      setLoading(false);
    }
  };

  const handleQuickLogin = (user: AppUser) => {
    if (IS_PROD) return;
    switchActiveUser(user);
    if (isAdminPortal) {
      setSimulatedRole(user.role);
      navigateToPath(APP_ROUTES.admin);
    } else {
      navigateToPath(resolveRedirectPath(user.role));
    }
  };

  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100 flex flex-col font-sans selection:bg-amber-500/20 selection:text-amber-200">
      {/* Compact Header */}
      <header className="h-16 border-b border-neutral-800 bg-neutral-950/90">
        <div className="max-w-5xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => navigateToPath(APP_ROUTES.home)}
            className="flex items-center gap-2 text-xs font-medium text-neutral-300 hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 text-amber-400" />
            <span>Back to Home</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigateToPath(APP_ROUTES.docs)}
              className="px-3 py-1.5 text-xs font-medium text-neutral-300 hover:text-white bg-neutral-900 border border-neutral-800 rounded-lg cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <BookOpen className="w-3.5 h-3.5 text-amber-400" />
              <span>Help &amp; Docs</span>
            </button>
            <button
              type="button"
              onClick={() => navigateToPath(isAdminPortal ? APP_ROUTES.login : APP_ROUTES.loginadmin)}
              className="px-3 py-1.5 text-xs font-medium text-neutral-300 hover:text-white bg-neutral-900 border border-neutral-800 rounded-lg cursor-pointer whitespace-nowrap"
            >
              {isAdminPortal ? 'Switch to Crew Login (/log in)' : 'Admin Login (/loginadmin)'}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left Identity & 1-Click Account Panel */}
          <div className="lg:col-span-5 bg-neutral-900 border border-neutral-800 rounded-xl p-6 flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-[4px] bg-amber-400 text-white flex items-center justify-center font-bold text-xs">
                  {isAdminPortal ? <Crown className="w-4 h-4" /> : <KeyRound className="w-4 h-4" />}
                </div>
                <div>
                  <div className="text-[11px] font-mono uppercase tracking-wider text-amber-400">
                    {isAdminPortal ? 'Route · /loginadmin' : 'Route · /log in'}
                  </div>
                  <h1 className="font-display text-xl font-semibold uppercase text-white tracking-tight">
                    {isAdminPortal ? 'Admin Operations Sign-In' : 'Crew & Production Sign-In'}
                  </h1>
                </div>
              </div>

              <p className="text-xs text-neutral-300 leading-relaxed">
                {isAdminPortal
                  ? 'Authorized access for Executive Operations, Production Management, and Finance leads overseeing applications, receivables, and crew rosters.'
                  : 'Sign in to check field shift calls, warehouse pull lists, stage diagrams, or management operations.'}
              </p>

              {currentUser && (
                <div className="p-3 bg-neutral-950 border border-neutral-800 rounded-lg space-y-2">
                  <div className="text-[11px] font-mono text-neutral-400">
                    Signed in · {currentUser.displayName || currentUser.email} · {activeRole}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {!orgsLoading && organizations.length === 0 && !activeOrgId ? (
                      <button
                        type="button"
                        onClick={() => navigateToPath(APP_ROUTES.onboarding)}
                        className="px-3 py-1.5 bg-amber-400 hover:bg-amber-300 text-neutral-950 text-xs font-bold rounded-md cursor-pointer"
                      >
                        Create or Join Workspace →
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          navigateToPath(isAdminPortal ? APP_ROUTES.admin : resolveRedirectPath(activeRole))
                        }
                        className="px-3 py-1.5 bg-amber-400 hover:bg-amber-300 text-neutral-950 text-xs font-bold rounded-md cursor-pointer"
                      >
                        Continue to {isAdminPortal ? '/admin' : 'Portal'} →
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={logout}
                      className="px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-medium rounded-md cursor-pointer"
                    >
                      Sign Out
                    </button>
                  </div>
                </div>
              )}

              {/* Dev-only 1-Click Fast Role Login */}
              {!IS_PROD && (
                <div className="space-y-2.5 pt-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-white flex items-center gap-1.5">
                      <Zap className="w-3.5 h-3.5 text-amber-400" />
                      <span>{isAdminPortal ? '1-Click Admin Accounts' : '1-Click Crew Roster Login'}</span>
                    </span>
                    <span className="text-[10px] font-mono text-neutral-500">Dev Only</span>
                  </div>

                  <div className="space-y-2">
                    {visibleAccounts.length === 0 ? (
                      <div className="p-3 rounded-lg bg-neutral-950 border border-neutral-800 text-xs text-neutral-400">
                        Sign in with email/password or Google SSO on the right.
                      </div>
                    ) : (
                      visibleAccounts.map((user) => {
                        const showImg = Boolean(user.photoURL) && !brokenAvatarIds[user.uid];
                        return (
                          <button
                            key={user.uid}
                            type="button"
                            onClick={() => handleQuickLogin(user)}
                            className="w-full flex items-center justify-between gap-3 p-2.5 rounded-lg bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 hover:border-amber-400/50 transition-colors cursor-pointer text-left"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              {showImg ? (
                                <img
                                  src={user.photoURL!}
                                  alt={user.displayName || 'Crew Member'}
                                  onError={() =>
                                    setBrokenAvatarIds((prev) => ({ ...prev, [user.uid]: true }))
                                  }
                                  className="w-7 h-7 rounded-full object-cover border border-neutral-700 shrink-0"
                                />
                              ) : (
                                <div className="w-7 h-7 rounded-full bg-amber-400/15 text-amber-300 border border-amber-400/30 font-bold text-xs flex items-center justify-center shrink-0">
                                  {(user.displayName || user.email || 'U')[0].toUpperCase()}
                                </div>
                              )}
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-white truncate">
                                  {user.displayName || user.email}
                                </div>
                                <div className="text-[11px] font-mono text-neutral-400 truncate">
                                  {user.role} · {user.email}
                                </div>
                              </div>
                            </div>
                            <ArrowRight className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-neutral-800 flex items-center justify-between text-[11px] font-mono text-neutral-500">
              <span className="flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5 text-emerald-400" />
                <span>Firebase Auth</span>
              </span>
              <span>StageGrid AV</span>
            </div>
          </div>

          {/* Right Form Panel */}
          <div className="lg:col-span-7 bg-neutral-900 border border-neutral-800 rounded-xl p-6 sm:p-8 flex flex-col justify-between space-y-5">
            <div className="space-y-5">
              {!isAdminPortal && mode !== 'forgot' && (
                <div className="flex rounded-lg bg-neutral-950 p-1 border border-neutral-800 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('signin');
                      setError(null);
                      setSuccessMsg(null);
                    }}
                    className={`flex-1 py-2 font-semibold rounded-md transition-colors cursor-pointer ${
                      mode === 'signin'
                        ? 'bg-neutral-800 text-white'
                        : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('signup');
                      setError(null);
                      setSuccessMsg(null);
                    }}
                    className={`flex-1 py-2 font-semibold rounded-md transition-colors cursor-pointer ${
                      mode === 'signup'
                        ? 'bg-neutral-800 text-white'
                        : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    Create Crew Account
                  </button>
                </div>
              )}

              {error && (
                <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-lg text-xs text-rose-300 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {successMsg && (
                <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-lg text-xs text-emerald-300 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{successMsg}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                {mode === 'signup' && (
                  <div>
                    <label className="block text-xs font-medium text-neutral-300 mb-1">
                      Full Name *
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-neutral-500 absolute left-3 top-2.5" />
                      <input
                        type="text"
                        required
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="e.g. Alex Rivers"
                        className="w-full pl-9 pr-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-amber-400"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-neutral-300">
                      {isAdminPortal ? 'Admin Email Address *' : 'Work Email Address *'}
                    </label>
                  </div>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-neutral-500 absolute left-3 top-2.5" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="ops@company.com"
                      className="w-full pl-9 pr-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white placeholder-neutral-500 font-mono focus:outline-none focus:border-amber-400"
                    />
                  </div>
                </div>

                {mode !== 'forgot' && (
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-medium text-neutral-300">Password *</label>
                      {mode === 'signin' && (
                        <button
                          type="button"
                          onClick={() => {
                            setMode('forgot');
                            setError(null);
                            setSuccessMsg(null);
                          }}
                          className="text-[11px] text-amber-400 hover:underline cursor-pointer"
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-neutral-500 absolute left-3 top-2.5" />
                      <input
                        type="password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••••••"
                        className="w-full pl-9 pr-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white placeholder-neutral-500 font-mono focus:outline-none focus:border-amber-400"
                      />
                    </div>
                  </div>
                )}

                {!isAdminPortal && mode === 'signin' && (
                  <div>
                    <label className="block text-xs font-medium text-neutral-300 mb-1">
                      Landing Destination After Sign-In
                    </label>
                    <select
                      value={destination}
                      onChange={(e) => setDestination(e.target.value as any)}
                      className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-amber-400"
                    >
                      <option value="auto">Auto by Role (/techs for crew, /dashboard for leads)</option>
                      <option value="techs">Technician Call Portal (/techs)</option>
                      <option value="dashboard">Production Dashboard (/dashboard)</option>
                      <option value="admin">Admin Console (/admin)</option>
                    </select>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 bg-amber-400 hover:bg-amber-300 text-neutral-950 text-xs font-bold rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <span>
                    {loading
                      ? 'Authenticating...'
                      : mode === 'signin'
                      ? isAdminPortal
                        ? 'Enter Admin Console'
                        : 'Sign In to Workspace'
                      : mode === 'signup'
                      ? 'Create Account'
                      : 'Send Password Reset'}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </form>

              {mode === 'forgot' && (
                <button
                  type="button"
                  onClick={() => setMode('signin')}
                  className="text-xs text-amber-400 hover:underline cursor-pointer"
                >
                  ← Back to Sign In
                </button>
              )}

              {mode !== 'forgot' && (
                <div className="space-y-3 pt-2">
                  <div className="relative flex items-center">
                    <div className="flex-grow border-t border-neutral-800" />
                    <span className="mx-3 text-[10px] font-mono uppercase text-neutral-500">
                      or Google SSO
                    </span>
                    <div className="flex-grow border-t border-neutral-800" />
                  </div>

                  <button
                    type="button"
                    onClick={handleGoogleSignIn}
                    disabled={loading}
                    className="w-full flex items-center justify-center gap-2 px-3 py-2 bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 rounded-lg text-xs font-semibold text-white transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <span>Continue with Google Account</span>
                  </button>
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-neutral-800 flex flex-wrap items-center justify-between gap-3 text-xs text-neutral-400">
              <button
                type="button"
                onClick={() => navigateToPath(APP_ROUTES.docs)}
                className="text-neutral-300 hover:text-white hover:underline cursor-pointer"
              >
                Need help? Read User Guide &amp; API Docs →
              </button>
              <div className="flex items-center gap-2">
                <span>New company?</span>
                <button
                  type="button"
                  onClick={() => navigateToPath(APP_ROUTES.onboarding)}
                  className="text-amber-400 hover:underline cursor-pointer font-medium"
                >
                  Create Workspace →
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
