import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Download, RefreshCw } from 'lucide-react';
import { formatHumanByteSize } from '../lib/attachments';
import { BrandMark } from './BrandMark';
import { Squircle } from './Squircle';

export interface WindowsDownloadMeta {
  available: boolean;
  version?: string;
  fileName?: string;
  sizeBytes?: number;
  publishedAt?: string | null;
  downloadUrl?: string;
  message?: string;
}

export interface DownloadPageProps {
  metaUrl?: string;
  onBack?: () => void;
}

export const DownloadPage: React.FC<DownloadPageProps> = ({
  metaUrl = '/api/download/windows/meta',
  onBack,
}) => {
  const [loading, setLoading] = useState(true);
  const [meta, setMeta] = useState<WindowsDownloadMeta | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadMeta = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(metaUrl, { headers: { Accept: 'application/json' } });
      if (res.status === 404) {
        const body = (await res.json().catch(() => ({}))) as WindowsDownloadMeta;
        setMeta({
          available: false,
          message: body.message ?? 'Windows installer is not published yet.',
        });
        return;
      }
      if (!res.ok) {
        setError('Could not check the latest Windows build right now.');
        return;
      }
      const data = (await res.json()) as WindowsDownloadMeta;
      setMeta(data);
    } catch {
      setError('Could not check the latest Windows build right now.');
    } finally {
      setLoading(false);
    }
  }, [metaUrl]);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  const handleBack = () => {
    if (onBack) {
      onBack();
    } else if (typeof window !== 'undefined') {
      window.location.href = '/';
    }
  };

  return (
    <main className="kz-auth-page" aria-label="Download Kaizen for Windows">
      <Squircle
        cornerRadius={24}
        borderColor="var(--color-border)"
        className="kz-auth-card"
        style={{ maxWidth: 460, textAlign: 'center', gap: 'var(--space-4)' }}
      >
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <BrandMark size={40} />
        </div>
        <div>
          <h1 className="kz-welcome-title" style={{ marginBottom: 'var(--space-1)' }}>
            Kaizen for Windows
          </h1>
          <p className="kz-welcome-sub">
            Fast, private desktop app bundling Kaizen locally with zero embedded keys.
          </p>
        </div>

        {loading ? (
          <div className="kz-boot" role="status" aria-live="polite" style={{ minHeight: 80 }}>
            <div className="kz-spinner" aria-hidden="true" />
            <span>Checking latest release…</span>
          </div>
        ) : error ? (
          <Squircle cornerRadius={12} className="kz-banner kz-banner-error" role="alert">
            <span>{error}</span>
            <button
              type="button"
              className="kz-btn kz-btn-secondary kz-btn-compact"
              onClick={() => void loadMeta()}
              style={{ marginLeft: 'auto' }}
            >
              <RefreshCw size={12} />
              <span>Retry</span>
            </button>
          </Squircle>
        ) : meta?.available ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
            <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>
              Version <strong>{meta.version}</strong>
              {meta.sizeBytes && meta.sizeBytes > 0
                ? ` · ${formatHumanByteSize(meta.sizeBytes)}`
                : ''}
              {meta.publishedAt
                ? ` · ${new Date(meta.publishedAt).toLocaleDateString()}`
                : ''}
            </div>
            <a
              href={meta.downloadUrl ?? '/api/download/windows'}
              className="kz-btn kz-btn-primary"
              style={{ textDecoration: 'none', justifyContent: 'center' }}
            >
              <Download size={16} />
              <span>Download Windows installer (.exe)</span>
            </a>
            <div style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>
              {meta.fileName ?? 'Kaizen-Setup-x64.exe'} · Windows 10/11 (x64)
            </div>
          </div>
        ) : (
          <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>
            {meta?.message ?? 'Windows installer is not published yet.'}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <button type="button" className="kz-btn kz-btn-ghost" onClick={handleBack}>
            <ArrowLeft size={14} />
            <span>Back to Kaizen</span>
          </button>
        </div>
      </Squircle>
    </main>
  );
};
