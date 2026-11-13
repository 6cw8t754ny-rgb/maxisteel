import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";

let browserClient: SupabaseClient<Database> | null = null;

/**
 * Pengganti Realtime. Setelah database dikunci, websocket Realtime (anon)
 * tidak bisa dipakai, jadi `channel().on("postgres_changes").subscribe()`
 * dipenuhi lewat:
 *  - refresh segera setelah browser ini menulis ke tabel yang didengarkan
 *  - polling berkala (hanya saat tab terlihat) untuk perubahan pengguna lain
 * Semua callback komponen hanya memanggil load(), jadi cukup satu callback
 * per channel yang dipanggil saat polling.
 */
const POLL_INTERVAL_MS = 8000;
const WRITE_REFRESH_DELAY_MS = 400;

type PollListener = { table: string; cb: () => void };
type PollChannel = { listeners: PollListener[] };

const pollChannels = new Set<PollChannel>();
let pollTimer: ReturnType<typeof setInterval> | null = null;
const writeTimers = new Map<PollChannel, ReturnType<typeof setTimeout>>();

function ensurePolling() {
  if (pollTimer || typeof window === "undefined") return;
  pollTimer = setInterval(() => {
    if (document.visibilityState !== "visible") return;
    for (const ch of pollChannels) ch.listeners[0]?.cb();
  }, POLL_INTERVAL_MS);
}

function stopPollingIfIdle() {
  if (pollChannels.size === 0 && pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

function notifyWrite(table: string) {
  for (const ch of pollChannels) {
    if (!ch.listeners.some((l) => l.table === table)) continue;
    const prev = writeTimers.get(ch);
    if (prev) clearTimeout(prev);
    writeTimers.set(
      ch,
      setTimeout(() => {
        writeTimers.delete(ch);
        ch.listeners[0]?.cb();
      }, WRITE_REFRESH_DELAY_MS),
    );
  }
}

function fetchWithWriteNotify(input: RequestInfo | URL, init?: RequestInit) {
  const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
  const result = fetch(input, init);
  if (method !== "GET" && method !== "HEAD") {
    const url = input instanceof Request ? input.url : String(input);
    const m = url.match(/\/rest\/v1\/([a-z_]+)/);
    if (m) void result.then((r) => r.ok && notifyWrite(m[1])).catch(() => {});
  }
  return result;
}

function installPollingChannels(client: SupabaseClient<Database>) {
  const target = client as unknown as Record<string, unknown>;
  target.channel = () => {
    const state: PollChannel = { listeners: [] };
    const fake = {
      __poll: state,
      on(_type: string, filter: { table?: string }, cb: () => void) {
        state.listeners.push({ table: filter?.table ?? "", cb });
        return fake;
      },
      subscribe() {
        pollChannels.add(state);
        ensurePolling();
        return fake;
      },
    };
    return fake;
  };
  target.removeChannel = async (ch: { __poll?: PollChannel }) => {
    if (ch?.__poll) {
      pollChannels.delete(ch.__poll);
      const t = writeTimers.get(ch.__poll);
      if (t) clearTimeout(t);
      writeTimers.delete(ch.__poll);
    }
    stopPollingIfIdle();
    return "ok";
  };
}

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
    global: { fetch: fetchWithWriteNotify },
  });
  installPollingChannels(browserClient);
  return browserClient;
}
