export type ThemeMode = 'light' | 'dark' | 'system';

export type MessageRole = 'user' | 'assistant';

export type MessageStatus = 'streaming' | 'complete' | 'stopped' | 'error';

export type ErrorCode =
  | 'INVALID_REQUEST'
  | 'NOTHING_TO_REGENERATE'
  | 'UNAUTHORIZED'
  | 'CHAT_NOT_FOUND'
  | 'RATE_LIMIT_MINUTE'
  | 'RATE_LIMIT_DAY'
  | 'UPSTREAM_ERROR'
  | 'MODEL_UNCONFIGURED'
  | 'UPSTREAM_TIMEOUT'
  | 'INTERNAL_ERROR'
  | 'OFFLINE'
  | 'AUTH_ERROR';

export interface UserProfile {
  id: string;
  email: string;
  display_name: string;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface UserSettings {
  user_id: string;
  theme: ThemeMode;
  custom_instructions: string;
  think_longer_default: boolean;
  sidebar_collapsed: boolean;
  updated_at: string;
}

export interface ChatSummary {
  id: string;
  title: string;
  title_is_auto: boolean;
  created_at: string;
  updated_at: string;
}

export interface ChatMessage {
  id: string;
  chat_id: string;
  user_id: string;
  role: MessageRole;
  content: string;
  think_longer: boolean;
  status: MessageStatus;
  error_code: string | null;
  created_at: string;
}

export interface RateLimitState {
  scope: 'minute' | 'day';
  limit: number;
  retryAfterSeconds: number;
  untilTimestamp: number;
  message: string;
}

export interface ChatApiError {
  code: ErrorCode;
  message: string;
  retryable: boolean;
  retryAfterSeconds?: number;
  scope?: 'minute' | 'day';
  limit?: number;
}

export interface SendMessageInput {
  chatId: string | null;
  message?: string;
  thinkLonger: boolean;
  regenerate?: boolean;
  signal: AbortSignal;
  onMeta: (meta: {
    chatId: string;
    userMessageId: string;
    assistantMessageId: string;
    thinkLonger: boolean;
    mock: boolean;
  }) => void;
  onDelta: (text: string) => void;
  onTitle: (title: { chatId: string; title: string }) => void;
  onDone: (done: {
    chatId: string;
    assistantMessageId: string;
    status: 'complete' | 'stopped';
  }) => void;
  onError: (error: ChatApiError) => void;
}

export interface AuthSessionState {
  user: UserProfile;
  settings: UserSettings;
  accessToken: string;
}

export interface KaizenBackend {
  readonly mode: 'mock' | 'supabase';
  restoreSession(): Promise<AuthSessionState | null>;
  onAuthChange(cb: (session: AuthSessionState | null) => void): () => void;
  signUpWithEmail(params: {
    email: string;
    password: string;
    displayName: string;
  }): Promise<AuthSessionState>;
  signInWithEmail(params: {
    email: string;
    password: string;
  }): Promise<AuthSessionState>;
  signInWithGoogle(params: {
    isDesktop: boolean;
    redirectTo: string;
  }): Promise<{ session: AuthSessionState | null; pendingExternalBrowser: boolean }>;
  exchangeOAuthCode(code: string, flowId?: string): Promise<AuthSessionState>;
  signOut(): Promise<void>;
  listChats(): Promise<ChatSummary[]>;
  searchMessages?(query: string): Promise<string[]>;
  listMessages(chatId: string): Promise<ChatMessage[]>;
  renameChat(chatId: string, title: string): Promise<ChatSummary>;
  deleteChat(chatId: string): Promise<void>;
  deleteAllChats(): Promise<void>;
  updateSettings(patch: Partial<Pick<UserSettings, 'theme' | 'custom_instructions' | 'think_longer_default' | 'sidebar_collapsed'>>): Promise<UserSettings>;
  updateDisplayName(displayName: string): Promise<UserProfile>;
  deleteAccount(): Promise<void>;
  streamChat(input: SendMessageInput): Promise<void>;
}
