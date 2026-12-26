import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { Squircle } from './Squircle';

export interface CodeBlockProps {
  language?: string;
  code: string;
}

export const CodeBlock: React.FC<CodeBlockProps> = ({ language, code }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard API may be unavailable in restricted contexts.
    }
  };

  return (
    <Squircle
      cornerRadius={12}
      borderColor="var(--color-border)"
      className="kz-code-block"
    >
      <div className="kz-code-header">
        <span className="kz-code-lang">{language || 'text'}</span>
        <Squircle
          as="button"
          type="button"
          inline
          cornerRadius={6}
          className="kz-code-copy"
          onClick={() => void handleCopy()}
          aria-label={copied ? 'Copied code' : 'Copy code'}
        >
          {copied ? <Check size={13} /> : <Copy size={13} />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </Squircle>
      </div>
      <pre className="kz-code-pre">
        <code>{code}</code>
      </pre>
    </Squircle>
  );
};
