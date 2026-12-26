import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Clock,
  FileText,
  Paperclip,
  Plus,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import type { RateLimitState } from '../types';
import { Squircle } from './Squircle';

export interface ComposerAttachment {
  id: string;
  name: string;
  size: number;
  content: string;
}

export interface ComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  onStop: () => void;
  isStreaming: boolean;
  isOffline: boolean;
  thinkLonger: boolean;
  onToggleThinkLonger: () => void;
  rateLimit: RateLimitState | null;
  attachments?: ComposerAttachment[];
  onAddAttachment?: (attachment: ComposerAttachment) => void;
  onRemoveAttachment?: (id: string) => void;
  onClearDraft?: () => void;
  placeholder?: string;
  autoFocus?: boolean;
}

const MAX_ATTACHMENT_BYTES = 256 * 1024;

const QUICK_TEMPLATES = [
  {
    label: 'Summarize clearly',
    text: 'Summarize the key points below in 3 concise bullets:\n\n',
  },
  {
    label: 'Explain simply',
    text: 'Explain this in plain language with one short example:\n\n',
  },
  {
    label: 'Action checklist',
    text: 'Turn this into a short checklist of concrete next steps:\n\n',
  },
];

export const Composer: React.FC<ComposerProps> = ({
  value,
  onChange,
  onSend,
  onStop,
  isStreaming,
  isOffline,
  thinkLonger,
  onToggleThinkLonger,
  rateLimit,
  attachments = [],
  onAddAttachment,
  onRemoveAttachment,
  onClearDraft,
  placeholder = 'Message Hoshi…',
  autoFocus = false,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const plusWrapRef = useRef<HTMLDivElement | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [attachError, setAttachError] = useState<string | null>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const next = Math.min(200, Math.max(28, el.scrollHeight));
    el.style.height = `${next}px`;
  }, [value]);

  useEffect(() => {
    if (autoFocus) {
      textareaRef.current?.focus();
    }
  }, [autoFocus]);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (!plusWrapRef.current?.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const hasContent = value.trim().length > 0 || attachments.length > 0;
  const canSend = !isStreaming && !isOffline && !rateLimit && hasContent;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (canSend) onSend();
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setAttachError(null);
    if (!file || !onAddAttachment) return;

    if (file.size > MAX_ATTACHMENT_BYTES) {
      setAttachError('File is larger than 256 KB. Choose a smaller text, Markdown, or CSV file.');
      return;
    }
    try {
      const content = await file.text();
      onAddAttachment({
        id: `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
        name: file.name,
        size: file.size,
        content: content.slice(0, 12000),
      });
    } catch {
      setAttachError('Could not read that file. Please try a plain text, Markdown, or CSV file.');
    }
  };

  const insertTemplate = (text: string) => {
    setMenuOpen(false);
    onChange(value ? `${value}\n\n${text}` : text);
    setTimeout(() => textareaRef.current?.focus(), 20);
  };

  return (
    <div className="kz-composer-outer">
      {rateLimit ? (
        <Squircle
          cornerRadius={12}
          className="kz-banner kz-banner-warning"
          role="status"
          aria-live="polite"
        >
          <Clock size={15} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
          <span>
            {rateLimit.scope === 'minute'
              ? `Rate limit reached — you can send again in ${rateLimit.retryAfterSeconds}s.`
              : rateLimit.message}
          </span>
        </Squircle>
      ) : null}

      {attachError ? (
        <Squircle
          cornerRadius={12}
          className="kz-banner kz-banner-error"
          role="alert"
        >
          <span>{attachError}</span>
          <button
            type="button"
            className="kz-row-icon-btn"
            aria-label="Dismiss attachment notice"
            onClick={() => setAttachError(null)}
            style={{ marginLeft: 'auto' }}
          >
            <X size={13} />
          </button>
        </Squircle>
      ) : null}

      <Squircle
        cornerRadius={20}
        borderColor="var(--color-border)"
        className="kz-composer-card"
      >
        {attachments.length > 0 ? (
          <div className="kz-attachment-row" aria-label="Attached files">
            {attachments.map((file) => (
              <Squircle
                key={file.id}
                cornerRadius={10}
                borderColor="var(--color-border)"
                className="kz-attachment-chip"
              >
                <FileText size={13} aria-hidden="true" />
                <span className="kz-attachment-name">{file.name}</span>
                {onRemoveAttachment ? (
                  <button
                    type="button"
                    className="kz-attachment-remove"
                    aria-label={`Remove ${file.name}`}
                    onClick={() => onRemoveAttachment(file.id)}
                  >
                    <X size={12} />
                  </button>
                ) : null}
              </Squircle>
            ))}
          </div>
        ) : null}

        <textarea
          ref={textareaRef}
          rows={1}
          className="kz-composer-textarea"
          value={value}
          placeholder={isOffline ? 'Reconnect to message Hoshi…' : placeholder}
          aria-label="Message Hoshi"
          disabled={isOffline}
          maxLength={16000}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
        />

        <div className="kz-composer-bar">
          <div className="kz-composer-left">
            <div className="kz-plus-wrap" ref={plusWrapRef}>
              <Squircle
                as="button"
                type="button"
                inline
                cornerRadius={12}
                borderColor="var(--color-border)"
                className={`kz-plus-btn${menuOpen ? ' is-open' : ''}`}
                aria-label="More options"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                disabled={isOffline || isStreaming}
                onClick={() => setMenuOpen((prev) => !prev)}
              >
                <Plus size={18} className="kz-plus-icon" />
              </Squircle>

              {menuOpen ? (
                <Squircle
                  cornerRadius={16}
                  borderColor="var(--color-border)"
                  className="kz-plus-menu"
                  role="menu"
                  aria-label="Composer options"
                >
                  {onAddAttachment ? (
                    <button
                      type="button"
                      className="kz-menu-item"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        fileInputRef.current?.click();
                      }}
                    >
                      <Paperclip size={15} />
                      <span>Attach text, MD, or CSV</span>
                    </button>
                  ) : null}
                  {QUICK_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.label}
                      type="button"
                      className="kz-menu-item"
                      role="menuitem"
                      onClick={() => insertTemplate(tpl.text)}
                    >
                      <Sparkles size={15} />
                      <span>{tpl.label}</span>
                    </button>
                  ))}
                  {hasContent && onClearDraft ? (
                    <button
                      type="button"
                      className="kz-menu-item is-danger"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onClearDraft();
                      }}
                    >
                      <Trash2 size={15} />
                      <span>Clear draft</span>
                    </button>
                  ) : null}
                </Squircle>
              ) : null}

              <input
                ref={fileInputRef}
                type="file"
                accept=".txt,.md,.csv,.json,.ts,.tsx,.js,.jsx,.py,.sql,.html,.css,text/plain,text/markdown,text/csv"
                className="sr-only"
                aria-hidden="true"
                tabIndex={-1}
                onChange={(e) => void handleFileChange(e)}
              />
            </div>

            <Squircle
              as="button"
              type="button"
              role="switch"
              aria-checked={thinkLonger}
              inline
              cornerRadius={10}
              className="kz-switch-btn"
              onClick={onToggleThinkLonger}
              disabled={isOffline}
            >
              <span className="kz-switch-track" aria-hidden="true">
                <span className="kz-switch-thumb" />
              </span>
              <span>Think longer</span>
            </Squircle>
          </div>

          {isStreaming ? (
            <Squircle
              as="button"
              type="button"
              inline
              cornerRadius={12}
              className="kz-send-btn kz-stop-btn"
              onClick={onStop}
              aria-label="Stop generating"
              title="Stop"
            >
              <span className="kz-swap-icon" key="stop">
                <Square size={12} fill="currentColor" />
              </span>
            </Squircle>
          ) : (
            <Squircle
              as="button"
              type="button"
              inline
              cornerRadius={12}
              className="kz-send-btn"
              onClick={onSend}
              disabled={!canSend}
              aria-label="Send message"
              title="Send (Enter)"
            >
              <span className="kz-swap-icon" key="send">
                <ArrowUp size={17} strokeWidth={2.25} />
              </span>
            </Squircle>
          )}
        </div>
      </Squircle>

      <div className="kz-composer-hint">
        Enter to send · Shift+Enter for a new line · Hoshi can make mistakes
      </div>
    </div>
  );
};
