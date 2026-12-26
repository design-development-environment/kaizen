// Key-gated Sentry error capture for Supabase Edge Functions.
// No-ops when SENTRY_DSN is unset; never logs prompt, reply, or auth tokens.

interface ParsedSentryDsn {
  endpoint: string;
  publicKey: string;
}

function parseSentryDsn(dsn: string): ParsedSentryDsn | null {
  try {
    const url = new URL(dsn.trim());
    const publicKey = url.username;
    const projectId = url.pathname.replace(/^\/+/, "");
    if (!publicKey || !projectId) return null;
    return {
      endpoint: `${url.protocol}//${url.host}/api/${projectId}/store/`,
      publicKey,
    };
  } catch {
    return null;
  }
}

export async function reportEdgeError(params: {
  functionName: string;
  code: string;
  status?: number;
}): Promise<void> {
  const dsn = Deno.env.get("SENTRY_DSN")?.trim();
  if (!dsn) return;

  const parsed = parseSentryDsn(dsn);
  if (!parsed) return;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2000);
  try {
    await fetch(parsed.endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Sentry-Auth": `Sentry sentry_version=7, sentry_key=${parsed.publicKey}, sentry_client=kaizen-edge/1.0`,
      },
      body: JSON.stringify({
        platform: "javascript",
        level: "error",
        logger: params.functionName,
        message: `${params.functionName}: ${params.code}`,
        tags: {
          function: params.functionName,
          error_code: params.code,
          status: String(params.status ?? 500),
        },
      }),
      signal: controller.signal,
    });
  } catch {
    // Best-effort telemetry must never mask the primary response.
  } finally {
    clearTimeout(timer);
  }
}
