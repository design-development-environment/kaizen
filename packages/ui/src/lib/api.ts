import type { Session } from '@supabase/supabase-js';
import type {
  AuthSessionState,
  ChatApiError,
  ChatAttachmentInput,
  ChatMessage,
  ChatSummary,
  ErrorCode,
  KaizenBackend,
  MessageAttachment,
  SendMessageInput,
  UserProfile,
  UserSettings,
} from '../types';
import {
  CHAT_ATTACHMENTS_BUCKET,
  MAX_ATTACHMENTS,
  sanitizeAttachmentName,
  sanitizeTextAttachmentContent,
  shouldUploadAttachmentToStorage,
  toSafeStorageFileName,
} from './attachments';
import { getKaizenEnv } from './env';
import { friendlyErrorMessage, normalizeChatError } from './errors';
import { isSafeOAuthUrl } from './deepLink';
import { createMockBackend } from './mockBackend';
import { stripReasoningTags } from './sanitize';
import {
  consumePendingPkceFlowId,
  getSupabaseClient,
  storePendingPkceFlowId,
} from './supabase';

async function hydrateSupabaseSession(session: Session): Promise<AuthSessionState> {
  const client = getSupabaseClient();
  if (!client) {
    throw { code: 'AUTH_ERROR', message: 'Backend is not configured.', retryable: false };
  }

  const [profileRes, settingsRes] = await Promise.all([
    client.from('profiles').select('*').eq('id', session.user.id).single(),
    client.from('settings').select('*').eq('user_id', session.user.id).single(),
  ]);

  const nowIso = new Date().toISOString();
  const metaName =
    (session.user.user_metadata?.full_name as string | undefined) ||
    (session.user.user_metadata?.name as string | undefined) ||
    session.user.email?.split('@')[0] ||
    'Friend';

  const profile: UserProfile = profileRes.data ?? {
    id: session.user.id,
    email: session.user.email ?? '',
    display_name: metaName.slice(0, 80),
    avatar_url: (session.user.user_metadata?.avatar_url as string | undefined) ?? null,
    created_at: nowIso,
    updated_at: nowIso,
  };

  const settings: UserSettings = settingsRes.data ?? {
    user_id: session.user.id,
    theme: 'system',
    custom_instructions: '',
    think_longer_default: false,
    sidebar_collapsed: false,
    updated_at: nowIso,
  };

  return {
    user: profile,
    settings,
    accessToken: session.access_token,
  };
}

