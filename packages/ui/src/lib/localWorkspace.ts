export interface ProjectSummary {
  id: string;
  name: string;
  created_at: string;
}

export type MessageFeedbackValue = 'like' | 'dislike';

export interface LocalWorkspaceState {
  pinnedChatIds: string[];
  projects: ProjectSummary[];
  chatProjectMap: Record<string, string>;
  messageFeedback: Record<string, MessageFeedbackValue>;
  drafts: Record<string, string>;
}

const memoryStore = new Map<string, string>();

function storageKey(userId: string): string {
  return `kaizen.v2.workspace.${userId}`;
}

export function emptyWorkspaceState(): LocalWorkspaceState {
  return {
    pinnedChatIds: [],
    projects: [],
    chatProjectMap: {},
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

export function loadWorkspaceState(userId: string): LocalWorkspaceState {
  try {
    const raw = readRaw(storageKey(userId));
    if (!raw) return emptyWorkspaceState();
    const parsed = JSON.parse(raw) as Partial<LocalWorkspaceState>;
    return {
      pinnedChatIds: Array.isArray(parsed.pinnedChatIds) ? parsed.pinnedChatIds : [],
      projects: Array.isArray(parsed.projects) ? parsed.projects : [],
      chatProjectMap:
        parsed.chatProjectMap && typeof parsed.chatProjectMap === 'object'
          ? parsed.chatProjectMap
          : {},
      messageFeedback:
        parsed.messageFeedback && typeof parsed.messageFeedback === 'object'
          ? parsed.messageFeedback
          : {},
      drafts:
        parsed.drafts && typeof parsed.drafts === 'object' ? parsed.drafts : {},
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

export function createProjectId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `proj-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
}
