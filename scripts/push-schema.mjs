#!/usr/bin/env node

import { readFileSync, existsSync, readdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");
const migrationsDir = resolve(root, "supabase/migrations");

loadEnvFile(resolve(root, ".env.local"));

const PROJECT_REF =
  process.env.SUPABASE_PROJECT_REF ?? "numryettgakegfetyiwg";
const ACCESS_TOKEN = process.env.SUPABASE_ACCESS_TOKEN;

const isStatus = process.argv.includes("--status");

async function main() {
  if (!ACCESS_TOKEN) {
    console.error(`
❌ SUPABASE_ACCESS_TOKEN belum diisi di .env.local

Langkah:
1. Buka https://supabase.com/dashboard/account/tokens
2. Buat access token baru
3. Tambahkan ke .env.local:
   SUPABASE_ACCESS_TOKEN=sbp_...

Lalu jalankan: npm run db:push
`);
    process.exit(1);
  }

  if (isStatus) {
    await checkHealth();
    return;
  }

  const files = readdirSync(migrationsDir)
    .filter((file) => file.endsWith(".sql"))
    .sort();

  if (files.length === 0) {
    console.error("❌ Tidak ada file migration di supabase/migrations/");
    process.exit(1);
  }

  console.log(`📡 Menghubungkan ke Supabase project: ${PROJECT_REF}`);

  for (const file of files) {
    const query = readFileSync(resolve(migrationsDir, file), "utf8");
    console.log(`📄 Menjalankan: ${file}`);

    const response = await fetch(
      `https://api.supabase.com/v1/projects/${PROJECT_REF}/database/query`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${ACCESS_TOKEN}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ query }),
      },
    );

    const body = await response.text();

    if (!response.ok) {
      console.error(`❌ Gagal menjalankan ${file} (HTTP ${response.status})`);
      console.error(body);
      process.exit(1);
    }

    console.log(`   ✅ ${file}`);
  }

  console.log("✅ Semua migration MaxiSteel berhasil diterapkan!");
}

async function checkHealth() {
  const response = await fetch(
    `https://api.supabase.com/v1/projects/${PROJECT_REF}`,
    {
      headers: { Authorization: `Bearer ${ACCESS_TOKEN}` },
    },
  );

  if (!response.ok) {
    console.error(`❌ Tidak bisa terhubung (HTTP ${response.status})`);
    process.exit(1);
  }

  const project = await response.json();
  console.log(`✅ Terhubung ke project: ${project.name} (${project.id})`);
  console.log(`   Region: ${project.region}`);
  console.log(`   Status: ${project.status}`);
}

function loadEnvFile(path) {
  if (!existsSync(path)) return;

  for (const line of readFileSync(path, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;

    const key = trimmed.slice(0, eq).trim();
    const value = trimmed.slice(eq + 1).trim();

    if (!process.env[key]) {
      process.env[key] = value;
    }
  }
}

main().catch((error) => {
  console.error("❌ Error:", error.message);
  process.exit(1);
});
