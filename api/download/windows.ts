import {
  fetchWindowsAssetStream,
  resolveLatestWindowsRelease,
} from '../_lib/windowsRelease';

interface MinimalRequest {
  method?: string;
}

interface MinimalResponse {
  statusCode: number;
  setHeader(name: string, value: string): void;
  write(chunk: Uint8Array): boolean;
  end(body?: string | Uint8Array): void;
}

export default async function handler(req: MinimalRequest, res: MinimalResponse): Promise<void> {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cache-Control', 'private, no-store');

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.statusCode = 405;
    res.end(JSON.stringify({ error: 'Method not allowed.' }));
    return;
  }

  const resolved = await resolveLatestWindowsRelease();
  if (!resolved) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.statusCode = 404;
    res.end(JSON.stringify({ error: 'Windows installer is not published yet.' }));
    return;
  }

  const upstream = await fetchWindowsAssetStream(
    resolved,
    req.method === 'HEAD' ? 'HEAD' : 'GET',
  );
  if (!upstream) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.statusCode = 502;
    res.end(JSON.stringify({ error: 'Could not retrieve the Windows installer right now.' }));
    return;
  }

  res.setHeader('Content-Type', 'application/octet-stream');
  res.setHeader('Content-Disposition', `attachment; filename="${resolved.meta.fileName}"`);
  const upstreamLength = upstream.headers.get('content-length');
  if (upstreamLength && /^\d+$/.test(upstreamLength)) {
    res.setHeader('Content-Length', upstreamLength);
  } else if (resolved.meta.sizeBytes > 0) {
    res.setHeader('Content-Length', String(resolved.meta.sizeBytes));
  }

  res.statusCode = 200;
  if (req.method === 'HEAD' || !upstream.body) {
    res.end();
    return;
  }

  const reader = upstream.body.getReader();
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) res.write(value);
    }
    res.end();
  } catch {
    res.end();
  }
}
