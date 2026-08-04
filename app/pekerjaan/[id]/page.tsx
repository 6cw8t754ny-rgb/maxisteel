import { redirect, notFound } from "next/navigation";

import { createSupabaseServerClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ id: string }> };

/** Redirect ke list pekerjaan proyek — workflow dikelola di /proyek/[id]. */
export default async function PekerjaanDetailPage({ params }: Props) {
  const { id } = await params;
  const supabase = createSupabaseServerClient();
  const { data: pekerjaan } = await supabase
    .from("pekerjaan")
    .select("lokasi_id")
    .eq("id", id)
    .maybeSingle();

  if (!pekerjaan) notFound();
  redirect(`/proyek/${pekerjaan.lokasi_id}`);
}
