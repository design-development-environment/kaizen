import { describe, expect, it, vi } from 'vitest';
import { consumeChatSseStream } from '../lib/api';

function makeSseResponse(chunks: string[], signal?: AbortSignal): Response {
  const encoder = new TextEncoder();
  let index = 0;

  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (signal?.aborted) {
        controller.error(new DOMException('Aborted', 'AbortError'));
        return;
      }
      if (index >= chunks.length) {
        controller.close();
        return;
      }
      controller.enqueue(encoder.encode(chunks[index]));
      index += 1;
    },
  });

  return new Response(stream, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

describe('consumeChatSseStream', () => {
  it('streams meta, deltas, title, and done normally', async () => {
    const controller = new AbortController();
    const res = makeSseResponse([
      'event: meta\ndata: {"chatId":"c1","userMessageId":"u1","assistantMessageId":"a1","thinkLonger":false,"mock":false}\n\n',
      'event: delta\ndata: {"text":"Hello "}\n\n',
      'event: delta\ndata: {"text":"world"}\n\n',
      'event: title\ndata: {"chatId":"c1","title":"Greeting"}\n\n',
      'event: done\ndata: {"chatId":"c1","assistantMessageId":"a1","status":"complete"}\n\n',
    ]);

    const onMeta = vi.fn();
    const deltas: string[] = [];
    const onTitle = vi.fn();
    const onDone = vi.fn();
    const onError = vi.fn();

    await consumeChatSseStream(res, {
      chatId: null,
      signal: controller.signal,
      onMeta,
      onDelta: (t) => deltas.push(t),
      onTitle,
      onDone,
      onError,
    });

    expect(onMeta).toHaveBeenCalledTimes(1);
    expect(deltas.join('')).toBe('Hello world');
    expect(onTitle).toHaveBeenCalledWith({ chatId: 'c1', title: 'Greeting' });
    expect(onDone).toHaveBeenCalledWith({
      chatId: 'c1',
      assistantMessageId: 'a1',
      status: 'complete',
    });
    expect(onError).not.toHaveBeenCalled();
  });

  it('emits stopped when aborted mid-stream during onDelta', async () => {
    const controller = new AbortController();
    const res = makeSseResponse([
      'event: meta\ndata: {"chatId":"c1","userMessageId":"u1","assistantMessageId":"a1","thinkLonger":false,"mock":false}\n\n',
      'event: delta\ndata: {"text":"Part 1"}\n\n',
      'event: delta\ndata: {"text":"Part 2"}\n\n',
      'event: done\ndata: {"chatId":"c1","assistantMessageId":"a1","status":"complete"}\n\n',
    ]);

    const deltas: string[] = [];
    const onDone = vi.fn();
    const onError = vi.fn();

    await consumeChatSseStream(res, {
      chatId: 'c1',
      signal: controller.signal,
      onMeta: () => {},
      onDelta: (t) => {
        deltas.push(t);
        controller.abort();
      },
      onTitle: () => {},
      onDone,
      onError,
    });

    expect(deltas).toEqual(['Part 1']);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onDone).toHaveBeenCalledWith({
      chatId: 'c1',
      assistantMessageId: 'a1',
      status: 'stopped',
    });
    expect(onError).not.toHaveBeenCalled();
  });

  it('emits stopped when stream closes without done after abort', async () => {
    const controller = new AbortController();
    const encoder = new TextEncoder();
    let sent = false;

    const stream = new ReadableStream<Uint8Array>({
      pull(ctrl) {
        if (!sent) {
          sent = true;
          ctrl.enqueue(
            encoder.encode(
              'event: meta\ndata: {"chatId":"c1","userMessageId":"u1","assistantMessageId":"a1","thinkLonger":false,"mock":false}\n\n' +
                'event: delta\ndata: {"text":"Partial"}\n\n',
            ),
          );
          return;
        }
        controller.abort();
        ctrl.close();
      },
    });

    const onDone = vi.fn();
    const onError = vi.fn();

    await consumeChatSseStream(new Response(stream), {
      chatId: 'c1',
      signal: controller.signal,
      onMeta: () => {},
      onDelta: () => {},
      onTitle: () => {},
      onDone,
      onError,
    });

    expect(onDone).toHaveBeenCalledWith({
      chatId: 'c1',
      assistantMessageId: 'a1',
      status: 'stopped',
    });
    expect(onError).not.toHaveBeenCalled();
  });

  it('emits stopped when reader throws a plain AbortError after meta', async () => {
    const controller = new AbortController();
    const encoder = new TextEncoder();
    let step = 0;

    const stream = new ReadableStream<Uint8Array>({
      pull(ctrl) {
        if (step === 0) {
          step += 1;
          ctrl.enqueue(
            encoder.encode(
              'event: meta\ndata: {"chatId":"c2","userMessageId":"u2","assistantMessageId":"a2","thinkLonger":false,"mock":false}\n\n',
            ),
          );
          return;
        }
        const err = new Error('The operation was aborted.');
        err.name = 'AbortError';
        ctrl.error(err);
      },
    });

    const onDone = vi.fn();
    const onError = vi.fn();

    await consumeChatSseStream(new Response(stream), {
      chatId: 'c2',
      signal: controller.signal,
      onMeta: () => {},
      onDelta: () => {},
      onTitle: () => {},
      onDone,
      onError,
    });

    expect(onDone).toHaveBeenCalledWith({
      chatId: 'c2',
      assistantMessageId: 'a2',
      status: 'stopped',
    });
    expect(onError).not.toHaveBeenCalled();
  });

  it('emits UPSTREAM_ERROR when stream closes prematurely without done or abort', async () => {
    const controller = new AbortController();
    const res = makeSseResponse([
      'event: meta\ndata: {"chatId":"c3","userMessageId":"u3","assistantMessageId":"a3","thinkLonger":false,"mock":false}\n\n',
      'event: delta\ndata: {"text":"Cut off"}\n\n',
    ]);

    const onDone = vi.fn();
    const onError = vi.fn();

    await consumeChatSseStream(res, {
      chatId: 'c3',
      signal: controller.signal,
      onMeta: () => {},
      onDelta: () => {},
      onTitle: () => {},
      onDone,
      onError,
    });

    expect(onDone).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0][0]).toMatchObject({ code: 'UPSTREAM_ERROR' });
  });

  it('handles CRLF SSE event boundaries', async () => {
    const controller = new AbortController();
    const res = makeSseResponse([
      'event: meta\r\ndata: {"chatId":"c4","userMessageId":"u4","assistantMessageId":"a4","thinkLonger":false,"mock":false}\r\n\r\n' +
        'event: delta\r\ndata: {"text":"CRLF ok"}\r\n\r\n' +
        'event: done\r\ndata: {"chatId":"c4","assistantMessageId":"a4","status":"complete"}\r\n\r\n',
    ]);

    const deltas: string[] = [];
    const onDone = vi.fn();

    await consumeChatSseStream(res, {
      chatId: null,
      signal: controller.signal,
      onMeta: () => {},
      onDelta: (t) => deltas.push(t),
      onTitle: () => {},
      onDone,
      onError: () => {},
    });

    expect(deltas.join('')).toBe('CRLF ok');
    expect(onDone).toHaveBeenCalledWith({
      chatId: 'c4',
      assistantMessageId: 'a4',
      status: 'complete',
    });
  });
});
