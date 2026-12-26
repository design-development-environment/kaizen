import type { AttachmentMimeType, ChatAttachmentInput, ComposerAttachment } from '../types';

export const CHAT_ATTACHMENTS_BUCKET = 'chat-attachments';
export const MAX_ATTACHMENTS = 5;
export const MAX_ATTACHMENT_NAME_CHARS = 120;
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MiB (10,485,760 bytes)
export const INLINE_TEXT_ATTACHMENT_MAX_BYTES = 256 * 1024; // 256 KB inline; larger text uploads to Storage

export const ALLOWED_ATTACHMENT_MIME_TYPES: ReadonlySet<AttachmentMimeType> = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/json',
]);

export const ATTACHMENT_FILE_ACCEPT = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/json',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.pdf',
  '.txt',
  '.md',
  '.markdown',
  '.csv',
  '.json',
].join(',');

const EXTENSION_MIME_MAP: Readonly<Record<string, AttachmentMimeType>> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.markdown': 'text/markdown',
  '.csv': 'text/csv',
  '.json': 'application/json',
};

const GENERIC_BROWSER_MIMES = new Set([
  '',
  'application/octet-stream',
  'application/vnd.ms-excel',
]);

export function normalizeAttachmentMimeType(raw: string): string {
  const base = raw.trim().toLowerCase().split(';')[0]?.trim() ?? '';
  if (base === 'image/jpg') return 'image/jpeg';
  if (base === 'text/x-markdown') return 'text/markdown';
  return base;
}

export function isImageAttachmentMime(mime: string): boolean {
  return mime === 'image/png' || mime === 'image/jpeg' || mime === 'image/webp';
}

export function isPdfAttachmentMime(mime: string): boolean {
  return mime === 'application/pdf';
}

export function isTextAttachmentMime(mime: string): boolean {
  return (
    mime === 'text/plain' ||
    mime === 'text/markdown' ||
    mime === 'text/csv' ||
    mime === 'application/json'
  );
}

/**
 * Resolves a File's MIME type against the contract allow-list, falling back to
 * known file extensions when the browser omits or generalizes the MIME type.
 */
export function resolveAttachmentMimeType(file: Pick<File, 'name' | 'type'>): AttachmentMimeType | null {
  const normalized = normalizeAttachmentMimeType(file.type ?? '');
  if (ALLOWED_ATTACHMENT_MIME_TYPES.has(normalized as AttachmentMimeType)) {
    return normalized as AttachmentMimeType;
  }
  if (!GENERIC_BROWSER_MIMES.has(normalized)) {
    return null;
  }
  const lowerName = file.name.trim().toLowerCase();
  const dotIdx = lowerName.lastIndexOf('.');
  if (dotIdx === -1) return null;
  const ext = lowerName.slice(dotIdx);
  return EXTENSION_MIME_MAP[ext] ?? null;
}

/**
 * Strips null bytes and collapses CRLF / ASCII control chars into single spaces,
 * matching backend sanitizeAttachmentName() and capping at 120 characters.
 */
export function sanitizeAttachmentName(raw: string): string {
  let out = '';
  let prevWasSpace = false;
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code === 0) continue; // strip null byte
    const isControl = (code >= 1 && code <= 31) || code === 127;
    if (isControl) {
      if (!prevWasSpace) {
        out += ' ';
        prevWasSpace = true;
      }
      continue;
    }
    const ch = raw[i];
    out += ch;
    prevWasSpace = ch === ' ';
  }
  return out.trim().slice(0, MAX_ATTACHMENT_NAME_CHARS);
}

/**
 * Strips null bytes and normalizes CRLF / CR line endings to LF for text payloads.
 */
export function sanitizeTextAttachmentContent(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code === 0) continue;
    if (code === 13) {
      out += '\n';
      if (raw.charCodeAt(i + 1) === 10) i += 1;
      continue;
    }
    out += raw[i];
  }
  return out;
}

/**
 * Matches backend toSafeStorageFileName() for Storage object keys under <uid>/.
 */
export function toSafeStorageFileName(name: string): string {
  const cleaned = sanitizeAttachmentName(name)
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/\.{2,}/g, '.')
    .replace(/^[._-]+|[._-]+$/g, '');
  return (cleaned || 'attachment').slice(0, 80);
}

export function formatHumanByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function verifyAttachmentMagicBytes(
  bytes: Uint8Array,
  mimeType: AttachmentMimeType,
): boolean {
  if (bytes.byteLength === 0) return false;
  if (mimeType === 'image/png') {
    return (
      bytes.byteLength >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }
  if (mimeType === 'image/jpeg') {
    return (
      bytes.byteLength >= 3 &&
      bytes[0] === 0xff &&
      bytes[1] === 0xd8 &&
      bytes[2] === 0xff
    );
  }
  if (mimeType === 'image/webp') {
    return (
      bytes.byteLength >= 12 &&
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    );
  }
  if (mimeType === 'application/pdf') {
    const scanLimit = Math.min(bytes.byteLength, 1024);
    for (let i = 0; i <= scanLimit - 5; i += 1) {
      if (
        bytes[i] === 0x25 &&
        bytes[i + 1] === 0x50 &&
        bytes[i + 2] === 0x44 &&
        bytes[i + 3] === 0x46 &&
        bytes[i + 4] === 0x2d
      ) {
        return true;
      }
    }
    return false;
  }
  return isTextAttachmentMime(mimeType);
}

async function readHeaderBytes(file: File, length: number): Promise<Uint8Array> {
  const slice = file.slice(0, length);
  if (typeof slice.arrayBuffer === 'function') {
    return new Uint8Array(await slice.arrayBuffer());
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(new Uint8Array(reader.result as ArrayBuffer));
    };
    reader.onerror = () => reject(reader.error ?? new Error('Read failed'));
    reader.readAsArrayBuffer(slice);
  });
}