function createSupabaseBackend(): KaizenBackend {
  const env = getKaizenEnv();

  const getClient = () => {
    const client = getSupabaseClient();
    if (!client) {
      throw { code: 'INTERNAL_ERROR', message: friendlyErrorMessage('INTERNAL_ERROR'), retryable: false };
    }
    return client;
  };

  return {
    mode: 'supabase',

    async restoreSession() {
      const client = getClient();
      const { data } = await client.auth.getSession();
      if (!data.session) return null;
      return hydrateSupabaseSession(data.session);
    },

    onAuthChange(cb) {
      const client = getClient();
      const { data } = client.auth.onAuthStateChange(async (_event, session) => {
        if (!session) {
          cb(null);
          return;
        }
        try {
          cb(await hydrateSupabaseSession(session));
        } catch {
          cb(null);
        }
      });
      return () => data.subscription.unsubscribe();
    },

    async signUpWithEmail({ email, password, displayName }) {
      const client = getClient();
      const { data, error } = await client.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: { full_name: displayName.trim().slice(0, 80) },
        },
      });
      if (error || !data.session) {
        throw {
          code: 'AUTH_ERROR',
          message: error?.message ?? 'Could not create your account. Please try again.',
          retryable: false,
        };
      }
      return hydrateSupabaseSession(data.session);
    },

    async signInWithEmail({ email, password }) {
      const client = getClient();
      const { data, error } = await client.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error || !data.session) {
        throw {
          code: 'AUTH_ERROR',
          message: error?.message ?? 'Invalid email or password.',
          retryable: false,
        };
      }
      return hydrateSupabaseSession(data.session);
    },

    async signInWithGoogle({ isDesktop, redirectTo }) {
      const client = getClient();
      const { data, error } = await client.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
          skipBrowserRedirect: isDesktop,
        },
      });
      if (error) {
        throw { code: 'AUTH_ERROR', message: error.message, retryable: true };
      }
      if (isDesktop) {
        const flowId = (data as { flowId?: string | null })?.flowId;
        storePendingPkceFlowId(flowId);
        if (!data?.url || !isSafeOAuthUrl(data.url)) {
          throw {
            code: 'AUTH_ERROR',
            message: 'Could not open Google sign-in safely.',
            retryable: true,
          };
        }
        const opener = await import('@tauri-apps/plugin-opener');
        await opener.openUrl(data.url);
        return { session: null, pendingExternalBrowser: true };
      }
      return { session: null, pendingExternalBrowser: false };
    },

    async exchangeOAuthCode(code: string, flowId?: string) {
      const client = getClient();
      const resolvedFlowId = flowId ?? consumePendingPkceFlowId();
      const { data, error } = await (
        client.auth.exchangeCodeForSession as unknown as (
          authCode: string,
          opts?: { flowId?: string },
        ) => Promise<{ data: { session: Session | null }; error: { message: string } | null }>
      )(code, resolvedFlowId ? { flowId: resolvedFlowId } : undefined);

      if (error || !data.session) {
        throw {
          code: 'AUTH_ERROR',
          message: error?.message ?? 'Google sign-in could not be completed.',
          retryable: true,
        };
      }
      return hydrateSupabaseSession(data.session);
    },

    async signOut() {
      const client = getClient();
      await client.auth.signOut();
    },

    async listChats() {
      const client = getClient();
      const { data, error } = await client
        .from('chats')
        .select('id, title, title_is_auto, created_at, updated_at')
        .order('updated_at', { ascending: false });
      if (error) throw normalizeChatError(error);
      return (data ?? []) as ChatSummary[];
    },

    async searchMessages(query: string) {
      const q = query.trim();
      if (!q) return [];
      const client = getClient();
      const { data, error } = await client
        .from('messages')
        .select('chat_id')
        .ilike('content', `%${q}%`)
        .limit(50);
      if (error || !data) return [];
      return Array.from(new Set(data.map((r: { chat_id: string }) => r.chat_id)));
    },

    async listMessages(chatId: string) {
      const client = getClient();
      const withAttachments = await client
        .from('messages')
        .select('id, chat_id, user_id, role, content, attachments, think_longer, status, error_code, created_at')
        .eq('chat_id', chatId)
        .order('created_at', { ascending: true });

      let rows = withAttachments.data as ChatMessage[] | null;
      if (withAttachments.error) {
        const msg = String(withAttachments.error.message ?? '').toLowerCase();
        const code = (withAttachments.error as { code?: string }).code;
        if (code === '42703' || msg.includes('attachments')) {
          const fallback = await client
            .from('messages')
            .select('id, chat_id, user_id, role, content, think_longer, status, error_code, created_at')
            .eq('chat_id', chatId)
            .order('created_at', { ascending: true });
          if (fallback.error) throw normalizeChatError(fallback.error);
          rows = fallback.data as ChatMessage[] | null;
        } else {
          throw normalizeChatError(withAttachments.error);
        }
      }

      return (rows ?? []).map((m) => ({
        ...m,
        attachments: Array.isArray(m.attachments) ? m.attachments : [],
        content: m.role === 'assistant' ? stripReasoningTags(m.content) : m.content,
      }));
    },

    async renameChat(chatId: string, title: string) {
      const client = getClient();
      const trimmed = title.trim().slice(0, 120);
      const { data, error } = await client
        .from('chats')
        .update({ title: trimmed, title_is_auto: false })
        .eq('id', chatId)
        .select('id, title, title_is_auto, created_at, updated_at')
        .single();
      if (error) throw normalizeChatError(error);
      return data as ChatSummary;
    },

    async deleteChat(chatId: string) {
      const client = getClient();
      const { error } = await client.from('chats').delete().eq('id', chatId);
      if (error) throw normalizeChatError(error);
    },

    async deleteAllChats() {
      const client = getClient();
      const { data: userRes } = await client.auth.getUser();
      if (!userRes.user) return;
      const { error } = await client.from('chats').delete().eq('user_id', userRes.user.id);
      if (error) throw normalizeChatError(error);
    },

    async updateSettings(patch) {
      const client = getClient();
      const { data: userRes } = await client.auth.getUser();
      if (!userRes.user) {
        throw { code: 'UNAUTHORIZED', message: friendlyErrorMessage('UNAUTHORIZED'), retryable: false };
      }
      const { data, error } = await client
        .from('settings')
        .update(patch)
        .eq('user_id', userRes.user.id)
        .select('*')
        .single();
      if (error) throw normalizeChatError(error);
      return data as UserSettings;
    },

    async updateDisplayName(displayName: string) {
      const client = getClient();
      const { data: userRes } = await client.auth.getUser();
      if (!userRes.user) {
        throw { code: 'UNAUTHORIZED', message: friendlyErrorMessage('UNAUTHORIZED'), retryable: false };
      }
      const { data, error } = await client
        .from('profiles')
        .update({ display_name: displayName.trim().slice(0, 80) })
        .eq('id', userRes.user.id)
        .select('*')
        .single();
      if (error) throw normalizeChatError(error);
      return data as UserProfile;
    },

    async deleteAccount() {
      const client = getClient();
      const { data: sessionRes } = await client.auth.getSession();
      const token = sessionRes.session?.access_token;
      if (!token) {
        throw { code: 'UNAUTHORIZED', message: friendlyErrorMessage('UNAUTHORIZED'), retryable: false };
      }
      const res = await fetch(`${env.supabaseUrl}/functions/v1/delete-account`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          apikey: env.supabaseAnonKey,
          'Content-Type': 'application/json',
        },
        body: '{}',
      });
      if (!res.ok) {
        throw { code: 'INTERNAL_ERROR', message: 'Could not delete your account. Please try again.', retryable: true };
      }
      await client.auth.signOut();
    },

    async streamChat(input: SendMessageInput) {
      const {
        chatId,
        message,
        thinkLonger,
        regenerate,
        attachments = [],
        signal,
        onMeta,
        onDelta,
        onTitle,
        onDone,
        onError,
      } = input;
      const client = getClient();
      const { data: sessionRes } = await client.auth.getSession();
      const token = sessionRes.session?.access_token;
      const userId = sessionRes.session?.user?.id;

      if (!token || !userId) {
        onError({ code: 'UNAUTHORIZED', message: friendlyErrorMessage('UNAUTHORIZED'), retryable: false });
        return;
      }

      if (!regenerate && attachments.length > MAX_ATTACHMENTS) {
        onError({
          code: 'INVALID_REQUEST',
          message: `You can attach up to ${MAX_ATTACHMENTS} files per message.`,
          retryable: false,
        });
        return;
      }

      const uploadedPaths: string[] = [];
      const cleanupUploaded = () => {
        if (uploadedPaths.length === 0) return;
        const toRemove = [...uploadedPaths];
        uploadedPaths.length = 0;
        void client.storage.from(CHAT_ATTACHMENTS_BUCKET).remove(toRemove).catch(() => {});
      };

      const apiAttachments: Array<Omit<ChatAttachmentInput, 'file'>> = [];
      const resolvedMetaAttachments: MessageAttachment[] = [];

      if (!regenerate && attachments.length > 0) {
        for (const att of attachments) {
          if (signal.aborted) {
            cleanupUploaded();
            return;
          }
          const safeName = sanitizeAttachmentName(att.name);
          if (!safeName) {
            cleanupUploaded();
            onError({
              code: 'INVALID_REQUEST',
              message: 'Attachment filename cannot be empty.',
              retryable: false,
            });
            return;
          }

          if (shouldUploadAttachmentToStorage(att) && att.file) {
            const objectKey = `${userId}/${crypto.randomUUID?.() ?? String(Date.now())}-${toSafeStorageFileName(safeName)}`;
            const { error: uploadErr } = await client.storage
              .from(CHAT_ATTACHMENTS_BUCKET)
              .upload(objectKey, att.file, {
                contentType: att.mimeType,
                upsert: false,
              });
            if (uploadErr) {
              cleanupUploaded();
              onError({
                code: 'UPSTREAM_ERROR',
                message: `Could not upload "${safeName}". Please try again.`,
                retryable: true,
              });
              return;
            }
            uploadedPaths.push(objectKey);
            const sizeBytes = att.sizeBytes ?? att.file.size;
            apiAttachments.push({
              name: safeName,
              mimeType: att.mimeType,
              storagePath: objectKey,
              sizeBytes,
            });
            resolvedMetaAttachments.push({
              name: safeName,
              mimeType: att.mimeType,
              sizeBytes,
              storagePath: objectKey,
            });
          } else {
            const cleanedContent =
              att.content !== undefined ? sanitizeTextAttachmentContent(att.content) : undefined;
            const sizeBytes =
              att.sizeBytes ??
              (cleanedContent !== undefined ? new TextEncoder().encode(cleanedContent).byteLength : 0);
            apiAttachments.push({
              name: safeName,
              mimeType: att.mimeType,
              ...(att.storagePath ? { storagePath: att.storagePath } : {}),
              ...(att.dataBase64 ? { dataBase64: att.dataBase64 } : {}),
              ...(att.dataUrl ? { dataUrl: att.dataUrl } : {}),
              ...(cleanedContent !== undefined ? { content: cleanedContent } : {}),
              ...(sizeBytes > 0 ? { sizeBytes } : {}),
            });
            resolvedMetaAttachments.push({
              name: safeName,
              mimeType: att.mimeType,
              sizeBytes,
              ...(att.storagePath ? { storagePath: att.storagePath } : {}),
            });
          }
        }
      }

      if (signal.aborted) {
        cleanupUploaded();
        return;
      }

      let res: Response;
      try {
        res = await fetch(`${env.supabaseUrl}/functions/v1/chat`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            apikey: env.supabaseAnonKey,
            'Content-Type': 'application/json',
            Accept: 'text/event-stream',
          },
          body: JSON.stringify({
            chatId,
            message,
            thinkLonger,
            regenerate: Boolean(regenerate),
            clientRequestId: crypto.randomUUID?.() ?? String(Date.now()),
            ...(apiAttachments.length > 0 ? { attachments: apiAttachments } : {}),
          }),
          signal,
        });
      } catch (err) {
        cleanupUploaded();
        if (isAbortError(err, signal)) {
          return;
        }
        onError(normalizeChatError(err));
        return;
      }

      if (!res.ok) {
        cleanupUploaded();
        let payload: { error?: Partial<ChatApiError> } = {};
        try {
          payload = (await res.json()) as { error?: Partial<ChatApiError> };
        } catch {
          // Ignore malformed error body
        }
        const retryHeader = Number(res.headers.get('Retry-After') ?? '0');
        const code = (payload.error?.code ?? (res.status === 429 ? 'RATE_LIMIT_MINUTE' : res.status === 401 ? 'UNAUTHORIZED' : 'UPSTREAM_ERROR')) as ErrorCode;
        const retryAfterSeconds = payload.error?.retryAfterSeconds ?? (retryHeader > 0 ? retryHeader : undefined);
        onError({
          code,
          message: payload.error?.message ?? friendlyErrorMessage(code, undefined, retryAfterSeconds),
          retryable: payload.error?.retryable ?? res.status >= 429,
          retryAfterSeconds,
          scope: payload.error?.scope,
          limit: payload.error?.limit,
        });
        return;
      }

      await consumeChatSseStream(res, {
        chatId,
        signal,
        onMeta: (meta) =>
          onMeta(
            resolvedMetaAttachments.length > 0 && !meta.attachments
              ? { ...meta, attachments: resolvedMetaAttachments }
              : meta,
          ),
        onDelta,
        onTitle,
        onDone,
        onError,
      });
    },
  };
}

