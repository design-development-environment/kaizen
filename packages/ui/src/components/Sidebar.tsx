import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Bookmark,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Circle,
  Command,
  Copy,
  FileText,
  Folder,
  FolderPlus,
  LogOut,
  Monitor,
  Moon,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Pin,
  PinOff,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Square,
  Star,
  Sun,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { filterChats, groupChatsByDate } from '../lib/chatGroups';
import {
  clampSidebarWidth,
  DEFAULT_SIDEBAR_WIDTH,
  MAX_SIDEBAR_WIDTH,
  MIN_SIDEBAR_WIDTH,
  type DeletedChatEntry,
  type FolderSummary,
  type ProjectSummary,
  type SidebarFilter,
} from '../lib/localWorkspace';
import type { ChatSummary, ThemeMode, UserProfile } from '../types';
import { BrandMark } from './BrandMark';
import type { HubTab } from './CommandPalette';
import { Squircle } from './Squircle';

export interface SidebarProps {
  chats: ChatSummary[];
  deletedChats?: Record<string, DeletedChatEntry>;
  activeChatId: string | null;
  streamingChatId?: string | null;
  pinnedChatIds?: ReadonlySet<string>;
  archivedChatIds?: ReadonlySet<string>;
  unreadChatIds?: ReadonlySet<string>;
  folders?: FolderSummary[];
  chatFolderMap?: Record<string, string>;
  activeFolderId?: string | null;
  projects?: ProjectSummary[];
  chatProjectMap?: Record<string, string>;
  activeProjectId?: string | null;
  chatTagsMap?: Record<string, string[]>;
  activeTag?: string | null;
  activeFilter?: SidebarFilter;
  sidebarWidth?: number;
  multiSelectMode?: boolean;
  selectedChatIds?: ReadonlySet<string>;
  searchQuery: string;
  extraMatchedIds?: ReadonlySet<string>;
  collapsed: boolean;
  isLoading: boolean;
  user: UserProfile;
  theme?: ThemeMode;
  fileCount?: number;
  promptCount?: number;
  starredCount?: number;
  searchInputRef?: React.RefObject<HTMLInputElement | null>;
  onNewChat: () => void;
  onSelectChat: (chatId: string) => void;
  onSearchChange: (value: string) => void;
  onFilterChange?: (filter: SidebarFilter) => void;
  onTagFilterChange?: (tag: string | null) => void;
  onResizeSidebar?: (width: number) => void;
  onRenameChat: (chatId: string, title: string) => Promise<void>;
  onDuplicateChat?: (chatId: string) => void;
  onTogglePinChat?: (chatId: string) => void;
  onToggleArchiveChat?: (chatId: string) => void;
  onToggleUnreadChat?: (chatId: string) => void;
  onAddChatTag?: (chatId: string, tag: string) => void;
  onRemoveChatTag?: (chatId: string, tag: string) => void;
  onCreateFolder?: (name: string) => void;
  onRenameFolder?: (folderId: string, name: string) => void;
  onToggleFolderCollapse?: (folderId: string) => void;
  onDeleteFolder?: (folderId: string) => void;
  onSelectFolder?: (folderId: string | null) => void;
  onAssignChatFolder?: (chatId: string, folderId: string | null) => void;
  onCreateProject?: (name: string) => void;
  onRenameProject?: (projectId: string, name: string) => void;
  onToggleProjectCollapse?: (projectId: string) => void;
  onDeleteProject?: (projectId: string) => void;
  onSelectProject?: (projectId: string | null) => void;
  onAssignChatProject?: (chatId: string, projectId: string | null) => void;
  onToggleMultiSelect?: () => void;
  onToggleSelectChat?: (chatId: string) => void;
  onSelectAllChats?: (chatIds: string[]) => void;
  onClearSelectedChats?: () => void;
  onBulkPin?: (chatIds: string[]) => void;
  onBulkArchive?: (chatIds: string[], archive: boolean) => void;
  onBulkMoveProject?: (chatIds: string[], projectId: string | null) => void;
  onBulkMoveFolder?: (chatIds: string[], folderId: string | null) => void;
  onBulkDelete?: (chatIds: string[]) => void;
  onSoftDeleteChat?: (chat: ChatSummary) => void;
  onRestoreChat?: (chatId: string) => void;
  onEmptyTrash?: () => void;
  onRequestDeleteChat: (chat: ChatSummary) => void;
  onToggleCollapse: () => void;
  onOpenSettings: () => void;
  onOpenCommandPalette?: () => void;
  onOpenHub?: (tab: HubTab) => void;
  onSetTheme?: (theme: ThemeMode) => void;
  onSignOut?: () => void;
}

interface ContextMenuState {
  chat: ChatSummary;
  x: number;
  y: number;
  isTrash: boolean;
}

