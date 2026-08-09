"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { useEditAuth } from "@/components/edit-auth/edit-auth-provider";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

const KOP_PATH = "kop/invoice-kop.pdf";

export function KopInvoiceUploader() {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const { isAuthenticated, openPasswordPrompt } = useEditAuth();
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error: err } = await supabase
      .from("pengaturan_dokumen")
      .select("kop_invoice_url")
      .eq("id", 1)
      .maybeSingle();
    if (err) setError(err.message);
    else {
      setUrl(data?.kop_invoice_url ?? "");
      setError(null);
    }
    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    void load();
  }, [load]);

  async function onFile(file: File | null) {
    if (!file) return;
    if (!isAuthenticated) {
      openPasswordPrompt();
      return;
    }
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      setError("File harus PDF.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError("Maksimal 10 MB.");
      return;
    }

    setUploading(true);
    setError(null);
    try {
      const { error: upErr } = await supabase.storage
        .from("dokumen-penawaran")
        .upload(KOP_PATH, file, {
          contentType: "application/pdf",
          upsert: true,
        });
      if (upErr) throw new Error(upErr.message);

      const { data: pub } = supabase.storage
        .from("dokumen-penawaran")
        .getPublicUrl(KOP_PATH);
      const publicUrl = `${pub.publicUrl}?t=${Date.now()}`;

      const { error: dbErr } = await supabase.from("pengaturan_dokumen").upsert({
        id: 1,
        kop_invoice_url: publicUrl,
        updated_at: new Date().toISOString(),
      });
      if (dbErr) throw new Error(dbErr.message);

      setUrl(publicUrl);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal mengunggah kop surat");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="rounded-2xl border bg-white p-6 shadow-sm">
      <h2 className="text-lg font-semibold text-black">Kop surat invoice (A4)</h2>
      <p className="mt-1 text-sm text-slate-600">
        Upload PDF kop surat kosong. File ini jadi dasar kertas print semua invoice.
        Sisakan ruang kosong di bawah logo untuk tabel isi.
      </p>

      {loading ? (
        <p className="mt-4 text-sm text-slate-600">Memuat…</p>
      ) : null}

      {error ? (
        <p className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-black">
          {error}
        </p>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <label className="inline-flex cursor-pointer rounded-xl border border-slate-900 bg-slate-200 px-4 py-2 text-sm font-medium text-black">
          {uploading ? "Mengunggah…" : url ? "Ganti PDF kop" : "Upload PDF kop"}
          <input
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            disabled={uploading}
            onChange={(e) => {
              void onFile(e.target.files?.[0] ?? null);
              e.target.value = "";
            }}
          />
        </label>
        {url ? (
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            className="text-sm text-black underline"
          >
            Lihat kop saat ini
          </a>
        ) : (
          <span className="text-sm text-slate-600">Belum ada kop surat.</span>
        )}
      </div>
    </div>
  );
}
