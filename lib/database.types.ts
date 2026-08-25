export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      app_user: {
        Row: {
          id: string;
          username: string;
          display_name: string;
          password_hash: string;
          role: Database["public"]["Enums"]["app_user_role"];
          aktif: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          username: string;
          display_name: string;
          password_hash: string;
          role: Database["public"]["Enums"]["app_user_role"];
          aktif?: boolean;
        };
        Update: {
          username?: string;
          display_name?: string;
          password_hash?: string;
          role?: Database["public"]["Enums"]["app_user_role"];
          aktif?: boolean;
        };
        Relationships: [];
      };
      kontraktor: {
        Row: {
          id: string;
          nama: string;
          telepon: string;
          alamat: string;
          created_at: string;
          updated_at: string;
          created_by: string | null;
          updated_by: string | null;
        };
        Insert: {
          id?: string;
          nama: string;
          telepon?: string;
          alamat?: string;
          created_by?: string | null;
          updated_by?: string | null;
        };
        Update: {
          nama?: string;
          telepon?: string;
          alamat?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      lokasi: {
        Row: {
          id: string;
          kontraktor_id: string;
          nama: string;
          alamat: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          kontraktor_id: string;
          nama: string;
          alamat?: string;
        };
        Update: {
          nama?: string;
          alamat?: string;
        };
        Relationships: [];
      };
      downpayment: {
        Row: {
          id: string;
          lokasi_id: string;
          jumlah: number;
          jumlah_target: number;
          persentase: number;
          tanggal_bayar: string;
          status: Database["public"]["Enums"]["status_pembayaran"];
          keterangan: string;
          created_at: string;
        };
        Insert: {
          lokasi_id: string;
          jumlah: number;
          jumlah_target: number;
          persentase?: number;
          tanggal_bayar?: string;
          keterangan?: string;
        };
        Update: {
          jumlah?: number;
          jumlah_target?: number;
          persentase?: number;
          tanggal_bayar?: string;
          keterangan?: string;
        };
        Relationships: [];
      };
      penawaran: {
        Row: {
          id: string;
          lokasi_id: string;
          nomor: string;
          nama: string;
          tanggal: string;
          nilai_total: number;
          jumlah_harga: number;
          diskon: number;
          target_dp: number;
          keterangan: string;
          file_pdf: string;
          produksi_disembunyikan: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          lokasi_id: string;
          nomor?: string;
          nama: string;
          tanggal?: string;
          nilai_total?: number;
          jumlah_harga?: number;
          diskon?: number;
          target_dp?: number;
          keterangan?: string;
          file_pdf?: string;
          produksi_disembunyikan?: boolean;
        };
        Update: {
          nomor?: string;
          nama?: string;
          tanggal?: string;
          nilai_total?: number;
          jumlah_harga?: number;
          diskon?: number;
          target_dp?: number;
          keterangan?: string;
          file_pdf?: string;
          produksi_disembunyikan?: boolean;
        };
        Relationships: [];
      };
      pembayaran_penawaran: {
        Row: {
          id: string;
          penawaran_id: string;
          jenis: Database["public"]["Enums"]["jenis_pembayaran_penawaran"];
          jumlah: number;
          tanggal_bayar: string;
          nomor_bukti: string;
          bukti_url: string;
          keterangan: string;
          created_at: string;
          created_by: string | null;
          updated_by: string | null;
        };
        Insert: {
          id?: string;
          penawaran_id: string;
          jenis: Database["public"]["Enums"]["jenis_pembayaran_penawaran"];
          jumlah: number;
          tanggal_bayar?: string;
          nomor_bukti?: string;
          bukti_url?: string;
          keterangan?: string;
          created_by?: string | null;
          updated_by?: string | null;
        };
        Update: {
          jenis?: Database["public"]["Enums"]["jenis_pembayaran_penawaran"];
          jumlah?: number;
          tanggal_bayar?: string;
          nomor_bukti?: string;
          bukti_url?: string;
          keterangan?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      invoice_penawaran: {
        Row: {
          id: string;
          penawaran_id: string;
          nomor: string;
          tanggal: string;
          nilai: number;
          status: Database["public"]["Enums"]["status_dokumen"];
          keterangan: string;
          jenis: Database["public"]["Enums"]["jenis_invoice_penawaran"];
          sumber: Database["public"]["Enums"]["sumber_invoice"];
          surat_jalan_id: string | null;
          pdf_dibuat_at: string | null;
          dicetak_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          penawaran_id: string;
          nomor?: string;
          tanggal?: string;
          nilai?: number;
          status?: Database["public"]["Enums"]["status_dokumen"];
          keterangan?: string;
          jenis?: Database["public"]["Enums"]["jenis_invoice_penawaran"];
          sumber?: Database["public"]["Enums"]["sumber_invoice"];
          surat_jalan_id?: string | null;
          pdf_dibuat_at?: string | null;
          dicetak_at?: string | null;
        };
        Update: {
          nomor?: string;
          tanggal?: string;
          nilai?: number;
          status?: Database["public"]["Enums"]["status_dokumen"];
          keterangan?: string;
          jenis?: Database["public"]["Enums"]["jenis_invoice_penawaran"];
          sumber?: Database["public"]["Enums"]["sumber_invoice"];
          surat_jalan_id?: string | null;
          pdf_dibuat_at?: string | null;
          dicetak_at?: string | null;
        };
        Relationships: [];
      };
      pengaturan_dokumen: {
        Row: {
          id: number;
          kop_invoice_url: string;
          updated_at: string;
        };
        Insert: {
          id?: number;
          kop_invoice_url?: string;
          updated_at?: string;
        };
        Update: {
          kop_invoice_url?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      pengaturan_sistem: {
        Row: {
          id: number;
          stok_wajib_gudang: boolean;
          stok_wajib_gudang_at: string | null;
          stok_wajib_gudang_by: string | null;
          updated_at: string;
        };
        Insert: {
          id?: number;
          stok_wajib_gudang?: boolean;
          stok_wajib_gudang_at?: string | null;
          stok_wajib_gudang_by?: string | null;
          updated_at?: string;
        };
        Update: {
          id?: number;
          stok_wajib_gudang?: boolean;
          stok_wajib_gudang_at?: string | null;
          stok_wajib_gudang_by?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      surat_jalan: {
        Row: {
          id: string;
          penawaran_id: string;
          nomor: string;
          tanggal: string;
          pengirim: string;
          penerima: string;
          kendaraan: string;
          status: Database["public"]["Enums"]["status_surat_jalan"];
          keterangan: string;
          pdf_dibuat_at: string | null;
          dicetak_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          penawaran_id: string;
          nomor?: string;
          tanggal?: string;
          pengirim?: string;
          penerima?: string;
          kendaraan?: string;
          status?: Database["public"]["Enums"]["status_surat_jalan"];
          keterangan?: string;
          pdf_dibuat_at?: string | null;
          dicetak_at?: string | null;
        };
        Update: {
          nomor?: string;
          tanggal?: string;
          pengirim?: string;
          penerima?: string;
          kendaraan?: string;
          status?: Database["public"]["Enums"]["status_surat_jalan"];
          keterangan?: string;
          pdf_dibuat_at?: string | null;
          dicetak_at?: string | null;
        };
        Relationships: [];
      };
      surat_jalan_item: {
        Row: {
          id: string;
          surat_jalan_id: string;
          pekerjaan_id: string | null;
          uraian: string;
          ukuran: string;
          qty: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          surat_jalan_id: string;
          pekerjaan_id?: string | null;
          uraian?: string;
          ukuran?: string;
          qty?: number;
        };
        Update: {
          pekerjaan_id?: string | null;
          uraian?: string;
          ukuran?: string;
          qty?: number;
        };
        Relationships: [];
      };
      po_bahan: {
        Row: {
          id: string;
          nomor: string;
          tanggal: string;
          supplier: string;
          keterangan: string;
          status: Database["public"]["Enums"]["status_po_bahan"];
          pdf_dibuat_at: string | null;
          dicetak_at: string | null;
          created_by: string | null;
          updated_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          nomor?: string;
          tanggal?: string;
          supplier?: string;
          keterangan?: string;
          status?: Database["public"]["Enums"]["status_po_bahan"];
          pdf_dibuat_at?: string | null;
          dicetak_at?: string | null;
          created_by?: string | null;
          updated_by?: string | null;
        };
        Update: {
          nomor?: string;
          tanggal?: string;
          supplier?: string;
          keterangan?: string;
          status?: Database["public"]["Enums"]["status_po_bahan"];
          pdf_dibuat_at?: string | null;
          dicetak_at?: string | null;
          created_by?: string | null;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      po_bahan_item: {
        Row: {
          id: string;
          po_bahan_id: string;
          uraian: string;
          ukuran: string;
          qty: number;
          harga_satuan: number;
          created_by: string | null;
          updated_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          po_bahan_id: string;
          uraian?: string;
          ukuran?: string;
          qty?: number;
          harga_satuan?: number;
          created_by?: string | null;
          updated_by?: string | null;
        };
        Update: {
          uraian?: string;
          ukuran?: string;
          qty?: number;
          harga_satuan?: number;
          created_by?: string | null;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      pekerjaan: {
        Row: {
          id: string;
          lokasi_id: string;
          penawaran_id: string | null;
          downpayment_id: string | null;
          nama: string;
          tipe: Database["public"]["Enums"]["tipe_pekerjaan"];
          tahap_saat_ini: Database["public"]["Enums"]["tahap_pekerjaan"];
          ketersediaan_bahan: Database["public"]["Enums"]["ketersediaan_bahan"];
          cat_dasar_bahan: Database["public"]["Enums"]["opsi_cat_dasar_bahan"];
          opsi_downpayment: Database["public"]["Enums"]["opsi_downpayment"];
          invoice: Database["public"]["Enums"]["opsi_invoice"];
          pelunasan_pembayaran: Database["public"]["Enums"]["pelunasan_pembayaran"];
          persentase_total: number;
          harga_jual: number;
          ukuran: string;
          qty: number;
          tim_tukang_id: string | null;
          tim_las_id: string | null;
          tim_finishing_id: string | null;
          estimasi_hari_perakitan: number;
          estimasi_hari_pemasangan: number;
          estimasi_hari_finishing: number;
          mulai_rencana: string | null;
          selesai_rencana: string | null;
          mulai_las: string | null;
          selesai_las: string | null;
          mulai_finishing: string | null;
          selesai_finishing: string | null;
          mulai_las_tetap: string | null;
          mulai_finishing_tetap: string | null;
          jadwal_siap_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          lokasi_id: string;
          penawaran_id?: string | null;
          downpayment_id?: string | null;
          nama: string;
          tipe: Database["public"]["Enums"]["tipe_pekerjaan"];
          ketersediaan_bahan?: Database["public"]["Enums"]["ketersediaan_bahan"];
          cat_dasar_bahan?: Database["public"]["Enums"]["opsi_cat_dasar_bahan"];
          opsi_downpayment?: Database["public"]["Enums"]["opsi_downpayment"];
          invoice?: Database["public"]["Enums"]["opsi_invoice"];
          pelunasan_pembayaran?: Database["public"]["Enums"]["pelunasan_pembayaran"];
          harga_jual?: number;
          ukuran?: string;
          qty?: number;
          tim_tukang_id?: string | null;
          tim_las_id?: string | null;
          tim_finishing_id?: string | null;
          estimasi_hari_perakitan?: number;
          estimasi_hari_pemasangan?: number;
          estimasi_hari_finishing?: number;
          mulai_rencana?: string | null;
          selesai_rencana?: string | null;
          mulai_las?: string | null;
          selesai_las?: string | null;
          mulai_finishing?: string | null;
          selesai_finishing?: string | null;
          mulai_las_tetap?: string | null;
          mulai_finishing_tetap?: string | null;
          jadwal_siap_at?: string | null;
        };
        Update: {
          nama?: string;
          penawaran_id?: string | null;
          tipe?: Database["public"]["Enums"]["tipe_pekerjaan"];
          tahap_saat_ini?: Database["public"]["Enums"]["tahap_pekerjaan"];
          ketersediaan_bahan?: Database["public"]["Enums"]["ketersediaan_bahan"];
          cat_dasar_bahan?: Database["public"]["Enums"]["opsi_cat_dasar_bahan"];
          opsi_downpayment?: Database["public"]["Enums"]["opsi_downpayment"];
          invoice?: Database["public"]["Enums"]["opsi_invoice"];
          pelunasan_pembayaran?: Database["public"]["Enums"]["pelunasan_pembayaran"];
          harga_jual?: number;
          ukuran?: string;
          qty?: number;
          tim_tukang_id?: string | null;
          tim_las_id?: string | null;
          tim_finishing_id?: string | null;
          estimasi_hari_perakitan?: number;
          estimasi_hari_pemasangan?: number;
          estimasi_hari_finishing?: number;
          mulai_rencana?: string | null;
          selesai_rencana?: string | null;
          mulai_las?: string | null;
          selesai_las?: string | null;
          mulai_finishing?: string | null;
          selesai_finishing?: string | null;
          mulai_las_tetap?: string | null;
          mulai_finishing_tetap?: string | null;
          jadwal_siap_at?: string | null;
        };
        Relationships: [];
      };
      tim_tukang: {
        Row: {
          id: string;
          nama: string;
          aktif: boolean;
          urutan: number;
          jenis: Database["public"]["Enums"]["jenis_tim_tukang"];
          created_at: string;
        };
        Insert: {
          id?: string;
          nama: string;
          aktif?: boolean;
          urutan?: number;
          jenis?: Database["public"]["Enums"]["jenis_tim_tukang"];
        };
        Update: {
          nama?: string;
          aktif?: boolean;
          urutan?: number;
          jenis?: Database["public"]["Enums"]["jenis_tim_tukang"];
        };
        Relationships: [];
      };
      pengerjaan_jasa: {
        Row: {
          id: string;
          pekerjaan_id: string;
          persentase: number;
          status: Database["public"]["Enums"]["status_tahap"];
          catatan: string;
          selesai_pada: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          pekerjaan_id: string;
          persentase?: number;
          catatan?: string;
        };
        Update: {
          persentase?: number;
          status?: Database["public"]["Enums"]["status_tahap"];
          catatan?: string;
        };
        Relationships: [];
      };
      gambar_kerja: {
        Row: {
          id: string;
          pekerjaan_id: string;
          persentase: number;
          status: Database["public"]["Enums"]["status_tahap"];
          catatan: string;
          file_referensi: string | null;
          selesai_pada: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          pekerjaan_id: string;
          persentase?: number;
          catatan?: string;
        };
        Update: {
          persentase?: number;
          status?: Database["public"]["Enums"]["status_tahap"];
          catatan?: string;
          file_referensi?: string | null;
        };
        Relationships: [];
      };
      perakitan: {
        Row: {
          id: string;
          pekerjaan_id: string;
          tipe: Database["public"]["Enums"]["tipe_perakitan"];
          persentase: number;
          status: Database["public"]["Enums"]["status_tahap"];
          catatan: string;
          mulai_pada: string | null;
          selesai_pada: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          pekerjaan_id: string;
          tipe: Database["public"]["Enums"]["tipe_perakitan"];
          persentase?: number;
          catatan?: string;
        };
        Update: {
          tipe?: Database["public"]["Enums"]["tipe_perakitan"];
          persentase?: number;
          status?: Database["public"]["Enums"]["status_tahap"];
          catatan?: string;
        };
        Relationships: [];
      };
      pemasangan: {
        Row: {
          id: string;
          pekerjaan_id: string;
          persentase: number;
          status: Database["public"]["Enums"]["status_tahap"];
          catatan: string;
          mulai_pada: string | null;
          selesai_pada: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          pekerjaan_id: string;
          persentase?: number;
          catatan?: string;
        };
        Update: {
          persentase?: number;
          status?: Database["public"]["Enums"]["status_tahap"];
          catatan?: string;
        };
        Relationships: [];
      };
      finishing: {
        Row: {
          id: string;
          pekerjaan_id: string;
          persentase: number;
          status: Database["public"]["Enums"]["status_tahap"];
          catatan: string;
          mulai_pada: string | null;
          selesai_pada: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          pekerjaan_id: string;
          persentase?: number;
          catatan?: string;
        };
        Update: {
          persentase?: number;
          status?: Database["public"]["Enums"]["status_tahap"];
          catatan?: string;
        };
        Relationships: [];
      };
      pembayaran: {
        Row: {
          id: string;
          pekerjaan_id: string;
          jumlah: number;
          jumlah_target: number;
          persentase: number;
          tanggal_bayar: string;
          status: Database["public"]["Enums"]["status_pembayaran"];
          keterangan: string;
          created_at: string;
        };
        Insert: {
          pekerjaan_id: string;
          jumlah: number;
          jumlah_target: number;
          keterangan?: string;
        };
        Update: {
          jumlah?: number;
          jumlah_target?: number;
          keterangan?: string;
        };
        Relationships: [];
      };
      riwayat_tahap: {
        Row: {
          id: string;
          pekerjaan_id: string;
          dari_tahap: Database["public"]["Enums"]["tahap_pekerjaan"] | null;
          ke_tahap: Database["public"]["Enums"]["tahap_pekerjaan"];
          persentase: number;
          catatan: string;
          dibuat_pada: string;
        };
        Insert: {
          pekerjaan_id: string;
          ke_tahap: Database["public"]["Enums"]["tahap_pekerjaan"];
          dari_tahap?: Database["public"]["Enums"]["tahap_pekerjaan"] | null;
          persentase?: number;
          catatan?: string;
        };
        Update: {
          catatan?: string;
        };
        Relationships: [];
      };
      biaya_bahan_pekerjaan: {
        Row: {
          id: string;
          pekerjaan_id: string;
          nama_barang: string;
          qty: number;
          satuan: string;
          harga_rencana: number;
          harga_beli: number;
          status: Database["public"]["Enums"]["status_biaya_bahan"];
          tanggal_beli: string | null;
          keterangan: string;
          dari_gudang: boolean;
          created_at: string;
          updated_at: string;
          created_by: string | null;
          updated_by: string | null;
        };
        Insert: {
          id?: string;
          pekerjaan_id: string;
          nama_barang?: string;
          qty?: number;
          satuan?: string;
          harga_rencana?: number;
          harga_beli?: number;
          status?: Database["public"]["Enums"]["status_biaya_bahan"];
          tanggal_beli?: string | null;
          keterangan?: string;
          dari_gudang?: boolean;
          created_by?: string | null;
          updated_by?: string | null;
        };
        Update: {
          nama_barang?: string;
          qty?: number;
          satuan?: string;
          harga_rencana?: number;
          harga_beli?: number;
          status?: Database["public"]["Enums"]["status_biaya_bahan"];
          tanggal_beli?: string | null;
          keterangan?: string;
          dari_gudang?: boolean;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      ongkos_tukang_pekerjaan: {
        Row: {
          id: string;
          pekerjaan_id: string;
          uraian: string;
          jumlah: number;
          keterangan: string;
          status: Database["public"]["Enums"]["status_biaya_bahan"];
          created_at: string;
          updated_at: string;
          created_by: string | null;
          updated_by: string | null;
        };
        Insert: {
          id?: string;
          pekerjaan_id: string;
          uraian?: string;
          jumlah?: number;
          keterangan?: string;
          status?: Database["public"]["Enums"]["status_biaya_bahan"];
          created_by?: string | null;
          updated_by?: string | null;
        };
        Update: {
          uraian?: string;
          jumlah?: number;
          keterangan?: string;
          status?: Database["public"]["Enums"]["status_biaya_bahan"];
          updated_by?: string | null;
        };
        Relationships: [];
      };
      bahan_master: {
        Row: {
          id: string;
          nama: string;
          ukuran: string;
          satuan: string;
          stok_min: number;
          harga_acuan: number;
          aktif: boolean;
          keterangan: string;
          created_at: string;
          updated_at: string;
          created_by: string | null;
          updated_by: string | null;
        };
        Insert: {
          id?: string;
          nama: string;
          ukuran?: string;
          satuan?: string;
          stok_min?: number;
          harga_acuan?: number;
          aktif?: boolean;
          keterangan?: string;
          created_by?: string | null;
          updated_by?: string | null;
        };
        Update: {
          nama?: string;
          ukuran?: string;
          satuan?: string;
          stok_min?: number;
          harga_acuan?: number;
          aktif?: boolean;
          keterangan?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      bahan_alias: {
        Row: {
          id: string;
          bahan_id: string;
          alias: string;
          created_at: string;
          created_by: string | null;
        };
        Insert: {
          id?: string;
          bahan_id: string;
          alias: string;
          created_by?: string | null;
        };
        Update: {
          bahan_id?: string;
          alias?: string;
        };
        Relationships: [];
      };
      stok_mutasi: {
        Row: {
          id: string;
          bahan_id: string;
          jenis: Database["public"]["Enums"]["jenis_stok_mutasi"];
          qty: number;
          tanggal: string;
          keterangan: string;
          sumber: Database["public"]["Enums"]["sumber_stok_mutasi"];
          harga_satuan: number;
          po_bahan_id: string | null;
          po_bahan_item_id: string | null;
          biaya_bahan_id: string | null;
          created_at: string;
          created_by: string | null;
        };
        Insert: {
          id?: string;
          bahan_id: string;
          jenis: Database["public"]["Enums"]["jenis_stok_mutasi"];
          qty: number;
          tanggal?: string;
          keterangan?: string;
          sumber?: Database["public"]["Enums"]["sumber_stok_mutasi"];
          harga_satuan?: number;
          po_bahan_id?: string | null;
          po_bahan_item_id?: string | null;
          biaya_bahan_id?: string | null;
          created_by?: string | null;
        };
        Update: {
          bahan_id?: string;
          jenis?: Database["public"]["Enums"]["jenis_stok_mutasi"];
          qty?: number;
          tanggal?: string;
          keterangan?: string;
          sumber?: Database["public"]["Enums"]["sumber_stok_mutasi"];
          harga_satuan?: number;
          po_bahan_id?: string | null;
          po_bahan_item_id?: string | null;
          biaya_bahan_id?: string | null;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: {
      tipe_pekerjaan: "jasa" | "jasa_bahan";
      tahap_pekerjaan:
        | "downpayment"
        | "pengerjaan"
        | "gambar_kerja"
        | "perakitan"
        | "pemasangan"
        | "finishing"
        | "selesai"
        | "pembayaran";
      tipe_perakitan: "lokasi" | "workshop";
      status_tahap: "menunggu" | "proses" | "lengkap";
      status_pembayaran: "pending" | "lunas";
      ketersediaan_bahan: "belum" | "sudah";
      opsi_downpayment: "ada" | "tidak";
      opsi_cat_dasar_bahan: "belum" | "sudah";
      opsi_invoice: "belum" | "sudah";
      pelunasan_pembayaran: "belum" | "sudah";
      jenis_pembayaran_penawaran: "dp" | "cicilan_bertahap" | "pelunasan";
      status_dokumen: "draft" | "terbit";
      status_surat_jalan: "draft" | "dikirim" | "diterima";
      status_po_bahan: "draft" | "dipesan" | "diterima";
      status_biaya_bahan: "rencana" | "dibeli";
      sumber_invoice: "penawaran" | "surat_jalan";
      jenis_invoice_penawaran: "utama" | "cicilan" | "pelunasan";
      jenis_tim_tukang: "las" | "finishing";
      app_user_role: "pimpinan" | "supervisor" | "admin" | "drafter";
      jenis_stok_mutasi: "masuk" | "keluar";
      sumber_stok_mutasi: "awal" | "po" | "aktual" | "manual";
    };
    CompositeTypes: Record<string, never>;
  };
};

export type Kontraktor = Database["public"]["Tables"]["kontraktor"]["Row"];
export type Lokasi = Database["public"]["Tables"]["lokasi"]["Row"];
export type Downpayment = Database["public"]["Tables"]["downpayment"]["Row"];
export type Penawaran = Database["public"]["Tables"]["penawaran"]["Row"];
export type PembayaranPenawaran = Database["public"]["Tables"]["pembayaran_penawaran"]["Row"];
export type InvoicePenawaran = Database["public"]["Tables"]["invoice_penawaran"]["Row"];
export type JenisInvoicePenawaran =
  Database["public"]["Enums"]["jenis_invoice_penawaran"];
export type PengaturanDokumen = Database["public"]["Tables"]["pengaturan_dokumen"]["Row"];
export type PengaturanSistem = Database["public"]["Tables"]["pengaturan_sistem"]["Row"];
export type SuratJalan = Database["public"]["Tables"]["surat_jalan"]["Row"];
export type SuratJalanItem = Database["public"]["Tables"]["surat_jalan_item"]["Row"];
export type PoBahan = Database["public"]["Tables"]["po_bahan"]["Row"];
export type PoBahanItem = Database["public"]["Tables"]["po_bahan_item"]["Row"];
export type Pekerjaan = Database["public"]["Tables"]["pekerjaan"]["Row"];
export type TimTukang = Database["public"]["Tables"]["tim_tukang"]["Row"];
export type BiayaBahanPekerjaan = Database["public"]["Tables"]["biaya_bahan_pekerjaan"]["Row"];
export type OngkosTukangPekerjaan = Database["public"]["Tables"]["ongkos_tukang_pekerjaan"]["Row"];
export type StatusBiayaBahan = Database["public"]["Enums"]["status_biaya_bahan"];
export type BahanMaster = Database["public"]["Tables"]["bahan_master"]["Row"];
export type BahanAlias = Database["public"]["Tables"]["bahan_alias"]["Row"];
export type StokMutasi = Database["public"]["Tables"]["stok_mutasi"]["Row"];
export type JenisStokMutasi = Database["public"]["Enums"]["jenis_stok_mutasi"];
export type SumberStokMutasi = Database["public"]["Enums"]["sumber_stok_mutasi"];
