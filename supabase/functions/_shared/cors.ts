const STATIC_ALLOWED_ORIGINS = new Set<string>([
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "tauri://localhost",
  "http://tauri.localhost",
  "https://tauri.localhost",
]);

export const EXPOSED_HEADERS =
  "X-Chat-Id, X-Message-Id, X-RateLimit-Remaining-Minute, X-RateLimit-Remaining-Day, Retry-After";

export function parseAllowedOrigins(webAppUrlEnv?: string | null): Set<string> {
  const allowed = new Set<string>(STATIC_ALLOWED_ORIGINS);
  if (!webAppUrlEnv) return allowed;
  for (const raw of webAppUrlEnv.split(",")) {
    const trimmed = raw.trim().replace(/\/+$/, "");
    if (trimmed) allowed.add(trimmed);
  }
  return allowed;
}

export function buildCorsHeaders(
  origin: string | null,
  webAppUrlEnv?: string | null,
  allowedMethods = "POST, OPTIONS",
): Record<string, string> {
  const allowed = parseAllowedOrigins(webAppUrlEnv);
  const normalizedOrigin = origin ? origin.trim().replace(/\/+$/, "") : "";
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": allowedMethods,
    "Access-Control-Expose-Headers": EXPOSED_HEADERS,
    Vary: "Origin",
  };
  if (normalizedOrigin && allowed.has(normalizedOrigin)) {
    headers["Access-Control-Allow-Origin"] = normalizedOrigin;
  }
  return headers;
}
