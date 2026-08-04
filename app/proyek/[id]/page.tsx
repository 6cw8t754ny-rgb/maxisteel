import { notFound } from "next/navigation";

import { AppShell } from "@/components/app-shell";
import { PekerjaanListManager } from "@/components/pekerjaan/pekerjaan-list-manager";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ id: string }> };

export default async function ProyekPage({ params }: Props) {
  const { id } = await params;
  const supabase = createSupabaseServerClient();

  const { data: lokasi } = await supabase
    .from("lokasi")
    .select("id, alamat, kontraktor_id")
    .eq("id", id)
    .maybeSingle();

  if (!lokasi) notFound();

  const { data: kontraktor } = await supabase
    .from("kontraktor")
    .select("nama")
    .eq("id", lokasi.kontraktor_id)
    .maybeSingle();

  return (
    <AppShell
      title="List Pekerjaan"
      description="Kelola daftar pekerjaan untuk proyek ini."
    >
      <PekerjaanListManager
        lokasiId={lokasi.id}
        alamatProyek={lokasi.alamat}
        kontraktorNama={kontraktor?.nama ?? "Kontraktor"}
        kontraktorId={lokasi.kontraktor_id}
      />
    </AppShell>
  );
}