function isAbortError(err: unknown, signal: AbortSignal): boolean {
  if (signal.aborted) return true;
  if (typeof DOMException !== 'undefined' && err instanceof DOMException && err.name === 'AbortError') {
    return true;
  }
  if (err instanceof Error && err.name === 'AbortError') {
    return true;
  }
  if (err && typeof err === 'object' && 'name' in err && (err as { name?: unknown }).name === 'AbortError') {
    return true;
  }
  return false;
}

export async function consumeChatSseStream(
  res: Response,
  input: Pick<
    SendMessageInput,
    'chatId' | 'signal' | 'onMeta' | 'onDelta' | 'onTitle' | 'onDone' | 'onError'
  >,
): Promise<void> {
  const { chatId, signal, onMeta, onDelta, onTitle, onDone, onError } = input;

  if (!res.body) {
    if (!signal.aborted) {
      onError({ code: 'UPSTREAM_ERROR', message: friendlyErrorMessage('UPSTREAM_ERROR'), retryable: true });
    }
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let resolvedChatId = chatId ?? '';
  let resolvedAssistantId: string | null = null;
  let terminalEmitted = false;

  const emitStopped = () => {
    if (terminalEmitted || !resolvedAssistantId) return;
    terminalEmitted = true;
    onDone({
      chatId: resolvedChatId,
      assistantMessageId: resolvedAssistantId,
      status: 'stopped',
    });
  };

  const dispatchEvent = (rawBlock: string) => {
    const lines = rawBlock.split(/\r?\n/);
    let eventName = 'message';
    const dataLines: string[] = [];
    for (const line of lines) {
      if (!line || line.startsWith(':')) continue;
      if (line.startsWith('event:')) eventName = line.slice(6).trim();
      if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
    }
    if (dataLines.length === 0) return;
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(dataLines.join('\n')) as Record<string, unknown>;
    } catch {
      return;
    }
    switch (eventName) {
      case 'meta': {
        const meta = parsed as unknown as Parameters<SendMessageInput['onMeta']>[0];
        resolvedChatId = meta.chatId;
        resolvedAssistantId = meta.assistantMessageId;
        if (signal.aborted) {
          emitStopped();
          return;
        }
        onMeta(meta);
        break;
      }
      case 'delta': {
        if (signal.aborted || terminalEmitted) return;
        const text = typeof parsed.text === 'string' ? stripReasoningTags(parsed.text) : '';
        if (text) onDelta(text);
        break;
      }
      case 'title':
        if (signal.aborted || terminalEmitted) return;
        onTitle(parsed as unknown as Parameters<SendMessageInput['onTitle']>[0]);
        break;
      case 'done': {
        if (terminalEmitted) return;
        terminalEmitted = true;
        const donePayload = parsed as unknown as Parameters<SendMessageInput['onDone']>[0];
        onDone(signal.aborted ? { ...donePayload, status: 'stopped' } : donePayload);
        break;
      }
      case 'error':
        if (terminalEmitted) return;
        terminalEmitted = true;
        if (signal.aborted) {
          onDone({
            chatId: resolvedChatId,
            assistantMessageId: resolvedAssistantId ?? '',
            status: 'stopped',
          });
          return;
        }
        onError(normalizeChatError(parsed));
        break;
      default:
        break;
    }
  };

  const boundaryRe = /\r?\n\r?\n/;

  try {
    while (true) {
      if (signal.aborted) {
        emitStopped();
        void reader.cancel().catch(() => {});
        return;
      }
      const { done, value } = await reader.read();
      if (signal.aborted) {
        emitStopped();
        void reader.cancel().catch(() => {});
        return;
      }
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let match = boundaryRe.exec(buffer);
      while (match !== null) {
        const block = buffer.slice(0, match.index);
        buffer = buffer.slice(match.index + match[0].length);
        dispatchEvent(block);
        if (signal.aborted || terminalEmitted) {
          if (signal.aborted) {
            emitStopped();
            void reader.cancel().catch(() => {});
          }
          return;
        }
        match = boundaryRe.exec(buffer);
      }
    }
    if (!signal.aborted && buffer.trim()) {
      dispatchEvent(buffer);
    }
    if (!terminalEmitted) {
      if (signal.aborted) {
        emitStopped();
      } else if (resolvedAssistantId) {
        terminalEmitted = true;
        onError({
          code: 'UPSTREAM_ERROR',
          message: friendlyErrorMessage('UPSTREAM_ERROR'),
          retryable: true,
        });
      }
    }
  } catch (err) {
    if (isAbortError(err, signal)) {
      emitStopped();
      void reader.cancel().catch(() => {});
      return;
    }
    if (!terminalEmitted) {
      terminalEmitted = true;
      onError(normalizeChatError(err));
    }
  }
}

let singletonBackend: KaizenBackend | null = null;

export function getKaizenBackend(): KaizenBackend {
  if (singletonBackend) return singletonBackend;
  const env = getKaizenEnv();
  singletonBackend = env.forceMock ? createMockBackend() : createSupabaseBackend();
  return singletonBackend;
}
