import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { DEMO_ACCESS_TOKEN, getDemoUserProfile, resetDemoState } from '../lib/demoData.ts';
import { apiRequest, getSupabaseBrowserClient } from '../lib/supabase.ts';
import {
  canAccessPortalPath,
  extractPortalFromPath,
  resolvePortalPath,
  type OwnerBootstrapInput,
} from '../shared/authValidation.ts';
import type {
  AuthSessionResponse,
  AuthStatusResponse,
  AuthUserProfile,
  UserRole,
} from '../shared/types.ts';

interface AuthContextValue {
  user: AuthUserProfile | null;
  accessToken: string | null;
  status: AuthStatusResponse | null;
  statusLoading: boolean;
  currentPath: string;
  routeNotice: string | null;
  clearRouteNotice: () => void;
  refreshStatus: () => Promise<void>;
  login: (
    portalRole: UserRole,
    identifier: string,
    password: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  bootstrapOwner: (
    input: Omit<OwnerBootstrapInput, 'confirmPassword'>,
  ) => Promise<{ ok: boolean; error?: string }>;
  changePassword: (
    currentPassword: string,
    newPassword: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  isDemoMode: boolean;
  enterDemoMode: (role: UserRole) => void;
  switchDemoRole: (role: UserRole) => void;
  logout: () => Promise<void>;
  navigate: (path: string) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function normalizePathname(raw: string): string {
  const path = raw.split('?')[0] || '/';
  return path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUserProfile | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [status, setStatus] = useState<AuthStatusResponse | null>(null);
  const [statusLoading, setStatusLoading] = useState<boolean>(true);
  const [currentPath, setCurrentPath] = useState<string>(() =>
    normalizePathname(window.location.pathname),
  );
  const [routeNotice, setRouteNotice] = useState<string | null>(null);

  const syncUrl = useCallback((nextPath: string, replace = false) => {
    const clean = normalizePathname(nextPath);
    if (window.location.pathname !== clean) {
      if (replace) {
        window.history.replaceState(null, '', clean);
      } else {
        window.history.pushState(null, '', clean);
      }
    }
    setCurrentPath(clean);
  }, []);

  const refreshStatus = useCallback(async () => {
    setStatusLoading(true);
    const res = await apiRequest<AuthStatusResponse>('/api/auth/status');
    if (res.ok && res.data) {
      setStatus(res.data);
    }
    setStatusLoading(false);
  }, []);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  // Enforce strict role-based portal guarding on URL changes and initial entry
  useEffect(() => {
    const enforcePath = (pathname: string) => {
      const clean = normalizePathname(pathname);
      const requestedPortal = extractPortalFromPath(clean);

      if (!user) {
        if (requestedPortal) {
          setRouteNotice(
            `Please sign in through the ${requestedPortal.toLowerCase()} login to access that portal.`,
          );
          syncUrl('/login', true);
          return;
        }
        if (clean !== '/' && clean !== '/login') {
          syncUrl('/login', true);
          return;
        }
        setCurrentPath(clean);
        return;
      }

      if (!canAccessPortalPath(user.role, clean) || clean === '/' || clean === '/login') {
        const ownPortal = resolvePortalPath(user.role);
        if (requestedPortal && requestedPortal !== user.role) {
          setRouteNotice(
            `Access restricted: redirected to your ${user.role.toLowerCase()} portal.`,
          );
        }
        syncUrl(ownPortal, true);
        return;
      }

      setCurrentPath(clean);
    };

    enforcePath(window.location.pathname);
    const onPopState = () => enforcePath(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [user, syncUrl]);

  const navigate = useCallback(
    (path: string) => {
      const clean = normalizePathname(path);
      if (!user) {
        if (extractPortalFromPath(clean)) {
          setRouteNotice('Sign in to access a CoachFlow portal.');
          syncUrl('/login');
          return;
        }
        syncUrl(clean);
        return;
      }
      if (!canAccessPortalPath(user.role, clean)) {
        const ownPortal = resolvePortalPath(user.role);
        setRouteNotice(
          `Access restricted: you cannot open ${clean} with a ${user.role.toLowerCase()} account.`,
        );
        syncUrl(ownPortal, true);
        return;
      }
      setRouteNotice(null);
      syncUrl(clean);
    },
    [user, syncUrl],
  );

  const login = useCallback(
    async (portalRole: UserRole, identifier: string, password: string) => {
      const res = await apiRequest<AuthSessionResponse>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ portalRole, identifier, password }),
      });

      if (!res.ok || !res.data) {
        return { ok: false, error: res.error ?? 'Sign-in failed.' };
      }

      const supabase = getSupabaseBrowserClient();
      if (supabase && res.data.accessToken && res.data.refreshToken) {
        await supabase.auth.setSession({
          access_token: res.data.accessToken,
          refresh_token: res.data.refreshToken,
        });
      }

      setAccessToken(res.data.accessToken);
      setUser(res.data.user);
      setRouteNotice(null);
      syncUrl(resolvePortalPath(res.data.user.role));
      return { ok: true };
    },
    [syncUrl],
  );

  const bootstrapOwner = useCallback(
    async (input: Omit<OwnerBootstrapInput, 'confirmPassword'>) => {
      const res = await apiRequest<AuthSessionResponse & { created?: boolean; message?: string }>(
        '/api/auth/bootstrap-owner',
        {
          method: 'POST',
          body: JSON.stringify(input),
        },
      );

      if (!res.ok || !res.data) {
        return { ok: false, error: res.error ?? 'Failed to create owner account.' };
      }

      await refreshStatus();

      if (res.data.accessToken && res.data.user) {
        const supabase = getSupabaseBrowserClient();
        if (supabase && res.data.refreshToken) {
          await supabase.auth.setSession({
            access_token: res.data.accessToken,
            refresh_token: res.data.refreshToken,
          });
        }
        setAccessToken(res.data.accessToken);
        setUser(res.data.user);
        setRouteNotice(null);
        syncUrl('/owner');
        return { ok: true };
      }

      return { ok: true };
    },
    [refreshStatus, syncUrl],
  );

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      if (!accessToken) {
        return { ok: false, error: 'You must be signed in.' };
      }
      const res = await apiRequest<{ message: string }>('/api/auth/change-password', {
        method: 'POST',
        accessToken,
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      if (!res.ok) {
        return { ok: false, error: res.error ?? 'Unable to update password.' };
      }
      return { ok: true };
    },
    [accessToken],
  );

  const isDemoMode = accessToken === DEMO_ACCESS_TOKEN;

  const enterDemoMode = useCallback(
    (role: UserRole) => {
      resetDemoState();
      setAccessToken(DEMO_ACCESS_TOKEN);
      setUser(getDemoUserProfile(role));
      setRouteNotice(null);
      syncUrl(resolvePortalPath(role));
    },
    [syncUrl],
  );

  const switchDemoRole = useCallback(
    (role: UserRole) => {
      if (accessToken !== DEMO_ACCESS_TOKEN) return;
      setUser(getDemoUserProfile(role));
      setRouteNotice(null);
      syncUrl(resolvePortalPath(role), true);
    },
    [accessToken, syncUrl],
  );

  const logout = useCallback(async () => {
    if (accessToken === DEMO_ACCESS_TOKEN) {
      resetDemoState();
      setAccessToken(null);
      setUser(null);
      setRouteNotice(null);
      syncUrl('/login', true);
      return;
    }
    if (accessToken) {
      await apiRequest('/api/auth/logout', { method: 'POST', accessToken });
    }
    const supabase = getSupabaseBrowserClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    setAccessToken(null);
    setUser(null);
    setRouteNotice(null);
    syncUrl('/login', true);
  }, [accessToken, syncUrl]);

  const clearRouteNotice = useCallback(() => setRouteNotice(null), []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      accessToken,
      status,
      statusLoading,
      currentPath,
      routeNotice,
      clearRouteNotice,
      refreshStatus,
      login,
      bootstrapOwner,
      changePassword,
      isDemoMode,
      enterDemoMode,
      switchDemoRole,
      logout,
      navigate,
    }),
    [
      user,
      accessToken,
      status,
      statusLoading,
      currentPath,
      routeNotice,
      clearRouteNotice,
      refreshStatus,
      login,
      bootstrapOwner,
      changePassword,
      isDemoMode,
      enterDemoMode,
      switchDemoRole,
      logout,
      navigate,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
