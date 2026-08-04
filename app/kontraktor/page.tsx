import { AppShell } from "@/components/app-shell";
import { KontraktorManager } from "@/components/kontraktor/kontraktor-manager";

export default function KontraktorPage() {
  return (
    <AppShell
      title="Manajemen Kontraktor"
      description="Satu nama kontraktor — tambahkan beberapa alamat proyek di bawahnya."
    >
      <KontraktorManager />
    </AppShell>
  );
}
