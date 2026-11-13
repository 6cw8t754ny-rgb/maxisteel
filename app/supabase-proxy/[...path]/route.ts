import { NextRequest } from "next/server";

import { APP_AUTH_COOKIE, parseSessionToken } from "@/lib/app-auth";
import { authorizeSupabaseRequest } from "@/lib/supabase/proxy-policy";

export const dynamic = "force-dynamic";

const FORWARD_REQUEST_HEADERS = [
  "accept",
  "accept-profile",
  "content-profile",
  "content-type",
  "prefer",
  "range",
  "x-upsert",
  "cache-control",
];

const DROP_RESPONSE_HEADERS = new Set([
  "content-encoding",
  "content-length",
  "transfer-encoding",
  "connection",
  "set-cookie",
]);

function json(status: number, message: string) {
  return Response.json({ message }, { status });
}

async function handle(
  request: NextRequest,
  ctx: { params: Promise<{ path: string[] }> },
) {
  const session = parseSessionToken(request.cookies.get(APP_AUTH_COOKIE)?.value);
  if (!session) return json(401, "Belum login");

  const { path } = await ctx.params;
  const policy = authorizeSupabaseRequest(
    session.role,
    request.method,
    path,
    request.nextUrl.searchParams,
  );
  if (!policy.ok) return json(policy.status, policy.reason);

  const base = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!base || !key) return json(500, "Konfigurasi Supabase belum lengkap");

  const target = `${base}/${path.map(encodeURIComponent).join("/")}${request.nextUrl.search}`;

  const headers = new Headers();
  for (const name of FORWARD_REQUEST_HEADERS) {
    const v = request.headers.get(name);
    if (v) headers.set(name, v);
  }
  headers.set("apikey", key);
  headers.set("authorization", `Bearer ${key}`);

  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  const upstream = await fetch(target, {
    method: request.method,
    headers,
    body: hasBody ? await request.arrayBuffer() : undefined,
    cache: "no-store",
    redirect: "manual",
  });

  const out = new Headers();
  upstream.headers.forEach((value, name) => {
    if (!DROP_RESPONSE_HEADERS.has(name.toLowerCase())) out.set(name, value);
  });
  out.set("cache-control", "private, no-store");

  return new Response(upstream.body, { status: upstream.status, headers: out });
}

export {
  handle as GET,
  handle as HEAD,
  handle as POST,
  handle as PUT,
  handle as PATCH,
  handle as DELETE,
};
