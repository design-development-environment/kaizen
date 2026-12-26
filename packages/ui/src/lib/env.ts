export interface KaizenEnv {
  supabaseUrl: string;
  supabaseAnonKey: string;
  forceMock: boolean;
  isDesktop: boolean;
  oauthRedirectUrl: string;
}

function readStaticEnv(value: string | undefined): string {
  return (value ?? '').trim();
}

export function isTauriRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as { __TAURI_INTERNALS__?: unknown; __TAURI__?: unknown };
  return Boolean(w.__TAURI_INTERNALS__ || w.__TAURI__);
}

export function getKaizenEnv(): KaizenEnv {
  // Access import.meta.env.VITE_* statically so Vite replaces them at build time.
  const supabaseUrl = readStaticEnv(import.meta.env.VITE_SUPABASE_URL);
  const supabaseAnonKey = readStaticEnv(import.meta.env.VITE_SUPABASE_ANON_KEY);
  const useMockFlag =
    readStaticEnv(import.meta.env.VITE_USE_MOCK_CHAT).toLowerCase() === 'true';
  const isDesktop = isTauriRuntime();
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'http://localhost:5173';

  return {
    supabaseUrl,
    supabaseAnonKey,
    forceMock: useMockFlag || !supabaseUrl || !supabaseAnonKey,
    isDesktop,
    oauthRedirectUrl: isDesktop
      ? 'kaizen://auth/callback'
      : `${origin}/auth/callback`,
  };
}
