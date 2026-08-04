import { createHmac, timingSafeEqual } from "crypto";

export const EDIT_AUTH_COOKIE = "maxisteel_edit_auth";
export const EDIT_AUTH_MAX_AGE = 60 * 60 * 8;

export function editPasswordConfigured(): boolean {
  return Boolean(process.env.EDIT_PASSWORD?.length);
}

export function createEditAuthToken(): string {
  const secret = process.env.EDIT_PASSWORD;
  if (!secret) return "";
  return createHmac("sha256", secret).update("maxisteel-edit-session").digest("hex");
}

export function verifyEditPasswordInput(password: string): boolean {
  const expected = process.env.EDIT_PASSWORD;
  if (!expected) return false;

  const a = Buffer.from(password);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;

  return timingSafeEqual(a, b);
}

export function isValidEditAuthToken(token: string | undefined): boolean {
  if (!editPasswordConfigured() || !token) return false;

  const expected = createEditAuthToken();
  if (!expected) return false;

  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;

  return timingSafeEqual(a, b);
}
