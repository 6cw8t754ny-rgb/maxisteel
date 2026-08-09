"use client";

import { OwnerSecret } from "@/components/edit-auth/owner-secret";

export function OwnerFinanceGate({ children }: { children: React.ReactNode }) {
  return (
    <OwnerSecret
      lockedTitle="Finance — hanya pemilik"
      lockedHint="Laporan kas, piutang, margin, dan modal hanya setelah sandi edit."
    >
      {children}
    </OwnerSecret>
  );
}
