import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  Check,
  Copy,
  FileText,
  Image as ImageIcon,
  RefreshCw,
  Square,
  Star,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import { formatHumanByteSize, isImageAttachmentMime } from '../lib/attachments';
import { friendlyErrorMessage } from '../lib/errors';
import type { MessageFeedbackValue } from '../lib/localWorkspace';
import { stripReasoningTags } from '../lib/sanitize';
import type { ChatMessage, ErrorCode } from '../types';
import { BrandMark } from './BrandMark';
import { MarkdownContent } from './MarkdownContent';
import { Squircle } from './Squircle';

export interface ChatViewProps {
  messages: ChatMessage[];
  streamingMessageId: string | null;
  isPendingStream?: boolean;
  isOffline: boolean;
  userDisplayName?: string;
  messageFeedback?: Record<string, MessageFeedbackValue>;
  starredMessageIds?: ReadonlySet<string>;
  onStop: () => void;
  onRegenerate: () => void;
  onCopyMessage: (text: string) => void;
  onFeedback?: (messageId: string, value: MessageFeedbackValue) => void;
  onToggleStarMessage?: (message: ChatMessage) => void;
}

function formatMessageTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(undefined, {
      hour: 'numeric',
      minute: '2-digit',
    }).format(date);
  } catch {
    return '';
  }
}

/**
 * Kaizen v2 ChatView — MAU-53 Option B (Single-Column Rows).
 * Clean avatar + sender + timestamp rows with generous whitespace and clear code readability.
 */
