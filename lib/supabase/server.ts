import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";

/**
 * Client khusus server. Memakai SUPABASE_SERVICE_ROLE_KEY bila ada
 * (wajib setelah anon dikunci lewat migrasi RLS); fallback ke anon key
 * agar tetap jalan selama database belum dikunci.
 * Jangan pernah diimpor dari komponen "use client".
 */
export function createSupabaseServerClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !key) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL and a Supabase key");
  }

  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
