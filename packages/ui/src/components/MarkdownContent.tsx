import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { isTauriRuntime } from '../lib/env';
import { stripReasoningTags } from '../lib/sanitize';
import { CodeBlock } from './CodeBlock';

export interface MarkdownContentProps {
  content: string;
}

function isSafeHref(href: string | undefined): boolean {
  if (!href) return false;
  try {
    const parsed = new URL(href, 'https://kaizen.local');
    return (
      parsed.protocol === 'https:' ||
      parsed.protocol === 'http:' ||
      parsed.protocol === 'mailto:'
    );
  } catch {
    return false;
  }
}

/**
 * Renders assistant Markdown safely without raw HTML execution.
 * On desktop (Tauri), external links open in the user's default system browser.
 */
export const MarkdownContent: React.FC<MarkdownContentProps> = ({ content }) => {
  const safeContent = stripReasoningTags(content);

  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, href: string) => {
    if (!isTauriRuntime()) return;
    e.preventDefault();
    void import('@tauri-apps/plugin-opener')
      .then(({ openUrl }) => openUrl(href))
      .catch(() => {});
  };

  return (
    <div className="kz-md">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        skipHtml
        components={{
          pre({ children }) {
            return <>{children}</>;
          },
          code({ className, children, ...props }) {
            const match = /language-([\w-]+)/.exec(className || '');
            const rawText = String(children).replace(/\n$/, '');
            const isBlock = Boolean(match) || rawText.includes('\n');
            if (isBlock) {
              return <CodeBlock language={match?.[1]} code={rawText} />;
            }
            return (
              <code className={className} {...props}>
                {children}
              </code>
            );
          },
          a({ href, children, ...props }) {
            if (!isSafeHref(href)) {
              return <span>{children}</span>;
            }
            return (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => handleLinkClick(e, href as string)}
                {...props}
              >
                {children}
              </a>
            );
          },
        }}
      >
        {safeContent}
      </ReactMarkdown>
    </div>
  );
};
