#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");
const env = Object.fromEntries(
  readFileSync(resolve(root, ".env.local"), "utf8")
    .split("\n")
    .filter((l) => l.trim() && !l.startsWith("#"))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i), l.slice(i + 1)];
    }),
);

const url = env.NEXT_PUBLIC_SUPABASE_URL;
const key = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const id = "ab6987ba-b8e5-4d44-bc82-eff6039b9e35";

const patch = await fetch(`${url}/rest/v1/pekerjaan?id=eq.${id}`, {
  method: "PATCH",
  headers: {
    apikey: key,
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
    Prefer: "return=representation",
  },
  body: JSON.stringify({ opsi_downpayment: "ada" }),
});
console.log("patch", patch.status, await patch.text());

const get = await fetch(`${url}/rest/v1/pekerjaan?id=eq.${id}&select=opsi_downpayment`, {
  headers: { apikey: key, Authorization: `Bearer ${key}` },
});
console.log("get", await get.text());

// revert
await fetch(`${url}/rest/v1/pekerjaan?id=eq.${id}`, {
  method: "PATCH",
  headers: {
    apikey: key,
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({ opsi_downpayment: "tidak" }),
});
