import Link from "next/link";
import { notFound } from "next/navigation";

import { AppShell } from "@/components/app-shell";
import { LokasiManager } from "@/components/lokasi/lokasi-manager";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ id: string }> };

export default async function KontraktorDetailPage({ params }: Props) {
  const { id } = await params;
  const supabase = createSupabaseServerClient();
  const { data: kontraktor } = await supabase
    .from("kontraktor")
    .select("id, nama")
    .eq("id", id)
    .maybeSingle();

  if (!kontraktor) notFound();

  return (
    <AppShell
      title={`Alamat Proyek — ${kontraktor.nama}`}
      description="Tambahkan beberapa alamat proyek untuk kontraktor ini."
    >
      <Link href="/kontraktor" className="mb-6 inline-block text-sm text-slate-600 hover:underline">
        ← Kembali ke daftar kontraktor
      </Link>
      <LokasiManager kontraktorId={kontraktor.id} kontraktorNama={kontraktor.nama} />
    </AppShell>
  );
}
