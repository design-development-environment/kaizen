import { buildCorsHeaders } from "../_shared/cors.ts";
import { jsonErrorResponse, requireAuthenticatedUser } from "../_shared/auth.ts";

Deno.serve(async (req: Request): Promise<Response> => {
  const corsHeaders = buildCorsHeaders(
    req.headers.get("origin"),
    Deno.env.get("WEB_APP_URL"),
  );

  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonErrorResponse(
      405,
      "METHOD_NOT_ALLOWED",
      "Only POST requests are supported.",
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

  const { user, adminClient } = authResult.ctx;

  // Always delete ONLY the authenticated caller (ignore any supplied body userId).
  const { error } = await adminClient.auth.admin.deleteUser(user.id);
  if (error) {
    console.error("Failed to delete account:", error.message);
    return jsonErrorResponse(
      500,
      "INTERNAL_ERROR",
      "Something went wrong on our side. Please try again.",
      corsHeaders,
    );
  }

  return new Response(JSON.stringify({ deleted: true }), {
    status: 200,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json; charset=utf-8",
    },
  });
});
