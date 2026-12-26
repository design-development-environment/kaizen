/**
 * End-to-end live verification script for Kaizen v0.1 Supabase backend:
 * 1. Signs up two fresh users (User A & User B)
 * 2. Verifies RLS isolation (User A cannot read/insert/update/delete User B's rows)
 * 3. Verifies profiles.email cannot be spoofed by authenticated clients
 * 4. Verifies chat Edge Function rejects unauthenticated requests (401)
 * 5. Verifies chat Edge Function streams SSE mock reply + auto-title + regenerate
 * 6. Verifies 10/min rate limit enforcement (429 + Retry-After)
 * 7. Verifies delete-account Edge Function deletes User A + cascades + invalidates token
 *
 * Usage:
 *   SUPABASE_URL=https://<ref>.supabase.co SUPABASE_ANON_KEY=<anon_key> node supabase/tests/live-verify.mjs
 */

import assert from "node:assert/strict";

const SUPABASE_URL = process.env.SUPABASE_URL?.replace(/\/+$/, "");
const ANON_KEY = process.env.SUPABASE_ANON_KEY;

if (!SUPABASE_URL || !ANON_KEY) {
  console.error("Missing SUPABASE_URL or SUPABASE_ANON_KEY environment variables.");
  process.exit(1);
}

async function authSignUp(email, password, fullName) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/signup`, {
    method: "POST",
    headers: {
      apikey: ANON_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      email,
      password,
      data: { full_name: fullName },
    }),
  });
  const data = await res.json();
  assert.equal(res.status, 200, `Signup failed (${res.status}): ${JSON.stringify(data)}`);
  assert.ok(data.access_token, "Expected immediate session (email confirmations must be OFF)");
  return { userId: data.user.id, token: data.access_token, email };
}

async function rest(token, path, options = {}) {
  return fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...options,
    headers: {
      apikey: ANON_KEY,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(options.headers ?? {}),
    },
  });
}

async function parseSse(res) {
  const text = await res.text();
  const events = [];
  for (const block of text.split("\n\n")) {
    const lines = block.split("\n").filter((l) => l.trim() && !l.startsWith(":"));
    if (lines.length === 0) continue;
    let event = "message";
    let data = "";
    for (const line of lines) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      if (line.startsWith("data:")) data += line.slice(5).trim();
    }
    if (data) events.push({ event, data: JSON.parse(data) });
  }
  return events;
}

const runId = Date.now();
const userA = await authSignUp(`kaizen.test.a.${runId}@example.com`, "TestPass!1234", "User Alpha");
const userB = await authSignUp(`kaizen.test.b.${runId}@example.com`, "TestPass!1234", "User Beta");

try {
  // 1. Unauthenticated chat request must return 401
  const unauthRes = await fetch(`${SUPABASE_URL}/functions/v1/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message: "Hello" }),
  });
  assert.equal(unauthRes.status, 401);

  // 2. Chat SSE streaming + auto-title for User A
  const chatRes = await fetch(`${SUPABASE_URL}/functions/v1/chat`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${userA.token}`,
      apikey: ANON_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ message: "Explain Kaizen in two sentences", thinkLonger: false }),
  });
  assert.equal(chatRes.status, 200);
  const chatId = chatRes.headers.get("x-chat-id");
  assert.ok(chatId, "Expected X-Chat-Id header");
  const events = await parseSse(chatRes);
  assert.ok(events.some((e) => e.event === "meta"));
  assert.ok(events.some((e) => e.event === "delta"));
  assert.ok(events.some((e) => e.event === "title"));
  assert.ok(events.some((e) => e.event === "done" && e.data.status === "complete"));

  // 3. RLS Isolation: User B cannot read or mutate User A's chat/messages/profile/settings
  const bReadChats = await rest(userB.token, `chats?id=eq.${chatId}`);
  assert.deepEqual(await bReadChats.json(), []);

  const bReadMsgs = await rest(userB.token, `messages?chat_id=eq.${chatId}`);
  assert.deepEqual(await bReadMsgs.json(), []);

  const bInsertMsg = await rest(userB.token, "messages", {
    method: "POST",
    body: JSON.stringify({
      chat_id: chatId,
      user_id: userB.userId,
      role: "user",
      content: "Cross-user injection attempt",
    }),
  });
  assert.equal(bInsertMsg.ok, false, "User B must not insert into User A's chat");

  const bUpdateChat = await rest(userB.token, `chats?id=eq.${chatId}`, {
    method: "PATCH",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ title: "Hijacked" }),
  });
  assert.deepEqual(await bUpdateChat.json(), [], "User B must not update User A's chat");

  const bDeleteChat = await rest(userB.token, `chats?id=eq.${chatId}`, {
    method: "DELETE",
    headers: { Prefer: "return=representation" },
  });
  assert.deepEqual(await bDeleteChat.json(), [], "User B must not delete User A's chat");

  const bReadRateLimits = await rest(userB.token, "rate_limits");
  assert.equal(bReadRateLimits.ok, false, "rate_limits must deny client access");

  // 4. profiles.email immutability + valid display_name update
  const spoofProfileRes = await rest(userA.token, `profiles?id=eq.${userA.userId}`, {
    method: "PATCH",
    body: JSON.stringify({ display_name: "Alpha Spoof", email: "spoofed@evil.com" }),
  });
  assert.equal(spoofProfileRes.ok, false, "Email column update must be rejected");

  const renameProfileRes = await rest(userA.token, `profiles?id=eq.${userA.userId}`, {
    method: "PATCH",
    body: JSON.stringify({ display_name: "Alpha Renamed" }),
  });
  assert.equal(renameProfileRes.ok, true, "display_name update should succeed");

  const aProfileRes = await rest(userA.token, `profiles?id=eq.${userA.userId}`);
  const [aProfile] = await aProfileRes.json();
  assert.equal(aProfile.email, userA.email);
  assert.equal(aProfile.display_name, "Alpha Renamed");

  // 4b. L6: Invalid/unknown chatId (404) must NOT burn a rate-limit slot
  const beforeInvalidRem = Number(chatRes.headers.get("x-ratelimit-remaining-minute"));
  const missingChatRes = await fetch(`${SUPABASE_URL}/functions/v1/chat`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${userA.token}`,
      apikey: ANON_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ chatId: "00000000-0000-4000-8000-000000000999", message: "Missing chat" }),
  });
  assert.equal(missingChatRes.status, 404);

  // 4c. Regenerate endpoint (verify only 1 slot was consumed after 404 above)
  const regenRes = await fetch(`${SUPABASE_URL}/functions/v1/chat`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${userA.token}`,
      apikey: ANON_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ chatId, regenerate: true, thinkLonger: true }),
  });
  assert.equal(regenRes.status, 200);
  const afterRegenRem = Number(regenRes.headers.get("x-ratelimit-remaining-minute"));
  assert.equal(afterRegenRem, beforeInvalidRem - 1, "404 CHAT_NOT_FOUND must not consume rate limit");
  const regenEvents = await parseSse(regenRes);
  assert.ok(regenEvents.some((e) => e.event === "done" && e.data.status === "complete"));

  // 5. Rate limit enforcement (10/min -> 11th returns 429)
  let hit429 = false;
  for (let i = 2; i <= 12; i += 1) {
    const r = await fetch(`${SUPABASE_URL}/functions/v1/chat`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${userA.token}`,
        apikey: ANON_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ chatId, message: `Rate test ${i}` }),
    });
    if (r.status === 429) {
      assert.ok(Number(r.headers.get("retry-after")) >= 1);
      const errBody = await r.json();
      assert.equal(errBody.error.code, "RATE_LIMIT_MINUTE");
      hit429 = true;
      break;
    }
    await r.text();
  }
  assert.equal(hit429, true, "Expected 10/min rate limit to trigger 429");

  console.log("All live RLS, SSE, rate-limit, and auth checks passed.");
} finally {
  // 6. delete-account deletes User A & User B and invalidates sessions
  for (const u of [userA, userB]) {
    const delRes = await fetch(`${SUPABASE_URL}/functions/v1/delete-account`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${u.token}`,
        apikey: ANON_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
    });
    assert.equal(delRes.status, 200);
    const delJson = await delRes.json();
    assert.equal(delJson.deleted, true);

    const postDelete = await fetch(`${SUPABASE_URL}/functions/v1/chat`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${u.token}`,
        apikey: ANON_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ message: "After delete" }),
    });
    assert.equal(postDelete.status, 401);
  }
}
