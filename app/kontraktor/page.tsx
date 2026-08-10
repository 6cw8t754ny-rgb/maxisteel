import { AppShell } from "@/components/app-shell";
import { KontraktorManager } from "@/components/kontraktor/kontraktor-manager";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function KontraktorPage() {
  const supabase = createSupabaseServerClient();

  const { data, error } = await supabase
    .from("kontraktor")
    .select("*")
    .order("created_at", { ascending: false });

  const kontraktorList = data ?? [];
  const initialRows = await Promise.all(
    kontraktorList.map(async (row) => {
      const { count } = await supabase
        .from("lokasi")
        .select("id", { count: "exact", head: true })
        .eq("kontraktor_id", row.id);
      return { ...row, lokasi_count: count ?? 0 };
    }),
  );

  return (
    <AppShell
      title="Manajemen Kontraktor"
      description="Kelola kontraktor — tambah nama, alamat proyek, lalu lanjut ke penawaran dan pekerjaan."
    >
      <KontraktorManager
        initialRows={initialRows}
        initialError={error?.message ?? null}
      />
    </AppShell>
  );
}
