"use server";

import { cookies } from "next/headers";

import {
  APP_AUTH_COOKIE,
  APP_AUTH_MAX_AGE,
  createSessionToken,
  parseSessionToken,
  verifyPassword,
  type AppUser,
  type AppUserRole,
} from "@/lib/app-auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function cookieSecure(): boolean {
  return process.env.COOKIE_SECURE === "true";
}

type UserRow = {
  id: string;
  username: string;
  display_name: string;
  role: AppUserRole;
  aktif: boolean;
  password_hash: string;
};

function toUser(row: UserRow): AppUser {
  return {
    id: row.id,
    username: row.username,
    display_name: row.display_name,
    role: row.role,
    aktif: row.aktif,
  };
}

export async function getCurrentUserAction(): Promise<AppUser | null> {
  const cookieStore = await cookies();
  const parsed = parseSessionToken(cookieStore.get(APP_AUTH_COOKIE)?.value);
  if (!parsed) return null;

  const supabase = createSupabaseServerClient();
  const { data, error } = await supabase
    .from("app_user")
    .select("id, username, display_name, role, aktif, password_hash")
    .eq("id", parsed.userId)
    .maybeSingle();

  if (error || !data || !data.aktif) return null;
  return toUser(data as UserRow);
}

export async function loginAction(
  username: string,
  password: string,
): Promise<{ ok: true; user: AppUser } | { ok: false; error: string }> {
  const u = username.trim().toLowerCase();
  if (!u || !password) {
    return { ok: false, error: "Username dan sandi wajib diisi." };
  }

  const supabase = createSupabaseServerClient();
  const { data, error } = await supabase
    .from("app_user")
    .select("id, username, display_name, role, aktif, password_hash")
    .eq("username", u)
    .maybeSingle();

  if (error) return { ok: false, error: error.message };
  if (!data || !data.aktif) {
    return { ok: false, error: "Username atau sandi salah." };
  }

  const row = data as UserRow;
  if (!verifyPassword(password, row.password_hash)) {
    return { ok: false, error: "Username atau sandi salah." };
  }

  const cookieStore = await cookies();
  cookieStore.set(APP_AUTH_COOKIE, createSessionToken(row.id, row.role), {
    httpOnly: true,
    secure: cookieSecure(),
    sameSite: "lax",
    maxAge: APP_AUTH_MAX_AGE,
    path: "/",
  });

  return { ok: true, user: toUser(row) };
}

export async function logoutAction(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(APP_AUTH_COOKIE, "", {
    httpOnly: true,
    secure: cookieSecure(),
    sameSite: "lax",
    maxAge: 0,
    path: "/",
  });
}
