import { buildCorsHeaders } from "../_shared/cors.ts";
import { parseShareToken } from "../_shared/admin-ops.ts";
import { createAllowlistedAdminClient, jsonErrorResponse } from "../_shared/auth.ts";

interface ResolveSharedChatResult {
  found: boolean;
  chat?: {
    id: string;
    title: string;
    created_at: string;
    updated_at: string;
  };
  messages?: Array<{
    id: string;
    role: string;
    content: string;
    think_longer: boolean;
    status: string;
    created_at: string;
  }>;
}

Deno.serve(async (req: Request): Promise<Response> => {
  const corsHeaders = buildCorsHeaders(
    req.headers.get("origin"),
    Deno.env.get("WEB_APP_URL"),
    "GET, POST, OPTIONS",
  );

  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (req.method !== "GET" && req.method !== "POST") {
    return jsonErrorResponse(
      405,
      "METHOD_NOT_ALLOWED",
      "Only GET and POST requests are supported.",
      corsHeaders,
    );
  }

  let rawToken: unknown = null;
  if (req.method === "GET") {
    const url = new URL(req.url);
    rawToken = url.searchParams.get("token");
  } else {
    try {
      const body = (await req.json()) as Record<string, unknown>;
      if (body && typeof body === "object" && !Array.isArray(body)) {
        rawToken = body.token;
      }
    } catch {
      return jsonErrorResponse(
        400,
        "INVALID_REQUEST",
        "Share link token is invalid.",
        corsHeaders,
      );
    }
  }

  const token = parseShareToken(rawToken);
  if (!token) {
    return jsonErrorResponse(
      400,
      "INVALID_REQUEST",
      "Share link token is invalid.",
      corsHeaders,
    );
  }

  let data: ResolveSharedChatResult | null = null;
  try {
    const serviceClient = createAllowlistedAdminClient("resolve_shared_chat");
    const rpcRes = await serviceClient.rpc("resolve_shared_chat", { p_token: token });
    if (rpcRes.error) {
      console.error("resolve_shared_chat RPC failure:", rpcRes.error.message);
      return jsonErrorResponse(
        500,
        "INTERNAL_ERROR",
        "Something went wrong on our side. Please try again.",
        corsHeaders,
      );
    }
    data = rpcRes.data as ResolveSharedChatResult | null;
  } catch (err) {
    console.error("shared-chat resolution error:", err);
    return jsonErrorResponse(
      500,
      "INTERNAL_ERROR",
      "Something went wrong on our side. Please try again.",
      corsHeaders,
    );
  }

  if (!data || data.found !== true || !data.chat?.id) {
    return jsonErrorResponse(
      404,
      "CHAT_NOT_FOUND",
      "This shared conversation isn't available anymore.",
      corsHeaders,
    );
  }

  return new Response(
    JSON.stringify({
      chat: data.chat,
      messages: Array.isArray(data.messages) ? data.messages : [],
    }),
    {
      status: 200,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      },
    },
  );
});
