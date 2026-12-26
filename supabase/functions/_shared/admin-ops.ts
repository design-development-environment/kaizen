export const ALLOWED_ADMIN_OPS = [
  "delete_user_account",
  "finalize_assistant_message",
  "resolve_shared_chat",
] as const;

export type AllowedAdminOp = (typeof ALLOWED_ADMIN_OPS)[number];

const ALLOWED_ADMIN_OP_SET = new Set<string>(ALLOWED_ADMIN_OPS);

export function isAllowedAdminOp(op: string): op is AllowedAdminOp {
  return ALLOWED_ADMIN_OP_SET.has(op);
}

export function assertAllowedAdminOp(op: string): AllowedAdminOp {
  if (!isAllowedAdminOp(op)) {
    throw new Error(`Disallowed service-role operation: ${op}`);
  }
  return op;
}

const SHARE_TOKEN_RE = /^[A-Za-z0-9._~-]{16,128}$/;

export function parseShareToken(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!SHARE_TOKEN_RE.test(trimmed)) return null;
  return trimmed;
}
