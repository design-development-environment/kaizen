import { buildCorsHeaders } from "../_shared/cors.ts";
import {
  createAllowlistedAdminClient,
  jsonErrorResponse,
  requireAuthenticatedUser,
} from "../_shared/auth.ts";
import { CHAT_ATTACHMENTS_BUCKET, consumeFixedWindowToken } from "../_shared/hoshi.ts";

interface DeleteAccountRateLimitResult {
  allowed: boolean;
  limit: number;
  remaining_minute: number;
  retry_after_seconds: number;
}

const IP_MINUTE_LIMIT = 15;
const USER_MINUTE_LIMIT = 3;
const WINDOW_MS = 60_000;
const ipBuckets = new Map<string, { windowStartMs: number; count: number }>();

function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return (
    req.headers.get("cf-connecting-ip")?.trim() ||
    req.headers.get("x-real-ip")?.trim() ||
    "unknown"
  );
}

Deno.serve(async (req: Request): Promise<Response> => {
  const corsHeaders = buildCorsHeaders(
    req.headers.get("origin"),
    Deno.env.get("WEB_APP_URL"),
  );

  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonErrorResponse(
      405,
      "METHOD_NOT_ALLOWED",
      "Only POST requests are supported.",
      corsHeaders,
    );
  }

  // Edge-level per-IP flood guard (L4) before auth/DB calls
  const ipRate = consumeFixedWindowToken(
    ipBuckets,
    getClientIp(req),
    IP_MINUTE_LIMIT,
    WINDOW_MS,
  );
  if (!ipRate.allowed) {
    return jsonErrorResponse(
      429,
      "RATE_LIMIT_MINUTE",
      `Too many account deletion requests. Try again in ${ipRate.retryAfterSeconds} seconds.`,
      corsHeaders,
      {
        retryAfterSeconds: ipRate.retryAfterSeconds,
        scope: "minute",
        limit: IP_MINUTE_LIMIT,
        remaining: 0,
      },
      {
        "Retry-After": String(ipRate.retryAfterSeconds),
        "X-RateLimit-Remaining-Minute": "0",
      },
    );
  }

  const authResult = await requireAuthenticatedUser(req);
  if (!authResult.ok) {
    return jsonErrorResponse(
      authResult.status,
      authResult.status === 401 ? "UNAUTHORIZED" : "INTERNAL_ERROR",
      authResult.message,
      corsHeaders,
    );
  }

  const { user, userClient } = authResult.ctx;

  // Atomic per-user rate limit (L4) via JWT-bound RPC (user_id derived from auth.uid())
  const { data: rateData, error: rateError } = await userClient.rpc(
    "consume_delete_account_rate_limit",
    {
      p_minute_limit: USER_MINUTE_LIMIT,
    },
  );

  if (rateError || !rateData) {
    console.error("delete-account rate limit RPC failure:", rateError?.message ?? "no data");
    return jsonErrorResponse(
      500,
      "INTERNAL_ERROR",
      "Something went wrong on our side. Please try again.",
      corsHeaders,
    );
  }

  const userRate = rateData as DeleteAccountRateLimitResult;
  if (!userRate.allowed) {
    const retryAfter = Math.max(1, Number(userRate.retry_after_seconds || 1));
    return jsonErrorResponse(
      429,
      "RATE_LIMIT_MINUTE",
      `Too many account deletion requests. Try again in ${retryAfter} seconds.`,
      corsHeaders,
      {
        retryAfterSeconds: retryAfter,
        scope: "minute",
        limit: userRate.limit,
        remaining: 0,
      },
      {
        "Retry-After": String(retryAfter),
        "X-RateLimit-Remaining-Minute": String(userRate.remaining_minute ?? 0),
      },
    );
  }

  // Clean up any user-owned attachment objects via RLS-enforced userClient before deleting the auth user.
  try {
    const { data: listed } = await userClient.storage
      .from(CHAT_ATTACHMENTS_BUCKET)
      .list(user.id, { limit: 100 });
    if (listed && listed.length > 0) {
      const paths = listed.map((item) => `${user.id}/${item.name}`);
      await userClient.storage.from(CHAT_ATTACHMENTS_BUCKET).remove(paths);
    }
  } catch (cleanupErr) {
    console.warn("Storage cleanup before deleteUser failed:", cleanupErr);
  }

  // Always delete ONLY the authenticated caller (ignore any supplied body userId).
  const adminClient = createAllowlistedAdminClient("delete_user_account");
  const { error } = await adminClient.auth.admin.deleteUser(user.id);
  if (error) {
    console.error("Failed to delete account:", error.message);
    return jsonErrorResponse(
      500,
      "INTERNAL_ERROR",
      "Something went wrong on our side. Please try again.",
      corsHeaders,
    );
  }

  return new Response(JSON.stringify({ deleted: true }), {
    status: 200,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json; charset=utf-8",
    },
  });
});
