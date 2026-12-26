import type { ChatMessage, ChatSummary, MessageAttachment } from '../types';

export interface ProjectSummary {
  id: string;
  name: string;
  collapsed?: boolean;
  created_at: string;
}

export interface FolderSummary {
  id: string;
  name: string;
  collapsed?: boolean;
  created_at: string;
}

export interface SavedPrompt {
  id: string;
  title: string;
  body: string;
  created_at: string;
}

export interface StarredMessageEntry {
  messageId: string;
  chatId: string;
  chatTitle: string;
  role: 'user' | 'assistant';
  snippet: string;
  createdAt: string;
}

export interface DeletedChatEntry {
  chat: ChatSummary;
  deletedAt: string;
}

export interface DuplicateChatEntry {
  summary: ChatSummary;
  messages: ChatMessage[];
}

export interface IndexedFileEntry {
  id: string;
  chatId: string;
  chatTitle: string;
  messageId: string;
  createdAt: string;
  attachment: MessageAttachment;
}

export type MessageFeedbackValue = 'like' | 'dislike';

export type SidebarFilter = 'all' | 'pinned' | 'unread' | 'archived' | 'trash';

export const DEFAULT_SIDEBAR_WIDTH = 280;
export const MIN_SIDEBAR_WIDTH = 220;
export const MAX_SIDEBAR_WIDTH = 420;
export const MAX_TAGS_PER_CHAT = 8;
export const MAX_TAG_LENGTH = 24;

export interface LocalWorkspaceState {
  sidebarWidth: number;
  pinnedChatIds: string[];
  archivedChatIds: string[];
  unreadChatIds: string[];
  deletedChats: Record<string, DeletedChatEntry>;
  folders: FolderSummary[];
  chatFolderMap: Record<string, string>;
  projects: ProjectSummary[];
  chatProjectMap: Record<string, string>;
  chatTagsMap: Record<string, string[]>;
  starredMessages: Record<string, StarredMessageEntry>;
  savedPrompts: SavedPrompt[];
  duplicateChats: Record<string, DuplicateChatEntry>;
  fileIndex: Record<string, IndexedFileEntry>;
  messageFeedback: Record<string, MessageFeedbackValue>;
  drafts: Record<string, string>;
}

const memoryStore = new Map<string, string>();

function storageKey(userId: string): string {
  return `kaizen.v2.workspace.${userId}`;
}

export function clampSidebarWidth(width: number): number {
  if (!Number.isFinite(width)) return DEFAULT_SIDEBAR_WIDTH;
  return Math.max(MIN_SIDEBAR_WIDTH, Math.min(MAX_SIDEBAR_WIDTH, Math.round(width)));
}

export function normalizeTag(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, MAX_TAG_LENGTH);
}

export function emptyWorkspaceState(): LocalWorkspaceState {
  return {
    sidebarWidth: DEFAULT_SIDEBAR_WIDTH,
    pinnedChatIds: [],
    archivedChatIds: [],
    unreadChatIds: [],
    deletedChats: {},
    folders: [],
    chatFolderMap: {},
    projects: [],
    chatProjectMap: {},
    chatTagsMap: {},
    starredMessages: {},
    savedPrompts: [],
    duplicateChats: {},
    fileIndex: {},
    messageFeedback: {},
    drafts: {},
  };
}

function readRaw(key: string): string | null {
  try {
    if (typeof localStorage !== 'undefined' && typeof localStorage.getItem === 'function') {
      return localStorage.getItem(key);
    }
  } catch {
    // Fall back to in-memory map when Web Storage is restricted.
  }
  return memoryStore.get(key) ?? null;
}

function writeRaw(key: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined' && typeof localStorage.setItem === 'function') {
      localStorage.setItem(key, value);
      return;
    }
  } catch {
    // Ignore quota / security errors.
  }
  memoryStore.set(key, value);
}

function removeRaw(key: string): void {
  try {
    if (typeof localStorage !== 'undefined' && typeof localStorage.removeItem === 'function') {
      localStorage.removeItem(key);
      return;
    }
  } catch {
    // Ignore restricted storage errors.
  }
  memoryStore.delete(key);
}

function asRecord<T>(value: unknown): Record<string, T> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return value as Record<string, T>;
}

export function loadWorkspaceState(userId: string): LocalWorkspaceState {
  try {
    const raw = readRaw(storageKey(userId));
    if (!raw) return emptyWorkspaceState();
    const parsed = JSON.parse(raw) as Partial<LocalWorkspaceState>;
    return {
      sidebarWidth: clampSidebarWidth(parsed.sidebarWidth ?? DEFAULT_SIDEBAR_WIDTH),
      pinnedChatIds: Array.isArray(parsed.pinnedChatIds) ? parsed.pinnedChatIds : [],
      archivedChatIds: Array.isArray(parsed.archivedChatIds) ? parsed.archivedChatIds : [],
      unreadChatIds: Array.isArray(parsed.unreadChatIds) ? parsed.unreadChatIds : [],
      deletedChats: asRecord<DeletedChatEntry>(parsed.deletedChats),
      folders: Array.isArray(parsed.folders) ? parsed.folders : [],
      chatFolderMap: asRecord<string>(parsed.chatFolderMap),
      projects: Array.isArray(parsed.projects) ? parsed.projects : [],
      chatProjectMap: asRecord<string>(parsed.chatProjectMap),
      chatTagsMap: asRecord<string[]>(parsed.chatTagsMap),
      starredMessages: asRecord<StarredMessageEntry>(parsed.starredMessages),
      savedPrompts: Array.isArray(parsed.savedPrompts) ? parsed.savedPrompts : [],
      duplicateChats: asRecord<DuplicateChatEntry>(parsed.duplicateChats),
      fileIndex: asRecord<IndexedFileEntry>(parsed.fileIndex),
      messageFeedback: asRecord<MessageFeedbackValue>(parsed.messageFeedback),
      drafts: asRecord<string>(parsed.drafts),
    };
  } catch {
    return emptyWorkspaceState();
  }
}

export function saveWorkspaceState(userId: string, state: LocalWorkspaceState): void {
  try {
    writeRaw(storageKey(userId), JSON.stringify(state));
  } catch {
    // Ignore quota errors.
  }
}

export function clearWorkspaceState(userId: string): void {
  removeRaw(storageKey(userId));
}

function makeLocalId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
}

export function createProjectId(): string {
  return makeLocalId('proj');
}

export function createFolderId(): string {
  return makeLocalId('fld');
}

export function createPromptId(): string {
  return makeLocalId('prm');
}

export function createDuplicateChatId(): string {
  return makeLocalId('dup');
}
