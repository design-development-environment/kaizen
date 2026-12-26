import { buildCorsHeaders } from "../_shared/cors.ts";
import {
  createAllowlistedAdminClient,
  jsonErrorResponse,
  requireAuthenticatedUser,
} from "../_shared/auth.ts";
import { reportEdgeError } from "../_shared/sentry.ts";
import {
  buildHoshiSystemPrompt,
  buildMockReplyMarkdown,
  buildNvidiaChatPayload,
  buildNvidiaTitlePayload,
  CHAT_ATTACHMENTS_BUCKET,
  encodeBase64,
  extractPdfText,
  fallbackChatTitle,
  formatAttachmentPromptBlock,
  formatHumanByteSize,
  isImageAttachmentMime,
  isPdfAttachmentMime,
  isTextAttachmentMime,
  isValidUserStoragePath,
  isValidUuid,
  MAX_ATTACHMENT_BYTES,
  MAX_INLINE_IMAGE_DATA_URL_BYTES,
  MAX_MESSAGE_CHARS,
  MAX_PERSISTED_MESSAGE_CHARS,
  NVIDIA_CANONICAL_MODEL,
  NVIDIA_CHAT_COMPLETIONS_URL,
  parseAndValidateAttachments,
  selectContextMessages,
  splitTextIntoStreamChunks,
  ThinkTagStripper,
  toSafeStorageFileName,
  verifyAttachmentMagicBytes,
  type ChatAttachmentInput,
  type ChatMessageContentPart,
  type ContextMessage,
  type ErrorCode,
  type PersistedAttachmentMeta,
  type ValidatedAttachmentItem,
} from "../_shared/hoshi.ts";

interface ChatRequestBody {
  chatId?: string | null;
  message?: string;
  thinkLonger?: boolean;
  regenerate?: boolean;
  clientRequestId?: string;
  attachments?: ChatAttachmentInput[];
}

interface RateLimitResult {
  allowed: boolean;
  scope: "minute" | "day" | null;
  limit: number;
  remaining_minute: number;
  remaining_day: number;
  retry_after_seconds: number;
}

declare const EdgeRuntime:
  | {
      waitUntil: (promise: Promise<unknown>) => void;
    }
  | undefined;

const MINUTE_LIMIT = 10;
const DAY_LIMIT = 200;
const TTFB_TIMEOUT_MS = 60_000;
const TOTAL_TIMEOUT_MS = 180_000;
const TITLE_TIMEOUT_MS = 6_000;
const KEEPALIVE_INTERVAL_MS = 12_000;

function formatSseEvent(event: string, data: unknown): Uint8Array {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  return new TextEncoder().encode(payload);
}

function formatSseComment(comment: string): Uint8Array {
  return new TextEncoder().encode(`: ${comment}\n\n`);
}

function scheduleBackground(promise: Promise<unknown>): void {
  if (typeof EdgeRuntime !== "undefined" && typeof EdgeRuntime.waitUntil === "function") {
    EdgeRuntime.waitUntil(promise);
  }
}

