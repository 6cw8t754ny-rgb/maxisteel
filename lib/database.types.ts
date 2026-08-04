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
      kontraktor: {
        Row: {
          id: string;
          nama: string;
          telepon: string;
          alamat: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          nama: string;
          telepon?: string;
          alamat?: string;
        };
        Update: {
          nama?: string;
          telepon?: string;
          alamat?: string;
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
      pekerjaan: {
        Row: {
          id: string;
          lokasi_id: string;
          downpayment_id: string;
          nama: string;
          tipe: Database["public"]["Enums"]["tipe_pekerjaan"];
          tahap_saat_ini: Database["public"]["Enums"]["tahap_pekerjaan"];
          ketersediaan_bahan: Database["public"]["Enums"]["ketersediaan_bahan"];
          cat_dasar_bahan: Database["public"]["Enums"]["opsi_cat_dasar_bahan"];
          opsi_downpayment: Database["public"]["Enums"]["opsi_downpayment"];
          invoice: Database["public"]["Enums"]["opsi_invoice"];
          pelunasan_pembayaran: Database["public"]["Enums"]["pelunasan_pembayaran"];
          persentase_total: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          lokasi_id: string;
          downpayment_id: string;
          nama: string;
          tipe: Database["public"]["Enums"]["tipe_pekerjaan"];
          ketersediaan_bahan?: Database["public"]["Enums"]["ketersediaan_bahan"];
          cat_dasar_bahan?: Database["public"]["Enums"]["opsi_cat_dasar_bahan"];
          opsi_downpayment?: Database["public"]["Enums"]["opsi_downpayment"];
          invoice?: Database["public"]["Enums"]["opsi_invoice"];
          pelunasan_pembayaran?: Database["public"]["Enums"]["pelunasan_pembayaran"];
        };
        Update: {
          nama?: string;
          tipe?: Database["public"]["Enums"]["tipe_pekerjaan"];
          tahap_saat_ini?: Database["public"]["Enums"]["tahap_pekerjaan"];
          ketersediaan_bahan?: Database["public"]["Enums"]["ketersediaan_bahan"];
          cat_dasar_bahan?: Database["public"]["Enums"]["opsi_cat_dasar_bahan"];
          opsi_downpayment?: Database["public"]["Enums"]["opsi_downpayment"];
          invoice?: Database["public"]["Enums"]["opsi_invoice"];
          pelunasan_pembayaran?: Database["public"]["Enums"]["pelunasan_pembayaran"];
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
    };
    CompositeTypes: Record<string, never>;
  };
};

export type Kontraktor = Database["public"]["Tables"]["kontraktor"]["Row"];
export type Lokasi = Database["public"]["Tables"]["lokasi"]["Row"];
export type Downpayment = Database["public"]["Tables"]["downpayment"]["Row"];
export type Pekerjaan = Database["public"]["Tables"]["pekerjaan"]["Row"];