async function readTextSafely(file: File): Promise<string> {
  if (typeof file.text === 'function') {
    return file.text();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('Read failed'));
    reader.readAsText(file);
  });
}

function createAttachmentId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
}

export async function prepareComposerAttachment(
  file: File,
): Promise<{ ok: true; attachment: ComposerAttachment } | { ok: false; error: string }> {
  const safeName = sanitizeAttachmentName(file.name);
  if (!safeName) {
    return { ok: false, error: 'Attachment filename cannot be empty.' };
  }

  const mimeType = resolveAttachmentMimeType(file);
  if (!mimeType) {
    return {
      ok: false,
      error: `"${safeName}" isn't a supported file type. Use PNG, JPEG, WebP, PDF, TXT, Markdown, CSV, or JSON.`,
    };
  }

  if (file.size === 0) {
    return { ok: false, error: `"${safeName}" is empty. Choose a non-empty file.` };
  }

  if (file.size > MAX_ATTACHMENT_BYTES) {
    return {
      ok: false,
      error: `"${safeName}" is larger than 10 MB. Choose a file under 10 MB.`,
    };
  }

  if (isImageAttachmentMime(mimeType) || isPdfAttachmentMime(mimeType)) {
    let header: Uint8Array;
    try {
      header = await readHeaderBytes(file, 1024);
    } catch {
      return {
        ok: false,
        error: `Could not read "${safeName}". Please try choosing it again.`,
      };
    }

    if (!verifyAttachmentMagicBytes(header, mimeType)) {
      return {
        ok: false,
        error: `"${safeName}" doesn't match its file format (${mimeType}).`,
      };
    }

    let previewUrl: string | undefined;
    if (
      isImageAttachmentMime(mimeType) &&
      typeof URL !== 'undefined' &&
      typeof URL.createObjectURL === 'function'
    ) {
      previewUrl = URL.createObjectURL(file);
    }

    return {
      ok: true,
      attachment: {
        id: createAttachmentId(),
        name: safeName,
        mimeType,
        sizeBytes: file.size,
        file,
        previewUrl,
      },
    };
  }

  // Text files: small payloads send inline after CRLF + null stripping;
  // larger files (up to 10 MiB) upload through private Storage.
  if (file.size <= INLINE_TEXT_ATTACHMENT_MAX_BYTES) {
    let rawText: string;
    try {
      rawText = await readTextSafely(file);
    } catch {
      return {
        ok: false,
        error: `Could not read "${safeName}". Please try a plain text, Markdown, CSV, or JSON file.`,
      };
    }
    const sanitized = sanitizeTextAttachmentContent(rawText);
    const byteLen = new TextEncoder().encode(sanitized).byteLength;
    if (byteLen > MAX_ATTACHMENT_BYTES) {
      return {
        ok: false,
        error: `"${safeName}" is larger than 10 MB. Choose a file under 10 MB.`,
      };
    }
    if (!sanitized.trim()) {
      return { ok: false, error: `"${safeName}" is empty. Choose a file with text.` };
    }
    return {
      ok: true,
      attachment: {
        id: createAttachmentId(),
        name: safeName,
        mimeType,
        sizeBytes: byteLen,
        content: sanitized,
      },
    };
  }

  return {
    ok: true,
    attachment: {
      id: createAttachmentId(),
      name: safeName,
      mimeType,
      sizeBytes: file.size,
      file,
    },
  };
}

export function toChatAttachmentInput(att: ComposerAttachment): ChatAttachmentInput {
  return {
    name: sanitizeAttachmentName(att.name),
    mimeType: att.mimeType,
    sizeBytes: att.sizeBytes,
    ...(att.content !== undefined ? { content: att.content } : {}),
    ...(att.file ? { file: att.file } : {}),
  };
}

export function shouldUploadAttachmentToStorage(att: ChatAttachmentInput): boolean {
  if (att.storagePath) return false;
  if (!att.file) return false;
  if (isImageAttachmentMime(att.mimeType) || isPdfAttachmentMime(att.mimeType)) {
    return true;
  }
  const size = att.sizeBytes ?? att.file.size;
  return size > INLINE_TEXT_ATTACHMENT_MAX_BYTES;
}

export function revokeAttachmentPreview(att: Pick<ComposerAttachment, 'previewUrl'>): void {
  if (
    att.previewUrl &&
    typeof URL !== 'undefined' &&
    typeof URL.revokeObjectURL === 'function'
  ) {
    URL.revokeObjectURL(att.previewUrl);
  }
}
