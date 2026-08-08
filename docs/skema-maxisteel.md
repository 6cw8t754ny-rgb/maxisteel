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

## Sistem persentase (0–100%)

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
Sementara semua opsi dari Ketersediaan Bahan sampai Pelunasan **tidak dikunci** (bisa diubah bebas).

`pekerjaan.persentase_total` dihitung otomatis dari bobot di atas.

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
| 3 | `penawaran` | `nilai_total` = Σ `pekerjaan.harga_jual` (otomatis) |
| 4 | `pekerjaan` | `harga_jual`, `persentase_total` (progress produksi per item) |
| 5a | `pengerjaan_jasa` | `persentase` (tipe jasa) |
| 5b | `gambar_kerja` | `persentase` |
| 5c | `perakitan` | `persentase` |
| 5d | `pemasangan` | `persentase` |
| 5e | `finishing` | `persentase` |

### Penawaran (keuangan & dokumen)

Satu proyek (`lokasi`) bisa punya banyak **penawaran**. Satu penawaran berisi beberapa item `pekerjaan`.

- **Harga jual** → diisi per item (`pekerjaan.harga_jual`); `penawaran.nilai_total` di-sync otomatis (trigger)
- **DP / cicilan / pelunasan** → tabel `pembayaran_penawaran` (`jenis`: `dp` | `pelunasan`)
- **Invoice** → `invoice_penawaran` (satu dokumen utama per penawaran; status `terbit` = bobot invoice item Sudah)
- **Surat jalan** → `surat_jalan` + `surat_jalan_item` (bisa link ke item pekerjaan)

Progress item (`persentase_total`) membaca invoice/pelunasan dari penawaran induk bila `penawaran_id` terisi. Flag Belum/Sudah di item hanya fallback untuk data tanpa penawaran.

`downpayment_id` di pekerjaan **opsional** (deprecated); uang dikelola di level penawaran.

Jalankan:
- `scripts/apply-penawaran.sql` / `node scripts/apply-penawaran.mjs`
- `scripts/apply-penawaran-progress.sql` / `node scripts/apply-penawaran-progress.mjs`
- `scripts/apply-harga-jual.sql` / `node scripts/apply-harga-jual.mjs`

### Modal (bahan + ongkos tukang)

Per **item pekerjaan**, bukan progress:

- `biaya_bahan_pekerjaan` — satu alur bahan dengan status `rencana` | `dibeli` (qty × harga)
- `ongkos_tukang_pekerjaan` — uraian + jumlah Rp + status `rencana` (RAB) | `dibeli` (Aktual)

Rumus: `modal_aktual` = Σ(qty × harga_beli, status dibeli/aktual) + Σ(ongkos status dibeli); `modal_estimasi` / Modal RAB = Σ(qty × harga_rencana, status rencana/RAB) + Σ(ongkos status rencana). Rollup ke penawaran lalu ke alamat proyek. **Dashboard** (`/`) menampilkan ringkasan Modal RAB vs Aktual per alamat. Helper: `lib/modal.ts`. Apply: `node scripts/apply-biaya-modal.mjs`, `node scripts/apply-ongkos-status.mjs`.

## Tabel database

Lihat `supabase/migrations/00001_maxisteel_schema.sql`, `00030_biaya_modal_pekerjaan.sql`, dan helper `lib/workflow.ts` / `lib/modal.ts`.
