#!/usr/bin/env node
/**
 * Apply app_user schema + seed 6 users.
 * Default passwords (ganti setelah login pertama jika perlu):
 *   pimpinan / Pimpinan59!
 *   supervisor / Supervisor59!
 *   admin1 / Admin159!
 *   admin2 / Admin259!
 *   drafter1 / Drafter159!
 *   drafter2 / Drafter259!
 */
import { createHash, randomBytes, scryptSync } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");
const envPath = resolve(root, ".env.local");

function loadEnv() {
  const text = readFileSync(envPath, "utf8");
  const env = {};
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const idx = trimmed.indexOf("=");
    if (idx === -1) continue;
    env[trimmed.slice(0, idx)] = trimmed.slice(idx + 1);
  }
  return env;
}

/** Format: scrypt$N$r$p$saltHex$hashHex */
function hashPassword(password) {
  const N = 16384;
  const r = 8;
  const p = 1;
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 32, { N, r, p });
  return `scrypt$${N}$${r}$${p}$${salt.toString("hex")}$${hash.toString("hex")}`;
}

function esc(s) {
  return s.replace(/'/g, "''");
}

const users = [
  { username: "pimpinan", display_name: "Pimpinan", role: "pimpinan", password: "Pimpinan59!" },
  { username: "supervisor", display_name: "Supervisor", role: "supervisor", password: "Supervisor59!" },
  { username: "admin1", display_name: "Admin 1", role: "admin", password: "Admin159!" },
  { username: "admin2", display_name: "Admin 2", role: "admin", password: "Admin259!" },
  { username: "drafter1", display_name: "Drafter 1", role: "drafter", password: "Drafter159!" },
  { username: "drafter2", display_name: "Drafter 2", role: "drafter", password: "Drafter259!" },
];

const schemaSql = readFileSync(resolve(root, "scripts/apply-app-users.sql"), "utf8");

const seedParts = users.map((u) => {
  const h = hashPassword(u.password);
  return `insert into public.app_user (username, display_name, password_hash, role, aktif)
values ('${esc(u.username)}', '${esc(u.display_name)}', '${esc(h)}', '${u.role}', true)
on conflict (username) do update set
  display_name = excluded.display_name,
  password_hash = excluded.password_hash,
  role = excluded.role,
  aktif = true,
  updated_at = now();`;
});

const sql = `${schemaSql}\n\n${seedParts.join("\n")}\n`;

const env = loadEnv();
const ref = env.SUPABASE_PROJECT_REF;
const token = env.SUPABASE_ACCESS_TOKEN;

if (!ref || !token) {
  console.error("Missing SUPABASE_PROJECT_REF or SUPABASE_ACCESS_TOKEN in .env.local");
  process.exit(1);
}

const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
  method: "POST",
  headers: {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({ query: sql }),
});

const body = await res.text();
if (!res.ok) {
  console.error("Apply failed:", res.status, body);
  process.exit(1);
}
console.log("OK: app_user + audit columns + seed 6 users");
console.log(
  "Logins:",
  users.map((u) => `${u.username} / (see script header)`).join(", "),
);
