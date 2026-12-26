import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  CheckSquare,
  FileText,
  MessageSquare,
  Moon,
  PanelLeft,
  Plus,
  Search,
  Settings,
  Star,
  Sun,
  X,
} from 'lucide-react';
import type { SavedPrompt } from '../lib/localWorkspace';
import type { ChatSummary, ThemeMode } from '../types';
import { Squircle } from './Squircle';

export type HubTab = 'files' | 'prompts' | 'starred';

export interface CommandPaletteProps {
  open: boolean;
  chats: ChatSummary[];
  savedPrompts: SavedPrompt[];
  theme: ThemeMode;
  onClose: () => void;
  onNewChat: () => void;
  onSelectChat: (chatId: string) => void;
  onToggleSidebar: () => void;
  onToggleMultiSelect: () => void;
  onSetTheme: (theme: ThemeMode) => void;
  onOpenSettings: () => void;
  onOpenHub: (tab: HubTab) => void;
  onUsePrompt: (body: string) => void;
}

interface PaletteItem {
  id: string;
  section: string;
  label: string;
  hint?: string;
  icon: React.ReactNode;
  keywords: string;
  onSelect: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  chats,
  savedPrompts,
  theme,
  onClose,
  onNewChat,
  onSelectChat,
  onToggleSidebar,
  onToggleMultiSelect,
  onSetTheme,
  onOpenSettings,
  onOpenHub,
  onUsePrompt,
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    setTimeout(() => inputRef.current?.focus(), 10);
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    const nextTheme: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    const actions: PaletteItem[] = [
      {
        id: 'act-new',
        section: 'Actions',
        label: 'New chat',
        hint: 'Ctrl+N',
        icon: <Plus size={15} />,
        keywords: 'new chat create start conversation',
        onSelect: onNewChat,
      },
      {
        id: 'act-files',
        section: 'Actions',
        label: 'Open file library',
        icon: <FileText size={15} />,
        keywords: 'file library attachments uploads pdf image',
        onSelect: () => onOpenHub('files'),
      },
      {
        id: 'act-prompts',
        section: 'Actions',
        label: 'Open saved prompts',
        icon: <Bookmark size={15} />,
        keywords: 'saved prompts templates snippets',
        onSelect: () => onOpenHub('prompts'),
      },
      {
        id: 'act-starred',
        section: 'Actions',
        label: 'Open starred messages',
        icon: <Star size={15} />,
        keywords: 'starred messages bookmarks favorites',
        onSelect: () => onOpenHub('starred'),
      },
      {
        id: 'act-select',
        section: 'Actions',
        label: 'Toggle multi-select chats',
        icon: <CheckSquare size={15} />,
        keywords: 'multi select bulk actions checkbox',
        onSelect: onToggleMultiSelect,
      },
      {
        id: 'act-sidebar',
        section: 'Actions',
        label: 'Toggle sidebar',
        hint: 'Ctrl+B',
        icon: <PanelLeft size={15} />,
        keywords: 'toggle collapse expand sidebar',
        onSelect: onToggleSidebar,
      },
      {
        id: 'act-theme',
        section: 'Actions',
        label: `Switch to ${nextTheme} theme`,
        icon: nextTheme === 'dark' ? <Moon size={15} /> : <Sun size={15} />,
        keywords: 'theme appearance light dark mode',
        onSelect: () => onSetTheme(nextTheme),
      },
      {
        id: 'act-settings',
        section: 'Actions',
        label: 'Open settings',
        hint: 'Ctrl+,',
        icon: <Settings size={15} />,
        keywords: 'settings preferences account profile',
        onSelect: onOpenSettings,
      },
    ];

    const promptItems: PaletteItem[] = savedPrompts.map((p) => ({
      id: `prm-${p.id}`,
      section: 'Saved prompts',
      label: p.title,
      hint: 'Insert',
      icon: <Bookmark size={15} />,
      keywords: `${p.title} ${p.body}`,
      onSelect: () => onUsePrompt(p.body),
    }));

    const chatItems: PaletteItem[] = chats.slice(0, 40).map((c) => ({
      id: `chat-${c.id}`,
      section: 'Chats',
      label: c.title,
      icon: <MessageSquare size={15} />,
      keywords: c.title,
      onSelect: () => onSelectChat(c.id),
    }));

    const all = [...actions, ...promptItems, ...chatItems];
    const q = query.trim().toLowerCase();
    if (!q) return all;
    return all.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.keywords.toLowerCase().includes(q),
    );
  }, [
    chats,
    savedPrompts,
    theme,
    query,
    onNewChat,
    onSelectChat,
    onToggleSidebar,
    onToggleMultiSelect,
    onSetTheme,
    onOpenSettings,
    onOpenHub,
    onUsePrompt,
  ]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!open) return null;

  const runItem = (item: PaletteItem) => {
    onClose();
    item.onSelect();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (items.length === 0 ? 0 : (prev + 1) % items.length));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) =>
        items.length === 0 ? 0 : (prev - 1 + items.length) % items.length,
      );
    } else if (e.key === 'Enter' && items[activeIndex]) {
      e.preventDefault();
      runItem(items[activeIndex]);
    }
  };

  let lastSection = '';

  return (
    <div
      className="kz-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={handleKeyDown}
    >
      <Squircle
        cornerRadius={20}
        borderColor="var(--color-border)"
        className="kz-palette-card"
      >
        <div className="kz-palette-search">
          <Search size={16} aria-hidden="true" style={{ color: 'var(--color-text-secondary)', flexShrink: 0 }} />
          <input
            ref={inputRef}
            type="text"
            className="kz-palette-input"
            placeholder="Search chats, saved prompts, or commands…"
            aria-label="Command palette search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button
            type="button"
            className="kz-row-icon-btn"
            aria-label="Close command palette"
            onClick={onClose}
          >
            <X size={15} />
          </button>
        </div>

        <div className="kz-palette-list" role="listbox" aria-label="Command results">
          {items.length === 0 ? (
            <div className="kz-palette-empty">No matching commands or chats.</div>
          ) : (
            items.map((item, idx) => {
              const showSection = item.section !== lastSection;
              lastSection = item.section;
              return (
                <React.Fragment key={item.id}>
                  {showSection ? (
                    <div className="kz-palette-section">{item.section}</div>
                  ) : null}
                  <button
                    type="button"
                    role="option"
                    aria-selected={idx === activeIndex}
                    className={`kz-palette-item${idx === activeIndex ? ' is-active' : ''}`}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => runItem(item)}
                  >
                    <span className="kz-palette-item-icon" aria-hidden="true">
                      {item.icon}
                    </span>
                    <span className="kz-palette-item-label">{item.label}</span>
                    {item.hint ? (
                      <span className="kz-palette-item-hint">{item.hint}</span>
                    ) : null}
                  </button>
                </React.Fragment>
              );
            })
          )}
        </div>
      </Squircle>
    </div>
  );
};
