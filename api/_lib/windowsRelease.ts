const DEFAULT_RELEASE_REPO = 'design-development-environment/kaizen';
const REPO_PATTERN = /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/;
const ALLOWED_UPSTREAM_HOSTS = new Set([
  'api.github.com',
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
]);

export interface WindowsReleaseMeta {
  available: true;
  version: string;
  fileName: string;
  sizeBytes: number;
  publishedAt: string | null;
  downloadUrl: '/api/download/windows';
}

export interface ResolvedWindowsAsset {
  meta: WindowsReleaseMeta;
  assetApiUrl: string;
  token: string;
}

interface GitHubAsset {
  name?: string;
  size?: number;
  url?: string;
  content_type?: string;
}

interface GitHubRelease {
  tag_name?: string;
  draft?: boolean;
  published_at?: string | null;
  assets?: GitHubAsset[];
}

export function getReleaseRepo(): string {
  const configured = process.env.GITHUB_RELEASE_REPO?.trim();
  if (configured && REPO_PATTERN.test(configured)) {
    return configured;
  }
  return DEFAULT_RELEASE_REPO;
}

export function getReleaseToken(): string {
  return process.env.GITHUB_RELEASE_TOKEN?.trim() ?? '';
}

export function sanitizeDownloadFileName(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code <= 31 || code === 127) {
      out += '-';
      continue;
    }
    out += raw[i];
  }
  const cleaned = out
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/\.{2,}/g, '.')
    .replace(/^[._-]+|[._-]+$/g, '')
    .slice(0, 120);
  if (!cleaned || !cleaned.toLowerCase().endsWith('.exe')) {
    return 'Kaizen-Setup-x64.exe';
  }
  return cleaned;
}

export function isAllowedUpstreamUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    return ALLOWED_UPSTREAM_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function buildGitHubHeaders(token: string, accept: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: accept,
    'User-Agent': 'Kaizen-Download-Proxy/1.0',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

function pickWindowsAsset(release: GitHubRelease, repo: string): ResolvedWindowsAsset | null {
  if (release.draft) return null;
  const assets = Array.isArray(release.assets) ? release.assets : [];
  const exeAssets = assets.filter(
    (a) =>
      typeof a.name === 'string' &&
      a.name.toLowerCase().endsWith('.exe') &&
      typeof a.url === 'string' &&
      a.url.startsWith(`https://api.github.com/repos/${repo}/releases/assets/`),
  );
  if (exeAssets.length === 0) return null;

  const preferred =
    exeAssets.find((a) => a.name!.toLowerCase().includes('x64-setup.exe')) ??
    exeAssets.find((a) => a.name!.toLowerCase().includes('x64')) ??
    exeAssets[0];

  const version = String(release.tag_name ?? 'v0.1.0').replace(/[^\w.-]/g, '').slice(0, 32) || 'v0.1.0';
  return {
    meta: {
      available: true,
      version,
      fileName: sanitizeDownloadFileName(preferred.name!),
      sizeBytes: typeof preferred.size === 'number' && preferred.size > 0 ? Math.floor(preferred.size) : 0,
      publishedAt: typeof release.published_at === 'string' ? release.published_at : null,
      downloadUrl: '/api/download/windows',
    },
    assetApiUrl: preferred.url!,
    token: getReleaseToken(),
  };
}

/**
 * Resolves the latest published Windows installer release without exposing
 * upstream repository URLs, asset URLs, or credentials to clients.
 */
export async function resolveLatestWindowsRelease(): Promise<ResolvedWindowsAsset | null> {
  const repo = getReleaseRepo();
  const token = getReleaseToken();
  const headers = buildGitHubHeaders(token, 'application/vnd.github+json');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const latestRes = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers,
      signal: controller.signal,
    });
    if (latestRes.ok) {
      const release = (await latestRes.json()) as GitHubRelease;
      const picked = pickWindowsAsset(release, repo);
      if (picked) return picked;
    }

    // Fall back to recent releases so published prereleases work seamlessly.
    const listRes = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=5`, {
      headers,
      signal: controller.signal,
    });
    if (!listRes.ok) return null;
    const list = (await listRes.json()) as GitHubRelease[];
    if (!Array.isArray(list)) return null;
    for (const release of list) {
      const picked = pickWindowsAsset(release, repo);
      if (picked) return picked;
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchWindowsAssetStream(
  resolved: ResolvedWindowsAsset,
  method: 'GET' | 'HEAD',
): Promise<Response | null> {
  if (!isAllowedUpstreamUrl(resolved.assetApiUrl)) {
    return null;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25_000);
  try {
    const upstream = await fetch(resolved.assetApiUrl, {
      method,
      headers: buildGitHubHeaders(resolved.token, 'application/octet-stream'),
      redirect: 'follow',
      signal: controller.signal,
    });
    if (!upstream.ok) return null;
    if (upstream.url && !isAllowedUpstreamUrl(upstream.url)) {
      return null;
    }
    return upstream;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
