-- ============================================================================
-- SKRIP SQL SUPABASE — APLIKASI SIKHA MI / SIMAH (MI Syuriyah Pebatan)
-- Jalankan seluruh skrip ini di menu SQL Editor pada Dashboard Supabase.
-- Aman dijalankan ulang (idempotent: IF NOT EXISTS & DROP POLICY IF EXISTS).
-- ============================================================================

-- 1. TABEL USERS (Profil pengguna aplikasi)
CREATE TABLE IF NOT EXISTS public.users (
  id TEXT PRIMARY KEY,
  uid TEXT NOT NULL,
  email TEXT NOT NULL,
  nama_lengkap TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'SISWA' CHECK (role IN ('ADMIN', 'GURU', 'SISWA')),
  aktif BOOLEAN NOT NULL DEFAULT false,
  guru_id TEXT NULL,
  siswa_id TEXT NULL,
  invite_id TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_users_email ON public.users (lower(email));
CREATE INDEX IF NOT EXISTS idx_users_role ON public.users (role);

-- 2. TABEL USER_INVITES (Undangan akun guru/siswa oleh Admin)
CREATE TABLE IF NOT EXISTS public.user_invites (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  nama_lengkap TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'GURU' CHECK (role IN ('ADMIN', 'GURU', 'SISWA')),
  aktif BOOLEAN NOT NULL DEFAULT true,
  guru_id TEXT NULL,
  siswa_id TEXT NULL,
  claimed_uid TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_user_invites_email ON public.user_invites (lower(email));

-- 3. TABEL KELAS
CREATE TABLE IF NOT EXISTS public.kelas (
  id TEXT PRIMARY KEY,
  nama_kelas TEXT NOT NULL,
  tingkat INTEGER NOT NULL CHECK (tingkat BETWEEN 1 AND 6),
  wali_kelas TEXT NOT NULL DEFAULT '',
  tahun_pelajaran TEXT NOT NULL DEFAULT '2026/2027',
  murojaah_master_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  murojaah_catatan TEXT NOT NULL DEFAULT '',
  izinkan_hafalan_baru BOOLEAN NOT NULL DEFAULT false,
  hafalan_baru_master_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_kelas_tingkat ON public.kelas (tingkat);

-- 4. TABEL GURU
CREATE TABLE IF NOT EXISTS public.guru (
  id TEXT PRIMARY KEY,
  nip TEXT NOT NULL DEFAULT '',
  nama TEXT NOT NULL,
  no_hp TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  spesialisasi TEXT NOT NULL DEFAULT 'Tahfidz Al-Qur''an',
  aktif BOOLEAN NOT NULL DEFAULT true,
  kelas_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_guru_email ON public.guru (lower(email));

-- 5. TABEL SISWA
CREATE TABLE IF NOT EXISTS public.siswa (
  id TEXT PRIMARY KEY,
  nisn TEXT NOT NULL DEFAULT '',
  nis TEXT NOT NULL DEFAULT '',
  nama TEXT NOT NULL,
  jenis_kelamin TEXT NOT NULL DEFAULT 'L' CHECK (jenis_kelamin IN ('L', 'P')),
  kelas_id TEXT NULL,
  nama_kelas TEXT NULL,
  tingkat INTEGER NULL,
  guru_tahfidz_id TEXT NULL,
  nama_guru_tahfidz TEXT NULL,
  nama_wali TEXT NOT NULL DEFAULT '',
  no_hp_wali TEXT NOT NULL DEFAULT '',
  aktif BOOLEAN NOT NULL DEFAULT true,
  murojaah_master_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  murojaah_catatan TEXT NOT NULL DEFAULT '',
  izinkan_hafalan_baru BOOLEAN NULL,
  hafalan_baru_master_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_siswa_kelas_id ON public.siswa (kelas_id);
CREATE INDEX IF NOT EXISTS idx_siswa_guru_tahfidz_id ON public.siswa (guru_tahfidz_id);

-- 6. TABEL MASTER_HAFALAN (Katalog surat Juz 30 & Fashohati/Jilid Dasar)
CREATE TABLE IF NOT EXISTS public.master_hafalan (
  id TEXT PRIMARY KEY,
  kategori TEXT NOT NULL,
  judul TEXT NOT NULL,
  jumlah_ayat INTEGER NOT NULL DEFAULT 1,
  tingkat_kelas TEXT NOT NULL DEFAULT '1-6',
  keterangan TEXT NOT NULL DEFAULT '',
  urutan INTEGER NOT NULL DEFAULT 1,
  aktif BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_master_hafalan_urutan ON public.master_hafalan (urutan);

-- 7. TABEL TARGET_HAFALAN
CREATE TABLE IF NOT EXISTS public.target_hafalan (
  id TEXT PRIMARY KEY,
  siswa_id TEXT NOT NULL,
  guru_tahfidz_id TEXT NULL,
  master_hafalan_id TEXT NOT NULL,
  ayat_awal INTEGER NOT NULL DEFAULT 1,
  ayat_akhir INTEGER NOT NULL DEFAULT 1,
  semester TEXT NOT NULL DEFAULT 'Ganjil' CHECK (semester IN ('Ganjil', 'Genap')),
  tahun_pelajaran TEXT NOT NULL DEFAULT '2026/2027',
  batas_waktu TEXT NOT NULL DEFAULT '',
  catatan TEXT NOT NULL DEFAULT '',
  ditetapkan_oleh TEXT NOT NULL DEFAULT '',
  nama_penetap TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Berjalan' CHECK (status IN ('Berjalan', 'Tercapai')),
  nama_siswa TEXT NOT NULL DEFAULT '',
  nama_kelas TEXT NOT NULL DEFAULT '',
  nama_guru_tahfidz TEXT NOT NULL DEFAULT '',
  kategori TEXT NOT NULL DEFAULT 'Hafalan Al-Qur''an',
  judul_hafalan TEXT NOT NULL DEFAULT '',
  jumlah_ayat INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_target_siswa_id ON public.target_hafalan (siswa_id);
CREATE INDEX IF NOT EXISTS idx_target_created_at ON public.target_hafalan (created_at DESC);

-- 8. TABEL SETORAN_SEKOLAH
CREATE TABLE IF NOT EXISTS public.setoran_sekolah (
  id TEXT PRIMARY KEY,
  siswa_id TEXT NOT NULL,
  guru_id TEXT NOT NULL DEFAULT '',
  guru_tahfidz_id TEXT NULL,
  master_hafalan_id TEXT NOT NULL,
  tanggal TEXT NOT NULL,
  ayat_awal INTEGER NOT NULL DEFAULT 1,
  ayat_akhir INTEGER NOT NULL DEFAULT 1,
  nilai NUMERIC NOT NULL DEFAULT 0,
  predikat TEXT NOT NULL DEFAULT '',
  catatan TEXT NOT NULL DEFAULT '',
  nama_siswa TEXT NOT NULL DEFAULT '',
  nis TEXT NOT NULL DEFAULT '',
  nama_kelas TEXT NOT NULL DEFAULT '',
  nama_guru TEXT NOT NULL DEFAULT '',
  kategori TEXT NOT NULL DEFAULT 'Hafalan Al-Qur''an',
  judul_hafalan TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_setoran_siswa_id ON public.setoran_sekolah (siswa_id);
CREATE INDEX IF NOT EXISTS idx_setoran_tanggal ON public.setoran_sekolah (tanggal DESC);

-- 9. TABEL LAPORAN_RUMAH (Termasuk kiriman Link Murojaah Siswa QR)
CREATE TABLE IF NOT EXISTS public.laporan_rumah (
  id TEXT PRIMARY KEY,
  siswa_id TEXT NOT NULL,
  guru_tahfidz_id TEXT NULL,
  master_hafalan_id TEXT NOT NULL,
  jenis_kegiatan TEXT NOT NULL DEFAULT 'Murojaah' CHECK (jenis_kegiatan IN ('Hafalan Baru', 'Murojaah')),
  tanggal TEXT NOT NULL,
  ayat_awal INTEGER NOT NULL DEFAULT 1,
  ayat_akhir INTEGER NOT NULL DEFAULT 1,
  durasi_menit INTEGER NOT NULL DEFAULT 15,
  catatan_siswa TEXT NOT NULL DEFAULT '',
  status_aktivitas TEXT NOT NULL DEFAULT 'Sudah dilaporkan',
  status_evaluasi TEXT NOT NULL DEFAULT 'Belum dievaluasi',
  nilai_evaluasi NUMERIC NULL,
  catatan_guru TEXT NOT NULL DEFAULT '',
  dievaluasi_oleh TEXT NULL,
  dievaluasi_at TEXT NULL,
  nama_evaluator TEXT NOT NULL DEFAULT '',
  nama_siswa TEXT NOT NULL DEFAULT '',
  nis TEXT NOT NULL DEFAULT '',
  nama_kelas TEXT NOT NULL DEFAULT '',
  nama_guru_tahfidz TEXT NOT NULL DEFAULT '',
  kategori TEXT NOT NULL DEFAULT 'Hafalan Al-Qur''an',
  judul_hafalan TEXT NOT NULL DEFAULT '',
  audio_id TEXT NULL,
  audio_url TEXT NULL,
  audio_mime TEXT NULL,
  audio_size BIGINT NULL,
  audio_durasi INTEGER NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_laporan_siswa_id ON public.laporan_rumah (siswa_id);
CREATE INDEX IF NOT EXISTS idx_laporan_tanggal ON public.laporan_rumah (tanggal DESC);
CREATE INDEX IF NOT EXISTS idx_laporan_created_at ON public.laporan_rumah (created_at DESC);

-- 10. TABEL AUDIO_REKAMAN (Metadata & URL publik file audio di Supabase Storage)
CREATE TABLE IF NOT EXISTS public.audio_rekaman (
  id TEXT PRIMARY KEY,
  laporan_id TEXT NOT NULL,
  file_name TEXT NOT NULL,
  bucket TEXT NOT NULL DEFAULT 'audio-rekaman',
  audio_url TEXT NOT NULL,
  mime_type TEXT NOT NULL DEFAULT 'audio/webm',
  file_size BIGINT NOT NULL DEFAULT 0,
  durasi_detik INTEGER NOT NULL DEFAULT 0,
  storage_provider TEXT NOT NULL DEFAULT 'supabase',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_audio_laporan_id ON public.audio_rekaman (laporan_id);

-- 11. TABEL PENGATURAN (Konfigurasi instansi, kop surat, logo, dll.)
CREATE TABLE IF NOT EXISTS public.pengaturan (
  id TEXT PRIMARY KEY,
  nama_instansi TEXT NOT NULL DEFAULT 'MI Syuriyah Pebatan',
  alamat_instansi TEXT NOT NULL DEFAULT 'Jl. KH. Syuriyah Pebatan, Wanasari, Brebes',
  kepala_madrasah TEXT NOT NULL DEFAULT 'H. Ahmad Fauzi, S.Pd.I',
  nip_kepala_madrasah TEXT NOT NULL DEFAULT '',
  kota_surat TEXT NOT NULL DEFAULT 'Brebes',
  tahun_pelajaran_aktif TEXT NOT NULL DEFAULT '2026/2027',
  semester_aktif TEXT NOT NULL DEFAULT 'Ganjil',
  max_audio_mb TEXT NOT NULL DEFAULT '10',
  catatan_pengumuman TEXT NOT NULL DEFAULT '',
  logo_url TEXT NOT NULL DEFAULT '',
  login_image_url TEXT NOT NULL DEFAULT '',
  kop_logo_kiri_url TEXT NOT NULL DEFAULT '',
  kop_logo_kanan_url TEXT NOT NULL DEFAULT '',
  ttd_kepala_url TEXT NOT NULL DEFAULT '',
  kop_dokumen TEXT NOT NULL DEFAULT '',
  theme_preset TEXT NOT NULL DEFAULT 'emerald',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 12. TABEL LOG_AKTIVITAS
CREATE TABLE IF NOT EXISTS public.log_aktivitas (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT '',
  username TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT '',
  aksi TEXT NOT NULL DEFAULT '',
  entitas TEXT NOT NULL DEFAULT '',
  entitas_id TEXT NOT NULL DEFAULT '',
  detail TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_log_created_at ON public.log_aktivitas (created_at DESC);

-- ============================================================================
-- AKTIFKAN RLS & BUAT POLICY PUBLIC (SELECT, INSERT, UPDATE, DELETE)
-- ============================================================================
DO $$
DECLARE
  tbl TEXT;
  tables TEXT[] := ARRAY[
    'users',
    'user_invites',
    'kelas',
    'guru',
    'siswa',
    'master_hafalan',
    'target_hafalan',
    'setoran_sekolah',
    'laporan_rumah',
    'audio_rekaman',
    'pengaturan',
    'log_aktivitas'
  ];
BEGIN
  FOREACH tbl IN ARRAY tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);

    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', tbl || '_public_select', tbl);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT USING (true);', tbl || '_public_select', tbl);

    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', tbl || '_public_insert', tbl);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR INSERT WITH CHECK (true);', tbl || '_public_insert', tbl);

    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', tbl || '_public_update', tbl);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR UPDATE USING (true) WITH CHECK (true);', tbl || '_public_update', tbl);

    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', tbl || '_public_delete', tbl);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR DELETE USING (true);', tbl || '_public_delete', tbl);
  END LOOP;
END $$;

-- ============================================================================
-- BUCKET SUPABASE STORAGE: audio-rekaman (Public Read / Upload / Delete)
-- ============================================================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('audio-rekaman', 'audio-rekaman', true)
ON CONFLICT (id) DO UPDATE SET public = true;

DROP POLICY IF EXISTS "audio_rekaman_public_select" ON storage.objects;
CREATE POLICY "audio_rekaman_public_select"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'audio-rekaman');

DROP POLICY IF EXISTS "audio_rekaman_public_insert" ON storage.objects;
CREATE POLICY "audio_rekaman_public_insert"
  ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'audio-rekaman');

DROP POLICY IF EXISTS "audio_rekaman_public_update" ON storage.objects;
CREATE POLICY "audio_rekaman_public_update"
  ON storage.objects FOR UPDATE
  USING (bucket_id = 'audio-rekaman')
  WITH CHECK (bucket_id = 'audio-rekaman');

DROP POLICY IF EXISTS "audio_rekaman_public_delete" ON storage.objects;
CREATE POLICY "audio_rekaman_public_delete"
  ON storage.objects FOR DELETE
  USING (bucket_id = 'audio-rekaman');

-- Migrasi aman jika tabel kelas/siswa sudah dibuat sebelumnya:
ALTER TABLE public.kelas
  ADD COLUMN IF NOT EXISTS murojaah_master_ids JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.kelas
  ADD COLUMN IF NOT EXISTS murojaah_catatan TEXT NOT NULL DEFAULT '';
ALTER TABLE public.kelas
  ADD COLUMN IF NOT EXISTS izinkan_hafalan_baru BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.kelas
  ADD COLUMN IF NOT EXISTS hafalan_baru_master_ids JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.siswa
  ADD COLUMN IF NOT EXISTS murojaah_master_ids JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.siswa
  ADD COLUMN IF NOT EXISTS murojaah_catatan TEXT NOT NULL DEFAULT '';
ALTER TABLE public.siswa
  ADD COLUMN IF NOT EXISTS izinkan_hafalan_baru BOOLEAN NULL;
ALTER TABLE public.siswa
  ADD COLUMN IF NOT EXISTS hafalan_baru_master_ids JSONB NOT NULL DEFAULT '[]'::jsonb;

-- Selesai! Seluruh tabel SIKHA MI, RLS policy, dan bucket audio-rekaman siap dipakai.
