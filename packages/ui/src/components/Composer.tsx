import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Clock,
  FileText,
  Image as ImageIcon,
  Paperclip,
  Plus,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import {
  ATTACHMENT_FILE_ACCEPT,
  MAX_ATTACHMENTS,
  formatHumanByteSize,
  isImageAttachmentMime,
  prepareComposerAttachment,
} from '../lib/attachments';
import type { ComposerAttachment, RateLimitState } from '../types';
import { Squircle } from './Squircle';

export type { ComposerAttachment } from '../types';

export interface ComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  onStop: () => void;
  isStreaming: boolean;
  isUploading?: boolean;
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
  isUploading = false,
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

  const isBusy = isStreaming || isUploading;
  const hasContent = value.trim().length > 0 || attachments.length > 0;
  const canSend = !isBusy && !isOffline && !rateLimit && hasContent;
  const atAttachmentLimit = attachments.length >= MAX_ATTACHMENTS;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (canSend) onSend();
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    setAttachError(null);
    if (files.length === 0 || !onAddAttachment) return;

    const remainingSlots = Math.max(0, MAX_ATTACHMENTS - attachments.length);
    if (remainingSlots === 0) {
      setAttachError(`You can attach up to ${MAX_ATTACHMENTS} files per message.`);
      return;
    }

    const errors: string[] = [];
    if (files.length > remainingSlots) {
      errors.push(`Only ${MAX_ATTACHMENTS} files can be attached per message.`);
    }

    for (const file of files.slice(0, remainingSlots)) {
      const prepared = await prepareComposerAttachment(file);
      if (prepared.ok) {
        onAddAttachment(prepared.attachment);
      } else {
        errors.push(prepared.error);
      }
    }

    if (errors.length > 0) {
      setAttachError(errors.join(' '));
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

      {isUploading ? (
        <Squircle
          cornerRadius={12}
          className="kz-banner"
          role="status"
          aria-live="polite"
        >
          <span>Uploading attachments…</span>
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
            {attachments.map((file) => {
              const isImg = isImageAttachmentMime(file.mimeType);
              return (
                <Squircle
                  key={file.id}
                  cornerRadius={10}
                  borderColor="var(--color-border)"
                  className="kz-attachment-chip"
                >
                  {isImg && file.previewUrl ? (
                    <img
                      src={file.previewUrl}
                      alt={file.name}
                      className="kz-attachment-thumb"
                    />
                  ) : isImg ? (
                    <ImageIcon size={13} aria-hidden="true" style={{ flexShrink: 0 }} />
                  ) : (
                    <FileText size={13} aria-hidden="true" style={{ flexShrink: 0 }} />
                  )}
                  <span className="kz-attachment-name" title={file.name}>
                    {file.name}
                  </span>
                  <span className="kz-attachment-size">
                    {formatHumanByteSize(file.sizeBytes)}
                  </span>
                  {onRemoveAttachment ? (
                    <button
                      type="button"
                      className="kz-attachment-remove"
                      aria-label={`Remove ${file.name}`}
                      disabled={isUploading}
                      onClick={() => {
                        setAttachError(null);
                        onRemoveAttachment(file.id);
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

        <textarea
          ref={textareaRef}
          rows={1}
          className="kz-composer-textarea"
          value={value}
          placeholder={isOffline ? 'Reconnect to message Hoshi…' : placeholder}
          aria-label="Message Hoshi"
          disabled={isOffline || isUploading}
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
                disabled={isOffline || isBusy}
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
                      disabled={atAttachmentLimit}
                      onClick={() => {
                        setMenuOpen(false);
                        if (atAttachmentLimit) {
                          setAttachError(
                            `You can attach up to ${MAX_ATTACHMENTS} files per message.`,
                          );
                          return;
                        }
                        fileInputRef.current?.click();
                      }}
                    >
                      <Paperclip size={15} />
                      <span>
                        {atAttachmentLimit
                          ? `Limit reached (${MAX_ATTACHMENTS}/${MAX_ATTACHMENTS} files)`
                          : 'Attach image, PDF, or text'}
                      </span>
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
                multiple
                accept={ATTACHMENT_FILE_ACCEPT}
                aria-label="Attach files"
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
              aria-label={isUploading ? 'Uploading attachments' : 'Send message'}
              aria-busy={isUploading || undefined}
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
        Enter to send · Shift+Enter for a new line · Up to {MAX_ATTACHMENTS} files (10 MB each) · Hoshi can make mistakes
      </div>
    </div>
  );
};
