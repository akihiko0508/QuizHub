/// <reference lib="deno.ns" />

// Supabase's hosted bundler requires a pinned npm specifier for this dependency.
// deno-lint-ignore no-import-prefix
import { createClient } from "npm:@supabase/supabase-js@2.120.0";

const MAX_BODY_BYTES = 1024;
const MAX_ACCESS_TOKEN_LENGTH = 8192;
const REQUEST_TIMEOUT_MS = 10_000;
const INVITE_CODE_PATTERN = /^[0-9]{6}$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ??
  "";

const ALLOWED_ORIGINS = new Set(
  (Deno.env.get("JOIN_CLASSROOM_ALLOWED_ORIGINS") ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
);

const corsHeaders = {
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "authorization, apikey, content-type, x-client-info",
  "Access-Control-Max-Age": "86400",
  "Vary": "Origin",
};

type JoinRpcRow = {
  classroom_id: string | null;
  classroom_name: string | null;
  joined: boolean;
  already_member: boolean;
  rate_limited: boolean;
  retry_after_seconds: number;
};

function jsonResponse(
  status: number,
  body: Record<string, unknown>,
  origin?: string,
  extraHeaders: Record<string, string> = {},
): Response {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...corsHeaders,
    ...extraHeaders,
  });

  if (origin) {
    headers.set("Access-Control-Allow-Origin", origin);
  }

  return new Response(JSON.stringify(body), {
    status,
    headers,
  });
}

function getAllowedOrigin(request: Request): string | null {
  const origin = request.headers.get("origin");

  if (!origin) {
    return null;
  }

  return ALLOWED_ORIGINS.has(origin) ? origin : null;
}

function isValidRpcRow(value: unknown): value is JoinRpcRow {
  if (!value || typeof value !== "object") {
    return false;
  }

  const row = value as Record<string, unknown>;

  if (
    !(
      row.classroom_id === null ||
      (typeof row.classroom_id === "string" &&
        UUID_PATTERN.test(row.classroom_id))
    )
  ) {
    return false;
  }

  if (
    !(
      row.classroom_name === null ||
      (typeof row.classroom_name === "string" &&
        row.classroom_name.length <= 100)
    )
  ) {
    return false;
  }

  return (
    typeof row.joined === "boolean" &&
    typeof row.already_member === "boolean" &&
    typeof row.rate_limited === "boolean" &&
    typeof row.retry_after_seconds === "number" &&
    Number.isInteger(row.retry_after_seconds) &&
    row.retry_after_seconds >= 0 &&
    row.retry_after_seconds <= 900
  );
}

function isValidJoinResult(row: JoinRpcRow): boolean {
  if (row.rate_limited) {
    return (
      row.classroom_id === null &&
      row.classroom_name === null &&
      row.joined === false &&
      row.already_member === false &&
      row.retry_after_seconds > 0
    );
  }

  if (row.classroom_id === null) {
    return (
      row.classroom_name === null &&
      row.joined === false &&
      row.already_member === false &&
      row.retry_after_seconds === 0
    );
  }

  return (
    typeof row.classroom_name === "string" &&
    row.classroom_name.length > 0 &&
    row.retry_after_seconds === 0 &&
    (row.joined !== row.already_member)
  );
}

