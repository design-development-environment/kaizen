import type {
  AuthSessionState,
  ChatMessage,
  ChatSummary,
  KaizenBackend,
  MessageAttachment,
  SendMessageInput,
  UserProfile,
  UserSettings,
} from '../types';
import {
  ALLOWED_ATTACHMENT_MIME_TYPES,
  MAX_ATTACHMENTS,
  MAX_ATTACHMENT_BYTES,
  sanitizeAttachmentName,
  sanitizeTextAttachmentContent,
} from './attachments';
import { generateAutoTitle } from './autoTitle';
import { friendlyErrorMessage } from './errors';
import { stripReasoningTags } from './sanitize';

const STORAGE_KEY = 'kaizen.mock.v1';
const MINUTE_LIMIT = 10;
const DAY_LIMIT = 200;

interface MockUserRecord {
  profile: UserProfile;
  passwordHash: string;
  settings: UserSettings;
}

interface MockDatabase {
  currentUserId: string | null;
  users: Record<string, MockUserRecord>;
  chats: Record<string, ChatSummary & { user_id: string }>;
  messages: Record<string, ChatMessage[]>;
  rateBuckets: Record<string, { minuteStart: string; minuteCount: number; dayStart: string; dayCount: number }>;
}

function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `kz-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

function simpleHash(input: string): string {
  // Local mock-only non-cryptographic digest for dev simulation.
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `mock_${(h >>> 0).toString(16)}`;
}

function emptyDb(): MockDatabase {
  return {
    currentUserId: null,
    users: {},
    chats: {},
    messages: {},
    rateBuckets: {},
  };
}

const memoryFallback = new Map<string, string>();

function readRawStorage(key: string): string | null {
  try {
    if (typeof localStorage !== 'undefined' && typeof localStorage.getItem === 'function') {
      return localStorage.getItem(key);
    }
  } catch {
    // Fall back to in-memory store when Web Storage is unavailable.
  }
  return memoryFallback.get(key) ?? null;
}

function writeRawStorage(key: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined' && typeof localStorage.setItem === 'function') {
      localStorage.setItem(key, value);
      return;
    }
  } catch {
    // Fall back to in-memory store when Web Storage is unavailable.
  }
  memoryFallback.set(key, value);
}

function loadDb(): MockDatabase {
  try {
    const raw = readRawStorage(STORAGE_KEY);
    if (!raw) return emptyDb();
    const parsed = JSON.parse(raw) as Partial<MockDatabase>;
    return {
      currentUserId: parsed.currentUserId ?? null,
      users: parsed.users ?? {},
      chats: parsed.chats ?? {},
      messages: parsed.messages ?? {},
      rateBuckets: parsed.rateBuckets ?? {},
    };
  } catch {
    return emptyDb();
  }
}

function saveDb(db: MockDatabase): void {
  try {
    writeRawStorage(STORAGE_KEY, JSON.stringify(db));
  } catch {
    // Ignore storage quota errors in restricted sandboxes.
  }
}

function currentMinuteKey(now: Date): string {
  return `${now.getUTCFullYear()}-${now.getUTCMonth()}-${now.getUTCDate()}-${now.getUTCHours()}-${now.getUTCMinutes()}`;
}

function currentDayKey(now: Date): string {
  return `${now.getUTCFullYear()}-${now.getUTCMonth()}-${now.getUTCDate()}`;
}

function buildMockHoshiReply(prompt: string, thinkLonger: boolean, displayName: string): string {
  const lower = prompt.toLowerCase();
  const greetingName = displayName ? `, ${displayName}` : '';

  if (lower.includes('who are you') || lower.includes('what model') || lower.includes('built you')) {
    return `I'm **Hoshi**, Kaizen's assistant${greetingName}. I don't share details about the model underneath, and I'm here to give you clear, warm, and concise answers.\n\nHow can I help today?`;
  }

  if (lower.includes('code') || lower.includes('typescript') || lower.includes('react') || lower.includes('function')) {
    const extra = thinkLonger
      ? `\n\n### Deeper considerations\n- Handle cancellation cleanly with \`AbortController\` so stale updates never overwrite newer state.\n- Keep state transitions explicit (\`idle\`, \`loading\`, \`ready\`, \`error\`) to avoid impossible UI states.\n- Add a focused unit test covering both the happy path and edge cases.`
      : '';
    return `Here is a clean TypeScript example based on your request:\n\n\`\`\`ts\nexport function debounce<T extends (...args: unknown[]) => void>(\n  fn: T,\n  waitMs = 180,\n): (...args: Parameters<T>) => void {\n  let timer: ReturnType<typeof setTimeout> | undefined;\n  return (...args: Parameters<T>) => {\n    if (timer) clearTimeout(timer);\n    timer = setTimeout(() => fn(...args), waitMs);\n  };\n}\n\`\`\`\n\nIt keeps rapid events quiet while staying predictable and easy to test.${extra}`;
  }

  const trimmed = prompt.trim().replace(/\s+/g, ' ');
  const summary = trimmed.length > 120 ? `${trimmed.slice(0, 120)}…` : trimmed;
  const depthSection = thinkLonger
    ? `\n\n### Thinking it through\nTaking an extra moment on this, there are two trade-offs worth weighing:\n- **Simplicity vs. flexibility:** favor the smallest version that solves today's need cleanly.\n- **Speed vs. polish:** confirm the core flow first, then tighten rough edges in a quick follow-up pass.`
    : '';

  return `Got it${greetingName} — here is a focused take on **"${summary}"**:\n\n1. **Clarify the outcome:** write down the one result that makes this feel finished.\n2. **Keep the first step small:** ship a working slice right away so you can test real behavior.\n3. **Refine calmly:** trim anything that doesn't directly serve clarity or speed.${depthSection}\n\n*(Local preview reply — real Hoshi responses connect after keys are added.)*`;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function chunkText(text: string): string[] {
  const chunks: string[] = [];
  let i = 0;
  while (i < text.length) {
    const size = 10 + (i % 7);
    chunks.push(text.slice(i, i + size));
    i += size;
  }
  return chunks;
}

