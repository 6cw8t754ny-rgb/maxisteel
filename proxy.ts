import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import {
  APP_AUTH_COOKIE,
  APP_USER_ROLES,
  homePathForRole,
  roleAllowsPath,
  type AppUserRole,
} from "@/lib/app-auth";

async function hmacHex(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sigBuf = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return [...new Uint8Array(sigBuf)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let out = 0;
  for (let i = 0; i < a.length; i += 1) {
    out |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return out === 0;
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (
    pathname === "/masuk" ||
    pathname.startsWith("/_next") ||
    pathname === "/favicon.ico" ||
    pathname.startsWith("/fonts") ||
    pathname.startsWith("/supabase-proxy")
  ) {
    return NextResponse.next();
  }

  const token = request.cookies.get(APP_AUTH_COOKIE)?.value;
  const redirectMasuk = () => {
    const url = request.nextUrl.clone();
    url.pathname = "/masuk";
    url.search = "";
    return NextResponse.redirect(url);
  };

  if (!token) return redirectMasuk();

  const parts = token.split(".");
  if (parts.length !== 3) return redirectMasuk();

  const [userId, roleRaw, sig] = parts;
  if (!userId || !APP_USER_ROLES.includes(roleRaw as AppUserRole)) {
    return redirectMasuk();
  }
  const role = roleRaw as AppUserRole;

  const secret =
    process.env.APP_AUTH_SECRET || "maxisteel-dev-session-secret-change-me";
  const expected = await hmacHex(
    secret,
    `maxisteel-user-session-v1:${userId}:${role}`,
  );
  if (!timingSafeEqualHex(sig, expected)) return redirectMasuk();

  // Sudah login: /masuk → langsung menu utama
  if (pathname === "/masuk") {
    const url = request.nextUrl.clone();
    url.pathname = homePathForRole(role);
    url.search = "";
    return NextResponse.redirect(url);
  }

  if (!roleAllowsPath(role, pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = homePathForRole(role);
    url.search = "";
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|fonts/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|otf|ttf|woff|woff2)$).*)",
  ],
};
