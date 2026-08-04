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

**Tipe Jasa**

| Step / Opsi | Bobot |
|-------------|-------|
| Pengerjaan Jasa | 80% |

**Tipe Jasa + Bahan**

| Step / Opsi | Bobot |
|-------------|-------|
| Ketersediaan Bahan (Belum / Sudah) | 11% |
| Gambar Kerja | 13% |
| Perakitan | 24% |
| Pemasangan | 24% |
| Finishing | 16% |

Downpayment (Ada / Tidak) **tidak** mempengaruhi persentase, **tidak** dikunci, dan bisa diubah kapan saja.

**Pelunasan Pembayaran:** default Belum. Opsi **Sudah** dapat diklik kapan saja, tidak dapat diubah setelah Sudah, dan langsung men-set progress ke **100%**.

Status tahap: Menunggu = 0%, Proses = 50% bobot, Selesai = 100% bobot.
Ketersediaan bahan: Belum = 0%, Sudah = 100% bobot (permanen).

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
| 3 | `downpayment` | `persentase` |
| 4 | `pekerjaan` | `persentase_total` |
| 5a | `pengerjaan_jasa` | `persentase` (tipe jasa) |
| 5b | `gambar_kerja` | `persentase` |
| 5c | `perakitan` | `persentase` |
| 5d | `pemasangan` | `persentase` |
| 5e | `finishing` | `persentase` |
| 5f | `pembayaran` | `persentase` (pelunasan jasa) |

## Tabel database

Lihat `supabase/migrations/00001_maxisteel_schema.sql` dan helper `lib/workflow.ts`.