export const Sidebar: React.FC<SidebarProps> = ({
  chats,
  deletedChats = {},
  activeChatId,
  streamingChatId = null,
  pinnedChatIds,
  archivedChatIds,
  unreadChatIds,
  folders = [],
  chatFolderMap = {},
  activeFolderId = null,
  projects = [],
  chatProjectMap = {},
  activeProjectId = null,
  chatTagsMap = {},
  activeTag = null,
  activeFilter = 'all',
  sidebarWidth = DEFAULT_SIDEBAR_WIDTH,
  multiSelectMode = false,
  selectedChatIds,
  searchQuery,
  extraMatchedIds,
  collapsed,
  isLoading,
  user,
  theme = 'system',
  fileCount = 0,
  promptCount = 0,
  starredCount = 0,
  searchInputRef,
  onNewChat,
  onSelectChat,
  onSearchChange,
  onFilterChange,
  onTagFilterChange,
  onResizeSidebar,
  onRenameChat,
  onDuplicateChat,
  onTogglePinChat,
  onToggleArchiveChat,
  onToggleUnreadChat,
  onAddChatTag,
  onRemoveChatTag,
  onCreateFolder,
  onRenameFolder,
  onToggleFolderCollapse,
  onDeleteFolder,
  onSelectFolder,
  onAssignChatFolder,
  onCreateProject,
  onRenameProject,
  onToggleProjectCollapse,
  onDeleteProject,
  onSelectProject,
  onAssignChatProject,
  onToggleMultiSelect,
  onToggleSelectChat,
  onSelectAllChats,
  onClearSelectedChats,
  onBulkPin,
  onBulkArchive,
  onBulkMoveProject,
  onBulkMoveFolder,
  onBulkDelete,
  onSoftDeleteChat,
  onRestoreChat,
  onEmptyTrash,
  onRequestDeleteChat,
  onToggleCollapse,
  onOpenSettings,
  onOpenCommandPalette,
  onOpenHub,
  onSetTheme,
  onSignOut,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [addingProject, setAddingProject] = useState(false);
  const [projectDraft, setProjectDraft] = useState('');
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [editingProjectDraft, setEditingProjectDraft] = useState('');
  const [addingFolder, setAddingFolder] = useState(false);
  const [folderDraft, setFolderDraft] = useState('');
  const [editingFolderId, setEditingFolderId] = useState<string | null>(null);
  const [editingFolderDraft, setEditingFolderDraft] = useState('');
  const [clearingSearch, setClearingSearch] = useState(false);
  const [dragChatId, setDragChatId] = useState<string | null>(null);
  const [dropTargetKey, setDropTargetKey] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [tagDraft, setTagDraft] = useState('');
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);

  const renameRef = useRef<HTMLInputElement | null>(null);
  const projectInputRef = useRef<HTMLInputElement | null>(null);
  const projectCommittedRef = useRef(false);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const folderCommittedRef = useRef(false);
  const contextMenuRef = useRef<HTMLElement | null>(null);
  const profileWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (editingId) {
      renameRef.current?.focus();
      renameRef.current?.select();
    }
  }, [editingId]);

  useEffect(() => {
    if (addingProject) {
      projectCommittedRef.current = false;
      projectInputRef.current?.focus();
    }
  }, [addingProject]);

  useEffect(() => {
    if (addingFolder) {
      folderCommittedRef.current = false;
      folderInputRef.current?.focus();
    }
  }, [addingFolder]);

  useEffect(() => {
    if (!contextMenu) return;
    const onPointerDown = (e: MouseEvent) => {
      if (!contextMenuRef.current?.contains(e.target as Node)) {
        setContextMenu(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [contextMenu]);

  useEffect(() => {
    if (!profileMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (!profileWrapRef.current?.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setProfileMenuOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [profileMenuOpen]);

  const trashList = useMemo(
    () =>
      Object.values(deletedChats)
        .sort((a, b) => new Date(b.deletedAt).getTime() - new Date(a.deletedAt).getTime())
        .map((d) => d.chat),
    [deletedChats],
  );

  const liveChats = useMemo(
    () => chats.filter((c) => !deletedChats[c.id]),
    [chats, deletedChats],
  );

  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const chat of liveChats) {
      for (const tag of chatTagsMap[chat.id] ?? []) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([tag]) => tag);
  }, [liveChats, chatTagsMap]);

  const filtered = useMemo(() => {
    let pool = activeFilter === 'trash' ? trashList : liveChats;

    if (activeFilter === 'archived') {
      pool = pool.filter((c) => archivedChatIds?.has(c.id));
    } else if (activeFilter !== 'trash') {
      pool = pool.filter((c) => !archivedChatIds?.has(c.id));
      if (activeFilter === 'pinned') {
        pool = pool.filter((c) => pinnedChatIds?.has(c.id));
      } else if (activeFilter === 'unread') {
        pool = pool.filter((c) => unreadChatIds?.has(c.id));
      }
    }

    if (activeFilter !== 'trash') {
      if (activeProjectId) {
        pool = pool.filter((c) => chatProjectMap[c.id] === activeProjectId);
      }
      if (activeFolderId) {
        pool = pool.filter((c) => chatFolderMap[c.id] === activeFolderId);
      }
      if (activeTag) {
        pool = pool.filter((c) => (chatTagsMap[c.id] ?? []).includes(activeTag));
      }
    }

    return filterChats(pool, searchQuery, extraMatchedIds, chatTagsMap);
  }, [
    activeFilter,
    trashList,
    liveChats,
    archivedChatIds,
    pinnedChatIds,
    unreadChatIds,
    activeProjectId,
    activeFolderId,
    activeTag,
    chatProjectMap,
    chatFolderMap,
    chatTagsMap,
    searchQuery,
    extraMatchedIds,
  ]);

  const { pinnedChats, groups } = useMemo(() => {
    if (activeFilter === 'archived' || activeFilter === 'trash') {
      return {
        pinnedChats: [] as ChatSummary[],
        groups:
          filtered.length > 0
            ? [
                {
                  label: activeFilter === 'trash' ? 'Recently deleted' : 'Archived',
                  items: filtered,
                },
              ]
            : [],
      };
    }
    const pinned: ChatSummary[] = [];
    const rest: ChatSummary[] = [];
    for (const chat of filtered) {
      if (pinnedChatIds?.has(chat.id)) {
        pinned.push(chat);
      } else {
        rest.push(chat);
      }
    }
    return {
      pinnedChats: pinned.sort(
        (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime(),
      ),
      groups: groupChatsByDate(rest, new Date(), { includeLastWeek: true }),
    };
  }, [filtered, pinnedChatIds, activeFilter]);

  const commitRename = async () => {
    if (!editingId) return;
    const trimmed = draftTitle.trim();
    const targetId = editingId;
    setEditingId(null);
    if (trimmed) {
      await onRenameChat(targetId, trimmed);
    }
  };

  const commitCreateProject = () => {
    if (projectCommittedRef.current) return;
    projectCommittedRef.current = true;
    const trimmed = projectDraft.trim();
    setAddingProject(false);
    setProjectDraft('');
    if (trimmed && onCreateProject) {
      onCreateProject(trimmed.slice(0, 48));
    }
  };

  const commitRenameProject = () => {
    if (!editingProjectId) return;
    const trimmed = editingProjectDraft.trim();
    const id = editingProjectId;
    setEditingProjectId(null);
    if (trimmed && onRenameProject) {
      onRenameProject(id, trimmed.slice(0, 48));
    }
  };

  const commitCreateFolder = () => {
    if (folderCommittedRef.current) return;
    folderCommittedRef.current = true;
    const trimmed = folderDraft.trim();
    setAddingFolder(false);
    setFolderDraft('');
    if (trimmed && onCreateFolder) {
      onCreateFolder(trimmed.slice(0, 48));
    }
  };

  const commitRenameFolder = () => {
    if (!editingFolderId) return;
    const trimmed = editingFolderDraft.trim();
    const id = editingFolderId;
    setEditingFolderId(null);
    if (trimmed && onRenameFolder) {
      onRenameFolder(id, trimmed.slice(0, 48));
    }
  };

  const handleClearSearch = () => {
    setClearingSearch(true);
    setTimeout(() => {
      onSearchChange('');
      setClearingSearch(false);
      searchInputRef?.current?.focus();
    }, 120);
  };

  const handleResizePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (collapsed || !onResizeSidebar) return;
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = sidebarWidth;
    const onMove = (moveEvent: PointerEvent) => {
      onResizeSidebar(clampSidebarWidth(startWidth + (moveEvent.clientX - startX)));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const openContextMenu = (
    e: React.MouseEvent,
    chat: ChatSummary,
    isTrash: boolean,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setTagDraft('');
    const x = Math.min(e.clientX, (typeof window !== 'undefined' ? window.innerWidth : 1024) - 230);
    const y = Math.min(e.clientY, (typeof window !== 'undefined' ? window.innerHeight : 768) - 340);
    setContextMenu({ chat, x: Math.max(8, x), y: Math.max(8, y), isTrash });
  };

  const selectedIdsArray = useMemo(
    () => Array.from(selectedChatIds ?? []),
    [selectedChatIds],
  );
  const unreadCount = useMemo(
    () => liveChats.filter((c) => unreadChatIds?.has(c.id)).length,
    [liveChats, unreadChatIds],
  );
  const archivedCount = useMemo(
    () => liveChats.filter((c) => archivedChatIds?.has(c.id)).length,
    [liveChats, archivedChatIds],
  );

  const initial = (user.display_name || user.email || 'K').trim().charAt(0).toUpperCase();
  const hasAnyRows = pinnedChats.length > 0 || groups.length > 0;
  const sidebarStyle: React.CSSProperties | undefined = !collapsed
    ? { width: `${sidebarWidth}px`, minWidth: `${sidebarWidth}px` }
    : undefined;

  const renderChatRow = (chat: ChatSummary) => {
    const isActive = chat.id === activeChatId;
    const isEditing = editingId === chat.id;
    const isPinned = pinnedChatIds?.has(chat.id) ?? false;
    const isUnread = unreadChatIds?.has(chat.id) ?? false;
    const isGenerating = streamingChatId === chat.id;
    const isTrash = activeFilter === 'trash';
    const isSelected = selectedChatIds?.has(chat.id) ?? false;
    const rowInitial = (chat.title || 'C').trim().charAt(0).toUpperCase();
    const tags = chatTagsMap[chat.id] ?? [];

    return (
      <Squircle
        key={chat.id}
        cornerRadius={12}
        className={`kz-chat-row${isActive ? ' is-active' : ''}${isSelected ? ' is-selected' : ''}${dragChatId === chat.id ? ' is-dragging' : ''}`}
        draggable={!collapsed && !isEditing && !isTrash}
        onDragStart={(e) => {
          setDragChatId(chat.id);
          e.dataTransfer.setData('text/kaizen-chat-id', chat.id);
          e.dataTransfer.effectAllowed = 'move';
        }}
        onDragEnd={() => {
          setDragChatId(null);
          setDropTargetKey(null);
        }}
        onContextMenu={(e) => openContextMenu(e, chat, isTrash)}
      >
        {isEditing ? (
          <input
            ref={renameRef}
            className="kz-rename-input"
            value={draftTitle}
            aria-label="Rename chat"
            maxLength={120}
            onChange={(e) => setDraftTitle(e.target.value)}
            onBlur={() => void commitRename()}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void commitRename();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                setEditingId(null);
              }
            }}
          />
        ) : (
          <>
            {!collapsed && multiSelectMode && !isTrash ? (
              <button
                type="button"
                className="kz-select-checkbox"
                aria-label={`Select ${chat.title}`}
                aria-pressed={isSelected}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleSelectChat?.(chat.id);
                }}
              >
                {isSelected ? <CheckSquare size={15} /> : <Square size={15} />}
              </button>
            ) : null}

            <button
              type="button"
              className="kz-chat-select"
              onClick={() => {
                if (isTrash) {
                  onRestoreChat?.(chat.id);
                  return;
                }
                if (multiSelectMode) {
                  onToggleSelectChat?.(chat.id);
                  return;
                }
                onSelectChat(chat.id);
              }}
              aria-current={isActive ? 'page' : undefined}
              title={chat.title}
            >
              <span className="kz-chat-avatar" aria-hidden="true">
                {rowInitial}
                {isGenerating ? <span className="kz-generating-dot" /> : null}
                {!isGenerating && isUnread ? (
                  <span className="kz-unread-dot" aria-label="Unread" />
                ) : null}
              </span>
              {!collapsed ? (
                <span className="kz-chat-info">
                  <span className={`kz-chat-title${isUnread ? ' is-unread' : ''}`}>
                    {chat.title}
                  </span>
                  {isGenerating ? (
                    <span className="kz-chat-subtitle">Thinking…</span>
                  ) : tags.length > 0 ? (
                    <span className="kz-chat-tag-preview">
                      {tags.slice(0, 2).map((tag) => (
                        <span key={tag} className="kz-mini-tag">
                          #{tag}
                        </span>
                      ))}
                      {tags.length > 2 ? (
                        <span className="kz-mini-tag">+{tags.length - 2}</span>
                      ) : null}
                    </span>
                  ) : null}
                </span>
              ) : null}
            </button>

            {!collapsed && !multiSelectMode ? (
              <div className="kz-chat-row-actions">
                {isTrash ? (
                  <>
                    <Squircle
                      as="button"
                      type="button"
                      inline
                      cornerRadius={6}
                      className="kz-row-icon-btn"
                      aria-label={`Restore ${chat.title}`}
                      title="Restore"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRestoreChat?.(chat.id);
                      }}
                    >
                      <RotateCcw size={13} />
                    </Squircle>
                    <Squircle
                      as="button"
                      type="button"
                      inline
                      cornerRadius={6}
                      className="kz-row-icon-btn is-danger"
                      aria-label={`Delete ${chat.title} permanently`}
                      title="Delete permanently"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRequestDeleteChat(chat);
                      }}
                    >
                      <Trash2 size={13} />
                    </Squircle>
                  </>
                ) : (
                  <>
                    {onTogglePinChat ? (
                      <Squircle
                        as="button"
                        type="button"
                        inline
                        cornerRadius={6}
                        className={`kz-row-icon-btn${isPinned ? ' is-pinned' : ''}`}
                        aria-label={isPinned ? `Unpin ${chat.title}` : `Pin ${chat.title}`}
                        title={isPinned ? 'Unpin' : 'Pin'}
                        onClick={(e) => {
                          e.stopPropagation();
                          onTogglePinChat(chat.id);
                        }}
                      >
                        {isPinned ? <PinOff size={13} /> : <Pin size={13} />}
                      </Squircle>
                    ) : null}
                    <Squircle
                      as="button"
                      type="button"
                      inline
                      cornerRadius={6}
                      className="kz-row-icon-btn"
                      aria-label={`Rename ${chat.title}`}
                      title="Rename"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingId(chat.id);
                        setDraftTitle(chat.title);
                      }}
                    >
                      <Pencil size={13} />
                    </Squircle>
                    <Squircle
                      as="button"
                      type="button"
                      inline
                      cornerRadius={6}
                      className="kz-row-icon-btn"
                      aria-label={`More actions for ${chat.title}`}
                      title="More actions"
                      onClick={(e) => openContextMenu(e, chat, false)}
                    >
                      <MoreHorizontal size={13} />
                    </Squircle>
                  </>
                )}
              </div>
            ) : null}
          </>
        )}
      </Squircle>
    );
  };

  return (
    <>
      {!collapsed ? (
        <div
          className="kz-sidebar-backdrop"
          aria-hidden="true"
          onClick={onToggleCollapse}
        />
      ) : null}
      <aside
        className={`kz-sidebar${collapsed ? ' is-collapsed' : ''}`}
        style={sidebarStyle}
        aria-label="Conversations sidebar"
      >
        <div className="kz-sidebar-top">
          <div className="kz-sidebar-brand">
            <BrandMark size={26} />
            {!collapsed ? <span>Kaizen</span> : null}
          </div>
          <div className="kz-sidebar-top-btns">
            {!collapsed && onToggleMultiSelect ? (
              <Squircle
                as="button"
                type="button"
                inline
                cornerRadius={8}
                className={`kz-icon-btn kz-tap${multiSelectMode ? ' is-active' : ''}`}
                aria-label="Toggle multi-select"
                aria-pressed={multiSelectMode}
                title="Select chats"
                onClick={onToggleMultiSelect}
              >
                <CheckSquare size={15} />
              </Squircle>
            ) : null}
            <Squircle
              as="button"
              type="button"
              inline
              cornerRadius={8}
              className="kz-icon-btn kz-tap"
              onClick={onToggleCollapse}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
            </Squircle>
          </div>
        </div>

        <div className="kz-sidebar-actions">
          <Squircle
            as="button"
            type="button"
            cornerRadius={14}
            className="kz-btn kz-new-chat-btn"
            onClick={onNewChat}
            aria-label="New chat"
            title="New chat (Cmd/Ctrl+N)"
          >
            <Plus size={16} />
            {!collapsed ? <span>New chat</span> : null}
          </Squircle>

          {!collapsed ? (
            <>
              <div className="kz-search-wrap">
                <Search size={15} className="kz-search-icon" aria-hidden="true" />
                <Squircle
                  cornerRadius={14}
                  borderColor="var(--color-border)"
                  className="kz-input-shell kz-input-shell-sidebar"
                  style={{ width: '100%' }}
                >
                  <input
                    ref={searchInputRef}
                    type="search"
                    className={`kz-search-input${clearingSearch ? ' is-clearing' : ''}`}
                    placeholder="Search chats or #tags"
                    aria-label="Search chats"
                    value={searchQuery}
                    onChange={(e) => onSearchChange(e.target.value)}
                  />
                </Squircle>
                {searchQuery ? (
                  <button
                    type="button"
                    className="kz-search-clear"
                    aria-label="Clear search"
                    onClick={handleClearSearch}
                  >
                    <X size={13} />
                  </button>
                ) : onOpenCommandPalette ? (
                  <button
                    type="button"
                    className="kz-search-kbd"
                    aria-label="Open command palette"
                    title="Command palette (Ctrl+K)"
                    onClick={onOpenCommandPalette}
                  >
                    <Command size={11} />
                    <span>K</span>
                  </button>
                ) : null}
              </div>

              {onOpenHub ? (
                <div className="kz-sidebar-shortcuts" aria-label="Workspace library shortcuts">
                  <button
                    type="button"
                    className="kz-shortcut-btn"
                    aria-label="File library"
                    onClick={() => onOpenHub('files')}
                  >
                    <FileText size={13} />
                    <span>Files</span>
                    {fileCount > 0 ? <span className="kz-count-badge">{fileCount}</span> : null}
                  </button>
                  <button
                    type="button"
                    className="kz-shortcut-btn"
                    aria-label="Saved prompts"
                    onClick={() => onOpenHub('prompts')}
                  >
                    <Bookmark size={13} />
                    <span>Prompts</span>
                    {promptCount > 0 ? <span className="kz-count-badge">{promptCount}</span> : null}
                  </button>
                  <button
                    type="button"
                    className="kz-shortcut-btn"
                    aria-label="Starred messages"
                    onClick={() => onOpenHub('starred')}
                  >
                    <Star size={13} />
                    <span>Starred</span>
                    {starredCount > 0 ? <span className="kz-count-badge">{starredCount}</span> : null}
                  </button>
                </div>
              ) : null}

              {onFilterChange ? (
                <div className="kz-filter-pills" role="tablist" aria-label="Filter chats">
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'pinned', label: 'Pinned' },
                      { id: 'unread', label: unreadCount > 0 ? `Unread (${unreadCount})` : 'Unread' },
                      {
                        id: 'archived',
                        label: archivedCount > 0 ? `Archived (${archivedCount})` : 'Archived',
                      },
                      {
                        id: 'trash',
                        label: trashList.length > 0 ? `Trash (${trashList.length})` : 'Trash',
                      },
                    ] as Array<{ id: SidebarFilter; label: string }>
                  ).map((pill) => (
                    <button
                      key={pill.id}
                      type="button"
                      role="tab"
                      aria-selected={activeFilter === pill.id}
                      className={`kz-filter-pill${activeFilter === pill.id ? ' is-active' : ''}`}
                      onClick={() => onFilterChange(pill.id)}
                    >
                      {pill.label}
                    </button>
                  ))}
                </div>
              ) : null}

              {allTags.length > 0 && onTagFilterChange && activeFilter !== 'trash' ? (
                <div className="kz-tag-filter-row" aria-label="Filter by tag">
                  {allTags.slice(0, 8).map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      className={`kz-tag-pill${activeTag === tag ? ' is-active' : ''}`}
                      aria-pressed={activeTag === tag}
                      onClick={() => onTagFilterChange(activeTag === tag ? null : tag)}
                    >
                      #{tag}
                    </button>
                  ))}
                </div>
              ) : null}
            </>
          ) : (
            <Squircle
              as="button"
              type="button"
              inline
              cornerRadius={12}
              className="kz-icon-btn kz-tap"
              style={{ width: '100%' }}
              aria-label="Search chats"
              title="Search chats (Cmd/Ctrl+K)"
              onClick={() => {
                if (onOpenCommandPalette) onOpenCommandPalette();
                else {
                  onToggleCollapse();
                  setTimeout(() => searchInputRef?.current?.focus(), 60);
                }
              }}
            >
              <Search size={16} />
            </Squircle>
          )}
        </div>

        {!collapsed && multiSelectMode && activeFilter !== 'trash' ? (
          <Squircle cornerRadius={12} borderColor="var(--color-border)" className="kz-bulk-bar">
            <div className="kz-bulk-top">
              <span className="kz-bulk-count">{selectedIdsArray.length} selected</span>
              <div className="kz-bulk-links">
                <button
                  type="button"
                  className="kz-bulk-link"
                  onClick={() => onSelectAllChats?.(filtered.map((c) => c.id))}
                >
                  All
                </button>
                <button
                  type="button"
                  className="kz-bulk-link"
                  onClick={() => onClearSelectedChats?.()}
                >
                  Clear
                </button>
              </div>
            </div>
            {selectedIdsArray.length > 0 ? (
              <div className="kz-bulk-actions">
                <button
                  type="button"
                  className="kz-bulk-btn"
                  title="Pin selected"
                  onClick={() => onBulkPin?.(selectedIdsArray)}
                >
                  <Pin size={12} />
                  <span>Pin</span>
                </button>
                <button
                  type="button"
                  className="kz-bulk-btn"
                  title={activeFilter === 'archived' ? 'Unarchive selected' : 'Archive selected'}
                  onClick={() => onBulkArchive?.(selectedIdsArray, activeFilter !== 'archived')}
                >
                  {activeFilter === 'archived' ? (
                    <ArchiveRestore size={12} />
                  ) : (
                    <Archive size={12} />
                  )}
                  <span>{activeFilter === 'archived' ? 'Restore' : 'Archive'}</span>
                </button>
                <button
                  type="button"
                  className="kz-bulk-btn is-danger"
                  title="Move selected to Trash"
                  onClick={() => onBulkDelete?.(selectedIdsArray)}
                >
                  <Trash2 size={12} />
                  <span>Trash</span>
                </button>
                {projects.length > 0 && onBulkMoveProject ? (
                  <select
                    className="kz-project-assign"
                    aria-label="Move selected to project"
                    value=""
                    onChange={(e) => {
                      const val = e.target.value;
                      onBulkMoveProject(selectedIdsArray, val === '__none__' ? null : val);
                    }}
                  >
                    <option value="">Project…</option>
                    <option value="__none__">Remove project</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                ) : null}
                {folders.length > 0 && onBulkMoveFolder ? (
                  <select
                    className="kz-project-assign"
                    aria-label="Move selected to folder"
                    value=""
                    onChange={(e) => {
                      const val = e.target.value;
                      onBulkMoveFolder(selectedIdsArray, val === '__none__' ? null : val);
                    }}
                  >
                    <option value="">Folder…</option>
                    <option value="__none__">Remove folder</option>
                    {folders.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                ) : null}
              </div>
            ) : null}
          </Squircle>
        ) : null}

        <nav className="kz-sidebar-list" aria-label="Chat history">
          {!collapsed && activeFilter !== 'trash' && onCreateFolder ? (
            <div className="kz-group kz-folders-group">
              <div className="kz-group-header">
                <span className="kz-group-label">Folders</span>
                <button
                  type="button"
                  className="kz-group-add-btn"
                  aria-label="New folder"
                  title="New folder"
                  onClick={() => setAddingFolder((prev) => !prev)}
                >
                  <FolderPlus size={14} />
                </button>
              </div>
              {addingFolder ? (
                <form
                  className="kz-project-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    commitCreateFolder();
                  }}
                >
                  <input
                    ref={folderInputRef}
                    className="kz-rename-input"
                    placeholder="Folder name"
                    aria-label="Folder name"
                    maxLength={48}
                    value={folderDraft}
                    onChange={(e) => setFolderDraft(e.target.value)}
                    onBlur={commitCreateFolder}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        e.preventDefault();
                        setAddingFolder(false);
                        setFolderDraft('');
                      }
                    }}
                  />
                </form>
              ) : null}
              {folders.length > 0 ? (
                <div className="kz-project-list">
                  {folders.map((folder) => {
                    const isSelected = activeFolderId === folder.id;
                    const isDrop = dropTargetKey === `folder:${folder.id}`;
                    const count = liveChats.filter((c) => chatFolderMap[c.id] === folder.id).length;
                    return (
                      <Squircle
                        key={folder.id}
                        cornerRadius={10}
                        className={`kz-project-item${isSelected ? ' is-active' : ''}${isDrop ? ' is-drop-target' : ''}`}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.dataTransfer.dropEffect = 'move';
                          setDropTargetKey(`folder:${folder.id}`);
                        }}
                        onDragLeave={() => setDropTargetKey((cur) => (cur === `folder:${folder.id}` ? null : cur))}
                        onDrop={(e) => {
                          e.preventDefault();
                          const droppedId = e.dataTransfer.getData('text/kaizen-chat-id') || dragChatId;
                          setDropTargetKey(null);
                          if (droppedId) onAssignChatFolder?.(droppedId, folder.id);
                        }}
                      >
                        {editingFolderId === folder.id ? (
                          <input
                            className="kz-rename-input"
                            value={editingFolderDraft}
                            aria-label="Rename folder"
                            autoFocus
                            maxLength={48}
                            onChange={(e) => setEditingFolderDraft(e.target.value)}
                            onBlur={commitRenameFolder}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                commitRenameFolder();
                              } else if (e.key === 'Escape') {
                                setEditingFolderId(null);
                              }
                            }}
                          />
                        ) : (
                          <>
                            <button
                              type="button"
                              className="kz-collapse-chevron"
                              aria-label={folder.collapsed ? `Expand ${folder.name}` : `Collapse ${folder.name}`}
                              onClick={() => onToggleFolderCollapse?.(folder.id)}
                            >
                              {folder.collapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
                            </button>
                            <button
                              type="button"
                              className="kz-project-select"
                              aria-pressed={isSelected}
                              onClick={() => onSelectFolder?.(isSelected ? null : folder.id)}
                            >
                              <span className="kz-project-folder" aria-hidden="true">
                                <Folder size={12} />
                              </span>
                              <span className="kz-project-name">{folder.name}</span>
                              {count > 0 ? <span className="kz-count-badge">{count}</span> : null}
                            </button>
                            {onRenameFolder ? (
                              <button
                                type="button"
                                className="kz-row-icon-btn"
                                aria-label={`Rename folder ${folder.name}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setEditingFolderId(folder.id);
                                  setEditingFolderDraft(folder.name);
                                }}
                              >
                                <Pencil size={11} />
                              </button>
                            ) : null}
                            {onDeleteFolder ? (
                              <button
                                type="button"
                                className="kz-row-icon-btn is-danger"
                                aria-label={`Delete folder ${folder.name}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onDeleteFolder(folder.id);
                                }}
                              >
                                <X size={12} />
                              </button>
                            ) : null}
                          </>
                        )}
                      </Squircle>
                    );
                  })}
                </div>
              ) : null}
            </div>
          ) : null}

          {!collapsed && activeFilter !== 'trash' && onCreateProject ? (
            <div className="kz-group kz-projects-group">
              <div className="kz-group-header">
                <span className="kz-group-label">Projects</span>
                <button
                  type="button"
                  className="kz-group-add-btn"
                  aria-label="New project"
                  title="New project"
                  onClick={() => setAddingProject((prev) => !prev)}
                >
                  <FolderPlus size={14} />
                </button>
              </div>

              {addingProject ? (
                <form
                  className="kz-project-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    commitCreateProject();
                  }}
                >
                  <input
                    ref={projectInputRef}
                    className="kz-rename-input"
                    placeholder="Project name"
                    aria-label="Project name"
                    maxLength={48}
                    value={projectDraft}
                    onChange={(e) => setProjectDraft(e.target.value)}
                    onBlur={commitCreateProject}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        e.preventDefault();
                        setAddingProject(false);
                        setProjectDraft('');
                      }
                    }}
                  />
                </form>
              ) : null}

              {projects.length > 0 ? (
                <div className="kz-project-list">
                  {activeProjectId ? (
                    <button
                      type="button"
                      className="kz-project-item"
                      onClick={() => onSelectProject?.(null)}
                    >
                      <span className="kz-project-badge">All</span>
                      <span className="kz-project-name">All chats</span>
                    </button>
                  ) : null}
                  {projects.map((project) => {
                    const isSelected = activeProjectId === project.id;
                    const isDrop = dropTargetKey === `project:${project.id}`;
                    const count = liveChats.filter((c) => chatProjectMap[c.id] === project.id).length;
                    return (
                      <Squircle
                        key={project.id}
                        cornerRadius={10}
                        className={`kz-project-item${isSelected ? ' is-active' : ''}${isDrop ? ' is-drop-target' : ''}`}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.dataTransfer.dropEffect = 'move';
                          setDropTargetKey(`project:${project.id}`);
                        }}
                        onDragLeave={() => setDropTargetKey((cur) => (cur === `project:${project.id}` ? null : cur))}
                        onDrop={(e) => {
                          e.preventDefault();
                          const droppedId = e.dataTransfer.getData('text/kaizen-chat-id') || dragChatId;
                          setDropTargetKey(null);
                          if (droppedId) onAssignChatProject?.(droppedId, project.id);
                        }}
                      >
                        {editingProjectId === project.id ? (
                          <input
                            className="kz-rename-input"
                            value={editingProjectDraft}
                            aria-label="Rename project"
                            autoFocus
                            maxLength={48}
                            onChange={(e) => setEditingProjectDraft(e.target.value)}
                            onBlur={commitRenameProject}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                commitRenameProject();
                              } else if (e.key === 'Escape') {
                                setEditingProjectId(null);
                              }
                            }}
                          />
                        ) : (
                          <>
                            <button
                              type="button"
                              className="kz-collapse-chevron"
                              aria-label={project.collapsed ? `Expand ${project.name}` : `Collapse ${project.name}`}
                              onClick={() => onToggleProjectCollapse?.(project.id)}
                            >
                              {project.collapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
                            </button>
                            <button
                              type="button"
                              className="kz-project-select"
                              aria-pressed={isSelected}
                              onClick={() =>
                                onSelectProject?.(isSelected ? null : project.id)
                              }
                            >
                              <span className="kz-project-folder" aria-hidden="true">
                                <Folder size={12} />
                              </span>
                              <span className="kz-project-name">{project.name}</span>
                              {count > 0 ? <span className="kz-count-badge">{count}</span> : null}
                            </button>
                            {onRenameProject ? (
                              <button
                                type="button"
                                className="kz-row-icon-btn"
                                aria-label={`Rename project ${project.name}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setEditingProjectId(project.id);
                                  setEditingProjectDraft(project.name);
                                }}
                              >
                                <Pencil size={11} />
                              </button>
                            ) : null}
                            {onDeleteProject ? (
                              <button
                                type="button"
                                className="kz-row-icon-btn is-danger"
                                aria-label={`Delete project ${project.name}`}
                                title="Delete project"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onDeleteProject(project.id);
                                }}
                              >
                                <X size={12} />
                              </button>
                            ) : null}
                          </>
                        )}
                      </Squircle>
                    );
                  })}
                </div>
              ) : null}
            </div>
          ) : null}

          {!collapsed && activeFilter === 'trash' && trashList.length > 0 && onEmptyTrash ? (
            <div className="kz-trash-header">
              <span className="kz-group-label">Recently deleted</span>
              <button type="button" className="kz-bulk-link is-danger" onClick={onEmptyTrash}>
                Empty trash
              </button>
            </div>
          ) : null}

          {isLoading ? (
            <div aria-busy="true" aria-label="Loading conversations" className="kz-skeleton-stack">
              <Squircle cornerRadius={12} className="kz-skeleton" />
              <Squircle cornerRadius={12} className="kz-skeleton" />
              <Squircle cornerRadius={12} className="kz-skeleton" />
            </div>
          ) : !hasAnyRows ? (
            !collapsed ? (
              <div className="kz-sidebar-empty">
                <div className="kz-sidebar-empty-title">
                  {searchQuery.trim()
                    ? 'No matching chats'
                    : activeFilter === 'trash'
                      ? 'Trash is empty'
                      : activeFilter === 'archived'
                        ? 'No archived chats'
                        : activeFilter === 'unread'
                          ? 'All caught up'
                          : activeFilter === 'pinned'
                            ? 'No pinned chats'
                            : activeProjectId
                              ? 'No chats in this project'
                              : activeFolderId
                                ? 'No chats in this folder'
                                : activeTag
                                  ? `No chats tagged #${activeTag}`
                                  : 'No chats yet'}
                </div>
                {!searchQuery.trim() &&
                activeFilter === 'all' &&
                !activeProjectId &&
                !activeFolderId &&
                !activeTag ? (
                  <div className="kz-sidebar-empty-sub">
                    Start a new chat to see your history here.
                  </div>
                ) : null}
              </div>
            ) : null
          ) : (
            <>
              {pinnedChats.length > 0 ? (
                <div className="kz-group">
                  {!collapsed ? <div className="kz-group-label">Pinned</div> : null}
                  {pinnedChats.map(renderChatRow)}
                </div>
              ) : null}
              {groups.map((group) => (
                <div key={group.label} className="kz-group">
                  {!collapsed && activeFilter !== 'trash' ? (
                    <div className="kz-group-label">{group.label}</div>
                  ) : null}
                  {group.items.map(renderChatRow)}
                </div>
              ))}
            </>
          )}
        </nav>

        <div className="kz-sidebar-footer" ref={profileWrapRef}>
          {profileMenuOpen && !collapsed ? (
            <Squircle
              cornerRadius={14}
              borderColor="var(--color-border)"
              className="kz-profile-menu"
              role="menu"
              aria-label="Profile menu"
            >
              <div className="kz-profile-menu-head">
                <span className="kz-user-name">{user.display_name || 'User'}</span>
                <span className="kz-user-email">{user.email}</span>
              </div>
              {onSetTheme ? (
                <div className="kz-profile-theme-row" role="group" aria-label="Appearance">
                  {(['light', 'dark', 'system'] as ThemeMode[]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      className={`kz-theme-chip${theme === mode ? ' is-active' : ''}`}
                      aria-pressed={theme === mode}
                      onClick={() => onSetTheme(mode)}
                    >
                      {mode === 'light' ? (
                        <Sun size={12} />
                      ) : mode === 'dark' ? (
                        <Moon size={12} />
                      ) : (
                        <Monitor size={12} />
                      )}
                      <span>{mode[0].toUpperCase() + mode.slice(1)}</span>
                    </button>
                  ))}
                </div>
              ) : null}
              {onOpenHub ? (
                <>
                  <button
                    type="button"
                    className="kz-menu-item"
                    role="menuitem"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      onOpenHub('files');
                    }}
                  >
                    <FileText size={14} />
                    <span>File library</span>
                  </button>
                  <button
                    type="button"
                    className="kz-menu-item"
                    role="menuitem"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      onOpenHub('prompts');
                    }}
                  >
                    <Bookmark size={14} />
                    <span>Saved prompts</span>
                  </button>
                  <button
                    type="button"
                    className="kz-menu-item"
                    role="menuitem"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      onOpenHub('starred');
                    }}
                  >
                    <Star size={14} />
                    <span>Starred messages</span>
                  </button>
                </>
              ) : null}
              <button
                type="button"
                className="kz-menu-item"
                role="menuitem"
                onClick={() => {
                  setProfileMenuOpen(false);
                  onOpenSettings();
                }}
              >
                <Settings size={14} />
                <span>Settings</span>
              </button>
              {onSignOut ? (
                <button
                  type="button"
                  className="kz-menu-item is-danger"
                  role="menuitem"
                  onClick={() => {
                    setProfileMenuOpen(false);
                    onSignOut();
                  }}
                >
                  <LogOut size={14} />
                  <span>Sign out</span>
                </button>
              ) : null}
            </Squircle>
          ) : null}

          <Squircle
            as="button"
            type="button"
            cornerRadius={12}
            className="kz-user-btn"
            onClick={() => {
              if (collapsed) onOpenSettings();
              else setProfileMenuOpen((prev) => !prev);
            }}
            aria-label={collapsed ? 'Open settings' : 'Open profile menu'}
            aria-expanded={collapsed ? undefined : profileMenuOpen}
            title={collapsed ? 'Settings' : undefined}
          >
            <Squircle cornerRadius={10} inline className="kz-avatar">
              {initial}
            </Squircle>
            {!collapsed ? (
              <>
                <div className="kz-user-meta">
                  <span className="kz-user-name">{user.display_name || 'User'}</span>
                  <span className="kz-user-email">{user.email}</span>
                </div>
                <Settings
                  size={15}
                  style={{ color: 'var(--color-text-secondary)', flexShrink: 0 }}
                />
              </>
            ) : null}
          </Squircle>
        </div>

        {!collapsed && onResizeSidebar ? (
          <div
            className="kz-sidebar-resizer"
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize sidebar"
            aria-valuemin={MIN_SIDEBAR_WIDTH}
            aria-valuemax={MAX_SIDEBAR_WIDTH}
            aria-valuenow={sidebarWidth}
            tabIndex={0}
            onPointerDown={handleResizePointerDown}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight') {
                e.preventDefault();
                onResizeSidebar(clampSidebarWidth(sidebarWidth + 16));
              } else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                onResizeSidebar(clampSidebarWidth(sidebarWidth - 16));
              }
            }}
          />
        ) : null}
      </aside>

      {contextMenu ? (
        <Squircle
          ref={contextMenuRef}
          cornerRadius={14}
          borderColor="var(--color-border)"
          className="kz-context-menu"
          role="menu"
          aria-label="Chat actions"
          style={{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }}
        >
          {contextMenu.isTrash ? (
            <>
              <button
                type="button"
                className="kz-menu-item"
                role="menuitem"
                onClick={() => {
                  onRestoreChat?.(contextMenu.chat.id);
                  setContextMenu(null);
                }}
              >
                <RotateCcw size={14} />
                <span>Restore chat</span>
              </button>
              <button
                type="button"
                className="kz-menu-item is-danger"
                role="menuitem"
                onClick={() => {
                  const target = contextMenu.chat;
                  setContextMenu(null);
                  onRequestDeleteChat(target);
                }}
              >
                <Trash2 size={14} />
                <span>Delete permanently</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="kz-menu-item"
                role="menuitem"
                onClick={() => {
                  onSelectChat(contextMenu.chat.id);
                  setContextMenu(null);
                }}
              >
                <Check size={14} />
                <span>Open</span>
              </button>
              <button
                type="button"
                className="kz-menu-item"
                role="menuitem"
                onClick={() => {
                  setEditingId(contextMenu.chat.id);
                  setDraftTitle(contextMenu.chat.title);
                  setContextMenu(null);
                }}
              >
                <Pencil size={14} />
                <span>Rename</span>
              </button>
              {onTogglePinChat ? (
                <button
                  type="button"
                  className="kz-menu-item"
                  role="menuitem"
                  onClick={() => {
                    onTogglePinChat(contextMenu.chat.id);
                    setContextMenu(null);
                  }}
                >
                  {pinnedChatIds?.has(contextMenu.chat.id) ? <PinOff size={14} /> : <Pin size={14} />}
                  <span>{pinnedChatIds?.has(contextMenu.chat.id) ? 'Unpin' : 'Pin'}</span>
                </button>
              ) : null}
              {onDuplicateChat ? (
                <button
                  type="button"
                  className="kz-menu-item"
                  role="menuitem"
                  onClick={() => {
                    onDuplicateChat(contextMenu.chat.id);
                    setContextMenu(null);
                  }}
                >
                  <Copy size={14} />
                  <span>Duplicate</span>
                </button>
              ) : null}
              {onToggleUnreadChat ? (
                <button
                  type="button"
                  className="kz-menu-item"
                  role="menuitem"
                  onClick={() => {
                    onToggleUnreadChat(contextMenu.chat.id);
                    setContextMenu(null);
                  }}
                >
                  <Circle size={12} fill={unreadChatIds?.has(contextMenu.chat.id) ? 'none' : 'currentColor'} />
                  <span>
                    {unreadChatIds?.has(contextMenu.chat.id) ? 'Mark read' : 'Mark unread'}
                  </span>
                </button>
              ) : null}
              {onToggleArchiveChat ? (
                <button
                  type="button"
                  className="kz-menu-item"
                  role="menuitem"
                  onClick={() => {
                    onToggleArchiveChat(contextMenu.chat.id);
                    setContextMenu(null);
                  }}
                >
                  {archivedChatIds?.has(contextMenu.chat.id) ? (
                    <ArchiveRestore size={14} />
                  ) : (
                    <Archive size={14} />
                  )}
                  <span>{archivedChatIds?.has(contextMenu.chat.id) ? 'Unarchive' : 'Archive'}</span>
                </button>
              ) : null}

              {projects.length > 0 && onAssignChatProject ? (
                <label className="kz-context-select-row">
                  <span>Project</span>
                  <select
                    className="kz-project-assign"
                    aria-label="Assign project"
                    value={chatProjectMap[contextMenu.chat.id] ?? ''}
                    onChange={(e) => onAssignChatProject(contextMenu.chat.id, e.target.value || null)}
                  >
                    <option value="">None</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}

              {folders.length > 0 && onAssignChatFolder ? (
                <label className="kz-context-select-row">
                  <span>Folder</span>
                  <select
                    className="kz-project-assign"
                    aria-label="Assign folder"
                    value={chatFolderMap[contextMenu.chat.id] ?? ''}
                    onChange={(e) => onAssignChatFolder(contextMenu.chat.id, e.target.value || null)}
                  >
                    <option value="">None</option>
                    {folders.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}

              {onAddChatTag ? (
                <div className="kz-context-tags">
                  <div className="kz-context-tags-list">
                    {(chatTagsMap[contextMenu.chat.id] ?? []).map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        className="kz-tag-pill is-active"
                        aria-label={`Remove tag ${tag}`}
                        onClick={() => onRemoveChatTag?.(contextMenu.chat.id, tag)}
                      >
                        #{tag} <X size={10} />
                      </button>
                    ))}
                  </div>
                  <form
                    className="kz-context-tag-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!tagDraft.trim()) return;
                      onAddChatTag(contextMenu.chat.id, tagDraft);
                      setTagDraft('');
                    }}
                  >
                    <Tag size={12} aria-hidden="true" />
                    <input
                      type="text"
                      className="kz-context-tag-input"
                      placeholder="Add tag…"
                      aria-label="Add tag"
                      value={tagDraft}
                      onChange={(e) => setTagDraft(e.target.value)}
                    />
                  </form>
                </div>
              ) : null}

              <button
                type="button"
                className="kz-menu-item is-danger"
                role="menuitem"
                onClick={() => {
                  const target = contextMenu.chat;
                  setContextMenu(null);
                  if (onSoftDeleteChat) onSoftDeleteChat(target);
                  else onRequestDeleteChat(target);
                }}
              >
                <Trash2 size={14} />
                <span>Move to Trash</span>
              </button>
            </>
          )}
        </Squircle>
      ) : null}
    </>
  );
};
