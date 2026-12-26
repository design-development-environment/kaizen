import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  INLINE_TEXT_ATTACHMENT_MAX_BYTES,
  MAX_ATTACHMENTS,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENT_NAME_CHARS,
  formatHumanByteSize,
  prepareComposerAttachment,
  sanitizeAttachmentName,
  sanitizeTextAttachmentContent,
  shouldUploadAttachmentToStorage,
  toChatAttachmentInput,
  toSafeStorageFileName,
  verifyAttachmentMagicBytes,
} from '../lib/attachments';
import { Composer } from '../components/Composer';
import { KaizenApp } from '../components/KaizenApp';
import { createMockBackend } from '../lib/mockBackend';
import type { ChatAttachmentInput, ComposerAttachment } from '../types';

const REAL_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);
const REAL_JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const REAL_WEBP = new TextEncoder().encode('RIFF\x24\x00\x00\x00WEBPVP8 ');
const REAL_PDF = new TextEncoder().encode('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF');

describe('attachments helpers', () => {
  it('sanitizes filenames: strips null bytes, collapses CRLF/control chars, caps at 120 chars', () => {
    const dirty = `  report\u0000\r\nfinal\t\x07${'a'.repeat(140)}.pdf`;
    const clean = sanitizeAttachmentName(dirty);
    expect(clean.includes('\u0000')).toBe(false);
    expect(clean.includes('\r')).toBe(false);
    expect(clean.includes('\n')).toBe(false);
    expect(clean.startsWith('report final')).toBe(true);
    expect(clean.length).toBe(MAX_ATTACHMENT_NAME_CHARS);

    const storageKey = toSafeStorageFileName('../secret\r\nfile (1).png');
    expect(storageKey).not.toContain('..');
    expect(storageKey).not.toContain('/');
    expect(storageKey).not.toContain('\n');
    expect(storageKey).toMatch(/^[A-Za-z0-9._-]+$/);
  });

  it('strips null bytes and normalizes CRLF line endings in text content', () => {
    const raw = 'line1\r\nline2\u0000\rline3\n';
    expect(sanitizeTextAttachmentContent(raw)).toBe('line1\nline2\nline3\n');
  });

  it('verifies magic bytes for PNG, JPEG, WebP, and PDF and rejects spoofs', () => {
    expect(verifyAttachmentMagicBytes(REAL_PNG, 'image/png')).toBe(true);
    expect(verifyAttachmentMagicBytes(REAL_JPEG, 'image/jpeg')).toBe(true);
    expect(verifyAttachmentMagicBytes(REAL_WEBP, 'image/webp')).toBe(true);
    expect(verifyAttachmentMagicBytes(REAL_PDF, 'application/pdf')).toBe(true);

    const fake = new TextEncoder().encode('not-a-real-binary-header');
    expect(verifyAttachmentMagicBytes(fake, 'image/png')).toBe(false);
    expect(verifyAttachmentMagicBytes(fake, 'image/jpeg')).toBe(false);
    expect(verifyAttachmentMagicBytes(fake, 'image/webp')).toBe(false);
    expect(verifyAttachmentMagicBytes(fake, 'application/pdf')).toBe(false);
  });

  it('prepares allowed files, normalizes image/jpg, enforces 10 MiB cap, and rejects SVG/spoofs', async () => {
    // Allowed PNG
    const pngFile = new File([REAL_PNG], 'diagram.png', { type: 'image/png' });
    const pngRes = await prepareComposerAttachment(pngFile);
    expect(pngRes.ok).toBe(true);
    if (pngRes.ok) {
      expect(pngRes.attachment.mimeType).toBe('image/png');
      expect(pngRes.attachment.file).toBe(pngFile);
      expect(shouldUploadAttachmentToStorage(toChatAttachmentInput(pngRes.attachment))).toBe(true);
    }

    // Alias image/jpg -> image/jpeg
    const jpgFile = new File([REAL_JPEG], 'photo.jpg', { type: 'image/jpg' });
    const jpgRes = await prepareComposerAttachment(jpgFile);
    expect(jpgRes.ok).toBe(true);
    if (jpgRes.ok) {
      expect(jpgRes.attachment.mimeType).toBe('image/jpeg');
    }

    // WebP + PDF
    const webpRes = await prepareComposerAttachment(
      new File([REAL_WEBP], 'shot.webp', { type: 'image/webp' }),
    );
    expect(webpRes.ok).toBe(true);

    const pdfRes = await prepareComposerAttachment(
      new File([REAL_PDF], 'spec.pdf', { type: 'application/pdf' }),
    );
    expect(pdfRes.ok).toBe(true);

    // Small text file stays inline with CRLF + null stripped
    const txtRes = await prepareComposerAttachment(
      new File(['hello\r\nworld\u0000!'], 'notes.txt', { type: 'text/plain' }),
    );
    expect(txtRes.ok).toBe(true);
    if (txtRes.ok) {
      expect(txtRes.attachment.content).toBe('hello\nworld!');
      expect(shouldUploadAttachmentToStorage(toChatAttachmentInput(txtRes.attachment))).toBe(false);
    }

    // Disallowed SVG rejected
    const svgRes = await prepareComposerAttachment(
      new File(['<svg/>'], 'xss.svg', { type: 'image/svg+xml' }),
    );
    expect(svgRes.ok).toBe(false);

    // Spoofed PDF rejected
    const fakePdfRes = await prepareComposerAttachment(
      new File(['just text'], 'fake.pdf', { type: 'application/pdf' }),
    );
    expect(fakePdfRes.ok).toBe(false);

    // Over 10 MiB rejected
    const oversized = {
      name: 'huge.txt',
      type: 'text/plain',
      size: MAX_ATTACHMENT_BYTES + 1,
    } as File;
    const hugeRes = await prepareComposerAttachment(oversized);
    expect(hugeRes.ok).toBe(false);
    if (!hugeRes.ok) {
      expect(hugeRes.error).toMatch(/10 MB/i);
    }

    // Large text (>256 KB, <=10 MiB) routes to Storage instead of inline JSON
    const largeText = new File(['a'.repeat(INLINE_TEXT_ATTACHMENT_MAX_BYTES + 16)], 'big.csv', {
      type: 'text/csv',
    });
    const largeTextRes = await prepareComposerAttachment(largeText);
    expect(largeTextRes.ok).toBe(true);
    if (largeTextRes.ok) {
      expect(largeTextRes.attachment.content).toBeUndefined();
      expect(shouldUploadAttachmentToStorage(toChatAttachmentInput(largeTextRes.attachment))).toBe(true);
    }

    expect(formatHumanByteSize(512)).toBe('512 B');
    expect(formatHumanByteSize(2048)).toBe('2.0 KB');
    expect(formatHumanByteSize(5 * 1024 * 1024)).toBe('5.00 MB');
  });
});

