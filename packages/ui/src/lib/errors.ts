import type { ChatApiError, ErrorCode } from '../types';
import { scrubSensitiveText } from './sanitize';

export function friendlyErrorMessage(
  code: ErrorCode,
  fallback?: string,
  retryAfterSeconds?: number,
): string {
  switch (code) {
    case 'INVALID_REQUEST':
      return "Message couldn't be sent. Check the text and try again.";
    case 'NOTHING_TO_REGENERATE':
      return "There's no previous message to regenerate.";
    case 'UNAUTHORIZED':
      return 'Your session expired. Please sign in again.';
    case 'CHAT_NOT_FOUND':
      return "This conversation isn't available anymore.";
    case 'RATE_LIMIT_MINUTE': {
      const secs = Math.max(1, Math.ceil(retryAfterSeconds ?? 60));
      return `You've sent a lot of messages quickly. Try again in ${secs}s.`;
    }
    case 'RATE_LIMIT_DAY':
      return "You've reached today's 200-message limit. Try again tomorrow.";
    case 'UPSTREAM_ERROR':
      return 'Hoshi ran into a hiccup. Please try again.';
    case 'MODEL_UNCONFIGURED':
      return "Hoshi isn't connected yet. Please try again later.";
    case 'UPSTREAM_TIMEOUT':
      return 'Hoshi took too long to respond. Please try again.';
    case 'OFFLINE':
      return "You're offline. Check your connection and try again.";
    case 'AUTH_ERROR':
      return scrubSensitiveText(fallback ?? 'Unable to sign in. Please check your details and try again.');
    case 'INTERNAL_ERROR':
    default:
      return 'Something went wrong on our side. Please try again.';
  }
}

export function normalizeChatError(input: unknown): ChatApiError {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      code: 'OFFLINE',
      message: friendlyErrorMessage('OFFLINE'),
      retryable: true,
    };
  }
  if (input && typeof input === 'object' && 'code' in input) {
    const obj = input as Partial<ChatApiError>;
    const code = (obj.code ?? 'INTERNAL_ERROR') as ErrorCode;
    return {
      code,
      message: scrubSensitiveText(
        obj.message || friendlyErrorMessage(code, undefined, obj.retryAfterSeconds),
      ),
      retryable: obj.retryable ?? (code !== 'UNAUTHORIZED' && code !== 'INVALID_REQUEST'),
      retryAfterSeconds: obj.retryAfterSeconds,
      scope: obj.scope,
      limit: obj.limit,
    };
  }
  return {
    code: 'INTERNAL_ERROR',
    message: friendlyErrorMessage('INTERNAL_ERROR'),
    retryable: true,
  };
}
