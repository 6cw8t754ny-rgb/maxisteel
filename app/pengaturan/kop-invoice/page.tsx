import { AppShell } from "@/components/app-shell";
import { OwnerSecret } from "@/components/edit-auth/owner-secret";
import { KopInvoiceUploader } from "@/components/invoice/kop-invoice-uploader";

export default function KopInvoicePage() {
  return (
    <AppShell
      title="Kop Invoice"
      description="Upload PDF kop surat untuk cetak invoice A4."
    >
      <OwnerSecret
        lockedTitle="Pengaturan kop — hanya pemilik"
        lockedHint="Masukkan sandi edit untuk mengubah kop surat invoice."
      >
        <KopInvoiceUploader />
      </OwnerSecret>
    </AppShell>
  );
}
