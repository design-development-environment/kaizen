import { isTauriRuntime } from './env';

export type ParsedDeepLink =
  | { kind: 'callback'; code: string; flowId?: string }
  | { kind: 'error'; error: string; description?: string }
  | { kind: 'ignored' };

/**
 * Strictly validates desktop OAuth callbacks matching `kaizen://auth/callback`.
 * Rejects any unexpected scheme, host, or path.
 */
export function parseAuthDeepLink(rawUrl: string): ParsedDeepLink {
  if (!rawUrl || typeof rawUrl !== 'string') return { kind: 'ignored' };

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { kind: 'ignored' };
  }

  if (parsed.protocol !== 'kaizen:') return { kind: 'ignored' };
  if (parsed.hostname !== 'auth' || parsed.pathname !== '/callback') {
    return { kind: 'ignored' };
  }

  const error = parsed.searchParams.get('error');
  if (error) {
    return {
      kind: 'error',
      error,
      description: parsed.searchParams.get('error_description') ?? undefined,
    };
  }

  const code = parsed.searchParams.get('code');
  if (!code) return { kind: 'ignored' };

  const flowId = parsed.searchParams.get('sb_flow_id') ?? undefined;
  return { kind: 'callback', code, flowId };
}

/**
 * Validates that an external OAuth URL is strictly HTTPS before passing to the system browser.
 */
export function isSafeOAuthUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Subscribes to both cold-start and warm-start `kaizen://auth/callback` deep links in Tauri v2.
 * Guards against duplicate processing of the same authorization code.
 */
export async function listenForDesktopDeepLinks(
  handler: (result: Exclude<ParsedDeepLink, { kind: 'ignored' }>) => void,
): Promise<() => void> {
  if (!isTauriRuntime()) return () => {};

  const seenCodes = new Set<string>();
  const dispatch = (urls: string[] | null | undefined) => {
    if (!urls) return;
    for (const url of urls) {
      const parsed = parseAuthDeepLink(url);
      if (parsed.kind === 'ignored') continue;
      if (parsed.kind === 'callback') {
        if (seenCodes.has(parsed.code)) continue;
        seenCodes.add(parsed.code);
      }
      handler(parsed);
    }
  };

  try {
    const deepLink = await import('@tauri-apps/plugin-deep-link');
    const startUrls = await deepLink.getCurrent();
    dispatch(startUrls);
    const unlisten = await deepLink.onOpenUrl((urls) => {
      dispatch(urls);
    });
    return unlisten;
  } catch {
    return () => {};
  }
}
