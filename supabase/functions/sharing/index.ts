import { buildCorsHeaders } from "../_shared/cors.ts";
import { jsonErrorResponse, requireAuthenticatedUser } from "../_shared/auth.ts";
import { generateShareToken, isValidShareToken, isValidUuid } from "../_shared/hoshi.ts";

function jsonOk(
  payload: unknown,
  corsHeaders: Record<string, string>,
  status = 200,
): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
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

  if (req.method === "GET") {
    const url = new URL(req.url);
    const chatId = url.searchParams.get("chatId");
    if (chatId && !isValidUuid(chatId)) {
      return jsonErrorResponse(400, "INVALID_REQUEST", "Invalid chatId.", corsHeaders);
    }
    let query = userClient
      .from("shared_chats")
      .select("id, chat_id, token, revoked_at, created_at")
      .order("created_at", { ascending: false })
      .limit(50);
    if (chatId) {
      query = query.eq("chat_id", chatId);
    }
    const { data, error } = await query;
    if (error) {
      return jsonErrorResponse(500, "INTERNAL_ERROR", "Could not list shares.", corsHeaders);
    }
    return jsonOk({ shares: data ?? [] }, corsHeaders);
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return jsonErrorResponse(400, "INVALID_REQUEST", "Invalid JSON body.", corsHeaders);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return jsonErrorResponse(400, "INVALID_REQUEST", "Invalid JSON body.", corsHeaders);
  }

  const action = typeof body.action === "string" ? body.action.trim().toLowerCase() : "";

  if (action === "create") {
    const chatId = body.chatId;
    if (!isValidUuid(chatId)) {
      return jsonErrorResponse(400, "INVALID_REQUEST", "Invalid chatId.", corsHeaders);
    }

    const { data: chatRow, error: chatErr } = await userClient
      .from("chats")
      .select("id, title, deleted_at")
      .eq("id", chatId)
      .maybeSingle();

    if (chatErr || !chatRow || chatRow.deleted_at) {
      return jsonErrorResponse(
        404,
        "CHAT_NOT_FOUND",
        "This conversation isn't available anymore.",
        corsHeaders,
      );
    }

    if (body.reuseExisting === true) {
      const { data: existing } = await userClient
        .from("shared_chats")
        .select("id, chat_id, token, revoked_at, created_at")
        .eq("chat_id", chatId)
        .is("revoked_at", null)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (existing) {
        return jsonOk({ share: existing }, corsHeaders, 200);
      }
    }

    const token = generateShareToken();
    const { data: inserted, error: insErr } = await userClient
      .from("shared_chats")
      .insert({
        chat_id: chatId,
        user_id: user.id,
        token,
      })
      .select("id, chat_id, token, revoked_at, created_at")
      .single();

    if (insErr || !inserted) {
      return jsonErrorResponse(
        500,
        "INTERNAL_ERROR",
        "Could not create share link.",
        corsHeaders,
      );
    }
    return jsonOk({ share: inserted }, corsHeaders, 201);
  }

  if (action === "list") {
    const chatId = body.chatId ?? null;
    if (chatId !== null && !isValidUuid(chatId)) {
      return jsonErrorResponse(400, "INVALID_REQUEST", "Invalid chatId.", corsHeaders);
    }
    let query = userClient
      .from("shared_chats")
      .select("id, chat_id, token, revoked_at, created_at")
      .order("created_at", { ascending: false })
      .limit(50);
    if (chatId) {
      query = query.eq("chat_id", chatId);
    }
    const { data, error } = await query;
    if (error) {
      return jsonErrorResponse(500, "INTERNAL_ERROR", "Could not list shares.", corsHeaders);
    }
    return jsonOk({ shares: data ?? [] }, corsHeaders);
  }

  if (action === "revoke") {
    const shareId = body.shareId;
    const token = body.token;
    if (shareId !== undefined && !isValidUuid(shareId)) {
      return jsonErrorResponse(400, "INVALID_REQUEST", "Invalid shareId.", corsHeaders);
    }
    if (token !== undefined && !isValidShareToken(token)) {
      return jsonErrorResponse(400, "INVALID_REQUEST", "Invalid token.", corsHeaders);
    }
    if (!shareId && !token) {
      return jsonErrorResponse(
        400,
        "INVALID_REQUEST",
        "Provide shareId or token to revoke.",
        corsHeaders,
      );
    }

    let query = userClient
      .from("shared_chats")
      .update({ revoked_at: new Date().toISOString() })
      .is("revoked_at", null);
    if (shareId) query = query.eq("id", shareId);
    if (token) query = query.eq("token", token);

    const { data, error } = await query
      .select("id, chat_id, token, revoked_at, created_at")
      .maybeSingle();
    if (error) {
      return jsonErrorResponse(500, "INTERNAL_ERROR", "Could not revoke share link.", corsHeaders);
    }
    if (!data) {
      return jsonErrorResponse(404, "CHAT_NOT_FOUND", "Share link not found.", corsHeaders);
    }
    return jsonOk({ share: data }, corsHeaders);
  }

  if (action === "delete") {
    const shareId = body.shareId;
    if (!isValidUuid(shareId)) {
      return jsonErrorResponse(400, "INVALID_REQUEST", "Invalid shareId.", corsHeaders);
    }
    const { error } = await userClient.from("shared_chats").delete().eq("id", shareId);
    if (error) {
      return jsonErrorResponse(500, "INTERNAL_ERROR", "Could not delete share link.", corsHeaders);
    }
    return jsonOk({ deleted: true, shareId }, corsHeaders);
  }

  return jsonErrorResponse(400, "INVALID_REQUEST", "Unsupported sharing action.", corsHeaders);
});
