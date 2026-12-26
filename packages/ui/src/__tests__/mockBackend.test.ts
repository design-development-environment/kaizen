import { describe, expect, it } from 'vitest';
import { createMockBackend } from '../lib/mockBackend';

describe('mockBackend', () => {
  it('supports signup, streaming reply, auto-title, rename protection, and regenerate', async () => {
    const backend = createMockBackend({ chunkDelayMs: 1 });
    const session = await backend.signUpWithEmail({
      email: 'alice@example.com',
      password: 'password123',
      displayName: 'Alice',
    });
    expect(session.user.display_name).toBe('Alice');

    let chatId = '';
    let text = '';
    let titled = '';
    let doneStatus = '';

    const controller = new AbortController();
    await backend.streamChat({
      chatId: null,
      message: 'Write a quick TypeScript debounce helper',
      thinkLonger: false,
      signal: controller.signal,
      onMeta(m) {
        chatId = m.chatId;
      },
      onDelta(d) {
        text += d;
      },
      onTitle(t) {
        titled = t.title;
      },
      onDone(d) {
        doneStatus = d.status;
      },
      onError(err) {
        throw new Error(`Unexpected error: ${err.code}`);
      },
    });

    expect(chatId).toBeTruthy();
    expect(doneStatus).toBe('complete');
    expect(text).toContain('debounce');
    expect(titled.length).toBeGreaterThan(0);

    // Manual rename persists and disables auto-title overwrite.
    const renamed = await backend.renameChat(chatId, 'My Debounce Helper');
    expect(renamed.title).toBe('My Debounce Helper');
    expect(renamed.title_is_auto).toBe(false);

    // Regenerate replaces trailing assistant message without duplicate user message.
    let regenDone = '';
    await backend.streamChat({
      chatId,
      thinkLonger: true,
      regenerate: true,
      signal: new AbortController().signal,
      onMeta() {},
      onDelta() {},
      onTitle() {
        throw new Error('Should not overwrite manual title');
      },
      onDone(d) {
        regenDone = d.status;
      },
      onError(err) {
        throw new Error(`Unexpected error: ${err.code}`);
      },
    });

    expect(regenDone).toBe('complete');
    const messages = await backend.listMessages(chatId);
    expect(messages.length).toBe(2);
    expect(messages[0].role).toBe('user');
    expect(messages[1].role).toBe('assistant');
    expect(messages[1].think_longer).toBe(true);
  });

  it('persists stopped status when aborted mid-stream', async () => {
    const backend = createMockBackend({ chunkDelayMs: 25 });
    await backend.signUpWithEmail({
      email: 'bob@example.com',
      password: 'password123',
      displayName: 'Bob',
    });

    const controller = new AbortController();
    let chatId = '';
    let finalStatus = '';

    await backend.streamChat({
      chatId: null,
      message: 'Tell me about TypeScript',
      thinkLonger: false,
      signal: controller.signal,
      onMeta(m) {
        chatId = m.chatId;
      },
      onDelta() {
        controller.abort();
      },
      onTitle() {},
      onDone(d) {
        finalStatus = d.status;
      },
      onError() {},
    });

    expect(finalStatus).toBe('stopped');
    const msgs = await backend.listMessages(chatId);
    expect(msgs[1].status).toBe('stopped');
  });

  it('enforces 10 messages per minute rate limit', async () => {
    const backend = createMockBackend({ chunkDelayMs: 0 });
    await backend.signUpWithEmail({
      email: 'rate@example.com',
      password: 'password123',
      displayName: 'Rater',
    });

    let chatId: string | null = null;
    let lastErrorCode: string | null = null;

    for (let i = 0; i < 11; i += 1) {
      await backend.streamChat({
        chatId,
        message: `Ping ${i}`,
        thinkLonger: false,
        signal: new AbortController().signal,
        onMeta(m) {
          chatId = m.chatId;
        },
        onDelta() {},
        onTitle() {},
        onDone() {},
        onError(err) {
          lastErrorCode = err.code;
        },
      });
    }

    expect(lastErrorCode).toBe('RATE_LIMIT_MINUTE');
  });

  it('isolates data between user A and user B', async () => {
    const backend = createMockBackend({ chunkDelayMs: 0 });
    await backend.signUpWithEmail({
      email: 'a@example.com',
      password: 'password123',
      displayName: 'User A',
    });

    let chatA = '';
    await backend.streamChat({
      chatId: null,
      message: 'Secret note for A',
      thinkLonger: false,
      signal: new AbortController().signal,
      onMeta(m) {
        chatA = m.chatId;
      },
      onDelta() {},
      onTitle() {},
      onDone() {},
      onError() {},
    });

    await backend.signOut();
    await backend.signUpWithEmail({
      email: 'b@example.com',
      password: 'password123',
      displayName: 'User B',
    });

    const bChats = await backend.listChats();
    expect(bChats).toHaveLength(0);
    await expect(backend.listMessages(chatA)).rejects.toMatchObject({
      code: 'CHAT_NOT_FOUND',
    });
  });
});
