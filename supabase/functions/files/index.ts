import { buildCorsHeaders } from "../_shared/cors.ts";
import { jsonErrorResponse, requireAuthenticatedUser } from "../_shared/auth.ts";
import {
  ALLOWED_ATTACHMENT_MIME_TYPES,
  buildUserAttachmentStoragePath,
  CHAT_ATTACHMENTS_BUCKET,
  isValidUserStoragePath,
  isValidUuid,
  MAX_ATTACHMENT_BYTES,
  normalizeAttachmentMimeType,
  parseSignedUrlTtl,
  sanitizeAttachmentName,
  verifyAttachmentMagicBytes,
} from "../_shared/hoshi.ts";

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
    const storagePath = url.searchParams.get("storagePath");
    if (storagePath) {
      if (!isValidUserStoragePath(storagePath, user.id)) {
        return jsonErrorResponse(400, "INVALID_REQUEST", "Invalid file path.", corsHeaders);
      }
      const ttl = parseSignedUrlTtl(url.searchParams.get("expiresInSeconds"));
      const { data, error } = await userClient.storage
        .from(CHAT_ATTACHMENTS_BUCKET)
        .createSignedUrl(storagePath, ttl);
      if (error || !data?.signedUrl) {
        return jsonErrorResponse(404, "CHAT_NOT_FOUND", "File not found.", corsHeaders);
      }
      return jsonOk({ signedUrl: data.signedUrl, expiresInSeconds: ttl, storagePath }, corsHeaders);
    }

    const rawLimit = Number(url.searchParams.get("limit") ?? "50");
    const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(Math.floor(rawLimit), 100)) : 50;
    const chatId = url.searchParams.get("chatId");
    if (chatId && !isValidUuid(chatId)) {
      return jsonErrorResponse(400, "INVALID_REQUEST", "Invalid chatId.", corsHeaders);
    }

    let query = userClient
      .from("chat_files")
      .select("id, chat_id, message_id, storage_path, file_name, mime_type, size_bytes, created_at")
      .order("created_at", { ascending: false })
      .limit(limit);
    if (chatId) {
      query = query.eq("chat_id", chatId);
    }
    const { data, error } = await query;
    if (error) {
      return jsonErrorResponse(500, "INTERNAL_ERROR", "Could not list files.", corsHeaders);
    }
    return jsonOk({ files: data ?? [] }, corsHeaders);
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

  if (action === "prepare_upload") {
    const safeName = typeof body.name === "string" ? sanitizeAttachmentName(body.name) : "";
    const mimeType = typeof body.mimeType === "string"
      ? normalizeAttachmentMimeType(body.mimeType)
      : "";
    const sizeBytes = typeof body.sizeBytes === "number" ? Math.floor(body.sizeBytes) : NaN;

    if (!safeName || !ALLOWED_ATTACHMENT_MIME_TYPES.has(mimeType)) {
      return jsonErrorResponse(
        400,
        "INVALID_REQUEST",
        "Unsupported file name or type.",
        corsHeaders,
      );
    }
    if (!Number.isFinite(sizeBytes) || sizeBytes <= 0 || sizeBytes > MAX_ATTACHMENT_BYTES) {
      return jsonErrorResponse(
        400,
        "INVALID_REQUEST",
        "File size must be between 1 byte and 10 MiB.",
        corsHeaders,
      );
    }

    const storagePath = buildUserAttachmentStoragePath(user.id, safeName);
    const { data, error } = await userClient.storage
      .from(CHAT_ATTACHMENTS_BUCKET)
      .createSignedUploadUrl(storagePath);

    if (error || !data) {
      console.error("createSignedUploadUrl failure:", error?.message ?? "no data");
      return jsonErrorResponse(
        500,
        "INTERNAL_ERROR",
        "Could not prepare file upload.",
        corsHeaders,
      );
    }

    return jsonOk(
      {
        bucket: CHAT_ATTACHMENTS_BUCKET,
        storagePath,
        signedUrl: data.signedUrl,
        token: data.token,
        maxBytes: MAX_ATTACHMENT_BYTES,
      },
      corsHeaders,
    );
  }

  if (action === "register") {
    const storagePath = typeof body.storagePath === "string" ? body.storagePath : "";
    const safeName = typeof body.name === "string" ? sanitizeAttachmentName(body.name) : "";
    const mimeType = typeof body.mimeType === "string"
      ? normalizeAttachmentMimeType(body.mimeType)
      : "";
    const chatId = body.chatId ?? null;
    const messageId = body.messageId ?? null;

    if (
      !safeName ||
      !ALLOWED_ATTACHMENT_MIME_TYPES.has(mimeType) ||
      !isValidUserStoragePath(storagePath, user.id)
    ) {
      return jsonErrorResponse(400, "INVALID_REQUEST", "Invalid file metadata.", corsHeaders);
    }
    if (chatId !== null && !isValidUuid(chatId)) {
      return jsonErrorResponse(400, "INVALID_REQUEST", "Invalid chatId.", corsHeaders);
    }
    if (messageId !== null && !isValidUuid(messageId)) {
      return jsonErrorResponse(400, "INVALID_REQUEST", "Invalid messageId.", corsHeaders);
    }

    const { data: blob, error: dlErr } = await userClient.storage
      .from(CHAT_ATTACHMENTS_BUCKET)
      .download(storagePath);
    if (dlErr || !blob) {
      return jsonErrorResponse(400, "INVALID_REQUEST", "Uploaded file not found.", corsHeaders);
    }

    const bytes = new Uint8Array(await blob.arrayBuffer());
    if (
      bytes.byteLength === 0 ||
      bytes.byteLength > MAX_ATTACHMENT_BYTES ||
      !verifyAttachmentMagicBytes(bytes, mimeType)
    ) {
      return jsonErrorResponse(
        400,
        "INVALID_REQUEST",
        "Uploaded file failed size or type verification.",
        corsHeaders,
      );
    }

    const { data: row, error: insertErr } = await userClient
      .from("chat_files")
      .upsert(
        {
          user_id: user.id,
          chat_id: chatId,
          message_id: messageId,
          bucket_id: CHAT_ATTACHMENTS_BUCKET,
          storage_path: storagePath,
          file_name: safeName,
          mime_type: mimeType,
          size_bytes: bytes.byteLength,
        },
        { onConflict: "storage_path" },
      )
      .select("id, chat_id, message_id, storage_path, file_name, mime_type, size_bytes, created_at")
      .single();

    if (insertErr || !row) {
      return jsonErrorResponse(
        400,
        "INVALID_REQUEST",
        "Could not register uploaded file.",
        corsHeaders,
      );
    }

    return jsonOk({ file: row }, corsHeaders, 201);
  }

  if (action === "sign") {
    const storagePath = typeof body.storagePath === "string" ? body.storagePath : "";
    if (!isValidUserStoragePath(storagePath, user.id)) {
      return jsonErrorResponse(400, "INVALID_REQUEST", "Invalid file path.", corsHeaders);
    }
    const ttl = parseSignedUrlTtl(body.expiresInSeconds);
    const { data, error } = await userClient.storage
      .from(CHAT_ATTACHMENTS_BUCKET)
      .createSignedUrl(storagePath, ttl);
    if (error || !data?.signedUrl) {
      return jsonErrorResponse(404, "CHAT_NOT_FOUND", "File not found.", corsHeaders);
    }
    return jsonOk({ signedUrl: data.signedUrl, expiresInSeconds: ttl, storagePath }, corsHeaders);
  }

  if (action === "list") {
    const rawLimit = typeof body.limit === "number" ? body.limit : Number(body.limit ?? 50);
    const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(Math.floor(rawLimit), 100)) : 50;
    const chatId = body.chatId ?? null;
    if (chatId !== null && !isValidUuid(chatId)) {
      return jsonErrorResponse(400, "INVALID_REQUEST", "Invalid chatId.", corsHeaders);
    }
    let query = userClient
      .from("chat_files")
      .select("id, chat_id, message_id, storage_path, file_name, mime_type, size_bytes, created_at")
      .order("created_at", { ascending: false })
      .limit(limit);
    if (chatId) {
      query = query.eq("chat_id", chatId);
    }
    const { data, error } = await query;
    if (error) {
      return jsonErrorResponse(500, "INTERNAL_ERROR", "Could not list files.", corsHeaders);
    }
    return jsonOk({ files: data ?? [] }, corsHeaders);
  }

  if (action === "delete") {
    const storagePath = typeof body.storagePath === "string" ? body.storagePath : "";
    if (!isValidUserStoragePath(storagePath, user.id)) {
      return jsonErrorResponse(400, "INVALID_REQUEST", "Invalid file path.", corsHeaders);
    }
    const { error: rmErr } = await userClient.storage
      .from(CHAT_ATTACHMENTS_BUCKET)
      .remove([storagePath]);
    if (rmErr) {
      return jsonErrorResponse(500, "INTERNAL_ERROR", "Could not delete file.", corsHeaders);
    }
    await userClient.from("chat_files").delete().eq("storage_path", storagePath);
    return jsonOk({ deleted: true, storagePath }, corsHeaders);
  }

  return jsonErrorResponse(400, "INVALID_REQUEST", "Unsupported files action.", corsHeaders);
});