async function generateAutoTitle(params: {
  prompt: string;
  useMock: boolean;
  nvidiaApiKey: string;
}): Promise<string> {
  if (params.useMock || !params.nvidiaApiKey) {
    return fallbackChatTitle(params.prompt);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TITLE_TIMEOUT_MS);

  try {
    const res = await fetch(NVIDIA_CHAT_COMPLETIONS_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${params.nvidiaApiKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(buildNvidiaTitlePayload(params.prompt)),
      signal: controller.signal,
    });

    if (!res.ok) {
      return fallbackChatTitle(params.prompt);
    }

    const data = await res.json();
    const rawTitle = String(data?.choices?.[0]?.message?.content ?? "")
      .replace(/<think>[\s\S]*?<\/think>/gi, "")
      .replace(/^["'\s]+|["'\s.,:;!?]+$/g, "")
      .replace(/\s+/g, " ")
      .trim();

    if (!rawTitle) {
      return fallbackChatTitle(params.prompt);
    }
    return rawTitle.slice(0, 60);
  } catch {
    return fallbackChatTitle(params.prompt);
  } finally {
    clearTimeout(timer);
  }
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

  // 1. Server-side session verification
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

  // 2. Parse & validate JSON payload
  let body: ChatRequestBody;
  try {
    body = (await req.json()) as ChatRequestBody;
  } catch {
    return jsonErrorResponse(
      400,
      "INVALID_REQUEST",
      "Message couldn't be sent. Check the text and try again.",
      corsHeaders,
    );
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return jsonErrorResponse(
      400,
      "INVALID_REQUEST",
      "Message couldn't be sent. Check the text and try again.",
      corsHeaders,
    );
  }

  const regenerate = body.regenerate === true;
  const thinkLonger = body.thinkLonger === true;
  const hasChatId = body.chatId !== undefined && body.chatId !== null && body.chatId !== "";

  if (hasChatId && !isValidUuid(body.chatId)) {
    return jsonErrorResponse(
      400,
      "INVALID_REQUEST",
      "Message couldn't be sent. Check the text and try again.",
      corsHeaders,
    );
  }

  if (regenerate && !hasChatId) {
    return jsonErrorResponse(
      400,
      "INVALID_REQUEST",
      "Message couldn't be sent. Check the text and try again.",
      corsHeaders,
    );
  }

  let rawUserText = "";
  let validatedAttachments: ValidatedAttachmentItem[] = [];
  if (!regenerate) {
    if (body.message !== undefined && typeof body.message !== "string") {
      return jsonErrorResponse(
        400,
        "INVALID_REQUEST",
        "Message couldn't be sent. Check the text and try again.",
        corsHeaders,
      );
    }
    const attachmentsResult = parseAndValidateAttachments(body.attachments);
    if (!attachmentsResult.ok) {
      return jsonErrorResponse(
        400,
        "INVALID_REQUEST",
        "Message couldn't be sent. Check the text and try again.",
        corsHeaders,
      );
    }
    rawUserText = (body.message ?? "").trim();
    if (rawUserText.length > MAX_MESSAGE_CHARS) {
      return jsonErrorResponse(
        400,
        "INVALID_REQUEST",
        "Message couldn't be sent. Check the text and try again.",
        corsHeaders,
      );
    }
    if (!rawUserText && attachmentsResult.items.length === 0) {
      return jsonErrorResponse(
        400,
        "INVALID_REQUEST",
        "Message couldn't be sent. Check the text and try again.",
        corsHeaders,
      );
    }
    validatedAttachments = attachmentsResult.items;
  }

  // 3. Validate provider configuration, chat ownership, attachments, and regenerate target BEFORE consuming rate limit (L6)
  const nvidiaApiKey = Deno.env.get("NVIDIA_API_KEY")?.trim() ?? "";
  const rawProvider = Deno.env.get("CHAT_PROVIDER")?.trim().toLowerCase();
  const chatProvider = rawProvider || (nvidiaApiKey ? "nvidia" : "mock");
  const allowMockFallback =
    (Deno.env.get("ALLOW_MOCK_FALLBACK") ?? "false").trim().toLowerCase() === "true";
  const useMock = chatProvider === "mock" || (!nvidiaApiKey && allowMockFallback);

  if (!useMock && !nvidiaApiKey) {
    return jsonErrorResponse(
      503,
      "MODEL_UNCONFIGURED",
      "Hoshi isn't connected yet. Please try again later.",
      corsHeaders,
    );
  }

  let chatId: string | null = null;
  let chatTitleIsAuto = true;
  let regenerateLastUser: {
    id: string;
    content: string;
    created_at: string;
    attachments?: PersistedAttachmentMeta[] | null;
  } | null = null;

  if (hasChatId) {
    chatId = body.chatId as string;
    const { data: existingChat, error: fetchChatErr } = await userClient
      .from("chats")
      .select("id, title_is_auto")
      .eq("id", chatId)
      .maybeSingle();

    if (fetchChatErr || !existingChat) {
      return jsonErrorResponse(
        404,
        "CHAT_NOT_FOUND",
        "This conversation isn't available anymore.",
        corsHeaders,
      );
    }
    chatTitleIsAuto = existingChat.title_is_auto;

    if (regenerate) {
      const { data: lastUserMsgs, error: lastUserErr } = await userClient
        .from("messages")
        .select("id, content, created_at, attachments")
        .eq("chat_id", chatId)
        .eq("role", "user")
        .order("created_at", { ascending: false })
        .limit(1);

      const lastUser = lastUserMsgs?.[0];
      if (lastUserErr || !lastUser) {
        return jsonErrorResponse(
          400,
          "NOTHING_TO_REGENERATE",
          "There's no previous message to regenerate.",
          corsHeaders,
        );
      }
      regenerateLastUser = lastUser as typeof regenerateLastUser;
    }
  }

  let trimmedMessage = "";
  const persistedAttachments: PersistedAttachmentMeta[] = [];
  const latestImageParts: ChatMessageContentPart[] = [];

  if (!regenerate) {
    const attachmentBlocks: string[] = [];

    for (const att of validatedAttachments) {
      let bytes = att.bytes;
      let resolvedStoragePath = att.storagePath;

      if (resolvedStoragePath) {
        if (!isValidUserStoragePath(resolvedStoragePath, user.id)) {
          return jsonErrorResponse(
            400,
            "INVALID_REQUEST",
            "Message couldn't be sent. Check the text and try again.",
            corsHeaders,
          );
        }
        const { data: blob, error: dlErr } = await userClient.storage
          .from(CHAT_ATTACHMENTS_BUCKET)
          .download(resolvedStoragePath);
        if (dlErr || !blob) {
          return jsonErrorResponse(
            400,
            "INVALID_REQUEST",
            "Attached file could not be loaded. Please upload it again.",
            corsHeaders,
          );
        }
        bytes = new Uint8Array(await blob.arrayBuffer());
        if (
          bytes.byteLength === 0 ||
          bytes.byteLength > MAX_ATTACHMENT_BYTES ||
          !verifyAttachmentMagicBytes(bytes, att.mimeType)
        ) {
          return jsonErrorResponse(
            400,
            "INVALID_REQUEST",
            "Attached file is invalid or exceeds the 10 MB limit.",
            corsHeaders,
          );
        }
      }

      if (isImageAttachmentMime(att.mimeType)) {
        if (!bytes) {
          return jsonErrorResponse(
            400,
            "INVALID_REQUEST",
            "Message couldn't be sent. Check the text and try again.",
            corsHeaders,
          );
        }
        if (!useMock) {
          if (!resolvedStoragePath && bytes.byteLength > MAX_INLINE_IMAGE_DATA_URL_BYTES) {
            const uploadPath = `${user.id}/${crypto.randomUUID()}-${toSafeStorageFileName(att.name)}`;
            const { error: upErr } = await userClient.storage
              .from(CHAT_ATTACHMENTS_BUCKET)
              .upload(uploadPath, bytes, {
                contentType: att.mimeType,
                upsert: false,
              });
            if (upErr) {
              return jsonErrorResponse(
                500,
                "INTERNAL_ERROR",
                "Could not store image attachment. Please try again.",
                corsHeaders,
              );
            }
            resolvedStoragePath = uploadPath;
          }

          if (resolvedStoragePath) {
            const { data: signedData, error: signErr } = await userClient.storage
              .from(CHAT_ATTACHMENTS_BUCKET)
              .createSignedUrl(resolvedStoragePath, 180);
            if (signErr || !signedData?.signedUrl) {
              return jsonErrorResponse(
                500,
                "INTERNAL_ERROR",
                "Could not prepare image attachment. Please try again.",
                corsHeaders,
              );
            }
            latestImageParts.push({
              type: "image_url",
              image_url: { url: signedData.signedUrl },
            });
          } else {
            latestImageParts.push({
              type: "image_url",
              image_url: { url: `data:${att.mimeType};base64,${encodeBase64(bytes)}` },
            });
          }
        }

        persistedAttachments.push({
          name: att.name,
          mimeType: att.mimeType,
          sizeBytes: bytes.byteLength,
          ...(resolvedStoragePath ? { storagePath: resolvedStoragePath } : {}),
        });
        attachmentBlocks.push(
          `\n\n---\nAttached image: ${att.name} (${att.mimeType}, ${formatHumanByteSize(bytes.byteLength)})`,
        );
      } else if (isPdfAttachmentMime(att.mimeType)) {
        if (!bytes) {
          return jsonErrorResponse(
            400,
            "INVALID_REQUEST",
            "Message couldn't be sent. Check the text and try again.",
            corsHeaders,
          );
        }
        const extractedText = await extractPdfText(bytes);
        persistedAttachments.push({
          name: att.name,
          mimeType: att.mimeType,
          sizeBytes: bytes.byteLength,
          ...(resolvedStoragePath ? { storagePath: resolvedStoragePath } : {}),
        });
        if (extractedText) {
          attachmentBlocks.push(formatAttachmentPromptBlock(att.name, att.mimeType, extractedText));
        } else {
          attachmentBlocks.push(
            `\n\n---\nAttached file: ${att.name} (${att.mimeType}, ${formatHumanByteSize(bytes.byteLength)})\n[PDF accepted; no embedded text layer found]`,
          );
        }
      } else if (isTextAttachmentMime(att.mimeType)) {
        const textContent =
          att.textContent ??
          (bytes
            ? new TextDecoder("utf-8", { fatal: false }).decode(bytes).replace(/\u0000/g, "")
            : "");
        const byteSize =
          att.sizeBytes ?? bytes?.byteLength ?? new TextEncoder().encode(textContent).byteLength;
        if (!textContent.trim()) continue;
        persistedAttachments.push({
          name: att.name,
          mimeType: att.mimeType,
          sizeBytes: byteSize,
          ...(resolvedStoragePath ? { storagePath: resolvedStoragePath } : {}),
        });
        attachmentBlocks.push(formatAttachmentPromptBlock(att.name, att.mimeType, textContent));
      }
    }

    const baseText = rawUserText || "Please review the attached file(s).";
    trimmedMessage = `${baseText}${attachmentBlocks.join("")}`.slice(0, MAX_PERSISTED_MESSAGE_CHARS);
  } else if (!useMock && Array.isArray(regenerateLastUser?.attachments)) {
    for (const meta of regenerateLastUser.attachments) {
      if (
        meta &&
        typeof meta.storagePath === "string" &&
        typeof meta.mimeType === "string" &&
        isImageAttachmentMime(meta.mimeType) &&
        isValidUserStoragePath(meta.storagePath, user.id)
      ) {
        const { data: signedData } = await userClient.storage
          .from(CHAT_ATTACHMENTS_BUCKET)
          .createSignedUrl(meta.storagePath, 180);
        if (signedData?.signedUrl) {
          latestImageParts.push({
            type: "image_url",
            image_url: { url: signedData.signedUrl },
          });
        }
      }
    }
  }

  // 4. Enforce atomic per-user UTC rate limits (10/min, 200/day) via JWT-bound RPC (user_id derived from auth.uid())
  const { data: rateData, error: rateError } = await userClient.rpc(
    "consume_chat_rate_limit",
    {
      p_minute_limit: MINUTE_LIMIT,
      p_day_limit: DAY_LIMIT,
    },
  );

  if (rateError || !rateData) {
    console.error("Rate limit RPC failure:", rateError?.message ?? "no data");
    return jsonErrorResponse(
      500,
      "INTERNAL_ERROR",
      "Something went wrong on our side. Please try again.",
      corsHeaders,
    );
  }

  const rate = rateData as RateLimitResult;
  if (!rate.allowed) {
    const isMinute = rate.scope === "minute";
    const retryAfter = Math.max(1, Number(rate.retry_after_seconds || 1));
    const code: ErrorCode = isMinute ? "RATE_LIMIT_MINUTE" : "RATE_LIMIT_DAY";
    const friendlyMessage = isMinute
      ? `You've sent a lot of messages quickly. Try again in ${retryAfter} seconds.`
      : "You've reached today's 200-message limit. Try again tomorrow.";

    return jsonErrorResponse(
      429,
      code,
      friendlyMessage,
      corsHeaders,
      {
        retryAfterSeconds: retryAfter,
        scope: rate.scope,
        limit: rate.limit,
        remaining: 0,
      },
      {
        "Retry-After": String(retryAfter),
        "X-RateLimit-Remaining-Minute": String(rate.remaining_minute ?? 0),
        "X-RateLimit-Remaining-Day": String(rate.remaining_day ?? 0),
      },
    );
  }

  // 5. Create chat if new, and persist user message or prepare regenerate
  if (!chatId) {
    const { data: insertedChat, error: createChatErr } = await userClient
      .from("chats")
      .insert({
        user_id: user.id,
        title: "New chat",
        title_is_auto: true,
      })
      .select("id, title_is_auto")
      .single();

    if (createChatErr || !insertedChat) {
      return jsonErrorResponse(
        500,
        "INTERNAL_ERROR",
        "Something went wrong on our side. Please try again.",
        corsHeaders,
      );
    }
    chatId = insertedChat.id;
    chatTitleIsAuto = insertedChat.title_is_auto;
  }

  let userMessageId: string;
  let latestUserContent: string;

  if (!regenerate) {
    const { data: userMsg, error: userMsgErr } = await userClient
      .from("messages")
      .insert({
        chat_id: chatId,
        user_id: user.id,
        role: "user",
        content: trimmedMessage,
        attachments: persistedAttachments,
        think_longer: thinkLonger,
        status: "complete",
      })
      .select("id, content")
      .single();

    if (userMsgErr || !userMsg) {
      return jsonErrorResponse(
        500,
        "INTERNAL_ERROR",
        "Something went wrong on our side. Please try again.",
        corsHeaders,
      );
    }
    userMessageId = userMsg.id;
    latestUserContent = userMsg.content;
  } else {
    const lastUser = regenerateLastUser!;
    userMessageId = lastUser.id;
    latestUserContent = lastUser.content;

    // Delete trailing assistant messages created at/after the last user message
    await userClient
      .from("messages")
      .delete()
      .eq("chat_id", chatId)
      .eq("role", "assistant")
      .gte("created_at", lastUser.created_at);
  }

  // 6. Insert placeholder assistant message row
  const { data: assistantMsg, error: assistantErr } = await userClient
    .from("messages")
    .insert({
      chat_id: chatId,
      user_id: user.id,
      role: "assistant",
      content: "",
      think_longer: thinkLonger,
      status: "streaming",
    })
    .select("id")
    .single();

  if (assistantErr || !assistantMsg) {
    return jsonErrorResponse(
      500,
      "INTERNAL_ERROR",
      "Something went wrong on our side. Please try again.",
      corsHeaders,
    );
  }

  const assistantMessageId = assistantMsg.id;

  // 8. Load profile, settings, and recent message history
  const [profileRes, settingsRes, historyRes] = await Promise.all([
    userClient.from("profiles").select("display_name").eq("id", user.id).maybeSingle(),
    userClient.from("settings").select("custom_instructions").eq("user_id", user.id).maybeSingle(),
    userClient
      .from("messages")
      .select("role, content, status, created_at")
      .eq("chat_id", chatId)
      .neq("id", assistantMessageId)
      .order("created_at", { ascending: true }),
  ]);

  const displayName = profileRes.data?.display_name ?? null;
  const customInstructions = settingsRes.data?.custom_instructions ?? null;
  const allRows = (historyRes.data ?? []) as ContextMessage[];
  const contextMessages = selectContextMessages(allRows);
  const nvidiaMessages: Array<{
    role: "user" | "assistant";
    content: string | ChatMessageContentPart[];
  }> = contextMessages.map((msg, idx) => {
    if (
      latestImageParts.length > 0 &&
      idx === contextMessages.length - 1 &&
      msg.role === "user"
    ) {
      return {
        role: "user",
        content: [{ type: "text", text: msg.content }, ...latestImageParts],
      };
    }
    return msg;
  });
  const userTurnCount = allRows.filter((m) => m.role === "user").length;
  const shouldAutoTitle = chatTitleIsAuto && userTurnCount <= 1;

  const systemPrompt = buildHoshiSystemPrompt(displayName, customInstructions);

  // 9. Stream SSE response
  let aborted = req.signal.aborted;
  const upstreamAbort = new AbortController();
  let accumulatedContent = "";
  let finalized = false;

  const persistAssistantMessage = async (
    status: "complete" | "stopped" | "error",
    errorCode: string | null = null,
  ) => {
    if (finalized) return;
    finalized = true;
    const payload = {
      content: accumulatedContent.slice(0, 100_000),
      status,
      error_code: errorCode,
    };
    const { error: userUpdateErr } = await userClient
      .from("messages")
      .update(payload)
      .eq("id", assistantMessageId)
      .eq("user_id", user.id);

    // Fallback to allowlisted service_role op only if userClient fails (e.g. JWT expired mid-stream).
    if (userUpdateErr) {
      const adminClient = createAllowlistedAdminClient("finalize_assistant_message");
      await adminClient
        .from("messages")
        .update(payload)
        .eq("id", assistantMessageId)
        .eq("user_id", user.id);
    }
  };

  const onClientAbort = () => {
    aborted = true;
    upstreamAbort.abort();
  };
  req.signal.addEventListener("abort", onClientAbort, { once: true });

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const safeEnqueue = (bytes: Uint8Array) => {
        if (aborted) return;
        try {
          controller.enqueue(bytes);
        } catch {
          aborted = true;
        }
      };

      const keepaliveTimer = setInterval(() => {
        safeEnqueue(formatSseComment("keepalive"));
      }, KEEPALIVE_INTERVAL_MS);

      try {
        safeEnqueue(
          formatSseEvent("meta", {
            chatId,
            userMessageId,
            assistantMessageId,
            thinkLonger,
            mock: useMock,
          }),
        );

        let finishReason: "stop" | "length" | "aborted" | null = "stop";

        if (useMock) {
          const mockText = buildMockReplyMarkdown(
            latestUserContent,
            thinkLonger,
            displayName,
          );
          const chunks = splitTextIntoStreamChunks(mockText, 22);
          for (const chunk of chunks) {
            if (aborted || req.signal.aborted) {
              finishReason = "aborted";
              break;
            }
            accumulatedContent += chunk;
            safeEnqueue(formatSseEvent("delta", { text: chunk }));
            await new Promise((resolve) => setTimeout(resolve, 12));
          }
        } else {
          const ttfbTimer = setTimeout(() => upstreamAbort.abort(), TTFB_TIMEOUT_MS);
          const totalTimer = setTimeout(() => upstreamAbort.abort(), TOTAL_TIMEOUT_MS);

          try {
            const upstreamRes = await fetch(NVIDIA_CHAT_COMPLETIONS_URL, {
              method: "POST",
              headers: {
                Authorization: `Bearer ${nvidiaApiKey}`,
                "Content-Type": "application/json",
                Accept: "text/event-stream",
              },
              body: JSON.stringify(
                buildNvidiaChatPayload({
                  systemPrompt,
                  messages: nvidiaMessages,
                  thinkLonger,
                }),
              ),
              signal: upstreamAbort.signal,
            });

            clearTimeout(ttfbTimer);

            if (!upstreamRes.ok || !upstreamRes.body) {
              console.error("NVIDIA upstream non-OK status:", upstreamRes.status);
              const errCode: ErrorCode =
                upstreamRes.status === 202 ? "UPSTREAM_TIMEOUT" : "UPSTREAM_ERROR";
              const errMsg =
                upstreamRes.status === 429
                  ? "Hoshi is busy right now. Please try again in a moment."
                  : "Hoshi ran into a hiccup. Please try again.";
              await persistAssistantMessage("error", errCode);
              safeEnqueue(
                formatSseEvent("error", {
                  code: errCode,
                  message: errMsg,
                  retryable: true,
                }),
              );
              return;
            }

            const reader = upstreamRes.body.getReader();
            const decoder = new TextDecoder();
            const stripper = new ThinkTagStripper();
            let lineBuffer = "";

            while (true) {
              if (aborted || req.signal.aborted) {
                finishReason = "aborted";
                break;
              }
              const { value, done } = await reader.read();
              if (done) break;

              lineBuffer += decoder.decode(value, { stream: true });
              const lines = lineBuffer.split(/\r?\n/);
              lineBuffer = lines.pop() ?? "";

              for (const rawLine of lines) {
                const line = rawLine.trim();
                if (!line.startsWith("data:")) continue;
                const dataStr = line.slice(5).trim();
                if (!dataStr || dataStr === "[DONE]") continue;

                try {
                  const parsed = JSON.parse(dataStr);
                  const choice = parsed?.choices?.[0];
                  if (choice?.finish_reason === "length") {
                    finishReason = "length";
                  }
                  // CRITICAL: Never forward or persist delta.reasoning_content.
                  const deltaContent = choice?.delta?.content;
                  if (typeof deltaContent === "string" && deltaContent.length > 0) {
                    const cleanDelta = stripper.push(deltaContent);
                    if (cleanDelta.length > 0) {
                      accumulatedContent += cleanDelta;
                      safeEnqueue(formatSseEvent("delta", { text: cleanDelta }));
                    }
                  }
                } catch {
                  // Ignore malformed SSE keepalive/partial JSON lines safely.
                }
              }
            }

            const tail = stripper.flush();
            if (!aborted && tail.length > 0) {
              accumulatedContent += tail;
              safeEnqueue(formatSseEvent("delta", { text: tail }));
            }
          } finally {
            clearTimeout(ttfbTimer);
            clearTimeout(totalTimer);
          }
        }

        if (aborted || req.signal.aborted) {
          await persistAssistantMessage("stopped", null);
          return;
        }

        await persistAssistantMessage("complete", null);

        if (shouldAutoTitle) {
          const title = await generateAutoTitle({
            prompt: latestUserContent,
            useMock,
            nvidiaApiKey,
          });
          await userClient
            .from("chats")
            .update({ title })
            .eq("id", chatId)
            .eq("title_is_auto", true);
          safeEnqueue(formatSseEvent("title", { chatId, title }));
        }

        safeEnqueue(
          formatSseEvent("done", {
            chatId,
            assistantMessageId,
            status: "complete",
            finishReason,
          }),
        );
      } catch (err) {
        if (aborted || req.signal.aborted) {
          await persistAssistantMessage("stopped", null);
          return;
        }

        const isAbortErr = err instanceof DOMException && err.name === "AbortError";
        const code: ErrorCode = isAbortErr ? "UPSTREAM_TIMEOUT" : "UPSTREAM_ERROR";
        const msg = isAbortErr
          ? "Hoshi took too long to respond. Please try again."
          : "Hoshi ran into a hiccup. Please try again.";

        console.error("Chat stream failure:", code);
        scheduleBackground(reportEdgeError({ functionName: "chat", code, status: 500 }));
        await persistAssistantMessage("error", code);
        safeEnqueue(
          formatSseEvent("error", {
            code,
            message: msg,
            retryable: true,
          }),
        );
      } finally {
        clearInterval(keepaliveTimer);
        req.signal.removeEventListener("abort", onClientAbort);
        try {
          controller.close();
        } catch {
          // Stream already closed
        }
      }
    },
    cancel() {
      aborted = true;
      upstreamAbort.abort();
      scheduleBackground(persistAssistantMessage("stopped", null));
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      ...corsHeaders,
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
      "X-Chat-Id": chatId,
      "X-Message-Id": assistantMessageId,
      "X-RateLimit-Remaining-Minute": String(rate.remaining_minute ?? 0),
      "X-RateLimit-Remaining-Day": String(rate.remaining_day ?? 0),
    },
  });
});
