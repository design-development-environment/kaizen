import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Folder,
  FolderPlus,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import { filterChats, groupChatsByDate } from '../lib/chatGroups';
import type { ProjectSummary } from '../lib/localWorkspace';
import type { ChatSummary, UserProfile } from '../types';
import { BrandMark } from './BrandMark';
import { Squircle } from './Squircle';

export interface SidebarProps {
  chats: ChatSummary[];
  activeChatId: string | null;
  streamingChatId?: string | null;
  pinnedChatIds?: ReadonlySet<string>;
  projects?: ProjectSummary[];
  chatProjectMap?: Record<string, string>;
  activeProjectId?: string | null;
  searchQuery: string;
  extraMatchedIds?: ReadonlySet<string>;
  collapsed: boolean;
  isLoading: boolean;
  user: UserProfile;
  searchInputRef?: React.RefObject<HTMLInputElement | null>;
  onNewChat: () => void;
  onSelectChat: (chatId: string) => void;
  onSearchChange: (value: string) => void;
  onRenameChat: (chatId: string, title: string) => Promise<void>;
  onTogglePinChat?: (chatId: string) => void;
  onCreateProject?: (name: string) => void;
  onDeleteProject?: (projectId: string) => void;
  onSelectProject?: (projectId: string | null) => void;
  onAssignChatProject?: (chatId: string, projectId: string | null) => void;
  onRequestDeleteChat: (chat: ChatSummary) => void;
  onToggleCollapse: () => void;
  onOpenSettings: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  chats,
  activeChatId,
  streamingChatId = null,
  pinnedChatIds,
  projects = [],
  chatProjectMap = {},
  activeProjectId = null,
  searchQuery,
  extraMatchedIds,
  collapsed,
  isLoading,
  user,
  searchInputRef,
  onNewChat,
  onSelectChat,
  onSearchChange,
  onRenameChat,
  onTogglePinChat,
  onCreateProject,
  onDeleteProject,
  onSelectProject,
  onAssignChatProject,
  onRequestDeleteChat,
  onToggleCollapse,
  onOpenSettings,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [addingProject, setAddingProject] = useState(false);
  const [projectDraft, setProjectDraft] = useState('');
  const [clearingSearch, setClearingSearch] = useState(false);
  const renameRef = useRef<HTMLInputElement | null>(null);
  const projectInputRef = useRef<HTMLInputElement | null>(null);
  const projectCommittedRef = useRef(false);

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

  const projectFiltered = useMemo(() => {
    if (!activeProjectId) return chats;
    return chats.filter((c) => chatProjectMap[c.id] === activeProjectId);
  }, [chats, activeProjectId, chatProjectMap]);

  const filtered = useMemo(
    () => filterChats(projectFiltered, searchQuery, extraMatchedIds),
    [projectFiltered, searchQuery, extraMatchedIds],
  );

  const { pinnedChats, groups } = useMemo(() => {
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
      groups: groupChatsByDate(rest),
    };
  }, [filtered, pinnedChatIds]);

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

  const handleClearSearch = () => {
    setClearingSearch(true);
    setTimeout(() => {
      onSearchChange('');
      setClearingSearch(false);
      searchInputRef?.current?.focus();
    }, 120);
  };

  const initial = (user.display_name || user.email || 'K').trim().charAt(0).toUpperCase();
  const hasAnyRows = pinnedChats.length > 0 || groups.length > 0;

  const renderChatRow = (chat: ChatSummary) => {
    const isActive = chat.id === activeChatId;
    const isEditing = editingId === chat.id;
    const isPinned = pinnedChatIds?.has(chat.id) ?? false;
    const isGenerating = streamingChatId === chat.id;
    const rowInitial = (chat.title || 'C').trim().charAt(0).toUpperCase();
    const assignedProjectId = chatProjectMap[chat.id] ?? '';

    return (
      <Squircle
        key={chat.id}
        cornerRadius={12}
        className={`kz-chat-row${isActive ? ' is-active' : ''}`}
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
            <button
              type="button"
              className="kz-chat-select"
              onClick={() => onSelectChat(chat.id)}
              aria-current={isActive ? 'page' : undefined}
              title={chat.title}
            >
              <span className="kz-chat-avatar" aria-hidden="true">
                {rowInitial}
                {isGenerating ? <span className="kz-generating-dot" /> : null}
              </span>
              {!collapsed ? (
                <span className="kz-chat-info">
                  <span className="kz-chat-title">{chat.title}</span>
                  {isGenerating ? (
                    <span className="kz-chat-subtitle">Thinking…</span>
                  ) : null}
                </span>
              ) : null}
            </button>

            {!collapsed ? (
              <div className="kz-chat-row-actions">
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
                  className="kz-row-icon-btn is-danger"
                  aria-label={`Delete ${chat.title}`}
                  title="Delete"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRequestDeleteChat(chat);
                  }}
                >
                  <Trash2 size={13} />
                </Squircle>
                {onAssignChatProject && projects.length > 0 && isActive ? (
                  <select
                    className="kz-project-assign"
                    aria-label={`Move ${chat.title} to project`}
                    value={assignedProjectId}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) =>
                      onAssignChatProject(chat.id, e.target.value || null)
                    }
                  >
                    <option value="">No project</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                ) : null}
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
        aria-label="Conversations sidebar"
      >
        <div className="kz-sidebar-top">
          <div className="kz-sidebar-brand">
            <BrandMark size={26} />
            {!collapsed ? <span>Kaizen</span> : null}
          </div>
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
                  placeholder="Search chats"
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
              ) : null}
            </div>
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
                onToggleCollapse();
                setTimeout(() => searchInputRef?.current?.focus(), 60);
              }}
            >
              <Search size={16} />
            </Squircle>
          )}
        </div>

        <nav className="kz-sidebar-list" aria-label="Chat history">
          {!collapsed && onCreateProject ? (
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
                    return (
                      <Squircle
                        key={project.id}
                        cornerRadius={10}
                        className={`kz-project-item${isSelected ? ' is-active' : ''}`}
                      >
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
                        </button>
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
                      </Squircle>
                    );
                  })}
                </div>
              ) : null}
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
                    : activeProjectId
                      ? 'No chats in this project'
                      : 'No chats yet'}
                </div>
                {!searchQuery.trim() && !activeProjectId ? (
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
                  {!collapsed ? <div className="kz-group-label">{group.label}</div> : null}
                  {group.items.map(renderChatRow)}
                </div>
              ))}
            </>
          )}
        </nav>

        <div className="kz-sidebar-footer">
          <Squircle
            as="button"
            type="button"
            cornerRadius={12}
            className="kz-user-btn"
            onClick={onOpenSettings}
            aria-label="Open settings"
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
      </aside>
    </>
  );
};
