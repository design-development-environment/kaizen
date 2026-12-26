import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getKaizenEnv } from './env';

let cachedClient: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (cachedClient) return cachedClient;
  const env = getKaizenEnv();
  if (env.forceMock || !env.supabaseUrl || !env.supabaseAnonKey) {
    return null;
  }
  cachedClient = createClient(env.supabaseUrl, env.supabaseAnonKey, {
    auth: {
      flowType: 'pkce',
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: !env.isDesktop,
      // Enable experimental sb_flow_id redirect param when supported by installed supabase-js
      ...({ experimental: { appendPkceFlowIdToRedirects: true } } as Record<string, unknown>),
    },
  });
  return cachedClient;
}

const FLOW_ID_STORAGE_KEY = 'kaizen.pkce.flowId';

export function storePendingPkceFlowId(flowId: string | null | undefined): void {
  if (typeof localStorage === 'undefined') return;
  if (flowId) {
    localStorage.setItem(FLOW_ID_STORAGE_KEY, flowId);
  } else {
    localStorage.removeItem(FLOW_ID_STORAGE_KEY);
  }
}

export function consumePendingPkceFlowId(): string | undefined {
  if (typeof localStorage === 'undefined') return undefined;
  const value = localStorage.getItem(FLOW_ID_STORAGE_KEY) ?? undefined;
  localStorage.removeItem(FLOW_ID_STORAGE_KEY);
  return value;
}
