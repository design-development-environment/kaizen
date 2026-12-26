import './styles/tokens.css';
import './styles/app.css';

export { KaizenApp } from './components/KaizenApp';
export type { KaizenAppProps } from './components/KaizenApp';
export { DownloadPage } from './components/DownloadPage';
export type { DownloadPageProps, WindowsDownloadMeta } from './components/DownloadPage';
export { Squircle } from './components/Squircle';
export { createMockBackend } from './lib/mockBackend';
export { getKaizenBackend } from './lib/api';
export { groupChatsByDate, filterChats } from './lib/chatGroups';
export { stripReasoningTags, scrubSensitiveText } from './lib/sanitize';
export { parseAuthDeepLink, isSafeOAuthUrl } from './lib/deepLink';
export { generateAutoTitle } from './lib/autoTitle';
export {
  ALLOWED_ATTACHMENT_MIME_TYPES,
  CHAT_ATTACHMENTS_BUCKET,
  MAX_ATTACHMENTS,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENT_NAME_CHARS,
  formatHumanByteSize,
  prepareComposerAttachment,
  sanitizeAttachmentName,
  sanitizeTextAttachmentContent,
  toSafeStorageFileName,
  verifyAttachmentMagicBytes,
} from './lib/attachments';
export type {
  AttachmentMimeType,
  AuthSessionState,
  ChatApiError,
  ChatAttachmentInput,
  ChatMessage,
  ChatSummary,
  ComposerAttachment,
  ErrorCode,
  KaizenBackend,
  MessageAttachment,
  MessageRole,
  MessageStatus,
  RateLimitState,
  ThemeMode,
  UserProfile,
  UserSettings,
} from './types';
