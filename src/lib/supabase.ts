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
    let parsed: Record<string, unknown> | null = null;
    if (text) {
      try {
        parsed = JSON.parse(text) as Record<string, unknown>;
      } catch {
        parsed = null;
      }
    }
    if (!response.ok) {
      const errorMessage =
        parsed && typeof parsed.error === 'string'
          ? parsed.error
          : response.status === 404
            ? 'Work Flow API endpoint (/api) was not found. Please ensure the backend/serverless function is deployed.'
            : `Work Flow server error (${response.status}). Check your server environment variables and API logs.`;
      return { ok: false, status: response.status, data: null, error: errorMessage };
    }
    if (!parsed && text.trim()) {
      return {
        ok: false,
        status: response.status,
        data: null,
        error: 'Unexpected non-JSON response from Work Flow API.',
      };
    }
    return { ok: true, status: response.status, data: parsed as T, error: null };
  } catch {
    return {
      ok: false,
      status: 0,
      data: null,
      error: 'Network error communicating with Work Flow server.',
    };
  }
}
