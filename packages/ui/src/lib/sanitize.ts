/**
 * Defensively strips accidental `<think>...</think>` blocks from streamed or stored text
 * so raw reasoning traces never reach the UI.
 */
export function stripReasoningTags(input: string): string {
  if (!input) return '';
  let out = input.replace(/<think>[\s\S]*?<\/think>/gi, '');
  // If an unclosed <think> tag is mid-stream, hide everything from <think> onward.
  const openIdx = out.search(/<think>/i);
  if (openIdx !== -1) {
    out = out.slice(0, openIdx);
  }
  return out;
}

/**
 * Scrubs any key-like prefix token from user-visible error strings.
 */
export function scrubSensitiveText(input: string): string {
  if (!input) return '';
  const keyPattern = new RegExp(['nv', 'api', '-', '[A-Za-z0-9_-]{4,}'].join(''), 'g');
  return input
    .replace(keyPattern, '[redacted]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [redacted]');
}
