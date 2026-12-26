import { buildCorsHeaders } from "../_shared/cors.ts";
import { jsonErrorResponse, requireAuthenticatedUser } from "../_shared/auth.ts";
import { parseSearchRequestParams } from "../_shared/hoshi.ts";

Deno.serve(async (req: Request): Promise<Response> => {
  const corsHeaders = buildCorsHeaders(
    req.headers.get("origin"),
    Deno.env.get("WEB_APP_URL"),
    "GET, POST, OPTIONS",
  );

  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (req.method !== "GET" && req.method !== "POST") {
    return jsonErrorResponse(
      405,
      "METHOD_NOT_ALLOWED",
      "Only GET and POST requests are supported.",
      corsHeaders,
    );
  }

  const authResult = await requireAuthenticatedUser(req);
  if (!authResult.ok) {
    return jsonErrorResponse(
      authResult.status,
      authResult.status === 401 ? "UNAUTHORIZED" : "INTERNAL_ERROR",
      authResult.message,
      corsHeaders,
    );
  }

  const { userClient } = authResult.ctx;

  let rawQuery: unknown;
  let rawIncludeArchived: unknown;
  let rawLimit: unknown;

  if (req.method === "GET") {
    const url = new URL(req.url);
    rawQuery = url.searchParams.get("q") ?? url.searchParams.get("query") ?? "";
    rawIncludeArchived = url.searchParams.get("includeArchived");
    rawLimit = url.searchParams.get("limit");
  } else {
    let body: Record<string, unknown>;
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return jsonErrorResponse(
        400,
        "INVALID_REQUEST",
        "Search request body is invalid.",
        corsHeaders,
      );
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return jsonErrorResponse(
        400,
        "INVALID_REQUEST",
        "Search request body is invalid.",
        corsHeaders,
      );
    }
    rawQuery = body.query;
    rawIncludeArchived = body.includeArchived;
    rawLimit = body.limit;
  }

  const parsed = parseSearchRequestParams(rawQuery, rawIncludeArchived, rawLimit);
  if (!parsed.ok) {
    return jsonErrorResponse(400, "INVALID_REQUEST", parsed.reason, corsHeaders);
  }

  if (!parsed.query) {
    return new Response(JSON.stringify({ query: "", results: [] }), {
      status: 200,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json; charset=utf-8",
      },
    });
  }

  const { data, error } = await userClient.rpc("search_chats", {
    p_query: parsed.query,
    p_include_archived: parsed.includeArchived,
    p_limit: parsed.limit,
  });

  if (error) {
    console.error("search_chats RPC failure:", error.message);
    return jsonErrorResponse(
      500,
      "INTERNAL_ERROR",
      "Could not complete search. Please try again.",
      corsHeaders,
    );
  }

  return new Response(
    JSON.stringify({
      query: parsed.query,
      results: Array.isArray(data) ? data : [],
    }),
    {
      status: 200,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json; charset=utf-8",
      },
    },
  );
});
