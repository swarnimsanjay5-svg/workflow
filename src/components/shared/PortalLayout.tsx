import { useState, type ReactNode } from 'react';
import {
  KeyRound,
  LogOut,
  Menu,
  Moon,
  Sparkles,
  Sun,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth.tsx';
import { useTheme } from '../../hooks/useTheme.tsx';
import { validatePasswordChange } from '../../shared/authValidation.ts';
import type { UserRole } from '../../shared/types.ts';
import { AppFooter } from './AppFooter.tsx';
import { ErrorBoundary } from './ErrorBoundary.tsx';
import { useToast } from './ToastProvider.tsx';

export interface SidebarNavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  phaseHint?: string;
}

interface PortalLayoutProps {
  portalLabel: string;
  navItems: SidebarNavItem[];
  activeSection: string;
  onSelectSection: (sectionId: string) => void;
  children: ReactNode;
}

export function PortalLayout({
  portalLabel,
  navItems,
  activeSection,
  onSelectSection,
  children,
}: PortalLayoutProps) {
  const {
    user,
    isDemoMode,
    switchDemoRole,
    logout,
    changePassword,
    routeNotice,
    clearRouteNotice,
  } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { showToast } = useToast();

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordFeedback, setPasswordFeedback] = useState<{
    type: 'error' | 'success';
    text: string;
  } | null>(null);
  const [savingPassword, setSavingPassword] = useState(false);

  if (!user) return null;

  const activeNav = navItems.find((item) => item.id === activeSection) ?? navItems[0];

  const handlePasswordSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setPasswordFeedback(null);

    if (!currentPassword) {
      setPasswordFeedback({ type: 'error', text: 'Current password is required.' });
      return;
    }
    const validation = validatePasswordChange(newPassword, confirmPassword);
    if (!validation.valid) {
      setPasswordFeedback({ type: 'error', text: validation.error ?? 'Invalid password.' });
      return;
    }

    setSavingPassword(true);
    const result = await changePassword(currentPassword, newPassword);
    setSavingPassword(false);

    if (!result.ok) {
      setPasswordFeedback({ type: 'error', text: result.error ?? 'Password update failed.' });
      showToast({
        type: 'error',
        title: 'Password update failed',
        message: result.error ?? 'Please verify your current password.',
      });
      return;
    }

    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setPasswordFeedback({ type: 'success', text: 'Password updated successfully.' });
    showToast({
      type: 'success',
      title: 'Password updated',
      message: 'Your new password is active across Work Flow.',
    });
  };

  const renderSidebarContent = (isMobile: boolean) => (
    <div className="flex h-full flex-col justify-between bg-white text-slate-900 dark:bg-[#040706] dark:text-zinc-100">
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-[#16241D]">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-sm bg-indigo-600 dark:bg-[#00E599] dark:shadow-[0_0_10px_rgba(0,229,153,0.6)]" />
              <span className="text-lg font-bold tracking-tight text-slate-950 dark:text-white whitespace-nowrap">
                Work Flow
              </span>
            </div>
            <span className="mt-0.5 block truncate text-xs text-slate-500 dark:text-zinc-400">
              {user.institute.name}
            </span>
          </div>
          {isMobile && (
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Close navigation menu"
              className="flex h-11 w-11 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        <div className="px-4 pt-4 pb-2">
          <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-500">
            {portalLabel}
          </p>
        </div>

        <nav
          aria-label={`${portalLabel} navigation`}
          className="flex-1 space-y-1 overflow-y-auto px-3 pb-4"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = item.id === activeSection;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectSection(item.id);
                  if (isMobile) setMobileNavOpen(false);
                }}
                className={`flex min-h-[44px] w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-all whitespace-nowrap ${
                  isActive
                    ? 'bg-slate-950 text-white shadow-sm dark:bg-gradient-to-r dark:from-[#00E599] dark:to-[#10F5A8] dark:text-[#02120B] dark:font-semibold dark:shadow-[0_6px_18px_-4px_rgba(0,229,153,0.35)]'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-950 dark:text-zinc-300 dark:hover:bg-[#0B1410] dark:hover:text-white'
                }`}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-slate-200 p-4 space-y-1.5 dark:border-[#16241D]">
        <div className="px-2 py-1">
          <p className="truncate text-sm font-semibold text-slate-950 dark:text-white">
            {user.fullName}
          </p>
          <p className="mt-0.5 font-mono text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
            {user.loginId} · {user.role}
          </p>
        </div>
        <button
          type="button"
          onClick={toggleTheme}
          className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:text-zinc-300 dark:hover:bg-zinc-900 dark:hover:text-[#00E599] whitespace-nowrap"
        >
          {theme === 'dark' ? (
            <Sun className="h-4 w-4 shrink-0 text-[#00E599]" />
          ) : (
            <Moon className="h-4 w-4 shrink-0 text-indigo-600" />
          )}
          <span>{theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setPasswordFeedback(null);
            setPasswordModalOpen(true);
            if (isMobile) setMobileNavOpen(false);
          }}
          className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:text-zinc-300 dark:hover:bg-zinc-900 dark:hover:text-white whitespace-nowrap"
        >
          <KeyRound className="h-4 w-4 shrink-0" />
          <span>Change Password</span>
        </button>
        <button
          type="button"
          onClick={() => void logout()}
          className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:text-zinc-300 dark:hover:bg-zinc-900 dark:hover:text-rose-400 whitespace-nowrap"
        >
          <LogOut className="h-4 w-4 shrink-0" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#09090E] dark:bg-[#020403] yagpal-aurora-bg dark:text-[#F4F7F5] flex transition-colors duration-200">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-slate-200 dark:border-[#16241D]">
        <div className="sticky top-0 h-screen">{renderSidebarContent(false)}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full w-72 max-w-[85vw] shadow-2xl border-r border-slate-200 dark:border-[#16241D]">
            {renderSidebarContent(true)}
          </div>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-3 py-2.5 backdrop-blur-md dark:border-[#16241D] dark:bg-[#040706]/90 sm:gap-4 sm:px-8 sm:py-3">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-700 transition-colors hover:bg-slate-50 dark:border-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-900 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex min-w-0 items-center gap-2 text-sm">
              <span className="hidden text-slate-500 dark:text-zinc-400 whitespace-nowrap sm:inline">
                {portalLabel}
              </span>
              <span className="hidden text-slate-300 dark:text-zinc-700 sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="truncate font-semibold text-slate-950 dark:text-white">
                {activeNav?.label}
              </h1>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <span className="hidden md:inline font-mono text-xs text-slate-500 dark:text-zinc-400 tabular-nums whitespace-nowrap">
              {user.loginId} · {user.institute.timezone}
            </span>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-[#00E599] dark:hover:bg-zinc-800 dark:hover:border-[#00E599]/50 sm:h-9 sm:w-9"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              className="min-h-[44px] sm:min-h-[36px] rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 dark:hover:border-zinc-700 dark:hover:text-white whitespace-nowrap shrink-0"
            >
              Sign Out
            </button>
          </div>
        </header>

        <main className="flex-1 px-3 py-4 sm:px-8 sm:py-7">
          <div className="mx-auto max-w-6xl space-y-5 sm:space-y-6">
            {isDemoMode && (
              <div className="yagpal-enter flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50/80 px-4 py-2.5 text-xs dark:border-[#00E599]/30 dark:bg-[#07130E]">
                <div className="flex items-center gap-2 font-medium text-indigo-950 dark:text-[#86EFAC]">
                  <Sparkles className="h-4 w-4 shrink-0 text-indigo-600 dark:text-[#00E599]" />
                  <span>
                    <strong className="font-semibold dark:text-[#00E599]">Demo Mode</strong> — Interactive
                    sample institute data (edits reset on exit)
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(['OWNER', 'TEACHER', 'STUDENT'] as UserRole[]).map((role) => (
                    <button
                      key={role}
                      type="button"
                      onClick={() => switchDemoRole(role)}
                      className={`min-h-[32px] rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                        user.role === role
                          ? 'bg-indigo-600 text-white dark:bg-[#00E599] dark:text-[#02120B]'
                          : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50 dark:bg-[#0B1712] dark:text-zinc-300 dark:border-[#1D3228] dark:hover:text-[#00E599]'
                      }`}
                    >
                      {role === 'OWNER' ? 'Owner View' : role === 'TEACHER' ? 'Teacher View' : 'Student View'}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => void logout()}
                    className="min-h-[32px] rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:text-white whitespace-nowrap"
                  >
                    Exit Demo
                  </button>
                </div>
              </div>
            )}
            {routeNotice && (
              <div
                role="status"
                className="yagpal-enter flex items-center justify-between gap-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/30 dark:text-amber-200"
              >
                <span>{routeNotice}</span>
                <button
                  type="button"
                  onClick={clearRouteNotice}
                  className="text-xs font-medium underline whitespace-nowrap shrink-0"
                >
                  Dismiss
                </button>
              </div>
            )}
            <div key={activeSection} className="yagpal-enter">
              <ErrorBoundary resetKey={activeSection}>{children}</ErrorBoundary>
            </div>
          </div>
        </main>

        <AppFooter />
      </div>

      {/* Change Password Modal */}
      {passwordModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="change-password-heading"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
        >
          <div className="yagpal-toast w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-[#182820] dark:bg-[#070B09]">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-zinc-800">
              <h2
                id="change-password-heading"
                className="text-lg font-semibold text-slate-950 dark:text-white"
              >
                Change Password
              </h2>
              <button
                type="button"
                onClick={() => setPasswordModalOpen(false)}
                aria-label="Close change password dialog"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handlePasswordSubmit} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="current-password"
                  className="block text-sm font-medium text-slate-700 dark:text-zinc-300"
                >
                  Current Password
                </label>
                <input
                  id="current-password"
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-950 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-zinc-700 dark:bg-[#000000] dark:text-white dark:focus:border-[#00E599] dark:focus:ring-[#00E599]/20"
                  autoComplete="current-password"
                />
              </div>

              <div>
                <label
                  htmlFor="new-password"
                  className="block text-sm font-medium text-slate-700 dark:text-zinc-300"
                >
                  New Password
                </label>
                <input
                  id="new-password"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-950 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-zinc-700 dark:bg-[#000000] dark:text-white dark:focus:border-[#00E599] dark:focus:ring-[#00E599]/20"
                  autoComplete="new-password"
                />
              </div>

              <div>
                <label
                  htmlFor="confirm-new-password"
                  className="block text-sm font-medium text-slate-700 dark:text-zinc-300"
                >
                  Confirm New Password
                </label>
                <input
                  id="confirm-new-password"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-950 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-zinc-700 dark:bg-[#000000] dark:text-white dark:focus:border-[#00E599] dark:focus:ring-[#00E599]/20"
                  autoComplete="new-password"
                />
              </div>

              {passwordFeedback && (
                <div
                  role="alert"
                  className={`rounded-lg border px-3.5 py-2.5 text-sm ${
                    passwordFeedback.type === 'error'
                      ? 'border-red-200 bg-red-50 text-red-800 dark:border-red-500/40 dark:bg-red-950/30 dark:text-red-200'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-[#00E599]/40 dark:bg-[#00E599]/10 dark:text-[#00E599]'
                  }`}
                >
                  {passwordFeedback.text}
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setPasswordModalOpen(false)}
                  className="min-h-[42px] rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 whitespace-nowrap"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingPassword}
                  className="min-h-[42px] rounded-lg bg-slate-950 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-[#00E599] dark:text-black dark:hover:bg-[#1FF5AD] whitespace-nowrap"
                >
                  {savingPassword ? 'Updating...' : 'Update Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
