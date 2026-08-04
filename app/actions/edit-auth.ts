"use server";

import { cookies } from "next/headers";

import {
  EDIT_AUTH_COOKIE,
  EDIT_AUTH_MAX_AGE,
  createEditAuthToken,
  editPasswordConfigured,
  isValidEditAuthToken,
  verifyEditPasswordInput,
} from "@/lib/edit-auth";

export async function checkEditAuthAction(): Promise<{ authenticated: boolean; configured: boolean }> {
  const cookieStore = await cookies();
  const token = cookieStore.get(EDIT_AUTH_COOKIE)?.value;

  return {
    configured: editPasswordConfigured(),
    authenticated: isValidEditAuthToken(token),
  };
}

export async function verifyEditPasswordAction(
  password: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!editPasswordConfigured()) {
    return { ok: false, error: "Sandi belum dikonfigurasi di server (EDIT_PASSWORD)." };
  }

  if (!verifyEditPasswordInput(password)) {
    return { ok: false, error: "Sandi salah." };
  }

  const cookieStore = await cookies();
  cookieStore.set(EDIT_AUTH_COOKIE, createEditAuthToken(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: EDIT_AUTH_MAX_AGE,
    path: "/",
  });

  return { ok: true };
}

export async function logoutEditAuthAction(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(EDIT_AUTH_COOKIE);
}