describe('Composer & KaizenApp attachments', () => {
  it('enforces the 5-file cap and shows an error for a 6th file', async () => {
    const added: ComposerAttachment[] = [];
    render(
      <Composer
        value=""
        onChange={vi.fn()}
        onSend={vi.fn()}
        onStop={vi.fn()}
        isStreaming={false}
        isOffline={false}
        thinkLonger={false}
        onToggleThinkLonger={vi.fn()}
        rateLimit={null}
        attachments={added}
        onAddAttachment={(att) => {
          added.push(att);
        }}
        onRemoveAttachment={vi.fn()}
      />,
    );

    const input = screen.getByLabelText(/attach files/i) as HTMLInputElement;
    const files = Array.from({ length: MAX_ATTACHMENTS + 1 }, (_, i) =>
      new File([`note ${i}`], `note-${i}.txt`, { type: 'text/plain' }),
    );
    fireEvent.change(input, { target: { files } });

    expect(await screen.findByRole('alert')).toHaveTextContent(/only 5 files/i);
    await waitFor(() => {
      expect(added.length).toBe(MAX_ATTACHMENTS);
    });
  });

  it('sends structured attachments without inlining file text into message, and preserves draft on error', async () => {
    const user = userEvent.setup();
    const baseBackend = createMockBackend({ chunkDelayMs: 0 });
    let capturedMessage: string | undefined;
    let capturedAttachments: ChatAttachmentInput[] | undefined;
    let failNext = true;

    const backend = {
      ...baseBackend,
      async streamChat(input: Parameters<typeof baseBackend.streamChat>[0]) {
        capturedMessage = input.message;
        capturedAttachments = input.attachments;
        if (failNext) {
          failNext = false;
          input.onError({
            code: 'UPSTREAM_ERROR',
            message: 'Could not upload "diagram.png". Please try again.',
            retryable: true,
          });
          return;
        }
        await baseBackend.streamChat(input);
      },
    };

    const { container } = render(<KaizenApp backend={backend} />);

    await user.click(await screen.findByRole('tab', { name: /sign up/i }));
    await user.type(screen.getByLabelText(/name/i), 'Forge');
    await user.type(screen.getByLabelText(/email/i), 'forge-att@example.com');
    await user.type(screen.getByLabelText(/password/i), 'password123');
    await user.click(screen.getByRole('button', { name: /create account/i }));

    expect(
      await screen.findByRole('heading', { name: /welcome, forge/i }),
    ).toBeInTheDocument();

    const fileInput = screen.getByLabelText(/attach files/i) as HTMLInputElement;
    const pngFile = new File([REAL_PNG], 'diagram.png', { type: 'image/png' });
    const mdFile = new File(['# Title\r\nhello\u0000'], 'readme.md', { type: 'text/markdown' });
    fireEvent.change(fileInput, { target: { files: [pngFile, mdFile] } });

    expect(await screen.findByText('diagram.png')).toBeInTheDocument();
    expect(await screen.findByText('readme.md')).toBeInTheDocument();

    // First send fails before onMeta -> attachments must remain attached
    await user.click(screen.getByRole('button', { name: /send message/i }));
    expect(await screen.findByText(/Could not upload "diagram\.png"/i)).toBeInTheDocument();
    expect(screen.getByText('diagram.png')).toBeInTheDocument();
    expect(screen.getByText('readme.md')).toBeInTheDocument();

    // Retry succeeds -> structured attachments sent, message stays clean, chips rendered on user bubble
    await user.click(screen.getByRole('button', { name: /send message/i }));
    expect(await screen.findByLabelText(/message attachments/i)).toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: /^Regenerate$/ }, { timeout: 4000 }),
    ).toBeInTheDocument();
    expect(capturedMessage).toBe('');
    expect(capturedAttachments).toHaveLength(2);
    expect(capturedAttachments?.[0].name).toBe('diagram.png');
    expect(capturedAttachments?.[0].mimeType).toBe('image/png');
    expect(capturedAttachments?.[1].name).toBe('readme.md');
    expect(capturedAttachments?.[1].content).toBe('# Title\nhello');
    expect(container.textContent?.toLowerCase()).not.toContain('nvidia');
    expect(container.textContent?.toLowerCase()).not.toContain('nemotron');
  });
});
