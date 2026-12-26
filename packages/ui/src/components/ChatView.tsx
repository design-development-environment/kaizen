import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  Check,
  Copy,
  RefreshCw,
  Square,
} from 'lucide-react';
import { friendlyErrorMessage } from '../lib/errors';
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
  onStop: () => void;
  onRegenerate: () => void;
  onCopyMessage: (text: string) => void;
}

export const ChatView: React.FC<ChatViewProps> = ({
  messages,
  streamingMessageId,
  isPendingStream = false,
  isOffline,
  onStop,
  onRegenerate,
  onCopyMessage,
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
            if (msg.role === 'user') {
              return (
                <article key={msg.id} className="kz-msg-user-wrap" aria-label="Your message">
                  <Squircle cornerRadius={16} className="kz-msg-user-bubble">
                    {msg.content}
                  </Squircle>
                  <div className="kz-msg-actions">
                    <Squircle
                      as="button"
                      type="button"
                      inline
                      cornerRadius={6}
                      className="kz-msg-action-btn"
                      onClick={() => handleCopy(msg.id, msg.content)}
                      aria-label={copiedId === msg.id ? 'Copied message' : 'Copy message'}
                    >
                      {copiedId === msg.id ? <Check size={13} /> : <Copy size={13} />}
                      <span>{copiedId === msg.id ? 'Copied' : 'Copy'}</span>
                    </Squircle>
                  </div>
                </article>
              );
            }

            const isStreamingThis =
              msg.id === streamingMessageId || msg.status === 'streaming';
            const isLatestAssistant = idx === lastAssistantIndex;
            const visibleContent = stripReasoningTags(msg.content);

            return (
              <article
                key={msg.id}
                className="kz-msg-assistant-wrap"
                aria-label="Hoshi response"
              >
                <div className="kz-msg-assistant-header">
                  <BrandMark size={18} />
                  <span>Hoshi</span>
                </div>

                <div className="kz-msg-assistant-body">
                  {isStreamingThis && !visibleContent ? (
                    <div className="kz-typing-dots" role="status" aria-label="Hoshi is thinking">
                      <span className="kz-typing-dot" />
                      <span className="kz-typing-dot" />
                      <span className="kz-typing-dot" />
                    </div>
                  ) : visibleContent ? (
                    <MarkdownContent content={visibleContent} />
                  ) : null}

                  {msg.status === 'stopped' ? (
                    <div className="kz-stopped-label" style={{ marginTop: 6 }}>
                      Stopped
                    </div>
                  ) : null}

                  {msg.status === 'error' ? (
                    <Squircle
                      cornerRadius={12}
                      className="kz-banner kz-banner-error"
                      style={{ marginTop: visibleContent ? 10 : 0, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}
                      role="alert"
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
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
                          className="kz-btn kz-btn-secondary"
                          style={{ minHeight: 28, padding: '0 10px', fontSize: 12 }}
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
                      cornerRadius={6}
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
                      cornerRadius={6}
                      className="kz-msg-action-btn"
                      onClick={() => handleCopy(msg.id, visibleContent)}
                      aria-label={copiedId === msg.id ? 'Copied reply' : 'Copy reply'}
                    >
                      {copiedId === msg.id ? <Check size={13} /> : <Copy size={13} />}
                      <span>{copiedId === msg.id ? 'Copied' : 'Copy'}</span>
                    </Squircle>
                  ) : null}

                  {isLatestAssistant && !isStreamingThis && !streamingMessageId && msg.status !== 'error' ? (
                    <Squircle
                      as="button"
                      type="button"
                      inline
                      cornerRadius={6}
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
          cornerRadius={16}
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
