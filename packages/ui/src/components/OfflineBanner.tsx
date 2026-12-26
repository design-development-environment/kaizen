import React from 'react';
import { WifiOff } from 'lucide-react';

export const OfflineBanner: React.FC<{ visible: boolean }> = ({ visible }) => {
  if (!visible) return null;
  return (
    <div className="kz-offline-bar" role="status" aria-live="polite">
      <WifiOff size={14} aria-hidden="true" />
      <span>You’re offline. Your loaded chats stay readable; reconnect to send messages.</span>
    </div>
  );
};
