import { describe, expect, it } from 'vitest';
import { scrubSensitiveText, stripReasoningTags } from '../lib/sanitize';

describe('sanitize', () => {
  it('strips closed <think> reasoning blocks', () => {
    const raw = '<think>internal reasoning here</think>Hello there!';
    expect(stripReasoningTags(raw)).toBe('Hello there!');
  });

  it('hides unclosed streaming <think> blocks', () => {
    const raw = 'Start of reply <think>partial thought still streaming';
    expect(stripReasoningTags(raw)).toBe('Start of reply ');
  });

  it('scrubs key-like strings and bearer tokens', () => {
    const fakeKey = ['nv', 'api', '-', 'TEST1234567890'].join('');
    expect(scrubSensitiveText(`error ${fakeKey}`)).toBe('error [redacted]');
    expect(scrubSensitiveText('Bearer eyJhbGciOiJIUzI1NiJ9.abc.def')).toBe(
      'Bearer [redacted]',
    );
  });
});