export const ChatView: React.FC<ChatViewProps> = ({
  messages,
  streamingMessageId,
  isPendingStream = false,
  isOffline,
  userDisplayName = 'You',
  messageFeedback = {},
  starredMessageIds,
  onStop,
  onRegenerate,
  onCopyMessage,
  onFeedback,
  onToggleStarMessage,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [stickToBottom, setStickToBottom] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const lastMessage = messages[messages.length - 1];
  const lastContentLen = lastMessage?.content.length ?? 0;

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !stickToBottom) return;
    el.scrollTop = el.scrollHeight;
  }, [messages.length, lastContentLen, stickToBottom]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    setStickToBottom(distance < 80);
  };

  const jumpToBottom = () => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    setStickToBottom(true);
  };

  const handleCopy = (id: string, text: string) => {
    const cleaned = stripReasoningTags(text);
    onCopyMessage(cleaned);
    setCopiedId(id);
    setTimeout(() => {
      setCopiedId((cur) => (cur === id ? null : cur));
    }, 1500);
  };

  let lastAssistantIndex = -1;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].role === 'assistant') {
      lastAssistantIndex = i;
      break;
    }
  }

  const userInitial = (userDisplayName.trim() || 'Y').charAt(0).toUpperCase();

  return (
    <div className="kz-chat-scroll-wrap">
      <div
        ref={scrollRef}
        className="kz-chat-scroll"
        onScroll={handleScroll}
        role="log"
        aria-live="polite"
        aria-label="Conversation messages"
      >
        <div className="kz-chat-column">
          {messages.map((msg, idx) => {
            const timestamp = formatMessageTime(msg.created_at);

            if (msg.role === 'user') {
              return (
                <article
                  key={msg.id}
                  className="kz-msg-row kz-msg-row-user"
                  aria-label="Your message"
                >
                  <Squircle cornerRadius={10} inline className="kz-msg-avatar kz-msg-avatar-user">
                    {userInitial}
                  </Squircle>

                  <div className="kz-msg-content-col">
                    <div className="kz-msg-meta">
                      <span className="kz-msg-sender">{userDisplayName || 'You'}</span>
                      {timestamp ? (
                        <time className="kz-msg-time" dateTime={msg.created_at}>
                          {timestamp}
                        </time>
                      ) : null}
                    </div>
                    {Array.isArray(msg.attachments) && msg.attachments.length > 0 ? (
                      <div className="kz-msg-attachments" aria-label="Message attachments">
                        {msg.attachments.map((att, attIdx) => (
                          <Squircle
                            key={`${msg.id}-att-${attIdx}-${att.name}`}
                            cornerRadius={10}
                            borderColor="var(--color-border)"
                            className="kz-attachment-chip kz-msg-attachment-chip"
                          >
                            {isImageAttachmentMime(att.mimeType) ? (
                              <ImageIcon size={13} aria-hidden="true" style={{ flexShrink: 0 }} />
                            ) : (
                              <FileText size={13} aria-hidden="true" style={{ flexShrink: 0 }} />
                            )}
                            <span className="kz-attachment-name" title={att.name}>
                              {att.name}
                            </span>
                            {att.sizeBytes > 0 ? (
                              <span className="kz-attachment-size">
                                {formatHumanByteSize(att.sizeBytes)}
                              </span>
                            ) : null}
                          </Squircle>
                        ))}
                      </div>
                    ) : null}
                    <div className="kz-msg-user-text">{msg.content}</div>
                    <div className="kz-msg-actions">
                      <Squircle
                        as="button"
                        type="button"
                        inline
                        cornerRadius={8}
                        className="kz-msg-action-btn"
                        onClick={() => handleCopy(msg.id, msg.content)}
                        aria-label={copiedId === msg.id ? 'Copied message' : 'Copy message'}
                      >
                        <span className="kz-swap-label">
                          {copiedId === msg.id ? <Check size={13} /> : <Copy size={13} />}
                          <span>{copiedId === msg.id ? 'Copied' : 'Copy'}</span>
                        </span>
                      </Squircle>
                      {onToggleStarMessage ? (
                        <Squircle
                          as="button"
                          type="button"
                          inline
                          cornerRadius={8}
                          className={`kz-msg-action-btn kz-like-btn${starredMessageIds?.has(msg.id) ? ' is-starred' : ''}`}
                          aria-label={
                            starredMessageIds?.has(msg.id) ? 'Unstar message' : 'Star message'
                          }
                          aria-pressed={starredMessageIds?.has(msg.id) ?? false}
                          onClick={() => onToggleStarMessage(msg)}
                        >
                          <Star
                            size={13}
                            fill={starredMessageIds?.has(msg.id) ? 'currentColor' : 'none'}
                          />
                        </Squircle>
                      ) : null}
                    </div>
                  </div>
                </article>
              );
            }

            const isStreamingThis =
              msg.id === streamingMessageId || msg.status === 'streaming';
            const isLatestAssistant = idx === lastAssistantIndex;
            const visibleContent = stripReasoningTags(msg.content);
            const feedback = messageFeedback[msg.id];

            return (
              <article
                key={msg.id}
                className="kz-msg-row kz-msg-row-assistant"
                aria-label="Hoshi response"
              >
                <div className="kz-msg-avatar-mark" aria-hidden="true">
                  <BrandMark size={28} />
                </div>

                <div className="kz-msg-content-col">
                  <div className="kz-msg-meta">
                    <span className="kz-msg-sender">Hoshi</span>
                    {msg.think_longer ? (
                      <span className="kz-msg-badge">Deep thought</span>
                    ) : null}
                    {timestamp ? (
                      <time className="kz-msg-time" dateTime={msg.created_at}>
                        {timestamp}
                      </time>
                    ) : null}
                  </div>

                  <div className="kz-msg-assistant-body">
                    {isStreamingThis && !visibleContent ? (
                      <div className="kz-thinking-row" role="status" aria-label="Hoshi is thinking">
                        <span className="kz-shimmer-text">Thinking…</span>
                      </div>
                    ) : visibleContent ? (
                      <MarkdownContent content={visibleContent} />
                    ) : null}

                    {msg.status === 'stopped' ? (
                      <div className="kz-stopped-label">Stopped</div>
                    ) : null}

                    {msg.status === 'error' ? (
                      <Squircle
                        cornerRadius={12}
                        className="kz-banner kz-banner-error kz-error-card"
                        role="alert"
                      >
                        <span className="kz-error-card-copy">
                          <AlertCircle size={15} aria-hidden="true" />
                          <span>
                            {friendlyErrorMessage(
                              (msg.error_code ?? 'UPSTREAM_ERROR') as ErrorCode,
                            )}
                          </span>
                        </span>
                        {isLatestAssistant && !streamingMessageId ? (
                          <Squircle
                            as="button"
                            type="button"
                            inline
                            cornerRadius={8}
                            className="kz-btn kz-btn-secondary kz-btn-compact"
                            onClick={onRegenerate}
                            disabled={isOffline || isPendingStream}
                            aria-busy={isPendingStream || undefined}
                          >
                            <RefreshCw size={12} />
                            <span>Retry</span>
                          </Squircle>
                        ) : null}
                      </Squircle>
                    ) : null}
                  </div>

                  <div className="kz-msg-actions">
                    {isStreamingThis ? (
                      <Squircle
                        as="button"
                        type="button"
                        inline
                        cornerRadius={8}
                        className="kz-msg-action-btn"
                        onClick={onStop}
                      >
                        <Square size={12} />
                        <span>Stop</span>
                      </Squircle>
                    ) : null}

                    {visibleContent ? (
                      <Squircle
                        as="button"
                        type="button"
                        inline
                        cornerRadius={8}
                        className="kz-msg-action-btn"
                        onClick={() => handleCopy(msg.id, visibleContent)}
                        aria-label={copiedId === msg.id ? 'Copied reply' : 'Copy reply'}
                      >
                        <span className="kz-swap-label">
                          {copiedId === msg.id ? <Check size={13} /> : <Copy size={13} />}
                          <span>{copiedId === msg.id ? 'Copied' : 'Copy'}</span>
                        </span>
                      </Squircle>
                    ) : null}

                    {visibleContent && !isStreamingThis && onToggleStarMessage ? (
                      <Squircle
                        as="button"
                        type="button"
                        inline
                        cornerRadius={8}
                        className={`kz-msg-action-btn kz-like-btn${starredMessageIds?.has(msg.id) ? ' is-starred' : ''}`}
                        aria-label={
                          starredMessageIds?.has(msg.id) ? 'Unstar message' : 'Star message'
                        }
                        aria-pressed={starredMessageIds?.has(msg.id) ?? false}
                        onClick={() => onToggleStarMessage(msg)}
                      >
                        <Star
                          size={13}
                          fill={starredMessageIds?.has(msg.id) ? 'currentColor' : 'none'}
                        />
                      </Squircle>
                    ) : null}

                    {visibleContent && !isStreamingThis && onFeedback ? (
                      <>
                        <Squircle
                          as="button"
                          type="button"
                          inline
                          cornerRadius={8}
                          className={`kz-msg-action-btn kz-like-btn${feedback === 'like' ? ' is-selected' : ''}`}
                          aria-label="Like reply"
                          aria-pressed={feedback === 'like'}
                          onClick={() => onFeedback(msg.id, 'like')}
                        >
                          <ThumbsUp size={13} />
                        </Squircle>
                        <Squircle
                          as="button"
                          type="button"
                          inline
                          cornerRadius={8}
                          className={`kz-msg-action-btn kz-like-btn${feedback === 'dislike' ? ' is-selected-neg' : ''}`}
                          aria-label="Dislike reply"
                          aria-pressed={feedback === 'dislike'}
                          onClick={() => onFeedback(msg.id, 'dislike')}
                        >
                          <ThumbsDown size={13} />
                        </Squircle>
                      </>
                    ) : null}

                    {isLatestAssistant &&
                    !isStreamingThis &&
                    !streamingMessageId &&
                    msg.status !== 'error' ? (
                      <Squircle
                        as="button"
                        type="button"
                        inline
                        cornerRadius={8}
                        className="kz-msg-action-btn"
                        onClick={onRegenerate}
                        disabled={isOffline || isPendingStream}
                        aria-busy={isPendingStream || undefined}
                      >
                        <RefreshCw size={13} />
                        <span>Regenerate</span>
                      </Squircle>
                    ) : null}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>

      {!stickToBottom ? (
        <Squircle
          as="button"
          type="button"
          inline
          cornerRadius={20}
          borderColor="var(--color-border)"
          className="kz-jump-btn"
          onClick={jumpToBottom}
        >
          <ArrowDown size={13} />
          <span>Jump to bottom</span>
        </Squircle>
      ) : null}
    </div>
  );
};
