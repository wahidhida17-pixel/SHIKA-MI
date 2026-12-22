export type UserRole = 'ADMIN' | 'GURU' | 'SISWA';

export type HafalanCategory =
  | "Hafalan Al-Qur'an"
  | 'Fashohati / Jilid Dasar';

export type StatusAktivitas = 'Belum dikerjakan' | 'Sudah dilaporkan' | 'Selesai menurut siswa';
export type StatusEvaluasi = 'Belum dievaluasi' | 'Sudah dievaluasi' | 'Perlu pengulangan';

export interface AuthUser {
  id: string;
  uid: string;
  email: string;
  nama_lengkap: string;
  role: UserRole;
  aktif: boolean;
  guru_id: string | null;
  siswa_id: string | null;
}

export interface AuthStatus {
  namaInstansi: string;
  tahunPelajaran: string;
  semesterAktif: string;
  logoUrl?: string;
  loginImageUrl?: string;
}

export interface UserAccount extends AuthUser {
  createdAt?: string;
  updatedAt?: string;
  nama_guru?: string | null;
  nama_siswa?: string | null;
  nama_kelas?: string | null;
}

export interface UserInviteItem {
  id: string;
  email: string;
  nama_lengkap: string;
  role: UserRole;
  aktif: boolean;
  guru_id: string | null;
  siswa_id: string | null;
  claimed_uid: string | null;
  nama_guru?: string | null;
  nama_siswa?: string | null;
  nama_kelas?: string | null;
}

export interface KelasItem {
  id: string;
  nama_kelas: string;
  tingkat: number;
  wali_kelas: string;
  tahun_pelajaran: string;
  jumlah_siswa?: number;
  murojaah_master_ids?: string[];
  murojaah_catatan?: string;
  izinkan_hafalan_baru?: boolean;
  hafalan_baru_master_ids?: string[];
}

export interface GuruItem {
  id: string;
  nip: string;
  nama: string;
  no_hp: string;
  email: string;
  spesialisasi: string;
  aktif: boolean;
  jumlah_binaan?: number;
  kelas_ids?: string[];
}

export interface SiswaItem {
  id: string;
  nisn: string;
  nis: string;
  nama: string;
  jenis_kelamin: 'L' | 'P';
  kelas_id: string | null;
  guru_tahfidz_id: string | null;
  nama_wali: string;
  no_hp_wali: string;
  aktif: boolean;
  nama_kelas?: string | null;
  tingkat?: number | null;
  nama_guru_tahfidz?: string | null;
  murojaah_master_ids?: string[];
  murojaah_catatan?: string;
  izinkan_hafalan_baru?: boolean | null;
  hafalan_baru_master_ids?: string[];
}

export interface MasterHafalanItem {
  id: string;
  kategori: HafalanCategory;
  judul: string;
  jumlah_ayat: number;
  tingkat_kelas: string;
  keterangan: string;
  urutan: number;
  aktif: boolean;
}

export interface TargetHafalanItem {
  id: string;
  siswa_id: string;
  guru_tahfidz_id?: string | null;
  master_hafalan_id: string;
  ayat_awal: number;
  ayat_akhir: number;
  semester: 'Ganjil' | 'Genap';
  tahun_pelajaran: string;
  batas_waktu: string;
  catatan: string;
  ditetapkan_oleh: string;
  status: 'Berjalan' | 'Tercapai';
  nama_siswa?: string;
  nama_kelas?: string;
  nama_guru_tahfidz?: string | null;
  kategori?: HafalanCategory;
  judul_hafalan?: string;
  jumlah_ayat?: number;
  nama_penetap?: string;
}

export interface SetoranSekolahItem {
  id: string;
  siswa_id: string;
  guru_id: string;
  guru_tahfidz_id?: string | null;
  master_hafalan_id: string;
  tanggal: string;
  ayat_awal: number;
  ayat_akhir: number;
  nilai: number;
  predikat: string;
  catatan: string;
  nama_siswa?: string;
  nis?: string;
  nama_kelas?: string;
  nama_guru?: string;
  kategori?: HafalanCategory;
  judul_hafalan?: string;
}

export interface LaporanRumahItem {
  id: string;
  siswa_id: string;
  guru_tahfidz_id?: string | null;
  master_hafalan_id: string;
  jenis_kegiatan: 'Hafalan Baru' | 'Murojaah';
  tanggal: string;
  ayat_awal: number;
  ayat_akhir: number;
  durasi_menit: number;
  catatan_siswa: string;
  status_aktivitas: StatusAktivitas;
  status_evaluasi: StatusEvaluasi;
  nilai_evaluasi: number | null;
  catatan_guru: string;
  dievaluasi_oleh: string | null;
  dievaluasi_at: string | null;
  nama_siswa?: string;
  nis?: string;
  nama_kelas?: string;
  nama_guru_tahfidz?: string | null;
  kategori?: HafalanCategory;
  judul_hafalan?: string;
  nama_evaluator?: string;
  audio_id?: string | null;
  audio_url?: string | null;
  audio_mime?: string | null;
  audio_size?: number | null;
  audio_durasi?: number | null;
}

export interface MurojaahNotificationItem {
  id: string;
  nama_siswa: string;
  nama_kelas: string;
  judul_hafalan: string;
  jenis_kegiatan: 'Hafalan Baru' | 'Murojaah';
  tanggal: string;
  has_audio: boolean;
  status_evaluasi: StatusEvaluasi;
  created_at_ms: number;
}

export interface LogAktivitasItem {
  id: string;
  user_id: string;
  username: string;
  role: string;
  aksi: string;
  entitas: string;
  entitas_id: string;
  detail: string;
  created_at: string;
}

export interface MonitoringSummary {
  kpis: {
    totalSiswa: number;
    totalSetoranSekolah: number;
    totalHafalanBaruRumah: number;
    totalMurojaah: number;
    targetTercapai: number;
    totalTarget: number;
    belumDievaluasi: number;
    rataRataNilai: number;
  };
  perSiswa: Array<{
    id: string;
    nama: string;
    nama_kelas: string | null;
    tingkat: number | null;
    nama_guru: string | null;
    jumlah_setoran_sekolah: number;
    rata_nilai_sekolah: number;
    jumlah_hafalan_baru: number;
    jumlah_murojaah: number;
    antrean_evaluasi: number;
    total_target: number;
    target_tercapai: number;
  }>;
  perKelas: Array<{
    nama_kelas: string;
    jumlah_siswa: number;
    setoran_sekolah: number;
    hafalan_baru: number;
    murojaah: number;
    target_tercapai: number;
    total_target: number;
    juz30_total: number;
    juz30_tercapai: number;
    juz30_persen: number;
    fashohati_total: number;
    fashohati_tercapai: number;
    fashohati_persen: number;
  }>;
  bulanan: Array<{
    bulan: string;
    setoran_sekolah: number;
    hafalan_baru: number;
    murojaah: number;
  }>;
  rekapEvaluasi: Array<{
    status_evaluasi: StatusEvaluasi;
    jumlah: number;
  }>;
}

export type NavTab =
  | 'dashboard'
  | 'kelas-guru'
  | 'users'
  | 'master'
  | 'target'
  | 'setoran'
  | 'rumah'
  | 'evaluasi'
  | 'monitoring'
  | 'raport'
  | 'laporan'
  | 'logs'
  | 'pengaturan';
