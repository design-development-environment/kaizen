import { resolveLatestWindowsRelease } from '../../_lib/windowsRelease';

interface MinimalRequest {
  method?: string;
}

interface MinimalResponse {
  statusCode: number;
  setHeader(name: string, value: string): void;
  end(body?: string): void;
}

export default async function handler(req: MinimalRequest, res: MinimalResponse): Promise<void> {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    res.statusCode = 405;
    res.end(JSON.stringify({ available: false, error: 'Method not allowed.' }));
    return;
  }

  const resolved = await resolveLatestWindowsRelease();
  if (!resolved) {
    res.setHeader('Cache-Control', 'no-store');
    res.statusCode = 404;
    res.end(
      JSON.stringify({
        available: false,
        message: 'Windows installer is not published yet.',
      }),
    );
    return;
  }

  res.setHeader('Cache-Control', 'public, s-maxage=120, stale-while-revalidate=300');
  res.statusCode = 200;
  res.end(req.method === 'HEAD' ? undefined : JSON.stringify(resolved.meta));
}
