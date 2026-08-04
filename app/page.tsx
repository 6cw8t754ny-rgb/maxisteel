import Link from "next/link";

import { AppShell } from "@/components/app-shell";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function DashboardPage() {
  const supabase = createSupabaseServerClient();
  const [kontraktor, lokasi, pekerjaan] = await Promise.all([
    supabase.from("kontraktor").select("id", { count: "exact", head: true }),
    supabase.from("lokasi").select("id", { count: "exact", head: true }),
    supabase.from("pekerjaan").select("id", { count: "exact", head: true }),
  ]);

  return (
    <AppShell
      title="Dashboard"
      description="Ringkasan proyek MaxiSteel — kontraktor, lokasi, dan pekerjaan."
    >
      <div className="mb-8 grid gap-4 sm:grid-cols-3">
        <StatCard label="Kontraktor" value={kontraktor.count ?? 0} />
        <StatCard label="Lokasi Proyek" value={lokasi.count ?? 0} />
        <StatCard label="Pekerjaan" value={pekerjaan.count ?? 0} />
      </div>

      <section className="rounded-2xl border bg-white p-6 text-black shadow-sm">
        <h2 className="text-lg font-semibold text-black">Mulai dari sini</h2>
        <p className="mt-2 text-sm text-black">
          Tambah kontraktor, kelola alamat proyek, lalu atur status tahap pekerjaan.
        </p>
        <Link
          href="/kontraktor"
          className="mt-6 inline-flex rounded-xl bg-slate-200 px-4 py-2.5 text-sm font-medium text-black border border-slate-900"
        >
          Kelola Kontraktor →
        </Link>
      </section>
    </AppShell>
  );
}

function StatCard({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
      <p className="text-sm text-black">{label}</p>
      <p className="mt-2 text-3xl font-semibold text-black">{value}</p>
    </div>
  );
}
