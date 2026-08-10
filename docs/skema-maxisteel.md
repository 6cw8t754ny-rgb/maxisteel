# Skema Software MaxiSteel

## Ringkasan alur bisnis

```
Kontraktor
  └── Lokasi Proyek
        └── Downpayment (0–100%)
              └── Pekerjaan ──► tipe: JASA | JASA_BAHAN
                    │
                    ├─ [JASA]
                    │     Pengerjaan (%) → Selesai → Pembayaran (%)
                    │
                    └─ [JASA + BAHAN]
                          Gambar Kerja (%) ── wajib 100% sebelum perakitan
                                ↓
                          Perakitan (%) ── lokasi ATAU workshop
                                ↓
                          Pemasangan (%) → Finishing (%) → Selesai
```

## Alur update progres (sumber kebenaran)

Isi **hanya** di tempat “Update di”. Yang lain mengikuti otomatis.

| Langkah | Update di | Mengikuti |
|---------|-----------|-----------|
| Item & harga jual | Penawaran | Nilai total |
| Bahan & cat dasar | Produksi | Progress % |
| Gambar Kerja | **Gambar Drafter** | Status di Produksi + antrian Jadwal |
| Tim & estimasi hari | **Jadwal Produksi** | Gantt |
| Perakitan → Finishing | **Produksi** | Progress % |
| Invoice & bayar | **Penawaran (keuangan)** | Opsi invoice/pelunasan + progress % |
| Progress % angka | Tidak manual | Bobot tahap otomatis |

Jangan ubah Gambar Kerja di List Produksi (sudah terkunci). Jangan isi invoice dobel di item jika sudah ada dokumen penawaran.


Setiap tahap memiliki field `persentase`. Status tahap otomatis:

| Persentase | Status |
|------------|--------|
| 0% | `menunggu` |
| 1–99% | `proses` |
| 100% | `lengkap` |

### Downpayment & Pembayaran

- `jumlah` = nominal terbayar
- `jumlah_target` = target nominal
- `persentase` = otomatis dari `jumlah / jumlah_target`
- Status `lunas` otomatis saat persentase = 100%

### Bobot persentase total pekerjaan (per item di List Pekerjaan)

Progress dihitung dari **Ketersediaan Bahan / Pengerjaan sampai Pelunasan** (total 100%). Downpayment tidak dihitung.

**Tipe Jasa**

| Step / Opsi | Bobot |
|-------------|-------|
| Pengerjaan Jasa | 70% |
| Invoice (Belum / Sudah) | 15% |
| Pelunasan Pembayaran (Belum / Sudah) | 15% |

**Tipe Jasa + Bahan**

| Step / Opsi | Bobot |
|-------------|-------|
| Ketersediaan Bahan (Belum / Sudah) | 8% |
| Cat Dasar Bahan (Belum / Sudah) | 8% |
| Gambar Kerja | 12% |
| Perakitan | 18% |
| Pemasangan | 18% |
| Finishing | 12% |
| Invoice (Belum / Sudah) | 12% |
| Pelunasan Pembayaran (Belum / Sudah) | 12% |

Downpayment (Ada / Tidak) **tidak** mempengaruhi persentase, **tidak** dikunci, dan bisa diubah kapan saja.

**Invoice / Pelunasan:** Belum = 0%, Sudah = penuh bobot. Sementara bisa diubah bebas.

Status tahap: Menunggu = 0%, Proses = 50% bobot, Selesai = 100% bobot.
Ketersediaan bahan: Belum = 0%, Sudah = 100% bobot.
Sementara opsi bahan / invoice / pelunasan di item mengikuti aturan alur:
- Gambar Kerja hanya di **Gambar Drafter**
- Perakitan → Pemasangan → Finishing berurutan di **Produksi** (tidak boleh loncat)
- Invoice & bayar di **Penawaran**

`pekerjaan.persentase_total` dihitung otomatis dari bobot di atas (tanpa shortcut finishing/pengerjaan → 100%).

### Aturan lanjut tahap

