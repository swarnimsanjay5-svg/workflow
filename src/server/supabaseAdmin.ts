import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export interface SupabaseEnvCheck {
  configured: boolean;
  missingClientVars: string[];
  missingServerVars: string[];
  url: string;
  anonKey: string;
  serviceRoleKey: string;
}

export function getSupabaseEnvStatus(): SupabaseEnvCheck {
  const url = (
    process.env.VITE_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    ''
  ).trim();
  const anonKey = (
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    ''
  ).trim();
  const serviceRoleKey = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    ''
  ).trim();

  const missingClientVars: string[] = [];
  const missingServerVars: string[] = [];

  if (!url) missingClientVars.push('VITE_SUPABASE_URL');
  if (!anonKey) missingClientVars.push('VITE_SUPABASE_ANON_KEY');
  if (!serviceRoleKey) missingServerVars.push('SUPABASE_SERVICE_ROLE_KEY');

  return {
    configured: Boolean(url && anonKey && serviceRoleKey),
    missingClientVars,
    missingServerVars,
    url,
    anonKey,
    serviceRoleKey,
  };
}

let cachedAdminClient: SupabaseClient | null = null;
let cachedEnvSignature = '';

export function getSupabaseAdmin(): SupabaseClient | null {
  const env = getSupabaseEnvStatus();
  if (!env.configured) {
    return null;
  }
  const signature = `${env.url}::${env.serviceRoleKey}`;
  if (!cachedAdminClient || cachedEnvSignature !== signature) {
    cachedAdminClient = createClient(env.url, env.serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
    cachedEnvSignature = signature;
  }
  return cachedAdminClient;
}

export function createSupabaseAuthClient(): SupabaseClient | null {
  const env = getSupabaseEnvStatus();
  if (!env.url || !env.anonKey) {
    return null;
  }
  return createClient(env.url, env.anonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

export function createSupabaseUserClient(accessToken: string): SupabaseClient | null {
  const env = getSupabaseEnvStatus();
  if (!env.url || !env.anonKey) {
    return null;
  }
  return createClient(env.url, env.anonKey, {
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
