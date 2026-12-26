import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { Squircle } from './Squircle';

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  busy = false,
  onConfirm,
  onCancel,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busy, onCancel]);

  if (!open) return null;

  return (
    <div
      className="kz-modal-overlay"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
    >
      <Squircle
        className="kz-modal-card kz-modal-card-sm"
        cornerRadius={18}
        borderColor="var(--color-border)"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="kz-confirm-title"
        aria-describedby="kz-confirm-desc"
      >
        <div className="kz-modal-header">
          <h2 id="kz-confirm-title" className="kz-modal-title">
            {title}
          </h2>
          <Squircle
            as="button"
            type="button"
            inline
            cornerRadius={8}
            className="kz-icon-btn"
            onClick={onCancel}
            disabled={busy}
            aria-label="Close dialog"
          >
            <X size={16} />
          </Squircle>
        </div>
        <div className="kz-modal-body">
          <p id="kz-confirm-desc" style={{ margin: 0, fontSize: 14, color: 'var(--color-text-secondary)' }}>
            {description}
          </p>
        </div>
        <div className="kz-modal-footer">
          <Squircle
            as="button"
            type="button"
            inline
            cornerRadius={10}
            className="kz-btn kz-btn-secondary"
            onClick={onCancel}
            disabled={busy}
          >
            {cancelLabel}
          </Squircle>
          <Squircle
            as="button"
            type="button"
            inline
            cornerRadius={10}
            className={`kz-btn ${destructive ? 'kz-btn-danger' : 'kz-btn-primary'}`}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? 'Working…' : confirmLabel}
          </Squircle>
        </div>
      </Squircle>
    </div>
  );
};
