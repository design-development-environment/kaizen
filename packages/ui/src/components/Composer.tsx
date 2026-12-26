import React, { useEffect, useRef } from 'react';
import { ArrowUp, Clock, Square } from 'lucide-react';
import type { RateLimitState } from '../types';
import { Squircle } from './Squircle';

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
  placeholder?: string;
  autoFocus?: boolean;
}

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
  placeholder = 'Message Hoshi…',
  autoFocus = false,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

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

  const canSend =
    !isStreaming && !isOffline && !rateLimit && value.trim().length > 0;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (canSend) onSend();
    }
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
              ? `You've sent a lot of messages quickly. Try again in ${rateLimit.retryAfterSeconds}s.`
              : rateLimit.message}
          </span>
        </Squircle>
      ) : null}

      <Squircle
        cornerRadius={18}
        borderColor="var(--color-border)"
        className="kz-composer-card"
      >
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
            <Squircle
              as="button"
              type="button"
              role="switch"
              aria-checked={thinkLonger}
              inline
              cornerRadius={9}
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
              cornerRadius={10}
              className="kz-send-btn kz-stop-btn"
              onClick={onStop}
              aria-label="Stop generating"
              title="Stop"
            >
              <Square size={12} fill="currentColor" />
            </Squircle>
          ) : (
            <Squircle
              as="button"
              type="button"
              inline
              cornerRadius={10}
              className="kz-send-btn"
              onClick={onSend}
              disabled={!canSend}
              aria-label="Send message"
              title="Send (Enter)"
            >
              <ArrowUp size={16} strokeWidth={2.25} />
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