1. Pekerjaan bisa dibuat meski downpayment **belum lunas** (`pending`).
2. Perakitan **tidak bisa dimulai** (persentase > 0) sebelum gambar kerja **100%**.
3. Lanjut ke tahap berikutnya disarankan saat tahap saat ini **100%**.
4. Setiap perubahan tahap dicatat di `riwayat_tahap` beserta `persentase`.

## Hierarki data

| Level | Entitas | Field persentase |
|-------|---------|------------------|
| 1 | `kontraktor` | — |
| 2 | `lokasi` | — |
| 3 | `penawaran` | `nilai_total` diisi **manual** (nilai kontrak) |
| 4 | `pekerjaan` | `harga_jual` opsional/internal; **tidak** menimpa `nilai_total` penawaran |
| 5a | `pengerjaan_jasa` | `persentase` (tipe jasa) |
| 5b | `gambar_kerja` | `persentase` |
| 5c | `perakitan` | `persentase` |
| 5d | `pemasangan` | `persentase` |
| 5e | `finishing` | `persentase` |

### Penawaran (keuangan & dokumen)

Satu proyek (`lokasi`) bisa punya banyak **penawaran**. Satu penawaran berisi beberapa item `pekerjaan`.

- **Nilai penawaran** → `penawaran.nilai_total` diisi **manual** (buat penawaran / detail penawaran). Tidak di-sync dari harga jual item.
- **Harga jual** → opsional per item (`pekerjaan.harga_jual`); tidak menimpa `nilai_total`
- **DP / cicilan / pelunasan** → tabel `pembayaran_penawaran` (`jenis`: `dp` | `pelunasan`)
- **Invoice** → `invoice_penawaran` (satu dokumen utama per penawaran). Status otomatis: belum ada baris = Draft; setelah dibuat/disimpan = `terbit` (bobot invoice item Sudah + jatuh tempo). Nomor otomatis `INV` + 2 digit tahun + 2 digit bulan + 3 digit urutan (contoh `INV2608001`) — helper `lib/dokumen-nomor.ts`. **Sumber isi:** `sumber` = `penawaran` (semua item) atau `surat_jalan` (+ `surat_jalan_id`).
- **Cetak invoice A4** → kop di `pengaturan_dokumen.kop_invoice_url`. **Preview** bebas berkali-kali. **Buat PDF (1×)** → unduh `{nomor}.pdf` + `pdf_dibuat_at`. **Cetak A4 (1×)** → dialog print (Brother HL-T4000DW / HP Deskjet 2130, A4 100%) + `dicetak_at`. Buka kunci PDF/cetak terpisah (sandi pemilik). Helper: `lib/invoice-pdf.ts`.
- **Omset & keuntungan per bulan** + **rekap penawaran** → di Dashboard `/` (sandi pemilik). Penawaran digroup by `penawaran.tanggal` (YYYY-MM). Omset = Σ `nilai_total`; keuntungan = omset − Σ modal aktual (`lib/finance.ts` `rekapOmsetPerBulan`). `/finance` fokus fokusuhan kas, piutang, jatuh tempo.
- **Jatuh tempo** → otomatis **7 hari setelah `invoice_penawaran.tanggal`** saat status `terbit` (helper `lib/finance.ts`). Belum lunas + lewat jatuh tempo muncul di `/finance`
- **Surat jalan** → `surat_jalan` + `surat_jalan_item` (bisa link ke item pekerjaan). Nomor sama pola invoice, prefiks `SJ` (contoh `SJ2608001`). Tanggal otomatis hari dibuat. **Cetak LX310 NCR:** layout `SURAT JALAN / TANDA TERIMA` (No | Jumlah | Nama Barang + 4 kolom TTD). Preview bebas; **Buat PDF (1×)** / **Cetak LX310 (1×)** → `pdf_dibuat_at` / `dicetak_at`. Helper: `lib/surat-jalan-pdf.ts`.
- **Gambar Drafter** → `/gambar-drafter` antrian item **jasa + bahan** FIFO (`pekerjaan.created_at`). **Sumber utama** ubah status & upload file `gambar_kerja`. Di List Pekerjaan / timeline Produksi, kolom Gambar Kerja hanya menampilkan status dari antrian ini (bukan diubah di situ).
- **Jadwal Produksi** → `/jadwal-produksi` Gantt per bulan (halaman **dynamic**, data live). Tim dibagi **`jenis`**: `las` (perakitan+pemasangan) dan `finishing` (finishing saja). Antrian = item dengan `gambar_kerja` lengkap dari Gambar Drafter (status finishing di Produksi **tidak** mengeluarkan dari antrian). Field: `tim_las_id`, `tim_finishing_id`, `mulai_las`/`selesai_las`, `mulai_finishing`/`selesai_finishing`, `estimasi_hari_*` (default 3+2+1), `jadwal_siap_at`. Engine: `lib/jadwal-produksi.ts` + `lib/jadwal-reschedule.ts`.

