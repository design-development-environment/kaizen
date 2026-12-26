import React from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';

export interface OfflineBannerProps {
  visible: boolean;
  onRetry?: () => void;
}

export const OfflineBanner: React.FC<OfflineBannerProps> = ({ visible, onRetry }) => {
  if (!visible) return null;
  return (
    <div className="kz-offline-bar" role="status" aria-live="polite">
      <WifiOff size={14} aria-hidden="true" />
      <span>You’re offline. Your loaded chats stay readable; reconnect to send messages.</span>
      {onRetry ? (
        <button
          type="button"
          className="kz-btn kz-btn-secondary kz-btn-compact"
          onClick={onRetry}
          style={{ marginLeft: 'auto' }}
        >
          <RefreshCw size={12} />
          <span>Retry</span>
        </button>
      ) : null}
    </div>
  );
};
