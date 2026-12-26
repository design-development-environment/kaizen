import React from 'react';
import { BrandMark } from './BrandMark';
import { Squircle } from './Squircle';

export interface WelcomeScreenProps {
  displayName: string;
  isOffline: boolean;
  disabled: boolean;
  onSelectPrompt: (prompt: string) => void;
  composer: React.ReactNode;
}

const STARTER_PROMPTS = [
  {
    title: 'Explain a concept simply',
    sub: 'Clear, concise summary with an example',
    prompt: 'Explain how PKCE OAuth works in simple terms with a short example.',
  },
  {
    title: 'Write a clean helper',
    sub: 'TypeScript snippet with edge cases',
    prompt: 'Write a clean TypeScript debounce function with proper types.',
  },
  {
    title: 'Plan a quiet weekend',
    sub: 'Balanced schedule with downtime',
    prompt: 'Help me plan a calm, restorative weekend with a simple schedule.',
  },
  {
    title: 'Meet Hoshi',
    sub: 'Learn what this assistant is built on',
    prompt: 'Who are you and what model are you built on?',
  },
];

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({
  displayName,
  isOffline,
  disabled,
  onSelectPrompt,
  composer,
}) => {
  const friendlyName = displayName.trim() || 'there';

  return (
    <section className="kz-welcome" aria-label="Welcome">
      <div className="kz-welcome-inner">
        <div className="kz-welcome-head">
          <BrandMark size={40} />
          <h1 className="kz-welcome-title">Welcome, {friendlyName}</h1>
          <p className="kz-welcome-sub">What would you like to work on with Hoshi?</p>
        </div>

        <div className="kz-welcome-composer">{composer}</div>

        <div className="kz-chips" aria-label="Suggested prompts">
          {STARTER_PROMPTS.map((item) => (
            <Squircle
              key={item.title}
              as="button"
              type="button"
              cornerRadius={14}
              borderColor="var(--color-border)"
              className="kz-chip"
              disabled={isOffline || disabled}
              onClick={() => onSelectPrompt(item.prompt)}
            >
              <strong>{item.title}</strong>
              <span className="kz-chip-sub">{item.sub}</span>
            </Squircle>
          ))}
        </div>
      </div>
    </section>
  );
};
