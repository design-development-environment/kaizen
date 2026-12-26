import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MAX_ATTACHMENTS,
  revokeAttachmentPreview,
  toChatAttachmentInput,
} from '../lib/attachments';
import { getKaizenBackend } from '../lib/api';
import { listenForDesktopDeepLinks } from '../lib/deepLink';
import { getKaizenEnv, isTauriRuntime } from '../lib/env';
import { friendlyErrorMessage } from '../lib/errors';
import {
  clearWorkspaceState,
  createDuplicateChatId,
  createFolderId,
  createProjectId,
  createPromptId,
  emptyWorkspaceState,
  loadWorkspaceState,
  MAX_TAGS_PER_CHAT,
  normalizeTag,
  saveWorkspaceState,
  type IndexedFileEntry,
  type LocalWorkspaceState,
  type MessageFeedbackValue,
  type SidebarFilter,
} from '../lib/localWorkspace';
import { stripReasoningTags } from '../lib/sanitize';
import { applyTheme, watchSystemTheme } from '../lib/theme';
import type {
  AuthSessionState,
  ChatApiError,
  ChatMessage,
  ChatSummary,
  KaizenBackend,
  RateLimitState,
  ThemeMode,
} from '../types';
import { AuthScreen } from './AuthScreen';
import { ChatView } from './ChatView';
import { CommandPalette, type HubTab } from './CommandPalette';
import { Composer, type ComposerAttachment } from './Composer';
import { ConfirmDialog } from './ConfirmDialog';
import { OfflineBanner } from './OfflineBanner';
import { SettingsDialog } from './SettingsDialog';
import { Sidebar } from './Sidebar';
import { Squircle } from './Squircle';
import { TopBar } from './TopBar';
import { WelcomeScreen } from './WelcomeScreen';
import { WorkspaceHubDialog } from './WorkspaceHubDialog';

export interface KaizenAppProps {
  backend?: KaizenBackend;
}

const isNarrowViewport = () =>
  typeof window !== 'undefined' ? window.innerWidth <= 768 : false;

