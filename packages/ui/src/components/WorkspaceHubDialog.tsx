import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  FileText,
  Image as ImageIcon,
  Pencil,
  Plus,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { formatHumanByteSize, isImageAttachmentMime, isPdfAttachmentMime } from '../lib/attachments';
import type {
  IndexedFileEntry,
  SavedPrompt,
  StarredMessageEntry,
} from '../lib/localWorkspace';
import type { HubTab } from './CommandPalette';
import { Squircle } from './Squircle';

export interface WorkspaceHubDialogProps {
  open: boolean;
  tab: HubTab;
  files: IndexedFileEntry[];
  savedPrompts: SavedPrompt[];
  starredMessages: StarredMessageEntry[];
  onTabChange: (tab: HubTab) => void;
  onClose: () => void;
  onOpenChat: (chatId: string) => void;
  onUsePrompt: (body: string) => void;
  onCreatePrompt: (title: string, body: string) => void;
  onUpdatePrompt: (id: string, title: string, body: string) => void;
  onDeletePrompt: (id: string) => void;
  onUnstarMessage: (messageId: string) => void;
}

export const WorkspaceHubDialog: React.FC<WorkspaceHubDialogProps> = ({
  open,
  tab,
  files,
  savedPrompts,
  starredMessages,
  onTabChange,
  onClose,
  onOpenChat,
  onUsePrompt,
  onCreatePrompt,
  onUpdatePrompt,
  onDeletePrompt,
  onUnstarMessage,
}) => {
  const [query, setQuery] = useState('');
  const [fileTypeFilter, setFileTypeFilter] = useState<'all' | 'image' | 'pdf' | 'text'>('all');
  const [promptTitle, setPromptTitle] = useState('');
  const [promptBody, setPromptBody] = useState('');
  const [editingPromptId, setEditingPromptId] = useState<string | null>(null);

  const filteredFiles = useMemo(() => {
    const q = query.trim().toLowerCase();
    return files
      .filter((entry) => {
        if (fileTypeFilter === 'image' && !isImageAttachmentMime(entry.attachment.mimeType)) return false;
        if (fileTypeFilter === 'pdf' && !isPdfAttachmentMime(entry.attachment.mimeType)) return false;
        if (
          fileTypeFilter === 'text' &&
          (isImageAttachmentMime(entry.attachment.mimeType) ||
            isPdfAttachmentMime(entry.attachment.mimeType))
        ) {
          return false;
        }
        if (!q) return true;
        return (
          entry.attachment.name.toLowerCase().includes(q) ||
          entry.chatTitle.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [files, query, fileTypeFilter]);

  const filteredPrompts = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return savedPrompts;
    return savedPrompts.filter(
      (p) => p.title.toLowerCase().includes(q) || p.body.toLowerCase().includes(q),
    );
  }, [savedPrompts, query]);

  const filteredStarred = useMemo(() => {
    const q = query.trim().toLowerCase();
    return starredMessages
      .filter(
        (m) =>
          !q ||
          m.snippet.toLowerCase().includes(q) ||
          m.chatTitle.toLowerCase().includes(q),
      )
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [starredMessages, query]);

  if (!open) return null;

  const resetPromptForm = () => {
    setEditingPromptId(null);
    setPromptTitle('');
    setPromptBody('');
  };

  const handleSavePrompt = (e: React.FormEvent) => {
    e.preventDefault();
    const t = promptTitle.trim();
    const b = promptBody.trim();
    if (!t || !b) return;
    if (editingPromptId) {
      onUpdatePrompt(editingPromptId, t.slice(0, 80), b.slice(0, 4000));
    } else {
      onCreatePrompt(t.slice(0, 80), b.slice(0, 4000));
    }
    resetPromptForm();
  };

  const dialogTitle =
    tab === 'files'
      ? 'File library'
      : tab === 'prompts'
        ? 'Saved prompts'
        : 'Starred messages';

  return (
    <div
      className="kz-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={dialogTitle}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
    >
      <Squircle
        cornerRadius={20}
        borderColor="var(--color-border)"
        className="kz-hub-card"
      >
        <div className="kz-hub-header">
          <div className="kz-hub-tabs" role="tablist" aria-label="Workspace library">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'files'}
              className={`kz-hub-tab${tab === 'files' ? ' is-active' : ''}`}
              onClick={() => onTabChange('files')}
            >
              <FileText size={14} />
              <span>Files ({files.length})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'prompts'}
              className={`kz-hub-tab${tab === 'prompts' ? ' is-active' : ''}`}
              onClick={() => onTabChange('prompts')}
            >
              <Bookmark size={14} />
              <span>Prompts ({savedPrompts.length})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'starred'}
              className={`kz-hub-tab${tab === 'starred' ? ' is-active' : ''}`}
              onClick={() => onTabChange('starred')}
            >
              <Star size={14} />
              <span>Starred ({starredMessages.length})</span>
            </button>
          </div>
          <button
            type="button"
            className="kz-icon-btn kz-tap"
            aria-label="Close"
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>

        <div className="kz-hub-search-row">
          <Search size={14} aria-hidden="true" style={{ color: 'var(--color-text-secondary)', flexShrink: 0 }} />
          <input
            type="search"
            className="kz-hub-search-input"
            placeholder={`Search ${dialogTitle.toLowerCase()}…`}
            aria-label={`Search ${dialogTitle.toLowerCase()}`}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {tab === 'files' ? (
            <div className="kz-filter-pills">
              {(['all', 'image', 'pdf', 'text'] as const).map((kind) => (
                <button
                  key={kind}
                  type="button"
                  className={`kz-filter-pill${fileTypeFilter === kind ? ' is-active' : ''}`}
                  aria-pressed={fileTypeFilter === kind}
                  onClick={() => setFileTypeFilter(kind)}
                >
                  {kind === 'all' ? 'All' : kind === 'image' ? 'Images' : kind === 'pdf' ? 'PDF' : 'Text'}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <div className="kz-hub-body">
          {tab === 'files' ? (
            filteredFiles.length === 0 ? (
              <div className="kz-hub-empty">
                No attachments indexed yet. Files you send or open in chats appear here.
              </div>
            ) : (
              <div className="kz-hub-list">
                {filteredFiles.map((entry) => {
                  const isImg = isImageAttachmentMime(entry.attachment.mimeType);
                  return (
                    <Squircle
                      key={entry.id}
                      cornerRadius={12}
                      borderColor="var(--color-border)"
                      className="kz-hub-row"
                    >
                      <span className="kz-hub-row-icon" aria-hidden="true">
                        {isImg ? <ImageIcon size={16} /> : <FileText size={16} />}
                      </span>
                      <div className="kz-hub-row-meta">
                        <span className="kz-hub-row-title">{entry.attachment.name}</span>
                        <span className="kz-hub-row-sub">
                          {entry.chatTitle} · {formatHumanByteSize(entry.attachment.sizeBytes)}
                        </span>
                      </div>
                      <Squircle
                        as="button"
                        type="button"
                        inline
                        cornerRadius={8}
                        className="kz-btn kz-btn-secondary kz-btn-compact"
                        onClick={() => {
                          onOpenChat(entry.chatId);
                          onClose();
                        }}
                      >
                        Open chat
                      </Squircle>
                    </Squircle>
                  );
                })}
              </div>
            )
          ) : null}

          {tab === 'prompts' ? (
            <>
              <form className="kz-prompt-form" onSubmit={handleSavePrompt}>
                <input
                  type="text"
                  className="kz-rename-input"
                  placeholder="Prompt title (e.g. Weekly recap)"
                  aria-label="Prompt title"
                  maxLength={80}
                  value={promptTitle}
                  onChange={(e) => setPromptTitle(e.target.value)}
                />
                <textarea
                  className="kz-prompt-textarea"
                  rows={2}
                  placeholder="Prompt text to reuse in the composer…"
                  aria-label="Prompt body"
                  maxLength={4000}
                  value={promptBody}
                  onChange={(e) => setPromptBody(e.target.value)}
                />
                <div className="kz-prompt-form-actions">
                  {editingPromptId ? (
                    <button
                      type="button"
                      className="kz-btn kz-btn-secondary kz-btn-compact"
                      onClick={resetPromptForm}
                    >
                      Cancel
                    </button>
                  ) : null}
                  <button
                    type="submit"
                    className="kz-btn kz-btn-primary kz-btn-compact"
                    disabled={!promptTitle.trim() || !promptBody.trim()}
                  >
                    <Plus size={13} />
                    <span>{editingPromptId ? 'Save prompt' : 'Add prompt'}</span>
                  </button>
                </div>
              </form>

              {filteredPrompts.length === 0 ? (
                <div className="kz-hub-empty">No saved prompts yet.</div>
              ) : (
                <div className="kz-hub-list">
                  {filteredPrompts.map((p) => (
                    <Squircle
                      key={p.id}
                      cornerRadius={12}
                      borderColor="var(--color-border)"
                      className="kz-hub-row"
                    >
                      <div className="kz-hub-row-meta">
                        <span className="kz-hub-row-title">{p.title}</span>
                        <span className="kz-hub-row-sub">{p.body.slice(0, 120)}</span>
                      </div>
                      <button
                        type="button"
                        className="kz-btn kz-btn-secondary kz-btn-compact"
                        onClick={() => {
                          onUsePrompt(p.body);
                          onClose();
                        }}
                      >
                        Use
                      </button>
                      <button
                        type="button"
                        className="kz-row-icon-btn"
                        aria-label={`Edit prompt ${p.title}`}
                        onClick={() => {
                          setEditingPromptId(p.id);
                          setPromptTitle(p.title);
                          setPromptBody(p.body);
                        }}
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        type="button"
                        className="kz-row-icon-btn is-danger"
                        aria-label={`Delete prompt ${p.title}`}
                        onClick={() => onDeletePrompt(p.id)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </Squircle>
                  ))}
                </div>
              )}
            </>
          ) : null}

          {tab === 'starred' ? (
            filteredStarred.length === 0 ? (
              <div className="kz-hub-empty">
                No starred messages yet. Click the star icon on any message to save it here.
              </div>
            ) : (
              <div className="kz-hub-list">
                {filteredStarred.map((item) => (
                  <Squircle
                    key={item.messageId}
                    cornerRadius={12}
                    borderColor="var(--color-border)"
                    className="kz-hub-row"
                  >
                    <span className="kz-hub-row-icon is-starred" aria-hidden="true">
                      <Star size={15} fill="currentColor" />
                    </span>
                    <div className="kz-hub-row-meta">
                      <span className="kz-hub-row-title">
                        {item.role === 'assistant' ? 'Hoshi' : 'You'} · {item.chatTitle}
                      </span>
                      <span className="kz-hub-row-sub">{item.snippet}</span>
                    </div>
                    <button
                      type="button"
                      className="kz-btn kz-btn-secondary kz-btn-compact"
                      onClick={() => {
                        onOpenChat(item.chatId);
                        onClose();
                      }}
                    >
                      Jump
                    </button>
                    <button
                      type="button"
                      className="kz-row-icon-btn is-danger"
                      aria-label="Remove star"
                      onClick={() => onUnstarMessage(item.messageId)}
                    >
                      <X size={13} />
                    </button>
                  </Squircle>
                ))}
              </div>
            )
          ) : null}
        </div>
      </Squircle>
    </div>
  );
};
