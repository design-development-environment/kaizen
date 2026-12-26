import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DownloadPage } from '../components/DownloadPage';
import { OfflineBanner } from '../components/OfflineBanner';
import {
  isAllowedUpstreamUrl,
  sanitizeDownloadFileName,
} from '../../../../api/_lib/windowsRelease';

describe('MAU-2 download proxy helpers & UI', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sanitizes installer filenames and allow-lists HTTPS GitHub asset hosts only', () => {
    expect(sanitizeDownloadFileName('../Kaizen\r\nSetup x64.exe')).toBe('Kaizen-Setup-x64.exe');
    expect(sanitizeDownloadFileName('evil.bat')).toBe('Kaizen-Setup-x64.exe');
    expect(isAllowedUpstreamUrl('https://api.github.com/repos/a/b/releases/assets/1')).toBe(true);
    expect(isAllowedUpstreamUrl('https://objects.githubusercontent.com/some/path')).toBe(true);
    expect(isAllowedUpstreamUrl('http://api.github.com/insecure')).toBe(false);
    expect(isAllowedUpstreamUrl('https://evil.example.com/payload.exe')).toBe(false);
  });

  it('renders live Windows metadata with no github.com links or vendor terms', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          available: true,
          version: 'v0.2.0',
          fileName: 'Kaizen_0.2.0_x64-setup.exe',
          sizeBytes: 4 * 1024 * 1024,
          publishedAt: '2026-12-26T12:00:00Z',
          downloadUrl: '/api/download/windows',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const { container } = render(<DownloadPage />);
    const link = await screen.findByRole('link', { name: /download windows installer/i });
    expect(link).toHaveAttribute('href', '/api/download/windows');
    expect(screen.getByText(/v0\.2\.0/)).toBeInTheDocument();
    expect(container.innerHTML.toLowerCase()).not.toContain('github.com');
    expect(container.textContent?.toLowerCase()).not.toContain('nvidia');
    expect(container.textContent?.toLowerCase()).not.toContain('nemotron');
  });

  it('handles unpublished 404 state and network error retry cleanly', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ available: false, message: 'Windows installer is not published yet.' }),
          { status: 404, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    render(<DownloadPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not check/i);
    await user.click(screen.getByRole('button', { name: /retry/i }));
    expect(await screen.findByText(/not published yet/i)).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('renders offline retry button and invokes callback', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    render(<OfflineBanner visible onRetry={onRetry} />);
    await user.click(screen.getByRole('button', { name: /retry/i }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