Progress item (`persentase_total`) membaca invoice/pelunasan dari penawaran induk bila `penawaran_id` terisi. Flag Belum/Sudah di item hanya fallback untuk data tanpa penawaran.

**Privasi modal / margin:** angka Modal RAB, Modal aktual, margin, dan ringkasan kas hanya setelah **sandi edit** (pemilik) di Dashboard & Finance. Detail penawaran **tidak** menampilkan modal/margin. Isi bahan & ongkos di `/modal/[penawaranId]` (terkunci sandi).

`downpayment_id` di pekerjaan **opsional** (deprecated); uang dikelola di level penawaran.

**Deploy produksi (anti-502):** jangan `npm run dev` di VPS untuk pegawai. Pakai systemd `maxisteel` (`next start`, batas memori). Lihat [`docs/deploy.md`](deploy.md).

Jalankan:
- `scripts/apply-penawaran.sql` / `node scripts/apply-penawaran.mjs`
- `scripts/apply-penawaran-progress.sql` / `node scripts/apply-penawaran-progress.mjs`
- `scripts/apply-harga-jual.sql` / `node scripts/apply-harga-jual.mjs`

### Modal (bahan + ongkos tukang)

Per **item pekerjaan**, bukan progress:

- `biaya_bahan_pekerjaan` — satu alur bahan dengan status `rencana` | `dibeli` (qty × harga)
- `ongkos_tukang_pekerjaan` — uraian + jumlah Rp + status `rencana` (RAB) | `dibeli` (Aktual)

Rumus: `modal_aktual` = Σ(qty × harga_beli, status dibeli/aktual) + Σ(ongkos status dibeli); `modal_estimasi` / Modal RAB = Σ(qty × harga_rencana, status rencana/RAB) + Σ(ongkos status rencana). Rollup ke penawaran lalu ke alamat proyek. **Dashboard** (`/`) menampilkan ringkasan kas (uang masuk / keluar / pribadi terpakai) + Modal RAB vs Aktual per alamat. **Finance** (`/finance`) untuk piutang, jatuh tempo, dan rekapitulasi. Helper: `lib/modal.ts`, `lib/finance.ts`. Apply: `node scripts/apply-biaya-modal.mjs`, `node scripts/apply-ongkos-status.mjs`.

### Kas (uang masuk / keluar)

- **Uang masuk** = Σ `pembayaran_penawaran.jumlah`
- **Uang keluar** = Σ modal aktual (bahan + ongkos yang sudah dibayar)
- **Uang pribadi terpakai** = `max(0, uang keluar − uang masuk)`

## Tabel database

Lihat `supabase/migrations/00001_maxisteel_schema.sql`, `00030_biaya_modal_pekerjaan.sql`, dan helper `lib/workflow.ts` / `lib/modal.ts`.

## Deploy produksi (anti-overload / 502)

Jangan pakai `npm run dev` di VPS untuk akses pegawai. Service systemd `maxisteel` menjalankan `next start` dengan batas memori. Detail: [`docs/deploy.md`](deploy.md).
