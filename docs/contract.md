# Kaizen v2 — System & Frontend Contract

- **Status:** Draft — awaiting Core (`@Skye`) confirmation
- **Design reference:** MAU-48 (`kaizen-v2.tokens.json`, commit `ccea1ab` on branch `v2`) & MAU-53 (`mau-53/` core screens)
- **Product brief:** [Kaizen v2 plan brief (Notion)](https://app.notion.com/p/Kaizen-v2-plan-brief-442eea39d73d819fbd4bf1b857e1e4e1)
- **Repo:** `design-development-environment/kaizen` (branch `v2` / feature branch `feat/m3-v2-frontend`)
- **Migration policy:** Additive-only on top of v0.1 (`f424b11`). Before any migration, Core records row counts, applies additive DDL only, verifies counts match, and confirms an existing v0.1 chat still opens.

---

## 1. Product Invariants & Model Secrecy

1. **Existing accounts and chats stay working:** All v0.1 `profiles`, `settings`, `chats`, and `messages` rows remain readable and writable with zero destructive migrations.
2. **Model secrecy (mandatory across UI, metadata, errors, web bundle, installers):**
   - **Never** show `"NVIDIA"` or `"Nemotron"` (case-insensitive) anywhere users can see or download: UI copy, About modal, HTML meta tags, error messages, `README`, `apps/web/dist`, or desktop installers.
   - **Hoshi** identifies strictly as **Kaizen's assistant**. If asked about the underlying model or vendor, Hoshi responds that it doesn't share that, and never claims to be another company's model or a model Kaizen trained.
   - Automated build gate: `scripts/check-no-keys.mjs --require-dist` fails if provider key prefixes, `NVIDIA_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `service_role`, or any vendor/model secrecy terms appear in the built web bundle.
3. **No fake buttons & key-gated hiding (`.env` skipped for now):**
   - Features that require missing environment keys are **hidden** in the UI rather than rendered as stubs.
   - Existing model secrets remain unchanged in Supabase/server env.
   - Features currently hidden pending keys: Web Search toggle, Deep Research (web-backed), Email Change / Password Reset (SMTP), Sentry & PostHog telemetry.
4. **No message-text logging:** Telemetry (once keys are enabled) must never capture prompt text, reply text, custom instructions, or tokens.
5. **Security invariants:**
   - All user tables enforce Postgres Row Level Security (RLS) scoped to `(select auth.uid())`.
   - `service_role` keys and provider API keys live ONLY in server/Edge Function env, never in client bundles or `VITE_*` variables.
   - Reasoning traces (`reasoning_content`, `<think>...</think>`) are stripped server-side and defensively stripped client-side before display or persistence.

---

## 2. Backend Layers (M3 Handshake with Core `@Skye`)

```text
API functions (Edge Functions: chat, delete-account, [v2 additive endpoints])
  └─> Auth (supabase.auth.getUser(token)), Validation (bounds/UUID/role), Rate Limits (atomic RPC)
        └─> Services (chat, memory, search, files, sharing, projects)
              └─> Swappable Model Adapter (timeboxed fetch, retries, per-provider queue, reasoning strip)
                    └─> Postgres (RLS + additive migrations) & Private File Storage
                          └─> Background Jobs (auto-title, summarising, cleanup)
                                └─> Observability (Sentry / PostHog when keyed — never log message text)
```

- **Timeouts & retries:** Upstream model TTFB timeout 60s, total stream timeout 180s, auto-title timeout 6s; bounded exponential backoff for transient 429/5xx before first byte only.
- **Request queue:** Server-side rate-limit queue protects the model provider's RPM limit while returning clear `429` + `Retry-After` responses to clients.

---

## 3. Design System & Screen Selection

- **Tokens:** `kaizen-v2.tokens.json` (`ccea1ab`, branch `v2`), ported to `packages/ui/src/styles/tokens.css` (both light `:root` and `[data-theme="dark"]`).
  - Violet brand ramp `50–950`, semantic primary/error/success/warning + containers, surface/background/border/shadow, focus ring.
  - Eased single-hue gradients only (`--grad-primary`, `--grad-surface`, `--grad-brand`).
  - Motion durations `100 / 150 / 200 / 250 / 300 ms`; custom curves saved as tokens:
    - `--ease-enter: cubic-bezier(0.23, 1, 0.32, 1)` (`kaizen-enter`)
    - `--ease-exit: cubic-bezier(0.34, 0, 0.58, 1)` (`kaizen-exit`)
    - `--ease-move: cubic-bezier(0.4, 0, 0.2, 1)` (`kaizen-move`)
  - Continuous G2 corners everywhere via `<Squircle />` (`figma-squircle`).
  - Viewport height uses `100svh`; zero horizontal scroll at `320px`; `44px` minimum tap targets; `:focus-visible` ring (`2px solid var(--color-focus-ring)`, `offset 2px`) never removed; no hover effects on touch (`@media (hover: none) and (pointer: coarse)`).
- **Main Chat layout selection (MAU-53):** **Option B — Single-Column Rows** (`mau-53/chat-option-b.html`). Chosen for consistent alignment, superior code/table readability, and calm productivity density alongside Option B's avatar + sender name + timestamp rows. Option A remains archived in `mau-53/` for reference.

---

## 4. Screen Data Requirements (M3 Core Screens)

### 4.1 `AuthScreen`
- **Data needed:** auth mode (`mock` | `supabase`), `isDesktop`, `isOffline`, `isLoading`, `waitingForBrowser`, `error`.
- **Actions:** `signInWithEmail`, `signUpWithEmail`, `signInWithGoogle` (web redirect or desktop `kaizen://auth/callback` PKCE), `cancelBrowserWait`.
- **States:** Log in / Sign up tabs, inline validation with error shake (Motion #10), loading, OAuth waiting banner, offline notice.
- **Hidden until SMTP key:** password reset link, email confirmation flows.

### 4.2 `Sidebar` (MAU-53 `sidebar.html` + Wave A core)
- **Data needed:**
  - `chats: ChatSummary[]` (`id, title, title_is_auto, created_at, updated_at, [v2 additive: pinned?, archived?, project_id?, tags?, unread?]`)
  - `projects: ProjectSummary[]` (`id, name, created_at`) — local user-scoped fallback until `public.projects` lands on backend
  - `activeChatId: string | null`, `activeProjectId: string | null`
  - `searchQuery: string`, `extraMatchedIds: ReadonlySet<string>`
  - `collapsed: boolean`, `isLoading: boolean`, `streamingChatId: string | null`
  - `user: UserProfile`
- **Working actions in M3:**
  - Collapse / expand (72 px icon rail on desktop; overlay drawer on mobile)
  - New chat (`Cmd/Ctrl+N`)
  - Full-text search (title + message content) with dissolve-on-clear (`Cmd/Ctrl+K` / `Cmd/Ctrl+F`)
  - Date groups: `Pinned`, `Today`, `Yesterday`, `Earlier` (local timezone)
  - Inline rename (`Enter` commits, `Esc` cancels)
  - Pin / unpin chat, Duplicate chat (local until backend endpoint confirms)
  - Projects / folders: create, filter, delete project; assign chat to project (local user-scoped persistence; syncs once `public.projects` migration lands)
  - Delete chat (confirm modal)
  - Profile / Settings footer trigger
- **States:** default, loading skeletons (Motion #12), empty (`"No chats yet"`), search no matches, collapsed (72 px icon rail), mobile drawer overlay.

### 4.3 `ChatView` (MAU-53 `chat-option-b.html` + Wave B core)
- **Data needed:**
  - `messages: ChatMessage[]` (`id, chat_id, user_id, role, content, think_longer, status, error_code, created_at`)
  - `streamingMessageId: string | null`, `isPendingStream: boolean`, `isOffline: boolean`
  - `userDisplayName: string`, `messageFeedback: Record<string, 'like' | 'dislike'>`
- **Working actions in M3:**
  - Single-column message rows with avatar (`U` / Hoshi mark), sender label (`You` / `Hoshi`), formatted timestamp
  - Safe Markdown rendering (no raw HTML execution), fenced code blocks with slashed zeros and Copy text swap (`Copy` → `Copied`)
  - Shimmer `"Thinking…"` status while waiting for first delta (Motion #14)
  - Stop generation (aborts SSE stream immediately)
  - Regenerate latest assistant response (also Retry on error card)
  - Copy message text (`Copy` → `Copied` swap)
  - Like / Dislike toggle on assistant replies (Motion #18; persisted locally per message until `public.message_feedback` lands)
  - Sticky `"Jump to bottom"` chip when scrolled up
- **States:** empty (renders `WelcomeScreen`), streaming, complete, stopped (`"Stopped"` label), error (friendly inline card + Retry), offline.

### 4.4 `Composer` (MAU-53 `composer.html` + Wave C core)
- **Data needed:** `value`, `isStreaming`, `isOffline`, `thinkLonger`, `rateLimit: RateLimitState | null`, `attachments: ComposerAttachment[]`, `draftKey`.
- **Working actions in M3:**
  - Auto-growing textarea (`max-height: 200px`), `Enter` sends, `Shift+Enter` newline
  - `+` menu popover growing from trigger (Motion #5):
    - **Attach file (text, Markdown, CSV, JSON, PNG, JPG, WebP, or PDF)** (up to 5 files per message, max **10 MiB / 10,485,760 bytes** per file; 120-char sanitized names; binary images and PDFs upload via private `chat-attachments` Storage bucket)
    - **Quick prompt templates** (inserts reusable prompt into composer)
    - **Clear draft** (when non-empty)
  - `Think longer` switch (`role="switch"`, `aria-checked`)
  - Send / Stop button with icon swap & subtle blur transition (Motion #6)
  - Rate-limit notice in plain words + countdown seconds
  - Offline banner & disabled input
- **Hidden until keys / backend support:** Web search toggle, cloud voice conversation.

### 4.5 `SettingsDialog`
- **Data needed:** `user: UserProfile`, `settings: UserSettings`, `open`.
- **Working actions:** Appearance (`Light` / `Dark` / `System`), Display name edit (`Save` → `Saving…` → `Saved` with success check), Read-only email, Custom instructions (`0 / 4000`), Sign out, Delete all chats (confirm modal), Delete account (confirm modal), About (`Kaizen v2`, `Assistant: Hoshi`, zero vendor names).

---

## 5. Database Schema (Additive-Only on top of v0.1)

### 5.1 Existing v0.1 Tables (DO NOT drop or alter destructively)
- `public.profiles` (`id, email, display_name, avatar_url, created_at, updated_at`) — RLS: own `SELECT` / `UPDATE` (email immutable).
- `public.settings` (`user_id, theme, custom_instructions, think_longer_default, sidebar_collapsed, updated_at`) — RLS: own `SELECT` / `INSERT` / `UPDATE`.
- `public.chats` (`id, user_id, title, title_is_auto, created_at, updated_at`) — RLS: own `SELECT` / `INSERT` / `UPDATE` / `DELETE`.
- `public.messages` (`id, chat_id, user_id, role, content, think_longer, status, error_code, created_at`) — RLS: own CRUD + `EXISTS` ownership check on `chats`.
- `public.rate_limits` (`user_id, window_kind, window_start, request_count`) — RLS enabled, zero client policies; server-only via `consume_chat_rate_limit`.

### 5.2 Proposed v2 Additive Schema (for Core `@Skye` to confirm & migrate)
All columns nullable or defaulted; all new tables have RLS enabled with `(select auth.uid()) = user_id`:

- **Additive columns on `public.chats`:**
  - `pinned boolean NOT NULL DEFAULT false`
  - `archived boolean NOT NULL DEFAULT false`
  - `deleted_at timestamptz NULL` (recently deleted)
  - `project_id uuid NULL REFERENCES public.projects(id) ON DELETE SET NULL`
  - `tags text[] NOT NULL DEFAULT '{}'`
- **New table `public.projects`:**
  - `id uuid PK`, `user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE`, `name text NOT NULL CHECK (char_length(name) <= 80)`, `instructions text NOT NULL DEFAULT '' CHECK (char_length(instructions) <= 4000)`, `created_at timestamptz`, `updated_at timestamptz`.
- **New table `public.message_feedback`:**
  - `id uuid PK`, `message_id uuid NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE`, `user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE`, `rating text NOT NULL CHECK (rating IN ('like', 'dislike'))`, `reason text NULL CHECK (char_length(reason) <= 500)`, `created_at timestamptz`, `UNIQUE (message_id, user_id)`.
- **New table `public.memories` (Wave C):**
  - `id uuid PK`, `user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE`, `content text NOT NULL CHECK (char_length(content) <= 1000)`, `created_at timestamptz`, `updated_at timestamptz`.
- **New table `public.saved_prompts` (Wave A/C):**
  - `id uuid PK`, `user_id uuid NOT NULL`, `title text`, `body text`, `created_at timestamptz`, `updated_at timestamptz`.
- **New table `public.shared_chats` (Wave D):**
  - `id uuid PK`, `chat_id uuid NOT NULL REFERENCES public.chats(id) ON DELETE CASCADE`, `user_id uuid NOT NULL`, `token text UNIQUE NOT NULL`, `revoked_at timestamptz NULL`, `created_at timestamptz`.
- **Additive column on `public.messages` & Private Storage (`chat-attachments`):**
  - `public.messages.attachments jsonb NOT NULL DEFAULT '[]'::jsonb` (sanitized attachment metadata).
  - `public.chat_files` (`id, user_id, chat_id, message_id, bucket_id, storage_path, file_name, mime_type, size_bytes, created_at`) — RLS scoped to `(select auth.uid()) = user_id`, `storage_path` prefix check, and optional `chat_id`/`message_id` ownership check.
  - Private bucket `chat-attachments` (`public = false`, `file_size_limit = 10485760` bytes / 10 MiB, `allowed_mime_types`: `image/png`, `image/jpeg`, `image/webp`, `application/pdf`, `text/plain`, `text/markdown`, `text/csv`, `application/json`).
  - Storage RLS on `storage.objects` scoped to `bucket_id = 'chat-attachments'` and `(storage.foldername(name))[1] = (select auth.uid())::text`.
- **Wave A Postgres RPCs (RLS-enforced `SECURITY INVOKER`, granted to `authenticated`):**
  - `public.search_chats(p_query text, p_include_archived boolean, p_limit integer)` — indexed full-text + `ilike` search across `chats.title` and `messages.content` (excluding `deleted_at IS NOT NULL`).
  - `public.duplicate_chat(p_chat_id uuid)` — clones a non-deleted chat and its completed/stopped messages.

> **Frontend compatibility guarantee:** Until Core deploys the additive v2 migration, `apps/web` queries **only** existing v0.1 columns on `profiles`, `settings`, `chats`, and `messages`. New M3 client affordances (pin, projects, feedback) persist locally per `user.id` and cleanly promote to server sync once confirmed.

---

## 6. Edge Function / API Contracts

### 6.1 Auth & CORS (All Endpoints)
- Require `Authorization: Bearer <access_token>` verified server-side via `supabase.auth.getUser(token)`.
- Missing, expired, or revoked token → `401 UNAUTHORIZED`.
- Allowed origins echoed explicitly (`WEB_APP_URL`, `http://localhost:5173`, `http://127.0.0.1:5173`, `tauri://localhost`, `http://tauri.localhost`, `https://tauri.localhost`). Never `*` with credentials.

### 6.2 `POST /functions/v1/chat`
- **Request JSON:**
  ```ts
  export interface ChatRequestBody {
    chatId?: string | null;
    message?: string;            // 1..16000 chars trimmed (required unless regenerate=true)
    thinkLonger?: boolean;       // false = standard, true = deeper reasoning
    regenerate?: boolean;        // re-run last user turn in chatId
    clientRequestId?: string;
    attachments?: Array<{        // optional v2 attachments (max 5 files, 10 MiB/file, 120-char CRLF/null-stripped names)
      name: string;
      mimeType: string;          // image/png, image/jpeg (or image/jpg), image/webp, application/pdf, text/plain, text/markdown, text/csv, application/json
      storagePath?: string;      // private chat-attachments path: <user_id>/<object>
      dataBase64?: string;       // inline base64 payload (up to 10 MiB decoded)
      dataUrl?: string;          // data:<mime>;base64,... payload (up to 10 MiB decoded)
      content?: string;          // inline UTF-8 text payload (up to 10 MiB)
      sizeBytes?: number;        // validated <= 10,485,760 bytes
    }>;
  }
  ```
- **Response (`200 OK`, `text/event-stream`):**
  - Headers: `X-Chat-Id`, `X-Message-Id`, `X-RateLimit-Remaining-Minute`, `X-RateLimit-Remaining-Day`.
  - Events:
    - `meta`: `{ chatId, userMessageId, assistantMessageId, thinkLonger, mock }`
    - `delta`: `{ text }` (visible markdown ONLY; never `reasoning_content` or `<think>`)
    - `title`: `{ chatId, title }` (first turn only, when `title_is_auto = true`)
    - `done`: `{ chatId, assistantMessageId, status: 'complete' | 'stopped', finishReason }`
    - `error`: `{ code, message, retryable }`
- **Error Envelope (non-2xx before stream starts):**
  ```json
  {
    "error": {
      "code": "RATE_LIMIT_MINUTE",
      "message": "You've sent a lot of messages quickly. Try again in 42 seconds.",
      "retryable": true,
      "retryAfterSeconds": 42,
      "scope": "minute",
      "limit": 10,
      "remaining": 0
    }
  }
  ```

| HTTP | `code` | User-facing message guideline |
| --- | --- | --- |
| `400` | `INVALID_REQUEST` | "Message couldn't be sent. Check the text and try again." |
| `400` | `NOTHING_TO_REGENERATE` | "There's no previous message to regenerate." |
| `401` | `UNAUTHORIZED` | "Your session expired. Please sign in again." |
| `404` | `CHAT_NOT_FOUND` | "This conversation isn't available anymore." |
| `429` | `RATE_LIMIT_MINUTE` | "You've sent a lot of messages quickly. Try again in {N}s." |
| `429` | `RATE_LIMIT_DAY` | "You've reached today's 200-message limit. Try again tomorrow." |
| `502` | `UPSTREAM_ERROR` | "Hoshi ran into a hiccup. Please try again." |
| `503` | `MODEL_UNCONFIGURED` | "Hoshi isn't connected yet. Please try again later." |
| `504` | `UPSTREAM_TIMEOUT` | "Hoshi took too long to respond. Please try again." |
| `500` | `INTERNAL_ERROR` | "Something went wrong on our side. Please try again." |

### 6.3 `POST /functions/v1/delete-account`
- Verifies user JWT (`getUser()`), ignores any supplied `userId`, calls `admin.deleteUser(user.id)` (cascades all user data), returns `200 { "deleted": true }`.

### 6.4 Wave A Services (`search`, `files`, `sharing`)
- **`GET | POST /functions/v1/search`** (authenticated, RLS-enforced): searches caller's non-deleted chats & messages via `public.search_chats`. Query `q`/`query` (1–200 chars), optional `includeArchived` (boolean), `limit` (1–50).
- **`GET | POST /functions/v1/files`** (authenticated, RLS-enforced): manages private `chat-attachments` files and `public.chat_files` metadata (`prepare_upload`, `register`, `sign` with TTL 30–900s, `list`, `delete`).
- **`GET | POST /functions/v1/sharing`** (authenticated, RLS-enforced): owner share link lifecycle on `public.shared_chats` (`create` with 43-char cryptographic token, `list`, `revoke`, `delete`).

### 6.5 Desktop `kaizen://` Deep-Link PKCE Contract
- Unchanged from v0.1: `kaizen://auth/callback?code=...&sb_flow_id=...`.
- `tauri-plugin-single-instance` registered BEFORE `tauri-plugin-deep-link`.
- System browser opens validated `https:` OAuth URL via `tauri-plugin-opener`.
- Desktop bundles local static UI (`apps/web/dist`), never loads a remote URL.

---

## 7. Acceptance Checklist (M3 Gate → Probe & Sentinel)

- [ ] Core (`@Skye`) confirms or posts deltas on this contract.
- [ ] `tokens.css` uses `kaizen-v2.tokens.json` (`ccea1ab` on branch `v2`), light + dark, custom curves, eased single-hue gradients only.
- [ ] Sidebar, Chat (Option B single-column rows), and Composer match MAU-53 states (default, empty, loading, error, rate-limited, offline, collapsed 72 px rail, mobile drawer).
- [ ] Zero user-facing occurrences of `nvidia` or `nemotron` in UI, meta tags, README, or built `apps/web/dist`.
- [ ] `scripts/check-no-keys.mjs --require-dist` passes with secret + model secrecy checks.
- [ ] `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build` all pass.
- [ ] Zero horizontal overflow at `320px`; `100svh` layout; `44px` minimum tap targets; visible `:focus-visible` ring; `prefers-reduced-motion` respected.
- [ ] v0.1 accounts & chats continue opening unchanged.
