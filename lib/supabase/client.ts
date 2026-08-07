import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";

let browserClient: SupabaseClient<Database> | null = null;

function requireEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY");
  }

  return { url: url.replace(/\/$/, ""), anonKey };
}

/** Same-origin proxy agar fetch tidak tergantung akses langsung ke supabase.co */
function browserSupabaseUrl(directUrl: string) {
  if (typeof window === "undefined") return directUrl;
  return `${window.location.origin}/supabase-proxy`;
}

/** Browser-only singleton. */
export function createSupabaseBrowserClient() {
  const { url, anonKey } = requireEnv();

  if (typeof window === "undefined") {
    return createClient<Database>(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }

  if (browserClient) return browserClient;

  browserClient = createClient<Database>(browserSupabaseUrl(url), anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    realtime: {
      // Realtime tetap ke host asli (websocket); REST lewat proxy.
      params: { eventsPerSecond: 2 },
    },
  });
  return browserClient;
}
