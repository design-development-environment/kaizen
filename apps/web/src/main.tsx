import React from 'react';
import ReactDOM from 'react-dom/client';
import { DownloadPage, KaizenApp } from '@kaizen/ui';

const isDownloadRoute =
  typeof window !== 'undefined' &&
  (window.location.pathname === '/download' ||
    window.location.pathname === '/download/');

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {isDownloadRoute ? <DownloadPage /> : <KaizenApp />}
  </React.StrictMode>,
);