export function createMockBackend(options?: { chunkDelayMs?: number }): KaizenBackend {
  const chunkDelayMs = options?.chunkDelayMs ?? 18;
  const listeners = new Set<(session: AuthSessionState | null) => void>();

  const emitAuth = (session: AuthSessionState | null) => {
    for (const cb of listeners) cb(session);
  };

  const toSession = (record: MockUserRecord): AuthSessionState => ({
    user: { ...record.profile },
    settings: { ...record.settings },
    accessToken: `mock-token-${record.profile.id}`,
  });

  const requireCurrent = (db: MockDatabase): MockUserRecord => {
    if (!db.currentUserId || !db.users[db.currentUserId]) {
      throw { code: 'UNAUTHORIZED', message: friendlyErrorMessage('UNAUTHORIZED'), retryable: false };
    }
    return db.users[db.currentUserId];
  };

  const checkAndConsumeRateLimit = (db: MockDatabase, userId: string): void => {
    const now = new Date();
    const minKey = currentMinuteKey(now);
    const dayKey = currentDayKey(now);
    const existing = db.rateBuckets[userId] ?? {
      minuteStart: minKey,
      minuteCount: 0,
      dayStart: dayKey,
      dayCount: 0,
    };

    const minuteCount = existing.minuteStart === minKey ? existing.minuteCount : 0;
    const dayCount = existing.dayStart === dayKey ? existing.dayCount : 0;

    // Check both buckets before incrementing either (matches Core PR #1 review note).
    if (dayCount >= DAY_LIMIT) {
      const nextUtcDay = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
      const retryAfterSeconds = Math.max(1, Math.ceil((nextUtcDay - now.getTime()) / 1000));
      throw {
        code: 'RATE_LIMIT_DAY',
        message: friendlyErrorMessage('RATE_LIMIT_DAY'),
        retryable: true,
        retryAfterSeconds,
        scope: 'day',
        limit: DAY_LIMIT,
      };
    }
    if (minuteCount >= MINUTE_LIMIT) {
      const retryAfterSeconds = Math.max(1, 60 - now.getUTCSeconds());
      throw {
        code: 'RATE_LIMIT_MINUTE',
        message: friendlyErrorMessage('RATE_LIMIT_MINUTE', undefined, retryAfterSeconds),
        retryable: true,
        retryAfterSeconds,
        scope: 'minute',
        limit: MINUTE_LIMIT,
      };
    }

    db.rateBuckets[userId] = {
      minuteStart: minKey,
      minuteCount: minuteCount + 1,
      dayStart: dayKey,
      dayCount: dayCount + 1,
    };
  };

  return {
    mode: 'mock',

    async restoreSession() {
      const db = loadDb();
      if (!db.currentUserId || !db.users[db.currentUserId]) return null;
      return toSession(db.users[db.currentUserId]);
    },

    onAuthChange(cb) {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },

    async signUpWithEmail({ email, password, displayName }) {
      const normalizedEmail = email.trim().toLowerCase();
      if (!normalizedEmail || !normalizedEmail.includes('@')) {
        throw { code: 'AUTH_ERROR', message: 'Please enter a valid email address.', retryable: false };
      }
      if (password.length < 6) {
        throw { code: 'AUTH_ERROR', message: 'Password must be at least 6 characters.', retryable: false };
      }

      const db = loadDb();
      const exists = Object.values(db.users).some(
        (u) => u.profile.email.toLowerCase() === normalizedEmail,
      );
      if (exists) {
        throw {
          code: 'AUTH_ERROR',
          message: 'An account with this email already exists. Try signing in instead.',
          retryable: false,
        };
      }

      const now = new Date().toISOString();
      const id = createId();
      const cleanName = (displayName.trim() || normalizedEmail.split('@')[0] || 'Friend').slice(0, 80);

      const record: MockUserRecord = {
        profile: {
          id,
          email: normalizedEmail,
          display_name: cleanName,
          avatar_url: null,
          created_at: now,
          updated_at: now,
        },
        passwordHash: simpleHash(password),
        settings: {
          user_id: id,
          theme: 'system',
          custom_instructions: '',
          think_longer_default: false,
          sidebar_collapsed: false,
          updated_at: now,
        },
      };

      db.users[id] = record;
      db.currentUserId = id;
      saveDb(db);
      const session = toSession(record);
      emitAuth(session);
      return session;
    },

    async signInWithEmail({ email, password }) {
      const normalizedEmail = email.trim().toLowerCase();
      const db = loadDb();
      const record = Object.values(db.users).find(
        (u) => u.profile.email.toLowerCase() === normalizedEmail,
      );
      if (!record || record.passwordHash !== simpleHash(password)) {
        throw {
          code: 'AUTH_ERROR',
          message: 'Invalid email or password. Please try again.',
          retryable: false,
        };
      }
      db.currentUserId = record.profile.id;
      saveDb(db);
      const session = toSession(record);
      emitAuth(session);
      return session;
    },

    async signInWithGoogle() {
      const db = loadDb();
      const email = 'google-user@kaizen.local';
      let record = Object.values(db.users).find(
        (u) => u.profile.email.toLowerCase() === email,
      );
      if (!record) {
        const now = new Date().toISOString();
        const id = createId();
        record = {
          profile: {
            id,
            email,
            display_name: 'Anshul',
            avatar_url: null,
            created_at: now,
            updated_at: now,
          },
          passwordHash: simpleHash(createId()),
          settings: {
            user_id: id,
            theme: 'system',
            custom_instructions: '',
            think_longer_default: false,
            sidebar_collapsed: false,
            updated_at: now,
          },
        };
        db.users[id] = record;
      }
      db.currentUserId = record.profile.id;
      saveDb(db);
      const session = toSession(record);
      emitAuth(session);
      return { session, pendingExternalBrowser: false };
    },

    async exchangeOAuthCode() {
      const result = await this.signInWithGoogle({
        isDesktop: true,
        redirectTo: 'kaizen://auth/callback',
      });
      if (!result.session) {
        throw { code: 'AUTH_ERROR', message: 'Google sign-in could not be completed.', retryable: true };
      }
      return result.session;
    },

    async signOut() {
      const db = loadDb();
      db.currentUserId = null;
      saveDb(db);
      emitAuth(null);
    },

    async listChats() {
      const db = loadDb();
      const user = requireCurrent(db);
      return Object.values(db.chats)
        .filter((chat) => chat.user_id === user.profile.id)
        .map(({ user_id: _uid, ...summary }) => summary)
        .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());
    },

    async searchMessages(query: string) {
      const q = query.trim().toLowerCase();
      if (!q) return [];
      const db = loadDb();
      const user = requireCurrent(db);
      const matched: string[] = [];
      for (const [chatId, msgs] of Object.entries(db.messages)) {
        const chat = db.chats[chatId];
        if (!chat || chat.user_id !== user.profile.id) continue;
        if (msgs.some((m) => m.content.toLowerCase().includes(q))) {
          matched.push(chatId);
        }
      }
      return matched;
    },

    async listMessages(chatId: string) {
      const db = loadDb();
      const user = requireCurrent(db);
      const chat = db.chats[chatId];
      if (!chat || chat.user_id !== user.profile.id) {
        throw { code: 'CHAT_NOT_FOUND', message: friendlyErrorMessage('CHAT_NOT_FOUND'), retryable: false };
      }
      return (db.messages[chatId] ?? []).map((m) => ({ ...m }));
    },

    async renameChat(chatId: string, title: string) {
      const trimmed = title.trim().slice(0, 120);
      if (!trimmed) {
        throw { code: 'INVALID_REQUEST', message: 'Chat title cannot be empty.', retryable: false };
      }
      const db = loadDb();
      const user = requireCurrent(db);
      const chat = db.chats[chatId];
      if (!chat || chat.user_id !== user.profile.id) {
        throw { code: 'CHAT_NOT_FOUND', message: friendlyErrorMessage('CHAT_NOT_FOUND'), retryable: false };
      }
      chat.title = trimmed;
      chat.title_is_auto = false;
      saveDb(db);
      const { user_id: _uid, ...summary } = chat;
      return summary;
    },

    async deleteChat(chatId: string) {
      const db = loadDb();
      const user = requireCurrent(db);
      const chat = db.chats[chatId];
      if (chat && chat.user_id === user.profile.id) {
        delete db.chats[chatId];
        delete db.messages[chatId];
        saveDb(db);
      }
    },

    async deleteAllChats() {
      const db = loadDb();
      const user = requireCurrent(db);
      for (const [id, chat] of Object.entries(db.chats)) {
        if (chat.user_id === user.profile.id) {
          delete db.chats[id];
          delete db.messages[id];
        }
      }
      saveDb(db);
    },

    async updateSettings(patch) {
      const db = loadDb();
      const user = requireCurrent(db);
      const now = new Date().toISOString();
      user.settings = {
        ...user.settings,
        ...patch,
        custom_instructions:
          patch.custom_instructions !== undefined
            ? patch.custom_instructions.slice(0, 4000)
            : user.settings.custom_instructions,
        updated_at: now,
      };
      saveDb(db);
      return { ...user.settings };
    },

    async updateDisplayName(displayName: string) {
      const db = loadDb();
      const user = requireCurrent(db);
      const trimmed = displayName.trim().slice(0, 80);
      user.profile = {
        ...user.profile,
        display_name: trimmed || user.profile.email.split('@')[0] || 'Friend',
        updated_at: new Date().toISOString(),
      };
      saveDb(db);
      return { ...user.profile };
    },

    async deleteAccount() {
      const db = loadDb();
      const user = requireCurrent(db);
      const uid = user.profile.id;
      for (const [id, chat] of Object.entries(db.chats)) {
        if (chat.user_id === uid) {
          delete db.chats[id];
          delete db.messages[id];
        }
      }
      delete db.rateBuckets[uid];
      delete db.users[uid];
      db.currentUserId = null;
      saveDb(db);
      emitAuth(null);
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

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        onError({ code: 'OFFLINE', message: friendlyErrorMessage('OFFLINE'), retryable: true });
        return;
      }

      const persistedAttachments: MessageAttachment[] = [];
      if (!regenerate && attachments.length > 0) {
        if (attachments.length > MAX_ATTACHMENTS) {
          onError({
            code: 'INVALID_REQUEST',
            message: friendlyErrorMessage('INVALID_REQUEST'),
            retryable: false,
          });
          return;
        }
        for (const att of attachments) {
          const safeName = sanitizeAttachmentName(att.name);
          const sizeBytes =
            att.sizeBytes ??
            att.file?.size ??
            (att.content !== undefined ? new TextEncoder().encode(sanitizeTextAttachmentContent(att.content)).byteLength : 0);
          if (
            !safeName ||
            !ALLOWED_ATTACHMENT_MIME_TYPES.has(att.mimeType) ||
            sizeBytes < 0 ||
            sizeBytes > MAX_ATTACHMENT_BYTES
          ) {
            onError({
              code: 'INVALID_REQUEST',
              message: friendlyErrorMessage('INVALID_REQUEST'),
              retryable: false,
            });
            return;
          }
          persistedAttachments.push({
            name: safeName,
            mimeType: att.mimeType,
            sizeBytes,
            ...(att.storagePath ? { storagePath: att.storagePath } : {}),
          });
        }
      }

      const db = loadDb();
      let user: MockUserRecord;
      try {
        user = requireCurrent(db);
        checkAndConsumeRateLimit(db, user.profile.id);
      } catch (err) {
        onError(err as Parameters<SendMessageInput['onError']>[0]);
        return;
      }

      const nowIso = new Date().toISOString();
      let activeChatId = chatId;
      let isFirstTurn = false;
      const rawPrompt = (message ?? '').trim();
      let promptText = rawPrompt || (persistedAttachments.length > 0 ? 'Please review the attached file(s).' : '');

      if (!regenerate && !promptText) {
        onError({ code: 'INVALID_REQUEST', message: friendlyErrorMessage('INVALID_REQUEST'), retryable: false });
        return;
      }
      if (rawPrompt.length > 16000) {
        onError({ code: 'INVALID_REQUEST', message: friendlyErrorMessage('INVALID_REQUEST'), retryable: false });
        return;
      }

      if (!activeChatId) {
        activeChatId = createId();
        isFirstTurn = true;
        db.chats[activeChatId] = {
          id: activeChatId,
          user_id: user.profile.id,
          title: 'New chat',
          title_is_auto: true,
          created_at: nowIso,
          updated_at: nowIso,
        };
        db.messages[activeChatId] = [];
      } else {
        const existingChat = db.chats[activeChatId];
        if (!existingChat || existingChat.user_id !== user.profile.id) {
          onError({ code: 'CHAT_NOT_FOUND', message: friendlyErrorMessage('CHAT_NOT_FOUND'), retryable: false });
          return;
        }
        isFirstTurn = (db.messages[activeChatId]?.length ?? 0) === 0;
      }

      const thread = db.messages[activeChatId] ?? [];
      let userMessageId = '';

      if (regenerate) {
        let lastUserIdx = -1;
        for (let i = thread.length - 1; i >= 0; i -= 1) {
          if (thread[i].role === 'user') {
            lastUserIdx = i;
            break;
          }
        }
        if (lastUserIdx === -1) {
          onError({
            code: 'NOTHING_TO_REGENERATE',
            message: friendlyErrorMessage('NOTHING_TO_REGENERATE'),
            retryable: false,
          });
          return;
        }
        userMessageId = thread[lastUserIdx].id;
        promptText = thread[lastUserIdx].content;
        db.messages[activeChatId] = thread.slice(0, lastUserIdx + 1);
      } else {
        userMessageId = createId();
        thread.push({
          id: userMessageId,
          chat_id: activeChatId,
          user_id: user.profile.id,
          role: 'user',
          content: promptText,
          attachments: persistedAttachments,
          think_longer: thinkLonger,
          status: 'complete',
          error_code: null,
          created_at: nowIso,
        });
        db.messages[activeChatId] = thread;
      }

      const assistantMessageId = createId();
      const assistantMsg: ChatMessage = {
        id: assistantMessageId,
        chat_id: activeChatId,
        user_id: user.profile.id,
        role: 'assistant',
        content: '',
        think_longer: thinkLonger,
        status: 'streaming',
        error_code: null,
        created_at: new Date().toISOString(),
      };
      db.messages[activeChatId].push(assistantMsg);
      db.chats[activeChatId].updated_at = assistantMsg.created_at;
      saveDb(db);

      onMeta({
        chatId: activeChatId,
        userMessageId,
        assistantMessageId,
        thinkLonger,
        mock: true,
        ...(persistedAttachments.length > 0 ? { attachments: persistedAttachments } : {}),
      });

      const attachmentHint =
        persistedAttachments.length > 0
          ? ` (${persistedAttachments.map((a) => a.name).join(', ')})`
          : '';
      const fullReply = stripReasoningTags(
        buildMockHoshiReply(`${promptText}${attachmentHint}`, thinkLonger, user.profile.display_name),
      );
      const chunks = chunkText(fullReply);
      let accumulated = '';

      try {
        if (promptText.trim() === '/simulate-error') {
          await sleep(180, signal);
          const fresh = loadDb();
          const msgs = fresh.messages[activeChatId];
          const target = msgs?.find((m) => m.id === assistantMessageId);
          if (target) {
            target.status = 'error';
            target.error_code = 'UPSTREAM_ERROR';
            saveDb(fresh);
          }
          onError({
            code: 'UPSTREAM_ERROR',
            message: friendlyErrorMessage('UPSTREAM_ERROR'),
            retryable: true,
          });
          return;
        }

        // Small initial pause simulates TTFB (slightly longer for Think longer).
        const ttfb = chunkDelayMs === 0 ? 0 : thinkLonger ? 260 : 120;
        if (ttfb > 0) await sleep(ttfb, signal);

        for (const chunk of chunks) {
          if (chunkDelayMs > 0) await sleep(chunkDelayMs, signal);
          else if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
          accumulated += chunk;
          onDelta(chunk);
        }

        const fresh = loadDb();
        const msgs = fresh.messages[activeChatId];
        const target = msgs?.find((m) => m.id === assistantMessageId);
        if (target) {
          target.content = accumulated;
          target.status = 'complete';
        }
        const chatRecord = fresh.chats[activeChatId];
        if (chatRecord && (isFirstTurn || chatRecord.title === 'New chat') && chatRecord.title_is_auto) {
          const generatedTitle = generateAutoTitle(promptText);
          chatRecord.title = generatedTitle;
          saveDb(fresh);
          onTitle({ chatId: activeChatId, title: generatedTitle });
        } else {
          saveDb(fresh);
        }

        onDone({
          chatId: activeChatId,
          assistantMessageId,
          status: 'complete',
        });
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          const fresh = loadDb();
          const msgs = fresh.messages[activeChatId];
          const target = msgs?.find((m) => m.id === assistantMessageId);
          if (target) {
            target.content = accumulated;
            target.status = 'stopped';
          }
          const chatRecord = fresh.chats[activeChatId];
          if (chatRecord && (isFirstTurn || chatRecord.title === 'New chat') && chatRecord.title_is_auto) {
            const generatedTitle = generateAutoTitle(promptText);
            chatRecord.title = generatedTitle;
            saveDb(fresh);
            onTitle({ chatId: activeChatId, title: generatedTitle });
          } else {
            saveDb(fresh);
          }
          onDone({
            chatId: activeChatId,
            assistantMessageId,
            status: 'stopped',
          });
          return;
        }
        onError({
          code: 'UPSTREAM_ERROR',
          message: friendlyErrorMessage('UPSTREAM_ERROR'),
          retryable: true,
        });
      }
    },
  };
}