export const KaizenApp: React.FC<KaizenAppProps> = ({ backend: injectedBackend }) => {
  const backend = useMemo(
    () => injectedBackend ?? getKaizenBackend(),
    [injectedBackend],
  );
  const env = useMemo(() => getKaizenEnv(), []);

  const [booting, setBooting] = useState(true);
  const [session, setSession] = useState<AuthSessionState | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [waitingForBrowser, setWaitingForBrowser] = useState(false);

  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [chatsLoading, setChatsLoading] = useState(false);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [messageMatchedIds, setMessageMatchedIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(isNarrowViewport);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pendingDeleteChat, setPendingDeleteChat] = useState<ChatSummary | null>(null);
  const [deletingChat, setDeletingChat] = useState(false);

  const [draft, setDraft] = useState('');
  const [attachments, setAttachments] = useState<ComposerAttachment[]>([]);
  const [isUploadingAttachments, setIsUploadingAttachments] = useState(false);
  const [workspaceState, setWorkspaceState] = useState<LocalWorkspaceState>(
    () => emptyWorkspaceState(),
  );
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [activeFolderId, setActiveFolderId] = useState<string | null>(null);
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [activeFilter, setActiveFilter] = useState<SidebarFilter>('all');
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [selectedChatIds, setSelectedChatIds] = useState<Set<string>>(() => new Set());
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [hubOpen, setHubOpen] = useState(false);
  const [hubTab, setHubTab] = useState<HubTab>('files');
  const [thinkLonger, setThinkLonger] = useState(false);
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(null);
  const [pendingStream, setPendingStream] = useState(false);
  const [rateLimit, setRateLimit] = useState<RateLimitState | null>(null);
  const [isOffline, setIsOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false,
  );
  const [toast, setToast] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const streamingMessageIdRef = useRef<string | null>(null);
  const attachmentsRef = useRef<ComposerAttachment[]>([]);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const activeChatIdRef = useRef<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    activeChatIdRef.current = activeChatId;
  }, [activeChatId]);

  useEffect(() => {
    streamingMessageIdRef.current = streamingMessageId;
  }, [streamingMessageId]);

  useEffect(() => {
    attachmentsRef.current = attachments;
  }, [attachments]);

  useEffect(() => {
    return () => {
      for (const att of attachmentsRef.current) {
        revokeAttachmentPreview(att);
      }
    };
  }, []);

  const clearAttachments = useCallback(() => {
    setAttachments((prev) => {
      for (const att of prev) revokeAttachmentPreview(att);
      return [];
    });
  }, []);

  const addAttachment = useCallback((att: ComposerAttachment) => {
    setAttachments((prev) => {
      if (prev.length >= MAX_ATTACHMENTS) {
        revokeAttachmentPreview(att);
        return prev;
      }
      return [...prev, att];
    });
  }, []);

  const removeAttachment = useCallback((id: string) => {
    setAttachments((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target) revokeAttachmentPreview(target);
      return prev.filter((item) => item.id !== id);
    });
  }, []);

  const isStreamActive = Boolean(streamingMessageId) || pendingStream;
  const pinnedChatIds = useMemo(
    () => new Set(workspaceState.pinnedChatIds),
    [workspaceState.pinnedChatIds],
  );
  const archivedChatIds = useMemo(
    () => new Set(workspaceState.archivedChatIds),
    [workspaceState.archivedChatIds],
  );
  const unreadChatIds = useMemo(
    () => new Set(workspaceState.unreadChatIds),
    [workspaceState.unreadChatIds],
  );
  const starredMessageIds = useMemo(
    () => new Set(Object.keys(workspaceState.starredMessages)),
    [workspaceState.starredMessages],
  );
  const mergedChats = useMemo(() => {
    const locals = Object.values(workspaceState.duplicateChats).map((d) => d.summary);
    return [...chats, ...locals].sort(
      (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime(),
    );
  }, [chats, workspaceState.duplicateChats]);
  const indexedFiles = useMemo(
    () => Object.values(workspaceState.fileIndex),
    [workspaceState.fileIndex],
  );
  const starredList = useMemo(
    () => Object.values(workspaceState.starredMessages),
    [workspaceState.starredMessages],
  );
  const streamingChatId = useMemo(() => {
    if (!isStreamActive) return null;
    return activeChatId;
  }, [isStreamActive, activeChatId]);

  const mutateWorkspace = useCallback(
    (updater: (prev: LocalWorkspaceState) => LocalWorkspaceState) => {
      setWorkspaceState((prev) => {
        const next = updater(prev);
        if (session?.user.id) {
          saveWorkspaceState(session.user.id, next);
        }
        return next;
      });
    },
    [session?.user.id],
  );

  // Hydrate user-scoped local v2 workspace state whenever user changes
  useEffect(() => {
    if (!session?.user.id) {
      setWorkspaceState(emptyWorkspaceState());
      setActiveProjectId(null);
      return;
    }
    setWorkspaceState(loadWorkspaceState(session.user.id));
    setActiveFolderId(null);
    setActiveTag(null);
    setActiveFilter('all');
    setMultiSelectMode(false);
    setSelectedChatIds(new Set());
  }, [session?.user.id]);

  const showToast = useCallback((msg: string) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast(msg);
    toastTimerRef.current = setTimeout(() => setToast(null), 1800);
  }, []);

  // Online / offline listeners
  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Theme management
  const activeTheme: ThemeMode = session?.settings.theme ?? 'system';
  useEffect(() => {
    applyTheme(activeTheme);
    if (activeTheme !== 'system') return;
    return watchSystemTheme(() => applyTheme('system'));
  }, [activeTheme]);

  // Rate-limit countdown timer
  useEffect(() => {
    if (!rateLimit) return;
    const timer = setInterval(() => {
      const remaining = Math.ceil((rateLimit.untilTimestamp - Date.now()) / 1000);
      if (remaining <= 0) {
        setRateLimit(null);
      } else {
        setRateLimit((prev) =>
          prev ? { ...prev, retryAfterSeconds: remaining } : null,
        );
      }
    }, 500);
    return () => clearInterval(timer);
  }, [rateLimit]);

  const loadChats = useCallback(async () => {
    setChatsLoading(true);
    try {
      const list = await backend.listChats();
      setChats(list);
    } catch {
      // Keep existing chats visible on transient errors.
    } finally {
      setChatsLoading(false);
    }
  }, [backend]);

  // Boot session restore + auth state subscription
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const restored = await backend.restoreSession();
        if (!active) return;
        setSession(restored);
        if (restored) {
          setThinkLonger(restored.settings.think_longer_default);
          setSidebarCollapsed(
            isNarrowViewport() ? true : restored.settings.sidebar_collapsed,
          );
          await loadChats();
        }
      } catch {
        if (active) setSession(null);
      } finally {
        if (active) setBooting(false);
      }
    })();

    const unsub = backend.onAuthChange((next) => {
      if (!active) return;
      setSession(next);
      setWaitingForBrowser(false);
      if (next) {
        setThinkLonger(next.settings.think_longer_default);
        void loadChats();
      } else {
        const controller = abortRef.current;
        abortRef.current = null;
        controller?.abort();
        streamingMessageIdRef.current = null;
        setPendingStream(false);
        setIsUploadingAttachments(false);
        setStreamingMessageId(null);
        clearAttachments();
        setChats([]);
        setMessages([]);
        setActiveChatId(null);
        setSettingsOpen(false);
        setRateLimit(null);
      }
    });

    return () => {
      active = false;
      unsub();
    };
  }, [backend, loadChats, clearAttachments]);

  // Desktop kaizen://auth/callback deep-link handling
  useEffect(() => {
    let cleanup: (() => void) | undefined;
    void listenForDesktopDeepLinks((result) => {
      if (result.kind === 'error') {
        setWaitingForBrowser(false);
        setAuthError(
          result.description || 'Google sign-in was cancelled. Please try again.',
        );
        return;
      }
      setAuthLoading(true);
      setAuthError(null);
      void backend
        .exchangeOAuthCode(result.code, result.flowId)
        .then((nextSession) => {
          setSession(nextSession);
          setWaitingForBrowser(false);
          setThinkLonger(nextSession.settings.think_longer_default);
          void loadChats();
        })
        .catch(() => {
          setWaitingForBrowser(false);
          setAuthError('Google sign-in could not be completed. Please try again.');
        })
        .finally(() => setAuthLoading(false));
    }).then((fn) => {
      cleanup = fn;
    });
    return () => {
      cleanup?.();
    };
  }, [backend, loadChats]);

  // Debounced message search (in addition to instant title filter)
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q || !backend.searchMessages || !session) {
      setMessageMatchedIds(new Set());
      return;
    }
    const timer = setTimeout(() => {
      void backend
        .searchMessages?.(q)
        .then((ids) => setMessageMatchedIds(new Set(ids)))
        .catch(() => setMessageMatchedIds(new Set()));
    }, 200);
    return () => clearTimeout(timer);
  }, [searchQuery, backend, session]);

  const cancelActiveStream = useCallback((markStopped: boolean) => {
    const controller = abortRef.current;
    abortRef.current = null;
    if (controller) controller.abort();
    const targetId = streamingMessageIdRef.current;
    streamingMessageIdRef.current = null;
    setStreamingMessageId(null);
    setPendingStream(false);
    setIsUploadingAttachments(false);
    if (markStopped && targetId) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === targetId && m.status === 'streaming'
            ? { ...m, status: 'stopped' }
            : m,
        ),
      );
    }
  }, []);

  const handleStop = useCallback(() => {
    cancelActiveStream(true);
  }, [cancelActiveStream]);

  const handleDraftChange = useCallback(
    (value: string) => {
      setDraft(value);
      const key = activeChatIdRef.current ?? '__new__';
      if (session?.user.id) {
        mutateWorkspace((prev) => ({
          ...prev,
          drafts: value ? { ...prev.drafts, [key]: value } : Object.fromEntries(Object.entries(prev.drafts).filter(([k]) => k !== key)),
        }));
      }
    },
    [session?.user.id, mutateWorkspace],
  );

  const handleTogglePinChat = useCallback(
    (chatId: string) => {
      mutateWorkspace((prev) => {
        const exists = prev.pinnedChatIds.includes(chatId);
        return {
          ...prev,
          pinnedChatIds: exists
            ? prev.pinnedChatIds.filter((id) => id !== chatId)
            : [chatId, ...prev.pinnedChatIds],
        };
      });
    },
    [mutateWorkspace],
  );

  const handleCreateProject = useCallback(
    (name: string) => {
      const id = createProjectId();
      mutateWorkspace((prev) => ({
        ...prev,
        projects: [
          ...prev.projects,
          { id, name, created_at: new Date().toISOString() },
        ],
      }));
      showToast(`Project “${name}” created`);
    },
    [mutateWorkspace, showToast],
  );

  const handleDeleteProject = useCallback(
    (projectId: string) => {
      mutateWorkspace((prev) => {
        const nextMap = { ...prev.chatProjectMap };
        for (const [chatId, pid] of Object.entries(nextMap)) {
          if (pid === projectId) delete nextMap[chatId];
        }
        return {
          ...prev,
          projects: prev.projects.filter((p) => p.id !== projectId),
          chatProjectMap: nextMap,
        };
      });
      setActiveProjectId((cur) => (cur === projectId ? null : cur));
    },
    [mutateWorkspace],
  );

  const handleAssignChatProject = useCallback(
    (chatId: string, projectId: string | null) => {
      mutateWorkspace((prev) => {
        const nextMap = { ...prev.chatProjectMap };
        if (projectId) nextMap[chatId] = projectId;
        else delete nextMap[chatId];
        return { ...prev, chatProjectMap: nextMap };
      });
    },
    [mutateWorkspace],
  );

  const indexMessageFiles = useCallback(
    (chatId: string, chatTitle: string, msgs: ChatMessage[]) => {
      const additions: Record<string, IndexedFileEntry> = {};
      for (const m of msgs) {
        if (!Array.isArray(m.attachments) || m.attachments.length === 0) continue;
        m.attachments.forEach((att, idx) => {
          const id = `${m.id}:${idx}:${att.name}`;
          additions[id] = {
            id,
            chatId,
            chatTitle,
            messageId: m.id,
            createdAt: m.created_at,
            attachment: att,
          };
        });
      }
      if (Object.keys(additions).length === 0) return;
      mutateWorkspace((prev) => ({
        ...prev,
        fileIndex: { ...prev.fileIndex, ...additions },
      }));
    },
    [mutateWorkspace],
  );

  const handleToggleArchiveChat = useCallback(
    (chatId: string) => {
      mutateWorkspace((prev) => {
        const exists = prev.archivedChatIds.includes(chatId);
        return {
          ...prev,
          archivedChatIds: exists
            ? prev.archivedChatIds.filter((id) => id !== chatId)
            : [chatId, ...prev.archivedChatIds],
          pinnedChatIds: exists
            ? prev.pinnedChatIds
            : prev.pinnedChatIds.filter((id) => id !== chatId),
        };
      });
    },
    [mutateWorkspace],
  );

  const handleToggleUnreadChat = useCallback(
    (chatId: string) => {
      mutateWorkspace((prev) => {
        const exists = prev.unreadChatIds.includes(chatId);
        return {
          ...prev,
          unreadChatIds: exists
            ? prev.unreadChatIds.filter((id) => id !== chatId)
            : [chatId, ...prev.unreadChatIds],
        };
      });
    },
    [mutateWorkspace],
  );

  const handleAddChatTag = useCallback(
    (chatId: string, rawTag: string) => {
      const tag = normalizeTag(rawTag);
      if (!tag) return;
      mutateWorkspace((prev) => {
        const cur = prev.chatTagsMap[chatId] ?? [];
        if (cur.includes(tag) || cur.length >= MAX_TAGS_PER_CHAT) return prev;
        return {
          ...prev,
          chatTagsMap: { ...prev.chatTagsMap, [chatId]: [...cur, tag] },
        };
      });
    },
    [mutateWorkspace],
  );

  const handleRemoveChatTag = useCallback(
    (chatId: string, tag: string) => {
      mutateWorkspace((prev) => {
        const cur = prev.chatTagsMap[chatId] ?? [];
        const next = cur.filter((t) => t !== tag);
        const nextMap = { ...prev.chatTagsMap };
        if (next.length > 0) nextMap[chatId] = next;
        else delete nextMap[chatId];
        return { ...prev, chatTagsMap: nextMap };
      });
      setActiveTag((cur) => (cur === tag ? null : cur));
    },
    [mutateWorkspace],
  );

  const handleCreateFolder = useCallback(
    (name: string) => {
      const id = createFolderId();
      mutateWorkspace((prev) => ({
        ...prev,
        folders: [
          ...prev.folders,
          { id, name, collapsed: false, created_at: new Date().toISOString() },
        ],
      }));
      showToast(`Folder “${name}” created`);
    },
    [mutateWorkspace, showToast],
  );

  const handleRenameFolder = useCallback(
    (folderId: string, name: string) => {
      mutateWorkspace((prev) => ({
        ...prev,
        folders: prev.folders.map((f) => (f.id === folderId ? { ...f, name } : f)),
      }));
    },
    [mutateWorkspace],
  );

  const handleToggleFolderCollapse = useCallback(
    (folderId: string) => {
      mutateWorkspace((prev) => ({
        ...prev,
        folders: prev.folders.map((f) =>
          f.id === folderId ? { ...f, collapsed: !f.collapsed } : f,
        ),
      }));
    },
    [mutateWorkspace],
  );

  const handleDeleteFolder = useCallback(
    (folderId: string) => {
      mutateWorkspace((prev) => {
        const nextMap = { ...prev.chatFolderMap };
        for (const [chatId, fid] of Object.entries(nextMap)) {
          if (fid === folderId) delete nextMap[chatId];
        }
        return {
          ...prev,
          folders: prev.folders.filter((f) => f.id !== folderId),
          chatFolderMap: nextMap,
        };
      });
      setActiveFolderId((cur) => (cur === folderId ? null : cur));
    },
    [mutateWorkspace],
  );

  const handleAssignChatFolder = useCallback(
    (chatId: string, folderId: string | null) => {
      mutateWorkspace((prev) => {
        const nextMap = { ...prev.chatFolderMap };
        if (folderId) nextMap[chatId] = folderId;
        else delete nextMap[chatId];
        return { ...prev, chatFolderMap: nextMap };
      });
    },
    [mutateWorkspace],
  );

  const handleRenameProject = useCallback(
    (projectId: string, name: string) => {
      mutateWorkspace((prev) => ({
        ...prev,
        projects: prev.projects.map((p) => (p.id === projectId ? { ...p, name } : p)),
      }));
    },
    [mutateWorkspace],
  );

  const handleToggleProjectCollapse = useCallback(
    (projectId: string) => {
      mutateWorkspace((prev) => ({
        ...prev,
        projects: prev.projects.map((p) =>
          p.id === projectId ? { ...p, collapsed: !p.collapsed } : p,
        ),
      }));
    },
    [mutateWorkspace],
  );

  const handleSoftDeleteChat = useCallback(
    (chat: ChatSummary) => {
      mutateWorkspace((prev) => ({
        ...prev,
        deletedChats: {
          ...prev.deletedChats,
          [chat.id]: { chat, deletedAt: new Date().toISOString() },
        },
        pinnedChatIds: prev.pinnedChatIds.filter((id) => id !== chat.id),
      }));
      if (activeChatIdRef.current === chat.id) {
        cancelActiveStream(false);
        setActiveChatId(null);
        setMessages([]);
      }
      showToast('Moved to Trash');
    },
    [mutateWorkspace, cancelActiveStream, showToast],
  );

  const handleRestoreChat = useCallback(
    (chatId: string) => {
      mutateWorkspace((prev) => {
        const nextDeleted = { ...prev.deletedChats };
        delete nextDeleted[chatId];
        return { ...prev, deletedChats: nextDeleted };
      });
      showToast('Chat restored');
    },
    [mutateWorkspace, showToast],
  );

  const handleEmptyTrash = useCallback(async () => {
    const entries = Object.values(workspaceState.deletedChats);
    if (entries.length === 0) return;
    for (const entry of entries) {
      if (workspaceState.duplicateChats[entry.chat.id]) continue;
      try {
        await backend.deleteChat(entry.chat.id);
      } catch {
        // Ignore individual remote failure; local bin stays consistent for what succeeded.
      }
    }
    const deletedSet = new Set(entries.map((e) => e.chat.id));
    setChats((prev) => prev.filter((c) => !deletedSet.has(c.id)));
    mutateWorkspace((prev) => {
      const nextDuplicates = { ...prev.duplicateChats };
      for (const id of deletedSet) delete nextDuplicates[id];
      return { ...prev, deletedChats: {}, duplicateChats: nextDuplicates };
    });
    showToast('Trash emptied');
  }, [workspaceState.deletedChats, workspaceState.duplicateChats, backend, mutateWorkspace, showToast]);

  const handleDuplicateChat = useCallback(
    async (chatId: string) => {
      const source = mergedChats.find((c) => c.id === chatId);
      if (!source || !session) return;
      let sourceMessages: ChatMessage[] = [];
      if (workspaceState.duplicateChats[chatId]) {
        sourceMessages = workspaceState.duplicateChats[chatId].messages;
      } else if (activeChatIdRef.current === chatId && messages.length > 0) {
        sourceMessages = messages;
      } else {
        try {
          sourceMessages = await backend.listMessages(chatId);
        } catch {
          sourceMessages = [];
        }
      }
      const dupId = createDuplicateChatId();
      const nowIso = new Date().toISOString();
      const summary: ChatSummary = {
        id: dupId,
        title: `${source.title} (copy)`.slice(0, 120),
        title_is_auto: false,
        created_at: nowIso,
        updated_at: nowIso,
      };
      const clonedMessages = sourceMessages.map((m, idx) => ({
        ...m,
        id: `${dupId}-msg-${idx}`,
        chat_id: dupId,
      }));
      mutateWorkspace((prev) => ({
        ...prev,
        duplicateChats: {
          ...prev.duplicateChats,
          [dupId]: { summary, messages: clonedMessages },
        },
      }));
      setActiveChatId(dupId);
      setMessages(clonedMessages);
      showToast('Chat duplicated');
    },
    [mergedChats, session, workspaceState.duplicateChats, messages, backend, mutateWorkspace, showToast],
  );

  const handleToggleStarMessage = useCallback(
    (msg: ChatMessage) => {
      const chatTitle =
        mergedChats.find((c) => c.id === msg.chat_id)?.title ?? 'Chat';
      mutateWorkspace((prev) => {
        const next = { ...prev.starredMessages };
        if (next[msg.id]) {
          delete next[msg.id];
        } else {
          next[msg.id] = {
            messageId: msg.id,
            chatId: msg.chat_id,
            chatTitle,
            role: msg.role,
            snippet: stripReasoningTags(msg.content).trim().slice(0, 180) || '(attachment)',
            createdAt: new Date().toISOString(),
          };
        }
        return { ...prev, starredMessages: next };
      });
    },
    [mergedChats, mutateWorkspace],
  );

  const handleCreatePrompt = useCallback(
    (title: string, body: string) => {
      const id = createPromptId();
      mutateWorkspace((prev) => ({
        ...prev,
        savedPrompts: [
          { id, title, body, created_at: new Date().toISOString() },
          ...prev.savedPrompts,
        ],
      }));
      showToast('Prompt saved');
    },
    [mutateWorkspace, showToast],
  );

  const handleUpdatePrompt = useCallback(
    (id: string, title: string, body: string) => {
      mutateWorkspace((prev) => ({
        ...prev,
        savedPrompts: prev.savedPrompts.map((p) =>
          p.id === id ? { ...p, title, body } : p,
        ),
      }));
    },
    [mutateWorkspace],
  );

  const handleDeletePrompt = useCallback(
    (id: string) => {
      mutateWorkspace((prev) => ({
        ...prev,
        savedPrompts: prev.savedPrompts.filter((p) => p.id !== id),
      }));
    },
    [mutateWorkspace],
  );

  const handleToggleMultiSelect = useCallback(() => {
    setMultiSelectMode((prev) => {
      if (prev) setSelectedChatIds(new Set());
      return !prev;
    });
  }, []);

  const handleToggleSelectChat = useCallback((chatId: string) => {
    setSelectedChatIds((prev) => {
      const next = new Set(prev);
      if (next.has(chatId)) next.delete(chatId);
      else next.add(chatId);
      return next;
    });
  }, []);

  const handleBulkPin = useCallback(
    (chatIds: string[]) => {
      mutateWorkspace((prev) => {
        const merged = new Set([...prev.pinnedChatIds, ...chatIds]);
        return { ...prev, pinnedChatIds: Array.from(merged) };
      });
      setSelectedChatIds(new Set());
      setMultiSelectMode(false);
    },
    [mutateWorkspace],
  );

  const handleBulkArchive = useCallback(
    (chatIds: string[], archive: boolean) => {
      mutateWorkspace((prev) => {
        const set = new Set(prev.archivedChatIds);
        for (const id of chatIds) {
          if (archive) set.add(id);
          else set.delete(id);
        }
        return { ...prev, archivedChatIds: Array.from(set) };
      });
      setSelectedChatIds(new Set());
      setMultiSelectMode(false);
    },
    [mutateWorkspace],
  );

  const handleBulkMoveProject = useCallback(
    (chatIds: string[], projectId: string | null) => {
      mutateWorkspace((prev) => {
        const nextMap = { ...prev.chatProjectMap };
        for (const id of chatIds) {
          if (projectId) nextMap[id] = projectId;
          else delete nextMap[id];
        }
        return { ...prev, chatProjectMap: nextMap };
      });
      setSelectedChatIds(new Set());
      setMultiSelectMode(false);
    },
    [mutateWorkspace],
  );

  const handleBulkMoveFolder = useCallback(
    (chatIds: string[], folderId: string | null) => {
      mutateWorkspace((prev) => {
        const nextMap = { ...prev.chatFolderMap };
        for (const id of chatIds) {
          if (folderId) nextMap[id] = folderId;
          else delete nextMap[id];
        }
        return { ...prev, chatFolderMap: nextMap };
      });
      setSelectedChatIds(new Set());
      setMultiSelectMode(false);
    },
    [mutateWorkspace],
  );

  const handleBulkDelete = useCallback(
    (chatIds: string[]) => {
      const idSet = new Set(chatIds);
      const nowIso = new Date().toISOString();
      mutateWorkspace((prev) => {
        const nextDeleted = { ...prev.deletedChats };
        for (const chat of mergedChats) {
          if (idSet.has(chat.id)) {
            nextDeleted[chat.id] = { chat, deletedAt: nowIso };
          }
        }
        return {
          ...prev,
          deletedChats: nextDeleted,
          pinnedChatIds: prev.pinnedChatIds.filter((id) => !idSet.has(id)),
        };
      });
      if (activeChatIdRef.current && idSet.has(activeChatIdRef.current)) {
        cancelActiveStream(false);
        setActiveChatId(null);
        setMessages([]);
      }
      setSelectedChatIds(new Set());
      setMultiSelectMode(false);
      showToast(`Moved ${chatIds.length} chat(s) to Trash`);
    },
    [mergedChats, mutateWorkspace, cancelActiveStream, showToast],
  );

  const handleResizeSidebar = useCallback(
    (width: number) => {
      mutateWorkspace((prev) => ({ ...prev, sidebarWidth: width }));
    },
    [mutateWorkspace],
  );

  const handleSetThemeQuick = useCallback(
    (theme: ThemeMode) => {
      applyTheme(theme);
      setSession((cur) =>
        cur ? { ...cur, settings: { ...cur.settings, theme } } : null,
      );
      void backend.updateSettings({ theme }).catch(() => {});
    },
    [backend],
  );

  const handleMessageFeedback = useCallback(
    (messageId: string, value: MessageFeedbackValue) => {
      mutateWorkspace((prev) => {
        const nextFeedback = { ...prev.messageFeedback };
        if (nextFeedback[messageId] === value) {
          delete nextFeedback[messageId];
        } else {
          nextFeedback[messageId] = value;
        }
        return { ...prev, messageFeedback: nextFeedback };
      });
    },
    [mutateWorkspace],
  );

  const handleNewChat = useCallback(() => {
    cancelActiveStream(false);
    setActiveChatId(null);
    setMessages([]);
    clearAttachments();
    setDraft(workspaceState.drafts['__new__'] ?? '');
    if (isNarrowViewport()) {
      setSidebarCollapsed(true);
    }
  }, [cancelActiveStream, clearAttachments, workspaceState.drafts]);

  const handleToggleSidebar = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      if (session && !isNarrowViewport()) {
        void backend.updateSettings({ sidebar_collapsed: next }).catch(() => {});
      }
      return next;
    });
  }, [backend, session]);

  const handleSelectChat = useCallback(
    async (chatId: string) => {
      if (chatId === activeChatIdRef.current && messages.length > 0) {
        if (isNarrowViewport()) setSidebarCollapsed(true);
        return;
      }
      cancelActiveStream(false);
      setActiveChatId(chatId);
      clearAttachments();
      setDraft(workspaceState.drafts[chatId] ?? '');
      // Clear unread indicator when opening chat
      mutateWorkspace((prev) =>
        prev.unreadChatIds.includes(chatId)
          ? { ...prev, unreadChatIds: prev.unreadChatIds.filter((id) => id !== chatId) }
          : prev,
      );
      if (workspaceState.duplicateChats[chatId]) {
        setMessages(workspaceState.duplicateChats[chatId].messages);
        setMessagesLoading(false);
        if (isNarrowViewport()) setSidebarCollapsed(true);
        return;
      }
      setMessagesLoading(true);
      if (isNarrowViewport()) setSidebarCollapsed(true);
      try {
        const list = await backend.listMessages(chatId);
        if (activeChatIdRef.current === chatId) {
          setMessages(list);
          const chatTitle = mergedChats.find((c) => c.id === chatId)?.title ?? 'Chat';
          indexMessageFiles(chatId, chatTitle, list);
        }
      } catch {
        if (activeChatIdRef.current === chatId) {
          setMessages([]);
        }
      } finally {
        if (activeChatIdRef.current === chatId) {
          setMessagesLoading(false);
        }
      }
    },
    [
      backend,
      messages.length,
      cancelActiveStream,
      clearAttachments,
      workspaceState.drafts,
      workspaceState.duplicateChats,
      mutateWorkspace,
      mergedChats,
      indexMessageFiles,
    ],
  );

  // Global keyboard shortcuts
  useEffect(() => {
    if (!session) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        handleNewChat();
      } else if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      } else if (mod && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setSidebarCollapsed(false);
        setTimeout(() => searchInputRef.current?.focus(), 40);
      } else if (
        mod &&
        (e.key.toLowerCase() === 'b' || (e.shiftKey && e.key.toLowerCase() === 's'))
      ) {
        e.preventDefault();
        handleToggleSidebar();
      } else if (mod && e.key === ',') {
        e.preventDefault();
        setSettingsOpen(true);
      } else if (
        e.key === 'Escape' &&
        isStreamActive &&
        !settingsOpen &&
        !pendingDeleteChat &&
        !paletteOpen &&
        !hubOpen
      ) {
        const activeTag = document.activeElement?.tagName;
        if (activeTag !== 'TEXTAREA' && activeTag !== 'INPUT') {
          e.preventDefault();
          handleStop();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    session,
    handleNewChat,
    handleToggleSidebar,
    handleStop,
    isStreamActive,
    settingsOpen,
    pendingDeleteChat,
    paletteOpen,
    hubOpen,
  ]);

  // Tauri native menu events
  useEffect(() => {
    if (!isTauriRuntime()) return;
    let unlisteners: Array<() => void> = [];
    void (async () => {
      try {
        const { listen } = await import('@tauri-apps/api/event');
        unlisteners = await Promise.all([
          listen('kaizen:new-chat', () => {
            if (session) handleNewChat();
          }),
          listen('kaizen:open-settings', () => {
            if (session) setSettingsOpen(true);
          }),
          listen('kaizen:toggle-sidebar', () => {
            if (session) handleToggleSidebar();
          }),
          listen('kaizen:about', () => {
            if (session) setSettingsOpen(true);
          }),
        ]);
      } catch {
        // Ignore when event bridge unavailable in tests
      }
    })();
    return () => {
      for (const un of unlisteners) un();
    };
  }, [session, handleNewChat, handleToggleSidebar]);

  const applyChatApiError = useCallback(
    (err: ChatApiError, assistantMessageId?: string) => {
      if (err.code === 'RATE_LIMIT_MINUTE' || err.code === 'RATE_LIMIT_DAY') {
        const secs = Math.max(1, Math.ceil(err.retryAfterSeconds ?? 60));
        setRateLimit({
          scope: err.code === 'RATE_LIMIT_DAY' ? 'day' : 'minute',
          limit: err.limit ?? (err.code === 'RATE_LIMIT_DAY' ? 200 : 10),
          retryAfterSeconds: secs,
          untilTimestamp: Date.now() + secs * 1000,
          message: err.message,
        });
      }
      if (err.code === 'UNAUTHORIZED') {
        void backend.signOut();
        return;
      }
      if (assistantMessageId) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantMessageId
              ? { ...m, status: 'error', error_code: err.code }
              : m,
          ),
        );
      } else {
        showToast(err.message);
      }
    },
    [backend, showToast],
  );

  const runStream = useCallback(
    async (opts: {
      prompt?: string;
      regenerate?: boolean;
      attachments?: ComposerAttachment[];
      draftKeyToClear?: string;
    }) => {
      if (!session || abortRef.current || isStreamActive || isOffline || rateLimit) return;

      const sendAttachments = opts.attachments ?? [];
      const controller = new AbortController();
      abortRef.current = controller;
      setPendingStream(true);
      if (sendAttachments.length > 0) {
        setIsUploadingAttachments(true);
      }

      let currentAssistantId: string | undefined;
      let resolvedChatId = activeChatIdRef.current;

      try {
        await backend.streamChat({
          chatId: resolvedChatId,
          message: opts.prompt,
          thinkLonger,
          regenerate: opts.regenerate,
          attachments: sendAttachments.length > 0 ? sendAttachments.map(toChatAttachmentInput) : undefined,
          signal: controller.signal,
          onMeta(meta) {
            if (abortRef.current !== controller || controller.signal.aborted) return;
            resolvedChatId = meta.chatId;
            currentAssistantId = meta.assistantMessageId;
            streamingMessageIdRef.current = meta.assistantMessageId;
            setPendingStream(false);
            setIsUploadingAttachments(false);
            setActiveChatId(meta.chatId);
            setStreamingMessageId(meta.assistantMessageId);

            if (!opts.regenerate && opts.draftKeyToClear !== undefined) {
              setDraft('');
              clearAttachments();
              mutateWorkspace((prev) => {
                const nextDrafts = { ...prev.drafts };
                delete nextDrafts[opts.draftKeyToClear as string];
                return { ...prev, drafts: nextDrafts };
              });
            }

            const nowIso = new Date().toISOString();
            const msgAttachments =
              meta.attachments ??
              (sendAttachments.length > 0
                ? sendAttachments.map((a) => ({
                    name: a.name,
                    mimeType: a.mimeType,
                    sizeBytes: a.sizeBytes,
                  }))
                : undefined);

            if (msgAttachments && msgAttachments.length > 0) {
              const titleForIndex =
                mergedChats.find((c) => c.id === meta.chatId)?.title ?? 'New chat';
              indexMessageFiles(meta.chatId, titleForIndex, [
                {
                  id: meta.userMessageId,
                  chat_id: meta.chatId,
                  user_id: session.user.id,
                  role: 'user',
                  content: (opts.prompt ?? '').trim(),
                  attachments: msgAttachments,
                  think_longer: meta.thinkLonger,
                  status: 'complete',
                  error_code: null,
                  created_at: new Date().toISOString(),
                },
              ]);
            }

            setChats((prev) => {
              const exists = prev.some((c) => c.id === meta.chatId);
              if (exists) {
                return prev
                  .map((c) =>
                    c.id === meta.chatId ? { ...c, updated_at: nowIso } : c,
                  )
                  .sort(
                    (a, b) =>
                      new Date(b.updated_at).getTime() -
                      new Date(a.updated_at).getTime(),
                  );
              }
              return [
                {
                  id: meta.chatId,
                  title: 'New chat',
                  title_is_auto: true,
                  created_at: nowIso,
                  updated_at: nowIso,
                },
                ...prev,
              ];
            });

            setMessages((prev) => {
              const next = opts.regenerate
                ? (() => {
                    let lastUserIdx = -1;
                    for (let i = prev.length - 1; i >= 0; i -= 1) {
                      if (prev[i].role === 'user') {
                        lastUserIdx = i;
                        break;
                      }
                    }
                    return lastUserIdx >= 0 ? prev.slice(0, lastUserIdx + 1) : prev;
                  })()
                : [
                    ...prev,
                    {
                      id: meta.userMessageId,
                      chat_id: meta.chatId,
                      user_id: session.user.id,
                      role: 'user' as const,
                      content:
                        (opts.prompt ?? '').trim() ||
                        (sendAttachments.length > 0 ? 'Please review the attached file(s).' : ''),
                      attachments: msgAttachments,
                      think_longer: meta.thinkLonger,
                      status: 'complete' as const,
                      error_code: null,
                      created_at: nowIso,
                    },
                  ];

              return [
                ...next,
                {
                  id: meta.assistantMessageId,
                  chat_id: meta.chatId,
                  user_id: session.user.id,
                  role: 'assistant' as const,
                  content: '',
                  think_longer: meta.thinkLonger,
                  status: 'streaming' as const,
                  error_code: null,
                  created_at: nowIso,
                },
              ];
            });
          },
          onDelta(text) {
            if (abortRef.current !== controller || controller.signal.aborted) return;
            const safeChunk = stripReasoningTags(text);
            if (!safeChunk || !currentAssistantId) return;
            const targetId = currentAssistantId;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === targetId ? { ...m, content: m.content + safeChunk } : m,
              ),
            );
          },
          onTitle({ chatId, title }) {
            if (abortRef.current !== controller || controller.signal.aborted) return;
            setChats((prev) =>
              prev.map((c) =>
                c.id === chatId && c.title_is_auto ? { ...c, title } : c,
              ),
            );
          },
          onDone({ assistantMessageId, status }) {
            if (abortRef.current !== controller) return;
            const finalStatus = controller.signal.aborted ? 'stopped' : status;
            abortRef.current = null;
            streamingMessageIdRef.current = null;
            setPendingStream(false);
            setIsUploadingAttachments(false);
            setStreamingMessageId(null);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMessageId ? { ...m, status: finalStatus } : m,
              ),
            );
          },
          onError(err) {
            if (abortRef.current !== controller) return;
            abortRef.current = null;
            streamingMessageIdRef.current = null;
            setPendingStream(false);
            setIsUploadingAttachments(false);
            setStreamingMessageId(null);
            if (controller.signal.aborted) return;
            applyChatApiError(err, currentAssistantId);
          },
        });
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
          streamingMessageIdRef.current = null;
          setPendingStream(false);
          setIsUploadingAttachments(false);
          setStreamingMessageId(null);
          if (currentAssistantId) {
            const targetId = currentAssistantId;
            const fallbackStatus = controller.signal.aborted ? 'stopped' : 'error';
            setMessages((prev) =>
              prev.map((m) =>
                m.id === targetId && m.status === 'streaming'
                  ? {
                      ...m,
                      status: fallbackStatus,
                      error_code: fallbackStatus === 'error' ? 'UPSTREAM_ERROR' : null,
                    }
                  : m,
              ),
            );
          }
        }
      }
    },
    [
      session,
      isStreamActive,
      isOffline,
      rateLimit,
      backend,
      thinkLonger,
      applyChatApiError,
      clearAttachments,
      mutateWorkspace,
      mergedChats,
      indexMessageFiles,
    ],
  );

  const handleSend = useCallback(async () => {
    const rawPrompt = draft.trim();
    const hasAttachments = attachments.length > 0;
    if ((!rawPrompt && !hasAttachments) || isStreamActive || isOffline || rateLimit) return;

    const draftKey = activeChatIdRef.current ?? '__new__';
    await runStream({
      prompt: rawPrompt,
      attachments: hasAttachments ? [...attachments] : undefined,
      draftKeyToClear: draftKey,
    });
  }, [draft, attachments, isStreamActive, isOffline, rateLimit, runStream]);

  const handleSelectStarterPrompt = useCallback(
    async (prompt: string) => {
      setDraft('');
      await runStream({ prompt });
    },
    [runStream],
  );

  const handleRegenerate = useCallback(async () => {
    if (!activeChatIdRef.current || isStreamActive || isOffline || rateLimit) return;
    await runStream({ regenerate: true });
  }, [isStreamActive, isOffline, rateLimit, runStream]);

  const handleCopyMessage = useCallback(
    (text: string) => {
      void navigator.clipboard?.writeText(text).catch(() => {});
      showToast('Copied to clipboard');
    },
    [showToast],
  );

  const handleToggleThinkLonger = useCallback(() => {
    setThinkLonger((prev) => {
      const next = !prev;
      if (session) {
        setSession((cur) =>
          cur
            ? { ...cur, settings: { ...cur.settings, think_longer_default: next } }
            : null,
        );
        void backend.updateSettings({ think_longer_default: next }).catch(() => {});
      }
      return next;
    });
  }, [backend, session]);

  const handleRenameChat = useCallback(
    async (chatId: string, title: string) => {
      if (workspaceState.duplicateChats[chatId]) {
        mutateWorkspace((prev) => ({
          ...prev,
          duplicateChats: {
            ...prev.duplicateChats,
            [chatId]: {
              ...prev.duplicateChats[chatId],
              summary: { ...prev.duplicateChats[chatId].summary, title, title_is_auto: false },
            },
          },
        }));
        return;
      }
      try {
        const updated = await backend.renameChat(chatId, title);
        setChats((prev) => prev.map((c) => (c.id === chatId ? updated : c)));
      } catch {
        showToast('Could not rename chat');
      }
    },
    [backend, showToast, workspaceState.duplicateChats, mutateWorkspace],
  );

  const handleConfirmDeleteChat = useCallback(async () => {
    if (!pendingDeleteChat) return;
    setDeletingChat(true);
    const id = pendingDeleteChat.id;
    try {
      if (!workspaceState.duplicateChats[id]) {
        await backend.deleteChat(id);
      }
      setChats((prev) => prev.filter((c) => c.id !== id));
      mutateWorkspace((prev) => {
        const nextDeleted = { ...prev.deletedChats };
        delete nextDeleted[id];
        const nextDuplicates = { ...prev.duplicateChats };
        delete nextDuplicates[id];
        return { ...prev, deletedChats: nextDeleted, duplicateChats: nextDuplicates };
      });
      if (activeChatIdRef.current === id) {
        cancelActiveStream(false);
        setActiveChatId(null);
        setMessages([]);
      }
      setPendingDeleteChat(null);
    } catch {
      showToast('Could not delete chat');
    } finally {
      setDeletingChat(false);
    }
  }, [pendingDeleteChat, backend, showToast, cancelActiveStream, workspaceState.duplicateChats, mutateWorkspace]);

  const handleSignIn = async (params: { email: string; password: string }) => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const next = await backend.signInWithEmail(params);
      setSession(next);
      setThinkLonger(next.settings.think_longer_default);
      await loadChats();
    } catch (err) {
      const msg =
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message: string }).message)
          : friendlyErrorMessage('AUTH_ERROR');
      setAuthError(msg);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignUp = async (params: {
    email: string;
    password: string;
    displayName: string;
  }) => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const next = await backend.signUpWithEmail(params);
      setSession(next);
      setThinkLonger(next.settings.think_longer_default);
      await loadChats();
    } catch (err) {
      const msg =
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message: string }).message)
          : friendlyErrorMessage('AUTH_ERROR');
      setAuthError(msg);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const result = await backend.signInWithGoogle({
        isDesktop: env.isDesktop,
        redirectTo: env.oauthRedirectUrl,
      });
      if (result.pendingExternalBrowser) {
        setWaitingForBrowser(true);
      } else if (result.session) {
        setSession(result.session);
        setThinkLonger(result.session.settings.think_longer_default);
        await loadChats();
      }
    } catch (err) {
      const msg =
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message: string }).message)
          : 'Google sign-in could not be started.';
      setAuthError(msg);
    } finally {
      setAuthLoading(false);
    }
  };

  if (booting) {
    return (
      <div className="kz-boot" role="status" aria-live="polite">
        <div className="kz-spinner" aria-hidden="true" />
        <span>Loading Kaizen…</span>
      </div>
    );
  }

  if (!session) {
    return (
      <>
        <OfflineBanner visible={isOffline} />
        <AuthScreen
          mode={backend.mode}
          isDesktop={env.isDesktop}
          isOffline={isOffline}
          isLoading={authLoading}
          waitingForBrowser={waitingForBrowser}
          error={authError}
          onClearError={() => setAuthError(null)}
          onCancelBrowserWait={() => setWaitingForBrowser(false)}
          onSignIn={handleSignIn}
          onSignUp={handleSignUp}
          onGoogleSignIn={handleGoogleSignIn}
        />
      </>
    );
  }

  const activeChat = mergedChats.find((c) => c.id === activeChatId) ?? null;
  const showWelcome = !activeChatId || (!messagesLoading && messages.length === 0);

  const composerElement = (
    <Composer
      value={draft}
      onChange={handleDraftChange}
      onSend={() => void handleSend()}
      onStop={handleStop}
      isStreaming={isStreamActive}
      isUploading={isUploadingAttachments}
      isOffline={isOffline}
      thinkLonger={thinkLonger}
      onToggleThinkLonger={handleToggleThinkLonger}
      rateLimit={rateLimit}
      attachments={attachments}
      onAddAttachment={addAttachment}
      onRemoveAttachment={removeAttachment}
      onClearDraft={() => {
        handleDraftChange('');
        clearAttachments();
      }}
      autoFocus={showWelcome}
    />
  );

  return (
    <div className="kz-shell">
      <Sidebar
        chats={mergedChats}
        deletedChats={workspaceState.deletedChats}
        activeChatId={activeChatId}
        streamingChatId={streamingChatId}
        pinnedChatIds={pinnedChatIds}
        archivedChatIds={archivedChatIds}
        unreadChatIds={unreadChatIds}
        folders={workspaceState.folders}
        chatFolderMap={workspaceState.chatFolderMap}
        activeFolderId={activeFolderId}
        projects={workspaceState.projects}
        chatProjectMap={workspaceState.chatProjectMap}
        activeProjectId={activeProjectId}
        chatTagsMap={workspaceState.chatTagsMap}
        activeTag={activeTag}
        activeFilter={activeFilter}
        sidebarWidth={workspaceState.sidebarWidth}
        multiSelectMode={multiSelectMode}
        selectedChatIds={selectedChatIds}
        searchQuery={searchQuery}
        extraMatchedIds={messageMatchedIds}
        collapsed={sidebarCollapsed}
        isLoading={chatsLoading}
        user={session.user}
        theme={activeTheme}
        fileCount={indexedFiles.length}
        promptCount={workspaceState.savedPrompts.length}
        starredCount={starredList.length}
        searchInputRef={searchInputRef}
        onNewChat={handleNewChat}
        onSelectChat={(id) => void handleSelectChat(id)}
        onSearchChange={setSearchQuery}
        onFilterChange={setActiveFilter}
        onTagFilterChange={setActiveTag}
        onResizeSidebar={handleResizeSidebar}
        onRenameChat={handleRenameChat}
        onDuplicateChat={(id) => void handleDuplicateChat(id)}
        onTogglePinChat={handleTogglePinChat}
        onToggleArchiveChat={handleToggleArchiveChat}
        onToggleUnreadChat={handleToggleUnreadChat}
        onAddChatTag={handleAddChatTag}
        onRemoveChatTag={handleRemoveChatTag}
        onCreateFolder={handleCreateFolder}
        onRenameFolder={handleRenameFolder}
        onToggleFolderCollapse={handleToggleFolderCollapse}
        onDeleteFolder={handleDeleteFolder}
        onSelectFolder={setActiveFolderId}
        onAssignChatFolder={handleAssignChatFolder}
        onCreateProject={handleCreateProject}
        onRenameProject={handleRenameProject}
        onToggleProjectCollapse={handleToggleProjectCollapse}
        onDeleteProject={handleDeleteProject}
        onSelectProject={setActiveProjectId}
        onAssignChatProject={handleAssignChatProject}
        onToggleMultiSelect={handleToggleMultiSelect}
        onToggleSelectChat={handleToggleSelectChat}
        onSelectAllChats={(ids) => setSelectedChatIds(new Set(ids))}
        onClearSelectedChats={() => setSelectedChatIds(new Set())}
        onBulkPin={handleBulkPin}
        onBulkArchive={handleBulkArchive}
        onBulkMoveProject={handleBulkMoveProject}
        onBulkMoveFolder={handleBulkMoveFolder}
        onBulkDelete={handleBulkDelete}
        onSoftDeleteChat={handleSoftDeleteChat}
        onRestoreChat={handleRestoreChat}
        onEmptyTrash={() => void handleEmptyTrash()}
        onRequestDeleteChat={setPendingDeleteChat}
        onToggleCollapse={handleToggleSidebar}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenCommandPalette={() => setPaletteOpen(true)}
        onOpenHub={(tab) => {
          setHubTab(tab);
          setHubOpen(true);
        }}
        onSetTheme={handleSetThemeQuick}
        onSignOut={() => {
          void backend.signOut().then(() => setSession(null));
        }}
      />

      <main className="kz-main">
        <TopBar
          sidebarCollapsed={sidebarCollapsed}
          chatTitle={showWelcome ? null : activeChat?.title ?? null}
          mockMode={backend.mode === 'mock'}
          onExpandSidebar={handleToggleSidebar}
          onOpenSettings={() => setSettingsOpen(true)}
        />

        <OfflineBanner visible={isOffline} />

        {messagesLoading ? (
          <div className="kz-boot" role="status" aria-live="polite">
            <div className="kz-spinner" aria-hidden="true" />
            <span>Loading conversation…</span>
          </div>
        ) : showWelcome ? (
          <WelcomeScreen
            displayName={session.user.display_name}
            isOffline={isOffline}
            disabled={Boolean(rateLimit) || isStreamActive}
            onSelectPrompt={(p) => void handleSelectStarterPrompt(p)}
            composer={composerElement}
          />
        ) : (
          <>
            <ChatView
              messages={messages}
              streamingMessageId={streamingMessageId}
              isPendingStream={pendingStream}
              isOffline={isOffline}
              userDisplayName={session.user.display_name || 'You'}
              messageFeedback={workspaceState.messageFeedback}
              starredMessageIds={starredMessageIds}
              onStop={handleStop}
              onRegenerate={() => void handleRegenerate()}
              onCopyMessage={handleCopyMessage}
              onFeedback={handleMessageFeedback}
              onToggleStarMessage={handleToggleStarMessage}
            />
            <div className="kz-composer-dock">{composerElement}</div>
          </>
        )}
      </main>

      <SettingsDialog
        open={settingsOpen}
        user={session.user}
        settings={session.settings}
        onClose={() => setSettingsOpen(false)}
        onSaveTheme={async (theme) => {
          applyTheme(theme);
          const updated = await backend.updateSettings({ theme });
          setSession((cur) => (cur ? { ...cur, settings: updated } : null));
        }}
        onSaveProfile={async (displayName) => {
          const updated = await backend.updateDisplayName(displayName);
          setSession((cur) => (cur ? { ...cur, user: updated } : null));
        }}
        onSaveInstructions={async (custom_instructions) => {
          const updated = await backend.updateSettings({ custom_instructions });
          setSession((cur) => (cur ? { ...cur, settings: updated } : null));
        }}
        onSignOut={async () => {
          await backend.signOut();
          setSession(null);
        }}
        onDeleteAllChats={async () => {
          await backend.deleteAllChats();
          cancelActiveStream(false);
          setChats([]);
          setMessages([]);
          setActiveChatId(null);
          mutateWorkspace((prev) => ({
            ...prev,
            pinnedChatIds: [],
            chatProjectMap: {},
            drafts: {},
          }));
        }}
        onDeleteAccount={async () => {
          const uid = session.user.id;
          await backend.deleteAccount();
          clearWorkspaceState(uid);
          setSession(null);
        }}
      />

      <CommandPalette
        open={paletteOpen}
        chats={mergedChats.filter((c) => !workspaceState.deletedChats[c.id])}
        savedPrompts={workspaceState.savedPrompts}
        theme={activeTheme}
        onClose={() => setPaletteOpen(false)}
        onNewChat={handleNewChat}
        onSelectChat={(id) => void handleSelectChat(id)}
        onToggleSidebar={handleToggleSidebar}
        onToggleMultiSelect={handleToggleMultiSelect}
        onSetTheme={handleSetThemeQuick}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenHub={(tab) => {
          setHubTab(tab);
          setHubOpen(true);
        }}
        onUsePrompt={(body) => handleDraftChange(draft ? `${draft}\n\n${body}` : body)}
      />

      <WorkspaceHubDialog
        open={hubOpen}
        tab={hubTab}
        files={indexedFiles}
        savedPrompts={workspaceState.savedPrompts}
        starredMessages={starredList}
        onTabChange={setHubTab}
        onClose={() => setHubOpen(false)}
        onOpenChat={(id) => void handleSelectChat(id)}
        onUsePrompt={(body) => handleDraftChange(draft ? `${draft}\n\n${body}` : body)}
        onCreatePrompt={handleCreatePrompt}
        onUpdatePrompt={handleUpdatePrompt}
        onDeletePrompt={handleDeletePrompt}
        onUnstarMessage={(messageId) => {
          mutateWorkspace((prev) => {
            const next = { ...prev.starredMessages };
            delete next[messageId];
            return { ...prev, starredMessages: next };
          });
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingDeleteChat)}
        title="Delete chat?"
        description={`Delete “${pendingDeleteChat?.title ?? 'this chat'}”? This cannot be undone.`}
        confirmLabel="Delete"
        destructive
        busy={deletingChat}
        onCancel={() => setPendingDeleteChat(null)}
        onConfirm={() => void handleConfirmDeleteChat()}
      />

      {toast ? (
        <Squircle cornerRadius={10} className="kz-toast" role="status" aria-live="polite">
          {toast}
        </Squircle>
      ) : null}
    </div>
  );
};
