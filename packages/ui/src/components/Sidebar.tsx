import React, { useEffect, useRef, useState } from 'react';
import {
  PanelLeftClose,
  Pencil,
  Plus,
  Search,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import { filterChats, groupChatsByDate } from '../lib/chatGroups';
import type { ChatSummary, UserProfile } from '../types';
import { BrandMark } from './BrandMark';
import { Squircle } from './Squircle';

export interface SidebarProps {
  chats: ChatSummary[];
  activeChatId: string | null;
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
  onRequestDeleteChat: (chat: ChatSummary) => void;
  onToggleCollapse: () => void;
  onOpenSettings: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  chats,
  activeChatId,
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
  onRequestDeleteChat,
  onToggleCollapse,
  onOpenSettings,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const renameRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (editingId) {
      renameRef.current?.focus();
      renameRef.current?.select();
    }
  }, [editingId]);

  const filtered = filterChats(chats, searchQuery, extraMatchedIds);
  const groups = groupChatsByDate(filtered);

  const commitRename = async () => {
    if (!editingId) return;
    const trimmed = draftTitle.trim();
    const targetId = editingId;
    setEditingId(null);
    if (trimmed) {
      await onRenameChat(targetId, trimmed);
    }
  };

  const initial = (user.display_name || user.email || 'K').trim().charAt(0).toUpperCase();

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
        aria-hidden={collapsed}
      >
        <div className="kz-sidebar-top">
          <div className="kz-sidebar-brand">
            <BrandMark size={22} />
            <span>Kaizen</span>
          </div>
          <Squircle
            as="button"
            type="button"
            inline
            cornerRadius={8}
            className="kz-icon-btn"
            onClick={onToggleCollapse}
            title="Collapse sidebar"
            aria-label="Collapse sidebar"
            tabIndex={collapsed ? -1 : 0}
          >
            <PanelLeftClose size={16} />
          </Squircle>
        </div>

        <div className="kz-sidebar-actions">
          <Squircle
            as="button"
            type="button"
            cornerRadius={10}
            className="kz-btn kz-btn-primary"
            style={{ width: '100%', justifyContent: 'flex-start', minHeight: 34, padding: '0 12px', fontSize: 13 }}
            onClick={onNewChat}
            tabIndex={collapsed ? -1 : 0}
          >
            <Plus size={15} />
            <span>New chat</span>
          </Squircle>

          <div className="kz-search-wrap">
            <Search size={14} className="kz-search-icon" aria-hidden="true" />
            <Squircle
              cornerRadius={9}
              borderColor="var(--color-border)"
              className="kz-input-shell kz-input-shell-sidebar"
              style={{ width: '100%' }}
            >
              <input
                ref={searchInputRef}
                type="search"
                className="kz-search-input"
                placeholder="Search chats"
                aria-label="Search chats"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                tabIndex={collapsed ? -1 : 0}
              />
            </Squircle>
            {searchQuery ? (
              <button
                type="button"
                className="kz-search-clear"
                aria-label="Clear search"
                onClick={() => onSearchChange('')}
              >
                <X size={13} />
              </button>
            ) : null}
          </div>
        </div>

        <nav className="kz-sidebar-list" aria-label="Chat history">
          {isLoading ? (
            <div aria-busy="true" aria-label="Loading conversations">
              <Squircle cornerRadius={8} className="kz-skeleton" />
              <Squircle cornerRadius={8} className="kz-skeleton" />
              <Squircle cornerRadius={8} className="kz-skeleton" />
            </div>
          ) : groups.length === 0 ? (
            <div className="kz-sidebar-empty">
              {searchQuery.trim() ? 'No matching chats' : 'No chats yet'}
            </div>
          ) : (
            groups.map((group) => (
              <div key={group.label} className="kz-group">
                <div className="kz-group-label">{group.label}</div>
                {group.items.map((chat) => {
                  const isActive = chat.id === activeChatId;
                  const isEditing = editingId === chat.id;
                  return (
                    <Squircle
                      key={chat.id}
                      cornerRadius={8}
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
                            tabIndex={collapsed ? -1 : 0}
                          >
                            {chat.title}
                          </button>
                          <div className="kz-chat-row-actions">
                            <Squircle
                              as="button"
                              type="button"
                              inline
                              cornerRadius={6}
                              className="kz-row-icon-btn"
                              aria-label={`Rename ${chat.title}`}
                              title="Rename"
                              tabIndex={collapsed ? -1 : 0}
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
                              tabIndex={collapsed ? -1 : 0}
                              onClick={(e) => {
                                e.stopPropagation();
                                onRequestDeleteChat(chat);
                              }}
                            >
                              <Trash2 size={13} />
                            </Squircle>
                          </div>
                        </>
                      )}
                    </Squircle>
                  );
                })}
              </div>
            ))
          )}
        </nav>

        <div className="kz-sidebar-footer">
          <Squircle
            as="button"
            type="button"
            cornerRadius={10}
            className="kz-user-btn"
            onClick={onOpenSettings}
            tabIndex={collapsed ? -1 : 0}
            aria-label="Open settings"
          >
            <Squircle cornerRadius={9} inline className="kz-avatar">
              {initial}
            </Squircle>
            <div className="kz-user-meta">
              <span className="kz-user-name">{user.display_name || 'User'}</span>
              <span className="kz-user-email">{user.email}</span>
            </div>
            <Settings size={15} style={{ color: 'var(--color-text-secondary)', flexShrink: 0 }} />
          </Squircle>
        </div>
      </aside>
    </>
  );
};
