import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { DEMO_ACCESS_TOKEN, handleDemoApiRequest } from './demoData.ts';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

let browserClient: SupabaseClient | null = null;

export function isSupabaseClientConfigured(): boolean {
  return Boolean(supabaseUrl && supabaseAnonKey);
}

export function getSupabaseBrowserClient(): SupabaseClient | null {
  if (!supabaseUrl || !supabaseAnonKey) {
    return null;
  }
  if (!browserClient) {
    browserClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    });
  }
  return browserClient;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { accessToken?: string | null } = {},
): Promise<{ ok: boolean; status: number; data: T | null; error: string | null }> {
  const { accessToken, headers: customHeaders, ...rest } = options;

  if (accessToken === DEMO_ACCESS_TOKEN) {
    return handleDemoApiRequest<T>(path, rest);
  }

  const headers = new Headers(customHeaders);
  if (accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }
  if (typeof rest.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  try {
    const response = await fetch(path, { ...rest, headers });
    const text = await response.text();
    const parsed = text ? (JSON.parse(text) as Record<string, unknown>) : null;
    if (!response.ok) {
      const errorMessage =
        parsed && typeof parsed.error === 'string'
          ? parsed.error
          : `Request failed (${response.status})`;
      return { ok: false, status: response.status, data: null, error: errorMessage };
    }
    return { ok: true, status: response.status, data: parsed as T, error: null };
  } catch {
    return {
      ok: false,
      status: 0,
      data: null,
      error: 'Network error communicating with CoachFlow server.',
    };
  }
}
