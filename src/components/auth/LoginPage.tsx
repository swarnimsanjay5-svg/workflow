import { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Building2,
  Eye,
  EyeOff,
  GraduationCap,
  Moon,
  Play,
  ShieldCheck,
  Sparkles,
  Sun,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth.tsx';
import { useTheme } from '../../hooks/useTheme.tsx';
import {
  validateLoginInput,
  validateOwnerBootstrapInput,
} from '../../shared/authValidation.ts';
import type { UserRole } from '../../shared/types.ts';
import { AppFooter } from '../shared/AppFooter.tsx';
import { useToast } from '../shared/ToastProvider.tsx';

type LoginTab = UserRole | 'DEMO';

const PORTAL_META: Record<
  UserRole,
  {
    tabLabel: string;
    heading: string;
    subtitle: string;
    identifierLabel: string;
    identifierPlaceholder: string;
    helperText: string;
    icon: typeof ShieldCheck;
  }
> = {
  OWNER: {
    tabLabel: 'Owner Login',
    heading: 'Institute Administration',
    subtitle: 'Manage batches, teachers, students, monthly cycles, attendance, and schedules.',
    identifierLabel: 'Owner Email or Login ID',
    identifierPlaceholder: 'owner@institute.com or OWN-001',
    helperText: 'Use your registered owner email or assigned Owner ID.',
    icon: ShieldCheck,
  },
  TEACHER: {
    tabLabel: 'Teacher Login',
    heading: 'Faculty Portal',
    subtitle: 'Schedule classes, mark live attendance, and publish test results.',
    identifierLabel: 'Teacher ID or Email',
    identifierPlaceholder: 'TCH-001',
    helperText: 'Use the Teacher ID and password provided by your institute owner.',
    icon: BookOpen,
  },
  STUDENT: {
    tabLabel: 'Student Login',
    heading: 'Student Portal',
    subtitle: 'Track attendance, upcoming classes, test notices, results, and monthly fee cycles.',
    identifierLabel: 'Student ID',
    identifierPlaceholder: 'STU-2026-001',
    helperText: 'Sign in using your assigned Student ID and password.',
    icon: GraduationCap,
  },
};

export function LoginPage() {
  const {
    status,
    statusLoading,
    routeNotice,
    clearRouteNotice,
    login,
    bootstrapOwner,
    enterDemoMode,
    refreshStatus,
  } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { showToast } = useToast();

  const [selectedTab, setSelectedTab] = useState<LoginTab>('OWNER');
  const [setupMode, setSetupMode] = useState(false);

  // Login form state
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [submittingLogin, setSubmittingLogin] = useState(false);

  // Initial Owner Setup form state
  const [instituteName, setInstituteName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [confirmOwnerPassword, setConfirmOwnerPassword] = useState('');
  const [setupError, setSetupError] = useState<string | null>(null);
  const [submittingSetup, setSubmittingSetup] = useState(false);

  const selectedRole: UserRole = selectedTab === 'DEMO' ? 'OWNER' : selectedTab;
  const meta = PORTAL_META[selectedRole];
  const ActiveIcon = meta.icon;

  const showSetupOption = selectedRole === 'OWNER' && selectedTab !== 'DEMO';
  const supabaseMissing = Boolean(status && !status.supabaseConfigured);
  const schemaPending = Boolean(status && status.supabaseConfigured && !status.schemaReady);

  const handleTabSwitch = (tab: LoginTab) => {
    setSelectedTab(tab);
    setSetupMode(false);
    setLoginError(null);
    setSetupError(null);
  };

  const handleLaunchDemo = (role: UserRole) => {
    enterDemoMode(role);
    showToast({
      type: 'success',
      title: `Demo Mode: ${role === 'OWNER' ? 'Owner' : role === 'TEACHER' ? 'Teacher' : 'Student'} Portal`,
      message: 'Exploring Work Flow with interactive sample coaching data.',
    });
  };

  const handleLoginSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoginError(null);
    clearRouteNotice();

    const check = validateLoginInput(selectedRole, identifier, password);
    if (!check.valid) {
      setLoginError(check.error ?? 'Please check your login details.');
      return;
    }

    setSubmittingLogin(true);
    const result = await login(selectedRole, identifier, password);
    setSubmittingLogin(false);

    if (!result.ok) {
      setLoginError(result.error ?? 'Unable to sign in.');
      showToast({
        type: 'error',
        title: 'Sign in failed',
        message: result.error ?? 'Check your credentials and portal role.',
      });
    } else {
      showToast({
        type: 'success',
        title: 'Welcome to Work Flow',
        message: `Signed in to ${meta.tabLabel}.`,
      });
    }
  };

  const handleSetupSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSetupError(null);
    clearRouteNotice();

    const check = validateOwnerBootstrapInput({
      instituteName,
      fullName: ownerName,
      email: ownerEmail,
      phone: ownerPhone,
      password: ownerPassword,
      confirmPassword: confirmOwnerPassword,
    });

    if (!check.valid) {
      setSetupError(check.error ?? 'Please verify all owner setup fields.');
      return;
    }

    setSubmittingSetup(true);
    const result = await bootstrapOwner({
      instituteName: instituteName.trim(),
      fullName: ownerName.trim(),
      email: ownerEmail.trim(),
      phone: ownerPhone.trim(),
      password: ownerPassword,
    });
    setSubmittingSetup(false);

    if (!result.ok) {
      setSetupError(result.error ?? 'Failed to initialize owner account.');
      showToast({
        type: 'error',
        title: 'Could not create owner account',
        message: result.error ?? 'Please review the setup fields.',
      });
    } else {
      showToast({
        type: 'success',
        title: 'Institute created',
        message: 'Your Work Flow Owner account is ready.',
      });
    }
  };

  const inputClass =
    'mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-950 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-[#1D2D25] dark:bg-[#030605] dark:text-white dark:placeholder:text-zinc-500 dark:focus:border-[#00E599] dark:focus:ring-[#00E599]/20';

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#09090E] dark:bg-[#020403] dark:text-white flex flex-col lg:grid lg:grid-cols-12 lg:grid-rows-[1fr_auto] transition-colors duration-200">
      {/* Left Architectural Brand Column */}
      <section className="order-2 lg:order-1 relative flex flex-col justify-between bg-[#040806] yagpal-brand-mesh px-6 py-8 text-white sm:px-10 lg:col-span-5 lg:px-12 lg:py-12 border-t lg:border-t-0 lg:border-r border-[#172820]">
        <div>
          <div className="hidden lg:flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <span className="h-3 w-3 rounded-sm bg-[#00E599] shadow-[0_0_12px_rgba(0,229,153,0.65)]" />
              <span className="text-xl font-bold tracking-tight text-white whitespace-nowrap">
                Work Flow
              </span>
            </div>
            <span className="rounded-md border border-[#1B3328] bg-[#09130E] px-2.5 py-1 font-mono text-[11px] text-[#00E599] whitespace-nowrap">
              Institute OS
            </span>
          </div>

          <div className="mt-2 lg:mt-14 max-w-md yagpal-enter">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#00E599]">
              Centralized Coaching Institute Operations
            </p>
            <h1 className="mt-3 text-2xl font-bold leading-[1.16] text-white sm:text-3xl lg:text-4xl [text-wrap:balance]">
              One unified system for owners, teachers, and students.
            </h1>
            <p className="mt-4 text-sm leading-relaxed text-zinc-300">
              Role-isolated portals backed by PostgreSQL Row Level Security. Explore live with your
              institute credentials or launch Demo Mode anytime.
            </p>
          </div>

          <dl className="mt-9 grid grid-cols-1 gap-3.5 border-t border-[#182921] pt-7 sm:grid-cols-3 lg:grid-cols-1">
            <div className="flex items-start gap-3.5 rounded-xl border border-[#172820] bg-[#08100C]/80 p-3.5 transition-colors hover:border-[#00E599]/35">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#00E599]/25 bg-[#00E599]/10 text-[#00E599]">
                <Building2 className="h-4 w-4" />
              </div>
              <div>
                <dt className="text-sm font-semibold text-white">Owner Administration</dt>
                <dd className="mt-0.5 text-xs text-zinc-400">
                  Monthly cycles, batches, weekly schedulers, parent reports, and PDF exports.
                </dd>
              </div>
            </div>
            <div className="flex items-start gap-3.5 rounded-xl border border-[#172820] bg-[#08100C]/80 p-3.5 transition-colors hover:border-[#00E599]/35">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#00E599]/25 bg-[#00E599]/10 text-[#00E599]">
                <UserCheck className="h-4 w-4" />
              </div>
              <div>
                <dt className="text-sm font-semibold text-white">Teacher Workflows</dt>
                <dd className="mt-0.5 text-xs text-zinc-400">
                  Multi-class weekly scheduling, IST live attendance, and individual PDF reports.
                </dd>
              </div>
            </div>
            <div className="flex items-start gap-3.5 rounded-xl border border-[#172820] bg-[#08100C]/80 p-3.5 transition-colors hover:border-[#00E599]/35">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#00E599]/25 bg-[#00E599]/10 text-[#00E599]">
                <GraduationCap className="h-4 w-4" />
              </div>
              <div>
                <dt className="text-sm font-semibold text-white">Student Access</dt>
                <dd className="mt-0.5 text-xs text-zinc-400">
                  Attendance insights, Meet links, test notices, published results, and fee cycles.
                </dd>
              </div>
            </div>
          </dl>
        </div>

        <div className="mt-10 border-t border-[#182921] pt-6 text-xs text-zinc-400 flex flex-wrap items-center gap-x-2 gap-y-1">
          <span>Supabase Auth</span>
          <span aria-hidden="true">·</span>
          <span>PostgreSQL RLS</span>
          <span aria-hidden="true">·</span>
          <span>Role-Verified Portals</span>
        </div>
      </section>

      {/* Right Authentication Workspace */}
      <main className="order-1 lg:order-2 yagpal-aurora-bg flex flex-col justify-center px-4 py-5 sm:px-8 lg:col-span-7 lg:px-14 lg:py-12">
        <div className="mx-auto w-full max-w-xl space-y-5 yagpal-enter">
          {/* Compact Top Bar */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 lg:hidden">
              <span className="h-2.5 w-2.5 rounded-sm bg-indigo-600 dark:bg-[#00E599] dark:shadow-[0_0_10px_rgba(0,229,153,0.6)]" />
              <span className="text-lg font-bold tracking-tight text-slate-950 dark:text-white">
                Work Flow
              </span>
            </div>
            <div className="hidden lg:block font-mono text-xs text-slate-500 dark:text-zinc-400">
              Secure Institute Sign-In
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-all hover:bg-slate-50 dark:border-[#1B2B23] dark:bg-[#080D0B] dark:text-[#00E599] dark:hover:bg-[#0D1612] dark:hover:border-[#00E599]/50 whitespace-nowrap"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="h-4 w-4" />
                  <span>Light Mode</span>
                </>
              ) : (
                <>
                  <Moon className="h-4 w-4 text-indigo-600" />
                  <span>Dark Mode</span>
                </>
              )}
            </button>
          </div>

          {routeNotice && (
            <div
              role="status"
              className="flex items-start justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/30 dark:text-amber-200"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
                <span>{routeNotice}</span>
              </div>
              <button
                type="button"
                onClick={clearRouteNotice}
                className="text-xs font-medium underline whitespace-nowrap shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {supabaseMissing && selectedTab !== 'DEMO' && (
            <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm dark:border-[#1B2B23] dark:bg-[#080D0B]">
              <div className="flex items-center justify-between gap-3">
                <p className="font-semibold text-slate-950 dark:text-white">
                  Connect your Supabase environment variables to sign in
                </p>
                <button
                  type="button"
                  disabled={statusLoading}
                  onClick={() => void refreshStatus()}
                  className="text-xs font-semibold text-indigo-600 hover:underline dark:text-[#00E599] disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  {statusLoading ? 'Checking...' : 'Recheck'}
                </button>
              </div>
              {status && (status.missingClientVars.length > 0 || status.missingServerVars.length > 0) && (
                <p className="mt-1.5 font-mono text-[11px] text-amber-700 dark:text-amber-300">
                  Missing on server:{' '}
                  {[...status.missingClientVars, ...status.missingServerVars].join(', ')}
                </p>
              )}
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                Add these in your hosting dashboard (e.g. Vercel → Settings → Environment Variables)
                and redeploy, or switch to the{' '}
                <strong className="dark:text-[#00E599]">Demo Mode</strong> tab to preview Work Flow
                immediately with sample coaching data.
              </p>
            </div>
          )}

          {schemaPending && selectedTab !== 'DEMO' && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/25 dark:text-amber-200">
              <div className="flex items-center justify-between gap-3">
                <p className="font-semibold">Supabase connected — database migrations pending</p>
                <button
                  type="button"
                  disabled={statusLoading}
                  onClick={() => void refreshStatus()}
                  className="text-xs font-semibold text-indigo-700 hover:underline dark:text-[#00E599] disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  {statusLoading ? 'Checking...' : 'Recheck'}
                </button>
              </div>
              <p className="mt-1 text-xs leading-relaxed">
                Paste <code className="font-mono">supabase/migrations/001_initial_schema.sql</code> and{' '}
                <code className="font-mono">002_rls_policies.sql</code> in Supabase SQL Editor, or try{' '}
                <button
                  type="button"
                  onClick={() => handleTabSwitch('DEMO')}
                  className="font-semibold underline dark:text-[#00E599]"
                >
                  Demo Mode
                </button>{' '}
                right away.
              </p>
            </div>
          )}

          {status?.serviceRoleInvalid && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900 dark:border-red-500/40 dark:bg-red-950/30 dark:text-red-200">
              <p className="font-semibold">Invalid Server Secret Key</p>
              <p className="mt-1 text-xs leading-relaxed">
                {status.diagnosticHint ||
                  'Update SUPABASE_SERVICE_ROLE_KEY in AI Studio Secrets with your Supabase Secret key (sb_secret_... or service_role JWT), then click Recheck.'}
              </p>
            </div>
          )}

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm yagpal-card-elevated sm:p-7">
            {/* Segmented Portal Switcher: Owner | Teacher | Student | Demo Mode */}
            <div
              role="tablist"
              aria-label="Select login portal or demo mode"
              className="grid grid-cols-2 sm:grid-cols-4 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-[#030605] dark:border dark:border-[#182921]"
            >
              {(['OWNER', 'TEACHER', 'STUDENT'] as UserRole[]).map((role) => {
                const isSelected = !setupMode && selectedTab === role;
                return (
                  <button
                    key={role}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => handleTabSwitch(role)}
                    className={`min-h-[40px] rounded-lg px-2 py-2 text-xs font-semibold transition-all whitespace-nowrap ${
                      isSelected
                        ? 'bg-white text-slate-950 shadow-sm dark:bg-gradient-to-r dark:from-[#00E599] dark:to-[#10F5A8] dark:text-[#02120B] dark:shadow-[0_4px_14px_rgba(0,229,153,0.3)]'
                        : 'text-slate-600 hover:text-slate-950 dark:text-zinc-400 dark:hover:text-white'
                    }`}
                  >
                    {PORTAL_META[role].tabLabel}
                  </button>
                );
              })}

              <button
                type="button"
                role="tab"
                aria-selected={!setupMode && selectedTab === 'DEMO'}
                onClick={() => handleTabSwitch('DEMO')}
                className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold transition-all whitespace-nowrap ${
                  !setupMode && selectedTab === 'DEMO'
                    ? 'bg-indigo-600 text-white shadow-sm dark:bg-gradient-to-r dark:from-[#00E599] dark:to-[#10F5A8] dark:text-[#02120B] dark:shadow-[0_4px_14px_rgba(0,229,153,0.3)]'
                    : 'text-indigo-700 hover:bg-indigo-50 dark:text-[#00E599] dark:hover:bg-[#00E599]/10'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                <span>Demo Mode</span>
              </button>
            </div>

            {selectedTab === 'DEMO' && !setupMode ? (
              <div className="mt-6 space-y-5 yagpal-enter">
                <div>
                  <div className="flex items-center gap-2 text-xs font-semibold text-indigo-600 dark:text-[#00E599]">
                    <Sparkles className="h-4 w-4 shrink-0" />
                    <span>Interactive Sample Environment</span>
                  </div>
                  <h2 className="mt-1.5 text-xl font-bold tracking-tight text-slate-950 dark:text-white">
                    Explore Work Flow with Sample Data
                  </h2>
                  <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400">
                    Test every feature—monthly cycles, auto-renewal, fee calendar, batch rosters, live
                    attendance, and parent PDF reports—without signing in or touching live records.
                  </p>
                </div>

                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={() => handleLaunchDemo('OWNER')}
                    className="group flex w-full items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-left transition-all hover:border-indigo-400 hover:bg-white dark:border-[#1B2B23] dark:bg-[#050A08] dark:hover:border-[#00E599] dark:hover:bg-[#0A1410]"
                  >
                    <div className="flex items-start gap-3">
                      <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-100 text-indigo-700 dark:bg-[#00E599]/15 dark:text-[#00E599]">
                        <ShieldCheck className="h-4 w-4" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-slate-950 dark:text-white">
                          Launch Owner Portal Demo
                        </p>
                        <p className="mt-0.5 text-xs text-slate-600 dark:text-zinc-400">
                          Monthly cycles, 1-click paid, fee calendar, student directory &amp; parent reports.
                        </p>
                      </div>
                    </div>
                    <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-950 text-white transition-transform group-hover:translate-x-0.5 dark:bg-[#00E599] dark:text-[#02120B]">
                      <Play className="h-3.5 w-3.5" />
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleLaunchDemo('TEACHER')}
                    className="group flex w-full items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-left transition-all hover:border-indigo-400 hover:bg-white dark:border-[#1B2B23] dark:bg-[#050A08] dark:hover:border-[#00E599] dark:hover:bg-[#0A1410]"
                  >
                    <div className="flex items-start gap-3">
                      <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-100 text-indigo-700 dark:bg-[#00E599]/15 dark:text-[#00E599]">
                        <BookOpen className="h-4 w-4" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-slate-950 dark:text-white">
                          Launch Teacher Portal Demo
                        </p>
                        <p className="mt-0.5 text-xs text-slate-600 dark:text-zinc-400">
                          Weekly class scheduler, live attendance marking, test marks &amp; PDF exports.
                        </p>
                      </div>
                    </div>
                    <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-950 text-white transition-transform group-hover:translate-x-0.5 dark:bg-[#00E599] dark:text-[#02120B]">
                      <Play className="h-3.5 w-3.5" />
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleLaunchDemo('STUDENT')}
                    className="group flex w-full items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-left transition-all hover:border-indigo-400 hover:bg-white dark:border-[#1B2B23] dark:bg-[#050A08] dark:hover:border-[#00E599] dark:hover:bg-[#0A1410]"
                  >
                    <div className="flex items-start gap-3">
                      <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-100 text-indigo-700 dark:bg-[#00E599]/15 dark:text-[#00E599]">
                        <GraduationCap className="h-4 w-4" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-slate-950 dark:text-white">
                          Launch Student Portal Demo
                        </p>
                        <p className="mt-0.5 text-xs text-slate-600 dark:text-zinc-400">
                          Subject-wise attendance, upcoming Meet classes, published results &amp; fee ledger.
                        </p>
                      </div>
                    </div>
                    <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-950 text-white transition-transform group-hover:translate-x-0.5 dark:bg-[#00E599] dark:text-[#02120B]">
                      <Play className="h-3.5 w-3.5" />
                    </span>
                  </button>
                </div>

                <p className="text-xs text-slate-500 dark:text-zinc-400">
                  Tip: Once inside Demo Mode, you can switch directly between Owner, Teacher, and
                  Student portals from the top bar.
                </p>
              </div>
            ) : !setupMode ? (
              <div className="mt-6">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-semibold text-indigo-600 dark:text-[#00E599]">
                      <ActiveIcon className="h-4 w-4 shrink-0" />
                      <span>{meta.tabLabel}</span>
                    </div>
                    <h2 className="mt-1.5 text-xl font-bold tracking-tight text-slate-950 dark:text-white">
                      {meta.heading}
                    </h2>
                    <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400">{meta.subtitle}</p>
                  </div>
                </div>

                <form onSubmit={handleLoginSubmit} noValidate className="mt-6 space-y-4">
                  <div>
                    <label
                      htmlFor="login-identifier"
                      className="block text-sm font-medium text-slate-700 dark:text-zinc-300"
                    >
                      {meta.identifierLabel}
                    </label>
                    <input
                      id="login-identifier"
                      name="identifier"
                      type="text"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder={meta.identifierPlaceholder}
                      autoComplete="username"
                      className={inputClass}
                    />
                    <p className="mt-1.5 text-xs text-slate-500 dark:text-zinc-400">
                      {meta.helperText}
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="login-password"
                      className="block text-sm font-medium text-slate-700 dark:text-zinc-300"
                    >
                      Password
                    </label>
                    <div className="relative mt-1.5">
                      <input
                        id="login-password"
                        name="password"
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
                        autoComplete="current-password"
                        className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pr-12 pl-3.5 text-sm text-slate-950 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-[#1D2D25] dark:bg-[#030605] dark:text-white dark:placeholder:text-zinc-500 dark:focus:border-[#00E599] dark:focus:ring-[#00E599]/20"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-slate-500 hover:text-slate-800 dark:text-zinc-400 dark:hover:text-white"
                      >
                        {showPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {loginError && (
                    <div
                      role="alert"
                      className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800 dark:border-red-500/40 dark:bg-red-950/30 dark:text-red-200"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                      <span>{loginError}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submittingLogin}
                    className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-slate-950 px-4 py-2.5 text-sm font-semibold text-white transition-all hover:bg-slate-800 disabled:opacity-60 dark:bg-gradient-to-r dark:from-[#00E599] dark:to-[#10F5A8] dark:text-[#02120B] dark:hover:brightness-105 dark:shadow-[0_8px_24px_-4px_rgba(0,229,153,0.4)] whitespace-nowrap"
                  >
                    <span>{submittingLogin ? 'Signing in...' : `Sign in to ${meta.tabLabel}`}</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </form>

                {showSetupOption && (
                  <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5 text-xs text-slate-600 dark:border-[#182921] dark:text-zinc-400">
                    <span>New coaching institute or need an Owner account?</span>
                    <button
                      type="button"
                      onClick={() => {
                        setSetupMode(true);
                        setLoginError(null);
                      }}
                      className="font-semibold text-indigo-600 hover:underline dark:text-[#00E599] whitespace-nowrap"
                    >
                      Owner Sign Up / Register Institute
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-6">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <h2 className="text-xl font-bold tracking-tight text-slate-950 dark:text-white">
                      Owner Sign Up — Register Your Institute
                    </h2>
                    <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400">
                      Creates your coaching institute and assigns your unique Owner Login ID (e.g.{' '}
                      <span className="font-mono text-slate-900 dark:text-[#00E599]">OWN-001</span>).
                      Sign in anytime with your email or Owner ID.
                    </p>
                  </div>
                </div>

                <form onSubmit={handleSetupSubmit} noValidate className="mt-5 space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="setup-institute-name"
                        className="block text-sm font-medium text-slate-700 dark:text-zinc-300"
                      >
                        Institute Name
                      </label>
                      <input
                        id="setup-institute-name"
                        type="text"
                        value={instituteName}
                        onChange={(e) => setInstituteName(e.target.value)}
                        placeholder="Work Flow Coaching Academy"
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="setup-owner-name"
                        className="block text-sm font-medium text-slate-700 dark:text-zinc-300"
                      >
                        Owner Full Name
                      </label>
                      <input
                        id="setup-owner-name"
                        type="text"
                        value={ownerName}
                        onChange={(e) => setOwnerName(e.target.value)}
                        placeholder="Rohan Sharma"
                        className={inputClass}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="setup-owner-email"
                        className="block text-sm font-medium text-slate-700 dark:text-zinc-300"
                      >
                        Owner Email
                      </label>
                      <input
                        id="setup-owner-email"
                        type="email"
                        value={ownerEmail}
                        onChange={(e) => setOwnerEmail(e.target.value)}
                        placeholder="owner@academy.in"
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="setup-owner-phone"
                        className="block text-sm font-medium text-slate-700 dark:text-zinc-300"
                      >
                        Phone Number
                      </label>
                      <input
                        id="setup-owner-phone"
                        type="tel"
                        value={ownerPhone}
                        onChange={(e) => setOwnerPhone(e.target.value)}
                        placeholder="+91 98765 43210"
                        className={inputClass}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="setup-password"
                        className="block text-sm font-medium text-slate-700 dark:text-zinc-300"
                      >
                        Password
                      </label>
                      <input
                        id="setup-password"
                        type="password"
                        value={ownerPassword}
                        onChange={(e) => setOwnerPassword(e.target.value)}
                        placeholder="Minimum 8 characters"
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="setup-confirm-password"
                        className="block text-sm font-medium text-slate-700 dark:text-zinc-300"
                      >
                        Confirm Password
                      </label>
                      <input
                        id="setup-confirm-password"
                        type="password"
                        value={confirmOwnerPassword}
                        onChange={(e) => setConfirmOwnerPassword(e.target.value)}
                        placeholder="Re-enter password"
                        className={inputClass}
                      />
                    </div>
                  </div>

                  {setupError && (
                    <div
                      role="alert"
                      className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800 dark:border-red-500/40 dark:bg-red-950/30 dark:text-red-200"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                      <span>{setupError}</span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSetupMode(false);
                        setSetupError(null);
                      }}
                      className="min-h-[44px] rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1D2D25] dark:bg-[#050A08] dark:text-zinc-300 dark:hover:bg-[#0C1612] whitespace-nowrap"
                    >
                      Back to Login
                    </button>
                    <button
                      type="submit"
                      disabled={submittingSetup || statusLoading}
                      className="min-h-[44px] rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 dark:bg-gradient-to-r dark:from-[#00E599] dark:to-[#10F5A8] dark:text-[#02120B] dark:hover:brightness-105 whitespace-nowrap"
                    >
                      {submittingSetup ? 'Creating Institute...' : 'Create Owner Account'}
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        </div>
      </main>
      <AppFooter className="order-3 lg:col-span-12" />
    </div>
  );
}
