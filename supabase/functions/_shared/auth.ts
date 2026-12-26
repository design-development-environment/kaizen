import { createClient, type SupabaseClient, type User } from "jsr:@supabase/supabase-js@2";
import type { ErrorCode } from "./hoshi.ts";

export interface AuthenticatedContext {
  user: User;
  token: string;
  userClient: SupabaseClient;
  adminClient: SupabaseClient;
}

export function jsonErrorResponse(
  status: number,
  code: ErrorCode | "METHOD_NOT_ALLOWED",
  message: string,
  corsHeaders: Record<string, string>,
  extra?: Record<string, unknown>,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(
    JSON.stringify({
      error: {
        code,
        message,
        retryable: status >= 500 || status === 429,
        ...(extra ?? {}),
      },
    }),
    {
      status,
      headers: {
        ...corsHeaders,
        ...(extraHeaders ?? {}),
        "Content-Type": "application/json; charset=utf-8",
      },
    },
  );
}

export async function requireAuthenticatedUser(
  req: Request,
): Promise<{ ok: true; ctx: AuthenticatedContext } | { ok: false; status: number; message: string }> {
  const authHeader = req.headers.get("authorization") ?? req.headers.get("Authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  const token = match?.[1]?.trim();

  if (!token) {
    return {
      ok: false,
      status: 401,
      message: "Your session expired. Please sign in again.",
    };
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")?.trim();
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")?.trim();
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")?.trim();

  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return {
      ok: false,
      status: 500,
      message: "Server configuration is incomplete.",
    };
  }

  const authClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Always verify session server-side via getUser(token) so revoked sessions fail immediately.
  const { data, error } = await authClient.auth.getUser(token);
  if (error || !data?.user) {
    return {
      ok: false,
      status: 401,
      message: "Your session expired. Please sign in again.",
    };
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  return {
    ok: true,
    ctx: {
      user: data.user,
      token,
      userClient,
      adminClient,
    },
  };
}
