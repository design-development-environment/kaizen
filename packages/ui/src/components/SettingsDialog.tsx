import React, { useEffect, useState } from 'react';
import { Check, LogOut, Trash2, X } from 'lucide-react';
import type { ThemeMode, UserProfile, UserSettings } from '../types';
import { ConfirmDialog } from './ConfirmDialog';
import { Squircle } from './Squircle';

export interface SettingsDialogProps {
  open: boolean;
  user: UserProfile;
  settings: UserSettings;
  onClose: () => void;
  onSaveTheme: (theme: ThemeMode) => Promise<void>;
  onSaveProfile: (displayName: string) => Promise<void>;
  onSaveInstructions: (instructions: string) => Promise<void>;
  onSignOut: () => Promise<void>;
  onDeleteAllChats: () => Promise<void>;
  onDeleteAccount: () => Promise<void>;
}

const MAX_INSTRUCTIONS = 4000;

export const SettingsDialog: React.FC<SettingsDialogProps> = ({
  open,
  user,
  settings,
  onClose,
  onSaveTheme,
  onSaveProfile,
  onSaveInstructions,
  onSignOut,
  onDeleteAllChats,
  onDeleteAccount,
}) => {
  const [nameDraft, setNameDraft] = useState(user.display_name);
  const [instructionsDraft, setInstructionsDraft] = useState(settings.custom_instructions);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);
  const [savingInstructions, setSavingInstructions] = useState(false);
  const [instructionsSaved, setInstructionsSaved] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [confirmClearChats, setConfirmClearChats] = useState(false);
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);
  const [destructiveBusy, setDestructiveBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setNameDraft(user.display_name);
      setInstructionsDraft(settings.custom_instructions);
      setFeedback(null);
      setProfileSaved(false);
      setInstructionsSaved(false);
    }
  }, [open, user.display_name, settings.custom_instructions]);

  useEffect(() => {
    if (!open || confirmClearChats || confirmDeleteAccount) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, confirmClearChats, confirmDeleteAccount, onClose]);

  if (!open) return null;

  const showSaved = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => {
      setFeedback((cur) => (cur === msg ? null : cur));
    }, 1800);
  };

  const handleProfileSave = async () => {
    const trimmed = nameDraft.trim();
    if (!trimmed) return;
    setSavingProfile(true);
    setProfileSaved(false);
    try {
      await onSaveProfile(trimmed);
      setProfileSaved(true);
      showSaved('Name saved');
      setTimeout(() => setProfileSaved(false), 1800);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleInstructionsSave = async () => {
    setSavingInstructions(true);
    setInstructionsSaved(false);
    try {
      await onSaveInstructions(instructionsDraft.slice(0, MAX_INSTRUCTIONS));
      setInstructionsSaved(true);
      showSaved('Custom instructions saved');
      setTimeout(() => setInstructionsSaved(false), 1800);
    } finally {
      setSavingInstructions(false);
    }
  };

  const themeOptions: { value: ThemeMode; label: string }[] = [
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' },
    { value: 'system', label: 'System' },
  ];

  return (
    <>
      <div
        className="kz-modal-overlay"
        role="presentation"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <Squircle
          className="kz-modal-card"
          cornerRadius={20}
          borderColor="var(--color-border)"
          role="dialog"
          aria-modal="true"
          aria-labelledby="kz-settings-title"
        >
          <div className="kz-modal-header">
            <h2 id="kz-settings-title" className="kz-modal-title">
              Settings
            </h2>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {feedback ? (
                <span style={{ fontSize: 12, color: 'var(--color-success)', fontWeight: 500 }} role="status">
                  {feedback}
                </span>
              ) : null}
              <Squircle
                as="button"
                type="button"
                inline
                cornerRadius={8}
                className="kz-icon-btn"
                onClick={onClose}
                aria-label="Close settings"
              >
                <X size={16} />
              </Squircle>
            </div>
          </div>

          <div className="kz-modal-body">
            {/* Appearance */}
            <section className="kz-settings-section" aria-label="Appearance">
              <h3 className="kz-settings-heading">Appearance</h3>
              <div className="kz-settings-row">
                <div>
                  <div style={{ fontSize: 14, fontWeight: 500 }}>Theme</div>
                  <p className="kz-settings-desc">Match macOS or choose Light or Dark.</p>
                </div>
                <Squircle
                  cornerRadius={11}
                  className="kz-segmented kz-segmented-3"
                  style={{ width: 220, marginBottom: 0 }}
                  role="group"
                  aria-label="Theme preference"
                >
                  {themeOptions.map((opt) => (
                    <Squircle
                      key={opt.value}
                      as="button"
                      type="button"
                      cornerRadius={8}
                      className="kz-segmented-btn"
                      aria-pressed={settings.theme === opt.value}
                      onClick={() => void onSaveTheme(opt.value)}
                    >
                      {opt.label}
                    </Squircle>
                  ))}
                </Squircle>
              </div>
            </section>

            {/* Profile */}
            <section className="kz-settings-section" aria-label="Profile">
              <h3 className="kz-settings-heading">Profile</h3>
              <div className="kz-field">
                <label className="kz-label" htmlFor="settings-display-name">
                  Name
                </label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <Squircle
                    cornerRadius={10}
                    borderColor="var(--color-border-strong)"
                    className="kz-input-shell"
                    style={{ flex: 1 }}
                  >
                    <input
                      id="settings-display-name"
                      className="kz-input"
                      type="text"
                      maxLength={80}
                      value={nameDraft}
                      onChange={(e) => setNameDraft(e.target.value)}
                    />
                  </Squircle>
                  <Squircle
                    as="button"
                    type="button"
                    inline
                    cornerRadius={10}
                    className="kz-btn kz-btn-primary"
                    disabled={savingProfile || (!profileSaved && (!nameDraft.trim() || nameDraft.trim() === user.display_name))}
                    onClick={() => void handleProfileSave()}
                  >
                    <span className="kz-swap-label">
                      {profileSaved ? <Check size={14} /> : null}
                      <span>{savingProfile ? 'Saving…' : profileSaved ? 'Saved' : 'Save'}</span>
                    </span>
                  </Squircle>
                </div>
              </div>

              <div className="kz-field">
                <label className="kz-label" htmlFor="settings-email">
                  Email
                </label>
                <Squircle
                  cornerRadius={10}
                  borderColor="var(--color-border)"
                  style={{ backgroundColor: 'var(--color-surface)' }}
                >
                  <input
                    id="settings-email"
                    className="kz-input"
                    type="email"
                    value={user.email}
                    readOnly
                    style={{ backgroundColor: 'transparent', color: 'var(--color-text-secondary)' }}
                  />
                </Squircle>
              </div>
            </section>

            {/* Custom instructions */}
            <section className="kz-settings-section" aria-label="Custom instructions">
              <h3 className="kz-settings-heading">Custom instructions</h3>
              <p className="kz-settings-desc">
                Share preferences Hoshi should keep in mind across your conversations.
              </p>
              <Squircle
                cornerRadius={12}
                borderColor="var(--color-border-strong)"
                className="kz-input-shell"
              >
                <textarea
                  id="settings-instructions"
                  className="kz-textarea"
                  rows={4}
                  maxLength={MAX_INSTRUCTIONS}
                  placeholder="For example: Keep answers concise and prefer TypeScript examples."
                  value={instructionsDraft}
                  onChange={(e) => setInstructionsDraft(e.target.value)}
                />
              </Squircle>
              <div className="kz-settings-row">
                <span className="kz-counter">
                  {instructionsDraft.length} / {MAX_INSTRUCTIONS}
                </span>
                <Squircle
                  as="button"
                  type="button"
                  inline
                  cornerRadius={10}
                  className="kz-btn kz-btn-secondary"
                  disabled={savingInstructions || (!instructionsSaved && instructionsDraft === settings.custom_instructions)}
                  onClick={() => void handleInstructionsSave()}
                >
                  <span className="kz-swap-label">
                    {instructionsSaved ? <Check size={14} /> : null}
                    <span>
                      {savingInstructions
                        ? 'Saving…'
                        : instructionsSaved
                          ? 'Saved'
                          : 'Save instructions'}
                    </span>
                  </span>
                </Squircle>
              </div>
            </section>

            {/* Account & data */}
            <section className="kz-settings-section" aria-label="Account and data">
              <h3 className="kz-settings-heading">Account &amp; data</h3>
              <div className="kz-settings-actions">
                <Squircle
                  as="button"
                  type="button"
                  inline
                  cornerRadius={10}
                  className="kz-btn kz-btn-secondary"
                  onClick={() => void onSignOut()}
                >
                  <LogOut size={15} />
                  <span>Sign out</span>
                </Squircle>
                <Squircle
                  as="button"
                  type="button"
                  inline
                  cornerRadius={10}
                  className="kz-btn kz-btn-danger-soft"
                  onClick={() => setConfirmClearChats(true)}
                >
                  <Trash2 size={15} />
                  <span>Delete all chats</span>
                </Squircle>
                <Squircle
                  as="button"
                  type="button"
                  inline
                  cornerRadius={10}
                  className="kz-btn kz-btn-danger"
                  onClick={() => setConfirmDeleteAccount(true)}
                >
                  <span>Delete account</span>
                </Squircle>
              </div>
            </section>

            {/* About */}
            <section className="kz-settings-section" aria-label="About Kaizen">
              <h3 className="kz-settings-heading">About</h3>
              <Squircle cornerRadius={12} className="kz-about-box">
                <strong>Kaizen v2</strong>
                <span style={{ color: 'var(--color-text-secondary)' }}>Assistant: Hoshi</span>
                <span style={{ color: 'var(--color-text-secondary)' }}>
                  Kaizen’s private assistant
                </span>
              </Squircle>
            </section>
          </div>
        </Squircle>
      </div>

      <ConfirmDialog
        open={confirmClearChats}
        title="Delete all chats?"
        description="This permanently removes all of your conversation history across web and desktop."
        confirmLabel="Delete all"
        destructive
        busy={destructiveBusy}
        onCancel={() => setConfirmClearChats(false)}
        onConfirm={async () => {
          setDestructiveBusy(true);
          try {
            await onDeleteAllChats();
            setConfirmClearChats(false);
            showSaved('All chats deleted');
          } finally {
            setDestructiveBusy(false);
          }
        }}
      />

      <ConfirmDialog
        open={confirmDeleteAccount}
        title="Delete your account?"
        description="This permanently deletes your Kaizen profile, settings, and all chat history. This action cannot be undone."
        confirmLabel="Delete account"
        destructive
        busy={destructiveBusy}
        onCancel={() => setConfirmDeleteAccount(false)}
        onConfirm={async () => {
          setDestructiveBusy(true);
          try {
            await onDeleteAccount();
            setConfirmDeleteAccount(false);
          } finally {
            setDestructiveBusy(false);
          }
        }}
      />
    </>
  );
};