Deno.serve(async (request: Request): Promise<Response> => {
  const origin = request.headers.get("origin");

  if (origin && !ALLOWED_ORIGINS.has(origin)) {
    return jsonResponse(403, {
      error: "Origin tidak diizinkan.",
    });
  }

  const allowedOrigin = getAllowedOrigin(request);

  if (request.method === "OPTIONS") {
    if (origin && !allowedOrigin) {
      return jsonResponse(403, {
        error: "Origin tidak diizinkan.",
      });
    }

    return new Response(null, {
      status: 204,
      headers: {
        ...corsHeaders,
        ...(allowedOrigin
          ? { "Access-Control-Allow-Origin": allowedOrigin }
          : {}),
      },
    });
  }

  if (request.method !== "POST") {
    return jsonResponse(
      405,
      { error: "Method tidak diizinkan." },
      allowedOrigin ?? undefined,
      { Allow: "POST, OPTIONS" },
    );
  }

  if (
    !SUPABASE_URL ||
    !SUPABASE_ANON_KEY ||
    !SUPABASE_SERVICE_ROLE_KEY
  ) {
    console.error("Required Supabase environment variables are missing.");

    return jsonResponse(
      500,
      { error: "Konfigurasi server belum lengkap." },
      allowedOrigin ?? undefined,
    );
  }

  const authorization = request.headers.get("authorization") ?? "";
  const bearerMatch = authorization.match(/^Bearer\s+(.+)$/i);
  const accessToken = bearerMatch?.[1]?.trim() ?? "";

  if (
    !accessToken ||
    accessToken.length > MAX_ACCESS_TOKEN_LENGTH
  ) {
    return jsonResponse(
      401,
      { error: "Sesi login tidak valid atau sudah berakhir." },
      allowedOrigin ?? undefined,
    );
  }

  const contentType = request.headers.get("content-type") ?? "";
  const mediaType = contentType.split(";", 1)[0].trim().toLowerCase();

  if (mediaType !== "application/json") {
    return jsonResponse(
      415,
      { error: "Content-Type harus application/json." },
      allowedOrigin ?? undefined,
    );
  }

  const contentLength = request.headers.get("content-length");

  if (
    contentLength &&
    (!/^\d+$/.test(contentLength) ||
      Number(contentLength) > MAX_BODY_BYTES)
  ) {
    return jsonResponse(
      413,
      { error: "Ukuran request terlalu besar." },
      allowedOrigin ?? undefined,
    );
  }

  let rawBody: string;

  try {
    const reader = request.body?.getReader();

    if (!reader) {
      return jsonResponse(
        400,
        { error: "Body request tidak tersedia." },
        allowedOrigin ?? undefined,
      );
    }

    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    let oversized = false;

    try {
      while (true) {
        const { done, value } = await reader.read();

        if (done) {
          break;
        }

        totalBytes += value.byteLength;

        if (totalBytes > MAX_BODY_BYTES) {
          oversized = true;
          await reader.cancel().catch(() => {});
          break;
        }

        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }

    if (oversized) {
      return jsonResponse(
        413,
        { error: "Ukuran request terlalu besar." },
        allowedOrigin ?? undefined,
      );
    }

    const bodyBytes = new Uint8Array(totalBytes);
    let offset = 0;

    for (const chunk of chunks) {
      bodyBytes.set(chunk, offset);
      offset += chunk.byteLength;
    }

    rawBody = new TextDecoder("utf-8", {
      fatal: true,
    }).decode(bodyBytes);
  } catch {
    return jsonResponse(
      400,
      { error: "Body request tidak dapat dibaca." },
      allowedOrigin ?? undefined,
    );
  }

  let body: unknown;

  try {
    body = JSON.parse(rawBody);
  } catch {
    return jsonResponse(
      400,
      { error: "Format JSON tidak valid." },
      allowedOrigin ?? undefined,
    );
  }

  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body)
  ) {
    return jsonResponse(
      400,
      { error: "Body request tidak valid." },
      allowedOrigin ?? undefined,
    );
  }

  const inviteCode = (body as Record<string, unknown>).inviteCode;

  if (
    typeof inviteCode !== "string" ||
    !INVITE_CODE_PATTERN.test(inviteCode)
  ) {
    return jsonResponse(
      400,
      { error: "Kode undangan harus berupa 6 digit angka." },
      allowedOrigin ?? undefined,
    );
  }

  const timeoutFetch: typeof fetch = (input, init = {}) => {
    return fetch(input, {
      ...init,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  };

  const authClient = createClient(
    SUPABASE_URL,
    SUPABASE_ANON_KEY,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
      },
      global: {
        fetch: timeoutFetch,
      },
    },
  );

  let verifiedUserId: string;

  try {
    const {
      data: { user },
      error,
    } = await authClient.auth.getUser(accessToken);

    if (error || !user || !UUID_PATTERN.test(user.id)) {
      return jsonResponse(
        401,
        { error: "Sesi login tidak valid atau sudah berakhir." },
        allowedOrigin ?? undefined,
      );
    }

    verifiedUserId = user.id;
  } catch (error) {
    console.error("Auth verification failed:", error);

    return jsonResponse(
      503,
      { error: "Layanan autentikasi sementara tidak tersedia." },
      allowedOrigin ?? undefined,
    );
  }

  const serviceClient = createClient(
    SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
      },
      global: {
        fetch: timeoutFetch,
      },
    },
  );

  let rpcData: unknown;

  try {
    const { data, error } = await serviceClient.rpc(
      "join_classroom",
      {
        p_verified_user_id: verifiedUserId,
        p_invite_code: inviteCode,
      },
    );

    if (error) {
      console.error("join_classroom RPC failed:", {
        code: error.code,
        message: error.message,
      });

      return jsonResponse(
        500,
        { error: "Gagal memproses permintaan bergabung ke kelas." },
        allowedOrigin ?? undefined,
      );
    }

    rpcData = data;
  } catch (error) {
    console.error("join_classroom request failed:", error);

    return jsonResponse(
      503,
      { error: "Layanan kelas sementara tidak tersedia." },
      allowedOrigin ?? undefined,
    );
  }

  const rows = Array.isArray(rpcData) ? rpcData : [rpcData];

  if (rows.length !== 1 || !isValidRpcRow(rows[0])) {
    console.error("join_classroom returned an invalid response.");

    return jsonResponse(
      500,
      { error: "Respons server tidak valid." },
      allowedOrigin ?? undefined,
    );
  }

  const result = rows[0];

  if (!isValidJoinResult(result)) {
    console.error("join_classroom returned an inconsistent result.");

    return jsonResponse(
      500,
      { error: "Respons server tidak valid." },
      allowedOrigin ?? undefined,
    );
  }

  if (result.rate_limited) {
    return jsonResponse(
      429,
      {
        error: "Terlalu banyak percobaan. Coba lagi nanti.",
        retryAfterSeconds: result.retry_after_seconds,
      },
      allowedOrigin ?? undefined,
      {
        "Retry-After": String(result.retry_after_seconds),
      },
    );
  }

  if (!result.classroom_id) {
    return jsonResponse(
      400,
      {
        error: "Kode undangan salah, sudah kedaluwarsa, atau tidak aktif.",
      },
      allowedOrigin ?? undefined,
    );
  }

  return jsonResponse(
    200,
    {
      success: true,
      classroomId: result.classroom_id,
      classroomName: result.classroom_name,
      joined: result.joined,
      alreadyMember: result.already_member,
    },
    allowedOrigin ?? undefined,
  );
});
