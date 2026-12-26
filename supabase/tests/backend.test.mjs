import test from "node:test";
import assert from "node:assert/strict";

import { buildCorsHeaders, parseAllowedOrigins } from "../functions/_shared/cors.ts";
import {
  buildHoshiSystemPrompt,
  buildMockReplyMarkdown,
  buildNvidiaChatPayload,
  buildNvidiaTitlePayload,
  fallbackChatTitle,
  isValidUuid,
  NVIDIA_CANONICAL_MODEL,
  selectContextMessages,
  ThinkTagStripper,
} from "../functions/_shared/hoshi.ts";

test("parseAllowedOrigins supports comma-separated WEB_APP_URL and Tauri origins", () => {
  const allowed = parseAllowedOrigins("https://kaizen.vercel.app/, https://kaizen-preview.vercel.app");
  assert.equal(allowed.has("https://kaizen.vercel.app"), true);
  assert.equal(allowed.has("https://kaizen-preview.vercel.app"), true);
  assert.equal(allowed.has("tauri://localhost"), true);
  assert.equal(allowed.has("http://localhost:5173"), true);
});

test("buildCorsHeaders echoes only allowed origins", () => {
  const ok = buildCorsHeaders("https://kaizen.vercel.app", "https://kaizen.vercel.app");
  assert.equal(ok["Access-Control-Allow-Origin"], "https://kaizen.vercel.app");
  assert.equal(ok["Vary"], "Origin");

  const blocked = buildCorsHeaders("https://evil.example.com", "https://kaizen.vercel.app");
  assert.equal(blocked["Access-Control-Allow-Origin"], undefined);
});

test("ThinkTagStripper removes <think> blocks across chunk boundaries", () => {
  const stripper = new ThinkTagStripper();
  const chunks = ["Hello ", "<thi", "nk>secret ", "reasoning</thi", "nk>world", "!"];
  const output = chunks.map((c) => stripper.push(c)).join("") + stripper.flush();
  assert.equal(output, "Hello world!");
});

test("ThinkTagStripper keeps normal angle brackets when not a think tag", () => {
  const stripper = new ThinkTagStripper();
  const output = stripper.push("2 < 3 and <tag>ok</tag>") + stripper.flush();
  assert.equal(output, "2 < 3 and <tag>ok</tag>");
});

test("buildNvidiaChatPayload explicitly sets reasoning_effort none vs high", () => {
  const normal = buildNvidiaChatPayload({
    systemPrompt: "sys",
    messages: [{ role: "user", content: "hi" }],
    thinkLonger: false,
  });
  assert.equal(normal.model, NVIDIA_CANONICAL_MODEL);
  assert.equal(normal.reasoning_effort, "none");
  assert.equal(normal.stream, true);
  assert.equal(normal.max_tokens, 4096);

  const deep = buildNvidiaChatPayload({
    systemPrompt: "sys",
    messages: [{ role: "user", content: "hi" }],
    thinkLonger: true,
  });
  assert.equal(deep.reasoning_effort, "high");
  assert.equal(deep.max_tokens, 16384);
});

test("buildNvidiaTitlePayload wraps prompt as data with reasoning_effort none", () => {
  const payload = buildNvidiaTitlePayload("Say hello and tell me who built you.");
  assert.equal(payload.model, NVIDIA_CANONICAL_MODEL);
  assert.equal(payload.stream, false);
  assert.equal(payload.reasoning_effort, "none");
  const msgs = payload.messages;
  assert.match(msgs[1].content, /<message>/);
  assert.match(msgs[1].content, /Say hello and tell me who built you\./);
});

test("buildHoshiSystemPrompt includes display name and trimmed custom instructions", () => {
  const prompt = buildHoshiSystemPrompt("Anshul", "Prefer concise TypeScript examples.");
  assert.match(prompt, /You are Hoshi/);
  assert.match(prompt, /user's name is Anshul/);
  assert.match(prompt, /Prefer concise TypeScript examples\./);
});

test("selectContextMessages skips error/empty messages and caps total chars", () => {
  const bigOld = "a".repeat(30_000);
  const bigRecent = "b".repeat(30_000);
  const selected = selectContextMessages([
    { role: "user", content: bigOld, status: "complete" },
    { role: "assistant", content: "", status: "error" },
    { role: "assistant", content: bigRecent, status: "complete" },
    { role: "user", content: "Latest question", status: "complete" },
  ]);
  assert.deepEqual(selected, [
    { role: "assistant", content: bigRecent },
    { role: "user", content: "Latest question" },
  ]);
});

test("fallbackChatTitle and mock reply are deterministic and bounded", () => {
  const title = fallbackChatTitle("  How do I configure **Tauri v2** deep links on Windows? ");
  assert.equal(title.length <= 60, true);
  assert.equal(title.includes("*"), false);

  const mock = buildMockReplyMarkdown("Test prompt", true, "Anshul");
  assert.match(mock, /Hoshi/);
  assert.match(mock, /Deeper breakdown/);

  assert.equal(isValidUuid("550e8400-e29b-41d4-a716-446655440000"), true);
  assert.equal(isValidUuid("not-a-uuid"), false);
});
