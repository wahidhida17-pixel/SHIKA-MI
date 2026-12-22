import {
  getCurrentAuthUser,
  sbDelete,
  sbInsert,
  sbSelect,
  sbSelectOne,
  sbUpdate,
  sbUpsert,
  type SupabaseAuthUser,
} from './supabase';
import type {
  AuthStatus,
  AuthUser,
  GuruItem,
  HafalanCategory,
  KelasItem,
  LaporanRumahItem,
  LogAktivitasItem,
  MasterHafalanItem,
  MonitoringSummary,
  MurojaahNotificationItem,
  SetoranSekolahItem,
  SiswaItem,
  StatusAktivitas,
  StatusEvaluasi,
  TargetHafalanItem,
  UserAccount,
  UserInviteItem,
  UserRole,
} from '../types';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'wahidhida17@gmail.com';

const DEFAULT_PENGATURAN: Record<string, string> = {
  nama_instansi: 'MI Syuriyah Pebatan',
  alamat_instansi: 'Jl. KH. Syuriyah Pebatan, Wanasari, Brebes',
  kepala_madrasah: 'H. Ahmad Fauzi, S.Pd.I',
  nip_kepala_madrasah: '',
  kota_surat: 'Brebes',
  tahun_pelajaran_aktif: '2026/2027',
  semester_aktif: 'Ganjil',
  max_audio_mb: '10',
  catatan_pengumuman:
    "Mohon wali murid mendampingi siswa murojaah minimal 15 menit setiap ba'da Maghrib.",
  logo_url: '/assets/aistudio/file_00000000a76c821185bc1b4b3a898710_f6683b8c.png',
  login_image_url: '/assets/aistudio/WhatsApp_Image_2026-05-09_at_7.46.48_AM_bd971787.jpeg',
  kop_logo_kiri_url: '',
  kop_logo_kanan_url: '',
  ttd_kepala_url: '',
  kop_dokumen:
    'YAYASAN PENDIDIKAN ISLAM SYURIYAH\nMADRASAH IBTIDAIYAH SYURIYAH PEBATAN\nJl. KH. Syuriyah Pebatan, Wanasari, Brebes - Jawa Tengah',
};

function clip(val: unknown, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

function nowIso(): string {
  return new Date().toISOString();
}

function formatTs(ts: unknown): string {
  if (typeof ts === 'string' && ts.trim()) {
    return ts.replace('T', ' ').slice(0, 19);
  }
  return '';
}

function newId(prefix: string): string {
  const uuid =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}_${Date.now().toString(36)}_${uuid}`;
}

function toStringArray(val: unknown): string[] {
  if (Array.isArray(val)) return val.map(String);
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val) as unknown;
      if (Array.isArray(parsed)) return parsed.map(String);
    } catch {
      // ignore invalid JSON
    }
  }
  return [];
}

function toNumber(val: unknown, fallback = 0): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function toNullableNumber(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

export function computePredikat(nilai: number): string {
  if (nilai >= 90) return 'Mumtaz';
  if (nilai >= 80) return 'Jayyid Jiddan';
  if (nilai >= 70) return 'Jayyid';
  return 'Perlu Bimbingan';
}

export function isJilidKategori(kategori?: string | null, judul?: string | null): boolean {
  if (kategori === 'Fashohati / Jilid Dasar') return true;
  if (!kategori && judul && /jilid|fashohati|iqro|qiroati|yanbu/i.test(judul)) return true;
  return false;
}

export function getSatuanLabel(kategori?: string | null, judul?: string | null): 'Halaman' | 'Ayat' {
  return isJilidKategori(kategori, judul) ? 'Halaman' : 'Ayat';
}

export function formatRentangHafalan(
  awal: number,
  akhir: number,
  kategori?: string | null,
  judul?: string | null
): string {
  return `${getSatuanLabel(kategori, judul)} ${awal}–${akhir}`;
}

interface Juz30SurahDef {
  rank: number;
  surahNo: number;
  judul: string;
  jumlah_ayat: number;
  tingkat_kelas: string;
  aliases: string[];
}

export const JUZ_30_SURAHS: Juz30SurahDef[] = [
  { rank: 1, surahNo: 114, judul: 'Surah An-Nas', jumlah_ayat: 6, tingkat_kelas: '1', aliases: ['annas'] },
  { rank: 2, surahNo: 113, judul: 'Surah Al-Falaq', jumlah_ayat: 5, tingkat_kelas: '1', aliases: ['alfalaq'] },
  { rank: 3, surahNo: 112, judul: 'Surah Al-Ikhlas', jumlah_ayat: 4, tingkat_kelas: '1', aliases: ['alikhlas', 'alikhlash'] },
  { rank: 4, surahNo: 111, judul: 'Surah Al-Lahab', jumlah_ayat: 5, tingkat_kelas: '1', aliases: ['allahab', 'almasad'] },
  { rank: 5, surahNo: 110, judul: 'Surah An-Nasr', jumlah_ayat: 3, tingkat_kelas: '1', aliases: ['annasr', 'annashr'] },
  { rank: 6, surahNo: 109, judul: 'Surah Al-Kafirun', jumlah_ayat: 6, tingkat_kelas: '2', aliases: ['alkafirun', 'alkafiruun'] },
  { rank: 7, surahNo: 108, judul: 'Surah Al-Kausar', jumlah_ayat: 3, tingkat_kelas: '1', aliases: ['alkausar', 'alkautsar', 'alkautar'] },
  { rank: 8, surahNo: 107, judul: "Surah Al-Ma'un", jumlah_ayat: 7, tingkat_kelas: '2', aliases: ['almaun'] },
  { rank: 9, surahNo: 106, judul: 'Surah Quraisy', jumlah_ayat: 4, tingkat_kelas: '2', aliases: ['quraisy', 'alquraisy'] },
  { rank: 10, surahNo: 105, judul: 'Surah Al-Fil', jumlah_ayat: 5, tingkat_kelas: '2', aliases: ['alfil', 'alfiil'] },
  { rank: 11, surahNo: 104, judul: 'Surah Al-Humazah', jumlah_ayat: 9, tingkat_kelas: '2', aliases: ['alhumazah'] },
  { rank: 12, surahNo: 103, judul: "Surah Al-'Asr", jumlah_ayat: 3, tingkat_kelas: '1', aliases: ['alasr', 'alashr'] },
  { rank: 13, surahNo: 102, judul: 'Surah At-Takasur', jumlah_ayat: 8, tingkat_kelas: '3', aliases: ['attakasur', 'attakatsur'] },
  { rank: 14, surahNo: 101, judul: "Surah Al-Qari'ah", jumlah_ayat: 11, tingkat_kelas: '3', aliases: ['alqariah', 'alqoriah'] },
  { rank: 15, surahNo: 100, judul: "Surah Al-'Adiyat", jumlah_ayat: 11, tingkat_kelas: '3', aliases: ['aladiyat'] },
  { rank: 16, surahNo: 99, judul: 'Surah Az-Zalzalah', jumlah_ayat: 8, tingkat_kelas: '3', aliases: ['azzalzalah', 'alzalzalah'] },
  { rank: 17, surahNo: 98, judul: 'Surah Al-Bayyinah', jumlah_ayat: 8, tingkat_kelas: '3', aliases: ['albayyinah'] },
  { rank: 18, surahNo: 97, judul: 'Surah Al-Qadr', jumlah_ayat: 5, tingkat_kelas: '3', aliases: ['alqadr', 'alqadar'] },
  { rank: 19, surahNo: 96, judul: "Surah Al-'Alaq", jumlah_ayat: 19, tingkat_kelas: '4', aliases: ['alalaq'] },
  { rank: 20, surahNo: 95, judul: 'Surah At-Tin', jumlah_ayat: 8, tingkat_kelas: '4', aliases: ['attin', 'attiin'] },
  { rank: 21, surahNo: 94, judul: 'Surah Al-Insyirah', jumlah_ayat: 8, tingkat_kelas: '4', aliases: ['alinsyirah', 'alinsyiroh', 'asyarh', 'alasyrah'] },
  { rank: 22, surahNo: 93, judul: 'Surah Ad-Duha', jumlah_ayat: 11, tingkat_kelas: '4', aliases: ['adduha', 'addhuha'] },
  { rank: 23, surahNo: 92, judul: 'Surah Al-Lail', jumlah_ayat: 21, tingkat_kelas: '4', aliases: ['allail'] },
  { rank: 24, surahNo: 91, judul: 'Surah Asy-Syams', jumlah_ayat: 15, tingkat_kelas: '4', aliases: ['asysyams', 'assyams'] },
  { rank: 25, surahNo: 90, judul: 'Surah Al-Balad', jumlah_ayat: 20, tingkat_kelas: '5', aliases: ['albalad'] },
  { rank: 26, surahNo: 89, judul: 'Surah Al-Fajr', jumlah_ayat: 30, tingkat_kelas: '5', aliases: ['alfajr', 'alfajar'] },
  { rank: 27, surahNo: 88, judul: 'Surah Al-Ghasyiyah', jumlah_ayat: 26, tingkat_kelas: '5', aliases: ['alghasyiyah', 'alghosyiyah'] },
  { rank: 28, surahNo: 87, judul: "Surah Al-A'la", jumlah_ayat: 19, tingkat_kelas: '5', aliases: ['alala'] },
  { rank: 29, surahNo: 86, judul: 'Surah At-Tariq', jumlah_ayat: 17, tingkat_kelas: '5', aliases: ['attariq', 'atthariq', 'attoriq', 'atthoriq'] },
  { rank: 30, surahNo: 85, judul: 'Surah Al-Buruj', jumlah_ayat: 22, tingkat_kelas: '5', aliases: ['alburuj'] },
  { rank: 31, surahNo: 84, judul: 'Surah Al-Insyiqaq', jumlah_ayat: 25, tingkat_kelas: '5', aliases: ['alinsyiqaq', 'alinsyiqoq'] },
  { rank: 32, surahNo: 83, judul: 'Surah Al-Mutaffifin', jumlah_ayat: 36, tingkat_kelas: '6', aliases: ['almutaffifin', 'almuthaffifin', 'almuthoffifin'] },
  { rank: 33, surahNo: 82, judul: 'Surah Al-Infitar', jumlah_ayat: 19, tingkat_kelas: '5', aliases: ['alinfitar', 'alinfithar'] },
  { rank: 34, surahNo: 81, judul: 'Surah At-Takwir', jumlah_ayat: 29, tingkat_kelas: '6', aliases: ['attakwir'] },
  { rank: 35, surahNo: 80, judul: "Surah 'Abasa", jumlah_ayat: 42, tingkat_kelas: '6', aliases: ['abasa'] },
  { rank: 36, surahNo: 79, judul: "Surah An-Nazi'at", jumlah_ayat: 46, tingkat_kelas: '6', aliases: ['annaziat'] },
  { rank: 37, surahNo: 78, judul: "Surah An-Naba'", jumlah_ayat: 40, tingkat_kelas: '6', aliases: ['annaba'] },
];

export function normalizeSurahKey(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/^\d+\.\s*/, '')
    .replace(/^(surah|surat)\s+/, '')
    .replace(/\s*\([^)]*\)\s*/g, '')
    .replace(/['’‘`´\-_\s]/g, '');
}

export function getJuz30SurahRank(judul?: string | null, keterangan?: string | null): number | null {
  if (judul) {
    const key = normalizeSurahKey(judul);
    const byAlias = JUZ_30_SURAHS.find((s) => s.aliases.includes(key));
    if (byAlias) return byAlias.rank;
  }
  if (keterangan) {
    const m = /ke-(\d{2,3})\b/i.exec(keterangan);
    if (m) {
      const no = Number(m[1]);
      const byNo = JUZ_30_SURAHS.find((s) => s.surahNo === no);
      if (byNo) return byNo.rank;
    }
  }
  return null;
}

export function formatMasterOptionLabel(
  m: Pick<MasterHafalanItem, 'kategori' | 'judul' | 'jumlah_ayat' | 'keterangan'>
): string {
  const unit = isJilidKategori(m.kategori, m.judul) ? 'hal.' : 'ayat';
  if (m.kategori === "Hafalan Al-Qur'an") {
    const rank = getJuz30SurahRank(m.judul, m.keterangan);
    return rank
      ? `${rank}. ${m.judul} (${m.jumlah_ayat} ${unit})`
      : `${m.judul} (${m.jumlah_ayat} ${unit})`;
  }
  return `${m.judul} (${m.jumlah_ayat} ${unit})`;
}

let defaultCatalogChecked = false;

export async function writeActivityLog(params: {
  user?: AuthUser | null;
  aksi: string;
  entitas: string;
  entitasId?: string;
  detail?: string;
}): Promise<void> {
  const current = getCurrentAuthUser();
  const uid = params.user?.uid || current?.id;
  if (!uid || uid === 'portal_siswa') return;

  try {
    await sbInsert('log_aktivitas', {
      id: newId('log'),
      user_id: uid,
      username: clip(params.user?.email || current?.email || 'sistem', 200),
      role: clip(params.user?.role || 'SYSTEM', 30),
      aksi: clip(params.aksi, 80),
      entitas: clip(params.entitas, 60),
      entitas_id: clip(params.entitasId || '', 128),
      detail: clip(params.detail || '', 500),
      created_at: nowIso(),
    });
  } catch (err) {
    console.warn('Gagal menulis log aktivitas:', err);
  }
}

// ==================== PENGATURAN & BOOTSTRAP ====================

export async function fetchPublicAuthStatus(): Promise<AuthStatus> {
  const settings = await fetchPengaturanMap();
  return {
    namaInstansi: settings.nama_instansi || DEFAULT_PENGATURAN.nama_instansi,
    tahunPelajaran: settings.tahun_pelajaran_aktif || DEFAULT_PENGATURAN.tahun_pelajaran_aktif,
    semesterAktif: settings.semester_aktif || DEFAULT_PENGATURAN.semester_aktif,
    logoUrl: settings.logo_url || '',
    loginImageUrl: settings.login_image_url || '',
  };
}

const PENGATURAN_CACHE_KEY = 'sikha_pengaturan_cache';

function readCachedPengaturan(): Record<string, string> | null {
  try {
    const raw = localStorage.getItem(PENGATURAN_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object') {
      return parsed as Record<string, string>;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function writeCachedPengaturan(cfg: Record<string, string>): void {
  try {
    localStorage.setItem(PENGATURAN_CACHE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore quota errors
  }
}

export async function fetchPengaturanMap(): Promise<Record<string, string>> {
  try {
    const d = await sbSelectOne<Record<string, unknown>>(
      'pengaturan',
      'id=eq.app_config'
    );
    if (!d) {
      return readCachedPengaturan() || { ...DEFAULT_PENGATURAN };
    }
    const result: Record<string, string> = {
      nama_instansi: String(d.nama_instansi ?? DEFAULT_PENGATURAN.nama_instansi),
      alamat_instansi: String(d.alamat_instansi ?? DEFAULT_PENGATURAN.alamat_instansi),
      kepala_madrasah: String(d.kepala_madrasah ?? DEFAULT_PENGATURAN.kepala_madrasah),
      nip_kepala_madrasah: String(d.nip_kepala_madrasah ?? ''),
      kota_surat: String(d.kota_surat ?? DEFAULT_PENGATURAN.kota_surat),
      tahun_pelajaran_aktif: String(
        d.tahun_pelajaran_aktif ?? DEFAULT_PENGATURAN.tahun_pelajaran_aktif
      ),
      semester_aktif: String(d.semester_aktif ?? DEFAULT_PENGATURAN.semester_aktif),
      max_audio_mb: String(d.max_audio_mb ?? DEFAULT_PENGATURAN.max_audio_mb),
      catatan_pengumuman: String(
        d.catatan_pengumuman ?? DEFAULT_PENGATURAN.catatan_pengumuman
      ),
      logo_url: String(d.logo_url ?? ''),
      login_image_url: String(d.login_image_url ?? ''),
      kop_logo_kiri_url: String(d.kop_logo_kiri_url ?? ''),
      kop_logo_kanan_url: String(d.kop_logo_kanan_url ?? ''),
      ttd_kepala_url: String(d.ttd_kepala_url ?? ''),
      kop_dokumen: String(d.kop_dokumen ?? DEFAULT_PENGATURAN.kop_dokumen),
      theme_preset: String(d.theme_preset ?? 'emerald'),
    };
    writeCachedPengaturan(result);
    return result;
  } catch (err) {
    console.warn('Gagal mengambil pengaturan dari Supabase:', err);
    return readCachedPengaturan() || { ...DEFAULT_PENGATURAN };
  }
}

export async function savePengaturanMap(
  settings: Record<string, string>,
  actor: AuthUser
): Promise<void> {
  const payload = {
    id: 'app_config',
    nama_instansi: clip(settings.nama_instansi || DEFAULT_PENGATURAN.nama_instansi, 120),
    alamat_instansi: clip(settings.alamat_instansi ?? '', 240),
    kepala_madrasah: clip(settings.kepala_madrasah ?? '', 120),
    nip_kepala_madrasah: clip(settings.nip_kepala_madrasah ?? '', 60),
    kota_surat: clip(settings.kota_surat || DEFAULT_PENGATURAN.kota_surat, 80),
    tahun_pelajaran_aktif: clip(settings.tahun_pelajaran_aktif || '2026/2027', 20),
    semester_aktif: settings.semester_aktif === 'Genap' ? 'Genap' : 'Ganjil',
    max_audio_mb: clip(String(Math.min(Math.max(Number(settings.max_audio_mb) || 10, 1), 25)), 10),
    catatan_pengumuman: clip(settings.catatan_pengumuman ?? '', 500),
    logo_url: clip(settings.logo_url ?? '', 250_000),
    login_image_url: clip(settings.login_image_url ?? '', 250_000),
    kop_logo_kiri_url: clip(settings.kop_logo_kiri_url ?? '', 250_000),
    kop_logo_kanan_url: clip(settings.kop_logo_kanan_url ?? '', 250_000),
    ttd_kepala_url: clip(settings.ttd_kepala_url ?? '', 250_000),
    kop_dokumen: clip(settings.kop_dokumen ?? '', 600),
    theme_preset: clip(settings.theme_preset || 'emerald', 30),
    updated_at: nowIso(),
  };

  await sbUpsert('pengaturan', payload, 'id');
  writeCachedPengaturan({
    nama_instansi: payload.nama_instansi,
    alamat_instansi: payload.alamat_instansi,
    kepala_madrasah: payload.kepala_madrasah,
    nip_kepala_madrasah: payload.nip_kepala_madrasah,
    kota_surat: payload.kota_surat,
    tahun_pelajaran_aktif: payload.tahun_pelajaran_aktif,
    semester_aktif: payload.semester_aktif,
    max_audio_mb: payload.max_audio_mb,
    catatan_pengumuman: payload.catatan_pengumuman,
    logo_url: payload.logo_url,
    login_image_url: payload.login_image_url,
    kop_logo_kiri_url: payload.kop_logo_kiri_url,
    kop_logo_kanan_url: payload.kop_logo_kanan_url,
    ttd_kepala_url: payload.ttd_kepala_url,
    kop_dokumen: payload.kop_dokumen,
    theme_preset: payload.theme_preset,
  });
  await writeActivityLog({
    user: actor,
    aksi: 'UBAH_PENGATURAN',
    entitas: 'pengaturan',
    entitasId: 'app_config',
    detail: 'Memperbarui pengaturan aplikasi dan branding madrasah',
  });
}

export async function ensureDefaultMasterCatalog(force = false): Promise<void> {
  if (defaultCatalogChecked && !force) return;
  const existingDocs = await sbSelect<Record<string, unknown>>(
    'master_hafalan',
    'select=id,kategori,judul,keterangan&limit=300'
  );

  const toUpsert: Array<Record<string, unknown>> = [];
  const stamp = nowIso();

  const hasJilid0 = existingDocs.some(
    (d) =>
      String(d.id) === 'mh_jilid_0' ||
      (String(d.kategori ?? '') === 'Fashohati / Jilid Dasar' &&
        /jilid\s*0/i.test(String(d.judul ?? '')))
  );
  if (!hasJilid0) {
    toUpsert.push({
      id: 'mh_jilid_0',
      kategori: 'Fashohati / Jilid Dasar',
      judul: 'Fashohati Jilid 0 / Dasar',
      jumlah_ayat: 30,
      tingkat_kelas: '1',
      keterangan: 'Metode Fashohati Jilid 0 / Dasar (Halaman 1–30)',
      urutan: 1,
      aktif: true,
      created_at: stamp,
      updated_at: stamp,
    });
  }

  const existingSurahKeys = new Set<string>();
  const existingSurahNos = new Set<number>();
  existingDocs
    .filter((d) => String(d.kategori ?? '') === "Hafalan Al-Qur'an")
    .forEach((d) => {
      existingSurahKeys.add(normalizeSurahKey(String(d.judul ?? '')));
      const m = /ke-(\d{2,3})\b/i.exec(String(d.keterangan ?? ''));
      if (m) existingSurahNos.add(Number(m[1]));
    });

  for (const s of JUZ_30_SURAHS) {
    const alreadyExists =
      existingSurahNos.has(s.surahNo) ||
      s.aliases.some((alias) => existingSurahKeys.has(alias));
    if (alreadyExists) continue;

    toUpsert.push({
      id: `mh_surah_${s.surahNo}`,
      kategori: "Hafalan Al-Qur'an",
      judul: s.judul,
      jumlah_ayat: s.jumlah_ayat,
      tingkat_kelas: s.tingkat_kelas,
      keterangan: `Juz 30 — Surah ke-${s.surahNo}`,
      urutan: s.rank,
      aktif: true,
      created_at: stamp,
      updated_at: stamp,
    });
  }

  if (toUpsert.length > 0) {
    await sbUpsert('master_hafalan', toUpsert, 'id');
  }
  defaultCatalogChecked = true;
}

async function seedDefaultCurriculumAndClassesOnce(): Promise<void> {
  const existingCfg = await sbSelectOne<Record<string, unknown>>(
    'pengaturan',
    'select=id&id=eq.app_config'
  );
  if (existingCfg) {
    await ensureDefaultMasterCatalog(false);
    return;
  }

  const stamp = nowIso();
  await sbUpsert(
    'pengaturan',
    {
      id: 'app_config',
      ...DEFAULT_PENGATURAN,
      theme_preset: 'emerald',
      updated_at: stamp,
    },
    'id'
  );

  const defaultClasses: Array<[string, number, string]> = [
    ['1A', 1, 'Ustadzah Siti Aminah, S.Pd.I'],
    ['1B', 1, 'Ustadzah Nur Hidayah, S.Pd'],
    ['2A', 2, 'Ustadz Muhammad Yusuf, S.Pd.I'],
    ['3A', 3, 'Ustadzah Fatimah Azzahra, S.Pd'],
    ['4A', 4, 'Ustadz Abdul Rohman, S.Pd.I'],
    ['5A', 5, 'Ustadz Khairul Anam, S.Ag'],
    ['6A', 6, 'Ustadzah Dewi Masitoh, S.Pd.I'],
  ];
  await sbUpsert(
    'kelas',
    defaultClasses.map(([nama_kelas, tingkat, wali_kelas], idx) => ({
      id: `kls_${idx + 1}`,
      nama_kelas,
      tingkat,
      wali_kelas,
      tahun_pelajaran: '2026/2027',
      murojaah_master_ids: [],
      murojaah_catatan: '',
      created_at: stamp,
      updated_at: stamp,
    })),
    'id'
  );

  const jilidItems: Array<[string, string, number, string, string, number]> = [
    ['mh_jilid_0', 'Fashohati Jilid 0 / Dasar', 30, '1', 'Metode Fashohati Jilid 0 / Dasar (Halaman 1–30)', 1],
    ['mh_jilid_1', 'Fashohati Jilid 1', 30, '1', 'Metode Fashohati Jilid 1 (Halaman 1–30)', 2],
    ['mh_jilid_2', 'Fashohati Jilid 2', 30, '2', 'Metode Fashohati Jilid 2 (Halaman 1–30)', 3],
    ['mh_jilid_3', 'Fashohati Jilid 3', 30, '3', 'Metode Fashohati Jilid 3 (Halaman 1–30)', 4],
    ['mh_jilid_4', 'Fashohati Jilid 4', 30, '4', 'Metode Fashohati Jilid 4 (Halaman 1–30)', 5],
    ['mh_jilid_5', 'Fashohati Jilid 5', 30, '5', 'Metode Fashohati Jilid 5 (Halaman 1–30)', 6],
  ];

  const masterRows: Array<Record<string, unknown>> = [
    ...JUZ_30_SURAHS.map((s) => ({
      id: `mh_surah_${s.surahNo}`,
      kategori: "Hafalan Al-Qur'an",
      judul: s.judul,
      jumlah_ayat: s.jumlah_ayat,
      tingkat_kelas: s.tingkat_kelas,
      keterangan: `Juz 30 — Surah ke-${s.surahNo}`,
      urutan: s.rank,
      aktif: true,
      created_at: stamp,
      updated_at: stamp,
    })),
    ...jilidItems.map(([id, judul, jumlah_ayat, tingkat_kelas, keterangan, urutan]) => ({
      id,
      kategori: 'Fashohati / Jilid Dasar',
      judul,
      jumlah_ayat,
      tingkat_kelas,
      keterangan,
      urutan,
      aktif: true,
      created_at: stamp,
      updated_at: stamp,
    })),
  ];

  await sbUpsert('master_hafalan', masterRows, 'id');
  defaultCatalogChecked = true;
}

// ==================== AUTH & USERS ====================

const USER_CACHE_PREFIX = 'sikha_user_profile_';

function readCachedUserProfile(uid: string): AuthUser | null {
  try {
    const raw = localStorage.getItem(`${USER_CACHE_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthUser>;
    if (parsed && parsed.uid === uid && parsed.role) {
      return parsed as AuthUser;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function writeCachedUserProfile(profile: AuthUser): void {
  try {
    localStorage.setItem(`${USER_CACHE_PREFIX}${profile.uid}`, JSON.stringify(profile));
  } catch {
    // ignore quota errors
  }
}

export async function syncUserProfileOnAuth(sbUser: SupabaseAuthUser): Promise<AuthUser> {
  const email = (sbUser.email || '').trim().toLowerCase();
  const displayName =
    sbUser.user_metadata?.nama_lengkap ||
    sbUser.user_metadata?.full_name ||
    sbUser.user_metadata?.name ||
    '';

  let existing: Record<string, unknown> | null = null;
  try {
    existing = await sbSelectOne<Record<string, unknown>>(
      'users',
      `id=eq.${encodeURIComponent(sbUser.id)}`
    );
  } catch (err) {
    const cached = readCachedUserProfile(sbUser.id);
    if (cached) return cached;
    throw err;
  }

  if (existing) {
    let guruId = (existing.guru_id as string | null) ?? null;
    const role = (existing.role as UserRole) || 'SISWA';
    if (role === 'GURU' && !guruId && email) {
      try {
        const gRow = await sbSelectOne<{ id: string }>(
          'guru',
          `select=id&email=eq.${encodeURIComponent(email)}`
        );
        if (gRow?.id) {
          guruId = gRow.id;
          await sbUpdate('users', `id=eq.${encodeURIComponent(sbUser.id)}`, {
            guru_id: guruId,
            updated_at: nowIso(),
          });
        }
      } catch {
        // ignore optional guru auto-link error
      }
    }

    const authUser: AuthUser = {
      id: sbUser.id,
      uid: sbUser.id,
      email: String(existing.email ?? email),
      nama_lengkap: String(existing.nama_lengkap ?? (displayName || email)),
      role,
      aktif: Boolean(existing.aktif),
      guru_id: guruId,
      siswa_id: (existing.siswa_id as string | null) ?? null,
    };
    writeCachedUserProfile(authUser);
    if (authUser.role === 'ADMIN' && authUser.aktif) {
      try {
        await seedDefaultCurriculumAndClassesOnce();
      } catch {
        // Do not block sign-in if optional seeding fails transiently
      }
    }
    return authUser;
  }

  // Bootstrapped admin creation
  if (email === BOOTSTRAPPED_ADMIN_EMAIL) {
    const nama = clip(displayName || 'Administrator Madrasah', 120);
    const stamp = nowIso();
    await sbUpsert(
      'users',
      {
        id: sbUser.id,
        uid: sbUser.id,
        email,
        nama_lengkap: nama,
        role: 'ADMIN',
        aktif: true,
        guru_id: null,
        siswa_id: null,
        created_at: stamp,
        updated_at: stamp,
      },
      'id'
    );
    try {
      await seedDefaultCurriculumAndClassesOnce();
    } catch {}
    const adminUser: AuthUser = {
      id: sbUser.id,
      uid: sbUser.id,
      email,
      nama_lengkap: nama,
      role: 'ADMIN',
      aktif: true,
      guru_id: null,
      siswa_id: null,
    };
    writeCachedUserProfile(adminUser);
    void writeActivityLog({
      user: adminUser,
      aksi: 'SETUP_ADMIN_SUPABASE',
      entitas: 'users',
      entitasId: sbUser.id,
      detail: 'Inisialisasi akun Administrator utama di Supabase',
    });
    return adminUser;
  }

  // Check pre-registered user_invites matching email
  const invites = await sbSelect<Record<string, unknown>>(
    'user_invites',
    `email=eq.${encodeURIComponent(email)}&limit=10`
  );
  const unclaimed = invites.find((inv) => !inv.claimed_uid);

  if (unclaimed) {
    const invId = String(unclaimed.id);
    const nama = clip(String(unclaimed.nama_lengkap || displayName || email), 120);
    const stamp = nowIso();
    const role = (unclaimed.role as UserRole) || 'GURU';
    const aktif = Boolean(unclaimed.aktif);
    const guru_id = (unclaimed.guru_id as string | null) ?? null;
    const siswa_id = (unclaimed.siswa_id as string | null) ?? null;

    await sbUpsert(
      'users',
      {
        id: sbUser.id,
        uid: sbUser.id,
        email,
        nama_lengkap: nama,
        role,
        aktif,
        guru_id,
        siswa_id,
        invite_id: invId,
        created_at: stamp,
        updated_at: stamp,
      },
      'id'
    );
    await sbUpdate('user_invites', `id=eq.${encodeURIComponent(invId)}`, {
      claimed_uid: sbUser.id,
      updated_at: stamp,
    });

    const authUser: AuthUser = {
      id: sbUser.id,
      uid: sbUser.id,
      email,
      nama_lengkap: nama,
      role,
      aktif,
      guru_id,
      siswa_id,
    };
    writeCachedUserProfile(authUser);
    if (authUser.role === 'ADMIN' && authUser.aktif) {
      try {
        await seedDefaultCurriculumAndClassesOnce();
      } catch {}
    }
    return authUser;
  }

  // Uninvited login -> create inactive SISWA record awaiting admin activation
  const fallbackName = clip(displayName || email.split('@')[0] || 'Pengguna Baru', 120);
  const stamp = nowIso();
  await sbUpsert(
    'users',
    {
      id: sbUser.id,
      uid: sbUser.id,
      email,
      nama_lengkap: fallbackName,
      role: 'SISWA',
      aktif: false,
      guru_id: null,
      siswa_id: null,
      created_at: stamp,
      updated_at: stamp,
    },
    'id'
  );
  const newUser: AuthUser = {
    id: sbUser.id,
    uid: sbUser.id,
    email,
    nama_lengkap: fallbackName,
    role: 'SISWA',
    aktif: false,
    guru_id: null,
    siswa_id: null,
  };
  writeCachedUserProfile(newUser);
  return newUser;
}

export async function fetchUsersAndInvites(): Promise<{
  users: UserAccount[];
  invites: UserInviteItem[];
}> {
  const [uRows, iRows, gRows, sRows] = await Promise.all([
    sbSelect<Record<string, unknown>>('users', 'limit=300'),
    sbSelect<Record<string, unknown>>('user_invites', 'limit=300'),
    sbSelect<Record<string, unknown>>('guru', 'select=id,nama&limit=200'),
    sbSelect<Record<string, unknown>>('siswa', 'select=id,nama,nama_kelas&limit=500'),
  ]);

  const guruMap = new Map<string, string>();
  gRows.forEach((d) => guruMap.set(String(d.id), String(d.nama ?? '')));

  const siswaMap = new Map<string, { nama: string; nama_kelas: string | null }>();
  sRows.forEach((d) =>
    siswaMap.set(String(d.id), {
      nama: String(d.nama ?? ''),
      nama_kelas: (d.nama_kelas as string | null) ?? null,
    })
  );

  const users: UserAccount[] = uRows.map((data) => {
    const id = String(data.id);
    const guruId = (data.guru_id as string | null) ?? null;
    const siswaId = (data.siswa_id as string | null) ?? null;
    const sInfo = siswaId ? siswaMap.get(siswaId) : undefined;
    return {
      id,
      uid: String(data.uid ?? id),
      email: String(data.email ?? ''),
      nama_lengkap: String(data.nama_lengkap ?? ''),
      role: (data.role as UserRole) || 'SISWA',
      aktif: Boolean(data.aktif),
      guru_id: guruId,
      siswa_id: siswaId,
      nama_guru: guruId ? guruMap.get(guruId) || null : null,
      nama_siswa: sInfo?.nama || null,
      nama_kelas: sInfo?.nama_kelas || null,
      createdAt: formatTs(data.created_at),
      updatedAt: formatTs(data.updated_at),
    };
  });

  const invites: UserInviteItem[] = iRows
    .filter((d) => !d.claimed_uid)
    .map((data) => {
      const guruId = (data.guru_id as string | null) ?? null;
      const siswaId = (data.siswa_id as string | null) ?? null;
      const sInfo = siswaId ? siswaMap.get(siswaId) : undefined;
      return {
        id: String(data.id),
        email: String(data.email ?? ''),
        nama_lengkap: String(data.nama_lengkap ?? ''),
        role: (data.role as UserRole) || 'SISWA',
        aktif: Boolean(data.aktif),
        guru_id: guruId,
        siswa_id: siswaId,
        claimed_uid: null,
        nama_guru: guruId ? guruMap.get(guruId) || null : null,
        nama_siswa: sInfo?.nama || null,
        nama_kelas: sInfo?.nama_kelas || null,
      };
    });

  const roleRank: Record<UserRole, number> = { ADMIN: 1, GURU: 2, SISWA: 3 };
  users.sort(
    (a, b) => roleRank[a.role] - roleRank[b.role] || a.nama_lengkap.localeCompare(b.nama_lengkap)
  );
  invites.sort(
    (a, b) => roleRank[a.role] - roleRank[b.role] || a.nama_lengkap.localeCompare(b.nama_lengkap)
  );

  return { users, invites };
}

export async function createUserInvite(
  payload: {
    email: string;
    nama_lengkap: string;
    role: UserRole;
    aktif: boolean;
    guru_id: string | null;
    siswa_id: string | null;
  },
  actor: AuthUser
): Promise<string> {
  const email = clip(payload.email.toLowerCase(), 200);
  if (!email.includes('@')) throw new Error('Alamat email tidak valid.');
  const nama_lengkap = clip(payload.nama_lengkap, 120);
  if (nama_lengkap.length < 2) throw new Error('Nama lengkap wajib diisi.');

  const inviteId = newId('inv');
  const stamp = nowIso();
  await sbInsert('user_invites', {
    id: inviteId,
    email,
    nama_lengkap,
    role: payload.role,
    aktif: Boolean(payload.aktif),
    guru_id: payload.role === 'GURU' && payload.guru_id ? payload.guru_id : null,
    siswa_id: payload.role === 'SISWA' && payload.siswa_id ? payload.siswa_id : null,
    claimed_uid: null,
    created_at: stamp,
    updated_at: stamp,
  });
  await writeActivityLog({
    user: actor,
    aksi: 'UNDANG_PENGGUNA',
    entitas: 'user_invites',
    entitasId: inviteId,
    detail: `Menambahkan akses email ${email} (${payload.role})`,
  });
  return inviteId;
}

export async function updateUserAccount(
  userId: string,
  payload: {
    nama_lengkap: string;
    role: UserRole;
    aktif: boolean;
    guru_id: string | null;
    siswa_id: string | null;
  },
  actor: AuthUser
): Promise<void> {
  if (userId === actor.uid && !payload.aktif) {
    throw new Error('Anda tidak dapat menonaktifkan akun Anda sendiri.');
  }
  await sbUpdate('users', `id=eq.${encodeURIComponent(userId)}`, {
    nama_lengkap: clip(payload.nama_lengkap, 120),
    role: payload.role,
    aktif: Boolean(payload.aktif),
    guru_id: payload.role === 'GURU' && payload.guru_id ? payload.guru_id : null,
    siswa_id: payload.role === 'SISWA' && payload.siswa_id ? payload.siswa_id : null,
    updated_at: nowIso(),
  });
  await writeActivityLog({
    user: actor,
    aksi: 'UBAH_PENGGUNA',
    entitas: 'users',
    entitasId: userId,
    detail: `Memperbarui peran=${payload.role}, aktif=${payload.aktif}`,
  });
}

export async function deleteUserAccount(userId: string, actor: AuthUser): Promise<void> {
  if (userId === actor.uid) {
    throw new Error('Tidak dapat menghapus akun yang sedang digunakan.');
  }
  await sbDelete('users', `id=eq.${encodeURIComponent(userId)}`);
  await writeActivityLog({
    user: actor,
    aksi: 'HAPUS_PENGGUNA',
    entitas: 'users',
    entitasId: userId,
  });
}

export async function deleteUserInvite(inviteId: string, actor: AuthUser): Promise<void> {
  await sbDelete('user_invites', `id=eq.${encodeURIComponent(inviteId)}`);
  await writeActivityLog({
    user: actor,
    aksi: 'HAPUS_UNDANGAN',
    entitas: 'user_invites',
    entitasId: inviteId,
  });
}

// ==================== LOG AKTIVITAS ====================

export async function fetchLogs(maxItems = 150): Promise<LogAktivitasItem[]> {
  const limitNum = Math.min(Math.max(maxItems, 1), 300);
  const rows = await sbSelect<Record<string, unknown>>(
    'log_aktivitas',
    `order=created_at.desc&limit=${limitNum}`
  );
  return rows.map((data) => ({
    id: String(data.id),
    user_id: String(data.user_id ?? ''),
    username: String(data.username ?? ''),
    role: String(data.role ?? ''),
    aksi: String(data.aksi ?? ''),
    entitas: String(data.entitas ?? ''),
    entitas_id: String(data.entitas_id ?? ''),
    detail: String(data.detail ?? ''),
    created_at: formatTs(data.created_at),
  }));
}

// ==================== KELAS, GURU, SISWA, MASTER HAFALAN ====================

export async function fetchKelasList(user?: AuthUser): Promise<KelasItem[]> {
  let assignedKelasIds: string[] = [];
  let resolvedGuruId = user?.guru_id;

  if (user?.role === 'GURU') {
    if (!resolvedGuruId && user.email) {
      const gRow = await sbSelectOne<Record<string, unknown>>(
        'guru',
        `select=id,kelas_ids&email=eq.${encodeURIComponent(user.email.toLowerCase())}`
      );
      if (gRow) {
        resolvedGuruId = String(gRow.id);
        assignedKelasIds = toStringArray(gRow.kelas_ids);
      }
    } else if (resolvedGuruId) {
      const gRow = await sbSelectOne<Record<string, unknown>>(
        'guru',
        `select=id,kelas_ids&id=eq.${encodeURIComponent(resolvedGuruId)}`
      );
      if (gRow) {
        assignedKelasIds = toStringArray(gRow.kelas_ids);
      }
    }
  }

  const rawRows = await sbSelect<Record<string, unknown>>(
    'kelas',
    'order=tingkat.asc,nama_kelas.asc&limit=100'
  );
  let rows: KelasItem[] = rawRows.map((data) => ({
    id: String(data.id),
    nama_kelas: String(data.nama_kelas ?? ''),
    tingkat: toNumber(data.tingkat, 1),
    wali_kelas: String(data.wali_kelas ?? ''),
    tahun_pelajaran: String(data.tahun_pelajaran ?? '2026/2027'),
    murojaah_master_ids: toStringArray(data.murojaah_master_ids),
    murojaah_catatan: typeof data.murojaah_catatan === 'string' ? data.murojaah_catatan : '',
    izinkan_hafalan_baru: Boolean(data.izinkan_hafalan_baru),
    hafalan_baru_master_ids: toStringArray(data.hafalan_baru_master_ids),
  }));

  if (user?.role === 'GURU') {
    if (assignedKelasIds.length > 0) {
      rows = rows.filter((k) => assignedKelasIds.includes(k.id));
    } else {
      return [];
    }
  }

  rows.sort((a, b) => a.tingkat - b.tingkat || a.nama_kelas.localeCompare(b.nama_kelas));
  return rows;
}

export async function saveKelas(
  id: string | null,
  payload: { nama_kelas: string; tingkat: number; wali_kelas: string; tahun_pelajaran: string },
  actor: AuthUser
): Promise<string> {
  const nama_kelas = clip(payload.nama_kelas, 30);
  const tingkat = Math.trunc(Number(payload.tingkat));
  if (!nama_kelas || tingkat < 1 || tingkat > 6) {
    throw new Error('Nama kelas dan tingkat (1–6) wajib diisi dengan benar.');
  }
  const docId = id || newId('kls');
  const stamp = nowIso();
  if (id) {
    await sbUpdate('kelas', `id=eq.${encodeURIComponent(docId)}`, {
      nama_kelas,
      tingkat,
      wali_kelas: clip(payload.wali_kelas, 120),
      tahun_pelajaran: clip(payload.tahun_pelajaran || '2026/2027', 20),
      updated_at: stamp,
    });
  } else {
    await sbInsert('kelas', {
      id: docId,
      nama_kelas,
      tingkat,
      wali_kelas: clip(payload.wali_kelas, 120),
      tahun_pelajaran: clip(payload.tahun_pelajaran || '2026/2027', 20),
      murojaah_master_ids: [],
      murojaah_catatan: '',
      izinkan_hafalan_baru: false,
      hafalan_baru_master_ids: [],
      created_at: stamp,
      updated_at: stamp,
    });
  }
  await writeActivityLog({
    user: actor,
    aksi: id ? 'UBAH_KELAS' : 'TAMBAH_KELAS',
    entitas: 'kelas',
    entitasId: docId,
    detail: `Kelas ${nama_kelas} (Tingkat ${tingkat})`,
  });
  return docId;
}

export async function saveKelasMurojaahConfig(
  kelasId: string,
  namaKelas: string,
  payload: {
    masterIds: string[];
    catatan: string;
    izinkanHafalanBaru?: boolean;
    hafalanBaruMasterIds?: string[];
  },
  actor: AuthUser
): Promise<{
  murojaah_master_ids: string[];
  murojaah_catatan: string;
  izinkan_hafalan_baru: boolean;
  hafalan_baru_master_ids: string[];
}> {
  const cleanIds = Array.from(
    new Set(payload.masterIds.map((id) => clip(id, 128)).filter(Boolean))
  ).slice(0, 100);
  const cleanCatatan = clip(payload.catatan, 300);
  const allowBaru = Boolean(payload.izinkanHafalanBaru);
  const cleanBaruIds = Array.from(
    new Set((payload.hafalanBaruMasterIds || []).map((id) => clip(id, 128)).filter(Boolean))
  ).slice(0, 100);

  const updateBody: Record<string, unknown> = {
    murojaah_master_ids: cleanIds,
    murojaah_catatan: cleanCatatan,
    updated_at: nowIso(),
  };
  if (payload.izinkanHafalanBaru !== undefined) {
    updateBody.izinkan_hafalan_baru = allowBaru;
  }
  if (payload.hafalanBaruMasterIds !== undefined) {
    updateBody.hafalan_baru_master_ids = cleanBaruIds;
  }

  try {
    await sbUpdate('kelas', `id=eq.${encodeURIComponent(kelasId)}`, updateBody);
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    if (
      rawMsg.includes('izinkan_hafalan_baru') ||
      rawMsg.includes('hafalan_baru_master_ids') ||
      rawMsg.includes('PGRST204')
    ) {
      throw new Error(
        `Kolom pengaturan Hafalan Baru belum tersedia di tabel public.kelas Supabase. Jalankan perintah ALTER TABLE di SQL Editor Supabase terlebih dahulu.\nDetail: ${rawMsg}`
      );
    }
    throw err;
  }
  try {
    localStorage.removeItem('sikha_portal_kelas');
  } catch {
    // ignore storage errors
  }
  await writeActivityLog({
    user: actor,
    aksi: 'ATUR_SURAT_MUROJAAH_KELAS',
    entitas: 'kelas',
    entitasId: kelasId,
    detail: `Kelas ${namaKelas}: murojaah=${cleanIds.length > 0 ? `${cleanIds.length} materi` : 'semua'}, hafalan baru=${allowBaru ? `aktif (${cleanBaruIds.length > 0 ? `${cleanBaruIds.length} materi` : 'semua'})` : 'nonaktif'}`,
  });
  return {
    murojaah_master_ids: cleanIds,
    murojaah_catatan: cleanCatatan,
    izinkan_hafalan_baru: allowBaru,
    hafalan_baru_master_ids: cleanBaruIds,
  };
}

export async function deleteKelas(id: string, actor: AuthUser): Promise<void> {
  await sbDelete('kelas', `id=eq.${encodeURIComponent(id)}`);
  await writeActivityLog({ user: actor, aksi: 'HAPUS_KELAS', entitas: 'kelas', entitasId: id });
}

export async function fetchGuruList(user: AuthUser): Promise<GuruItem[]> {
  if (user.role === 'SISWA') return [];
  if (user.role === 'GURU') {
    if (!user.guru_id) return [];
    const d = await sbSelectOne<Record<string, unknown>>(
      'guru',
      `id=eq.${encodeURIComponent(user.guru_id)}`
    );
    if (!d) return [];
    return [
      {
        id: String(d.id),
        nip: String(d.nip ?? ''),
        nama: String(d.nama ?? ''),
        no_hp: String(d.no_hp ?? ''),
        email: String(d.email ?? ''),
        spesialisasi: String(d.spesialisasi ?? "Tahfidz Al-Qur'an"),
        aktif: Boolean(d.aktif),
        kelas_ids: toStringArray(d.kelas_ids),
      },
    ];
  }

  const rawRows = await sbSelect<Record<string, unknown>>('guru', 'order=nama.asc&limit=200');
  const rows: GuruItem[] = rawRows.map((d) => ({
    id: String(d.id),
    nip: String(d.nip ?? ''),
    nama: String(d.nama ?? ''),
    no_hp: String(d.no_hp ?? ''),
    email: String(d.email ?? ''),
    spesialisasi: String(d.spesialisasi ?? "Tahfidz Al-Qur'an"),
    aktif: Boolean(d.aktif),
    kelas_ids: toStringArray(d.kelas_ids),
  }));
  rows.sort((a, b) => a.nama.localeCompare(b.nama));
  return rows;
}

export async function saveGuru(
  id: string | null,
  payload: {
    nip: string;
    nama: string;
    no_hp: string;
    email: string;
    spesialisasi: string;
    aktif: boolean;
    kelas_ids?: string[];
    createInvite?: boolean;
    inviteEmail?: string;
  },
  actor: AuthUser
): Promise<string> {
  const nama = clip(payload.nama, 120);
  if (nama.length < 2) throw new Error('Nama guru wajib diisi.');
  const docId = id || newId('guru');
  const stamp = nowIso();
  const guruBody = {
    nip: clip(payload.nip, 40),
    nama,
    no_hp: clip(payload.no_hp, 30),
    email: clip(payload.email.toLowerCase(), 200),
    spesialisasi: clip(payload.spesialisasi || "Tahfidz Al-Qur'an", 120),
    aktif: Boolean(payload.aktif),
    kelas_ids: Array.isArray(payload.kelas_ids) ? payload.kelas_ids : [],
  };

  if (id) {
    await sbUpdate('guru', `id=eq.${encodeURIComponent(docId)}`, {
      ...guruBody,
      updated_at: stamp,
    });
  } else {
    await sbInsert('guru', {
      id: docId,
      ...guruBody,
      created_at: stamp,
      updated_at: stamp,
    });
    if (payload.createInvite && payload.inviteEmail?.includes('@')) {
      await createUserInvite(
        {
          email: payload.inviteEmail,
          nama_lengkap: nama,
          role: 'GURU',
          aktif: true,
          guru_id: docId,
          siswa_id: null,
        },
        actor
      );
    }
  }
  await writeActivityLog({
    user: actor,
    aksi: id ? 'UBAH_GURU' : 'TAMBAH_GURU',
    entitas: 'guru',
    entitasId: docId,
    detail: nama,
  });
  return docId;
}

export async function deleteGuru(id: string, actor: AuthUser): Promise<void> {
  await sbDelete('guru', `id=eq.${encodeURIComponent(id)}`);
  await writeActivityLog({ user: actor, aksi: 'HAPUS_GURU', entitas: 'guru', entitasId: id });
}

function mapSiswaRow(d: Record<string, unknown>): SiswaItem {
  return {
    id: String(d.id),
    nisn: String(d.nisn ?? ''),
    nis: String(d.nis ?? ''),
    nama: String(d.nama ?? ''),
    jenis_kelamin: d.jenis_kelamin === 'P' ? 'P' : 'L',
    kelas_id: (d.kelas_id as string | null) ?? null,
    nama_kelas: (d.nama_kelas as string | null) ?? null,
    tingkat: toNullableNumber(d.tingkat),
    guru_tahfidz_id: (d.guru_tahfidz_id as string | null) ?? null,
    nama_guru_tahfidz: (d.nama_guru_tahfidz as string | null) ?? null,
    nama_wali: String(d.nama_wali ?? ''),
    no_hp_wali: String(d.no_hp_wali ?? ''),
    aktif: Boolean(d.aktif),
    murojaah_master_ids: toStringArray(d.murojaah_master_ids),
    murojaah_catatan: typeof d.murojaah_catatan === 'string' ? d.murojaah_catatan : '',
    izinkan_hafalan_baru:
      typeof d.izinkan_hafalan_baru === 'boolean' ? d.izinkan_hafalan_baru : null,
    hafalan_baru_master_ids: toStringArray(d.hafalan_baru_master_ids),
  };
}

export async function fetchSiswaList(user: AuthUser): Promise<SiswaItem[]> {
  if (user.role === 'SISWA') {
    if (!user.siswa_id) return [];
    const d = await sbSelectOne<Record<string, unknown>>(
      'siswa',
      `id=eq.${encodeURIComponent(user.siswa_id)}`
    );
    return d ? [mapSiswaRow(d)] : [];
  }

  if (user.role === 'GURU') {
    let resolvedGuruId = user.guru_id;
    let assignedKelasIds: string[] = [];
    if (!resolvedGuruId && user.email) {
      const gRow = await sbSelectOne<Record<string, unknown>>(
        'guru',
        `select=id,kelas_ids&email=eq.${encodeURIComponent(user.email.toLowerCase())}`
      );
      if (gRow) {
        resolvedGuruId = String(gRow.id);
        assignedKelasIds = toStringArray(gRow.kelas_ids);
      }
    } else if (resolvedGuruId) {
      const gRow = await sbSelectOne<Record<string, unknown>>(
        'guru',
        `select=id,kelas_ids&id=eq.${encodeURIComponent(resolvedGuruId)}`
      );
      if (gRow) {
        assignedKelasIds = toStringArray(gRow.kelas_ids);
      }
    }

    const rawRows = await sbSelect<Record<string, unknown>>('siswa', 'limit=1000');
    let rows = rawRows.map(mapSiswaRow);
    if (assignedKelasIds.length > 0) {
      rows = rows.filter(
        (s) =>
          (s.kelas_id && assignedKelasIds.includes(s.kelas_id)) ||
          s.guru_tahfidz_id === resolvedGuruId
      );
    } else if (resolvedGuruId) {
      rows = rows.filter((s) => s.guru_tahfidz_id === resolvedGuruId);
    } else {
      return [];
    }

    rows.sort(
      (a, b) =>
        (a.tingkat ?? 99) - (b.tingkat ?? 99) ||
        (a.nama_kelas || '').localeCompare(b.nama_kelas || '') ||
        a.nama.localeCompare(b.nama)
    );
    return rows;
  }

  const rawRows = await sbSelect<Record<string, unknown>>('siswa', 'limit=1000');
  const rows = rawRows.map(mapSiswaRow);
  rows.sort(
    (a, b) =>
      (a.tingkat ?? 99) - (b.tingkat ?? 99) ||
      (a.nama_kelas || '').localeCompare(b.nama_kelas || '') ||
      a.nama.localeCompare(b.nama)
  );
  return rows;
}

export async function saveSiswa(
  id: string | null,
  payload: {
    nisn: string;
    nis: string;
    nama: string;
    jenis_kelamin: 'L' | 'P';
    kelas_id: string | null;
    nama_kelas?: string | null;
    tingkat?: number | null;
    guru_tahfidz_id: string | null;
    nama_guru_tahfidz?: string | null;
    nama_wali: string;
    no_hp_wali: string;
    aktif: boolean;
    createInvite?: boolean;
    inviteEmail?: string;
  },
  actor: AuthUser
): Promise<string> {
  const nama = clip(payload.nama, 120);
  if (nama.length < 2) throw new Error('Nama siswa wajib diisi.');
  const docId = id || newId('sis');
  const stamp = nowIso();
  const dataBody = {
    nisn: clip(payload.nisn, 30),
    nis: clip(payload.nis, 30),
    nama,
    jenis_kelamin: payload.jenis_kelamin === 'P' ? 'P' : 'L',
    kelas_id: payload.kelas_id || null,
    nama_kelas: payload.nama_kelas ? clip(payload.nama_kelas, 30) : null,
    tingkat: typeof payload.tingkat === 'number' ? payload.tingkat : null,
    guru_tahfidz_id: payload.guru_tahfidz_id || null,
    nama_guru_tahfidz: payload.nama_guru_tahfidz ? clip(payload.nama_guru_tahfidz, 120) : null,
    nama_wali: clip(payload.nama_wali, 120),
    no_hp_wali: clip(payload.no_hp_wali, 30),
    aktif: Boolean(payload.aktif),
    updated_at: stamp,
  };

  if (id) {
    await sbUpdate('siswa', `id=eq.${encodeURIComponent(docId)}`, dataBody);
    // Sync denormalized guru_tahfidz_id on student's related rows
    await Promise.all([
      sbUpdate('target_hafalan', `siswa_id=eq.${encodeURIComponent(docId)}`, {
        guru_tahfidz_id: dataBody.guru_tahfidz_id,
        nama_guru_tahfidz: dataBody.nama_guru_tahfidz || '',
        updated_at: stamp,
      }).catch(() => {}),
      sbUpdate('setoran_sekolah', `siswa_id=eq.${encodeURIComponent(docId)}`, {
        guru_tahfidz_id: dataBody.guru_tahfidz_id,
      }).catch(() => {}),
      sbUpdate('laporan_rumah', `siswa_id=eq.${encodeURIComponent(docId)}`, {
        guru_tahfidz_id: dataBody.guru_tahfidz_id,
        nama_guru_tahfidz: dataBody.nama_guru_tahfidz || '',
        updated_at: stamp,
      }).catch(() => {}),
    ]);
  } else {
    await sbInsert('siswa', {
      id: docId,
      ...dataBody,
      created_at: stamp,
    });
    if (payload.createInvite && payload.inviteEmail?.includes('@')) {
      await createUserInvite(
        {
          email: payload.inviteEmail,
          nama_lengkap: nama,
          role: 'SISWA',
          aktif: true,
          guru_id: null,
          siswa_id: docId,
        },
        actor
      );
    }
  }

  await writeActivityLog({
    user: actor,
    aksi: id ? 'UBAH_SISWA' : 'TAMBAH_SISWA',
    entitas: 'siswa',
    entitasId: docId,
    detail: nama,
  });
  return docId;
}

export async function deleteSiswa(id: string, actor: AuthUser): Promise<void> {
  await sbDelete('siswa', `id=eq.${encodeURIComponent(id)}`);
  await writeActivityLog({ user: actor, aksi: 'HAPUS_SISWA', entitas: 'siswa', entitasId: id });
}

export async function saveSiswaMurojaahConfig(
  siswaId: string,
  namaSiswa: string,
  payload: {
    masterIds: string[];
    catatan: string;
    izinkanHafalanBaru?: boolean | null;
    hafalanBaruMasterIds?: string[];
  },
  actor: AuthUser
): Promise<{
  murojaah_master_ids: string[];
  murojaah_catatan: string;
  izinkan_hafalan_baru: boolean | null;
  hafalan_baru_master_ids: string[];
}> {
  const cleanIds = Array.from(
    new Set(payload.masterIds.map((id) => clip(id, 128)).filter(Boolean))
  ).slice(0, 100);
  const cleanCatatan = clip(payload.catatan, 300);
  const allowBaru =
    payload.izinkanHafalanBaru === undefined ? null : payload.izinkanHafalanBaru;
  const cleanBaruIds = Array.from(
    new Set((payload.hafalanBaruMasterIds || []).map((id) => clip(id, 128)).filter(Boolean))
  ).slice(0, 100);

  const updateBody: Record<string, unknown> = {
    murojaah_master_ids: cleanIds,
    murojaah_catatan: cleanCatatan,
    updated_at: nowIso(),
  };
  if (payload.izinkanHafalanBaru !== undefined) {
    updateBody.izinkan_hafalan_baru = allowBaru;
  }
  if (payload.hafalanBaruMasterIds !== undefined) {
    updateBody.hafalan_baru_master_ids = cleanBaruIds;
  }

  try {
    await sbUpdate('siswa', `id=eq.${encodeURIComponent(siswaId)}`, updateBody);
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    if (
      rawMsg.includes('izinkan_hafalan_baru') ||
      rawMsg.includes('hafalan_baru_master_ids') ||
      rawMsg.includes('murojaah_master_ids') ||
      rawMsg.includes('murojaah_catatan') ||
      rawMsg.includes('PGRST204')
    ) {
      throw new Error(
        `Kolom pengaturan Murojaah / Hafalan Baru per siswa belum tersedia di tabel public.siswa Supabase. Jalankan perintah ALTER TABLE di SQL Editor Supabase terlebih dahulu.\nDetail: ${rawMsg}`
      );
    }
    throw err;
  }
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('sikha_portal_siswa_')) keysToRemove.push(k);
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore storage errors
  }
  const baruLabel =
    allowBaru === null
      ? 'ikuti kelas'
      : allowBaru
      ? `aktif (${cleanBaruIds.length > 0 ? `${cleanBaruIds.length} materi` : 'semua'})`
      : 'nonaktif';
  await writeActivityLog({
    user: actor,
    aksi: 'ATUR_SURAT_MUROJAAH_SISWA',
    entitas: 'siswa',
    entitasId: siswaId,
    detail: `Siswa ${namaSiswa}: murojaah=${cleanIds.length > 0 ? `${cleanIds.length} materi` : 'ikuti kelas'}, hafalan baru=${baruLabel}`,
  });
  return {
    murojaah_master_ids: cleanIds,
    murojaah_catatan: cleanCatatan,
    izinkan_hafalan_baru: allowBaru,
    hafalan_baru_master_ids: cleanBaruIds,
  };
}

export function matchKelasByName(namaKelasInput: string, kelases: KelasItem[]): KelasItem | null {
  if (!namaKelasInput || kelases.length === 0) return kelases[0] ?? null;
  const cleanInput = namaKelasInput.toLowerCase().replace(/[^a-z0-9]/g, '');

  for (const k of kelases) {
    const cleanK = k.nama_kelas.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (cleanK === cleanInput) return k;
  }

  for (const k of kelases) {
    const cleanK = k.nama_kelas.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (cleanInput.includes(cleanK) || cleanK.includes(cleanInput)) return k;
  }

  const gradeMatch = namaKelasInput.match(/([1-6])/);
  if (gradeMatch) {
    const gradeNum = Number(gradeMatch[1]);
    const byGrade = kelases.find((k) => k.tingkat === gradeNum);
    if (byGrade) return byGrade;
  }

  return kelases[0] ?? null;
}

export async function importBulkSiswa(
  list: Array<{
    nama: string;
    nisn: string;
    nis: string;
    kelas_nama: string;
    jenis_kelamin: 'L' | 'P';
    nama_wali: string;
    no_hp_wali: string;
  }>,
  kelases: KelasItem[],
  gurus: GuruItem[],
  actor: AuthUser
): Promise<number> {
  let activeKelases = kelases;
  if (activeKelases.length === 0) {
    activeKelases = await fetchKelasList();
  }

  const defaultGuru = gurus[0] ?? null;
  const stamp = nowIso();
  const payloadRows: Array<Record<string, unknown>> = [];

  for (const item of list.slice(0, 400)) {
    const nama = clip(item.nama, 120);
    if (nama.length < 2) continue;
    const kelasMatch = matchKelasByName(item.kelas_nama, activeKelases);
    const docId = newId('sis');

    payloadRows.push({
      id: docId,
      nisn: clip(item.nisn, 30),
      nis: clip(item.nis, 30),
      nama,
      jenis_kelamin: item.jenis_kelamin === 'P' ? 'P' : 'L',
      kelas_id: kelasMatch?.id ?? null,
      nama_kelas: kelasMatch?.nama_kelas ?? clip(item.kelas_nama, 30),
      tingkat: kelasMatch?.tingkat ?? null,
      guru_tahfidz_id: defaultGuru?.id ?? null,
      nama_guru_tahfidz: defaultGuru?.nama ?? null,
      nama_wali: clip(item.nama_wali, 120),
      no_hp_wali: clip(item.no_hp_wali, 30),
      aktif: true,
      created_at: stamp,
      updated_at: stamp,
    });
  }

  if (payloadRows.length > 0) {
    await sbInsert('siswa', payloadRows);
    await writeActivityLog({
      user: actor,
      aksi: 'IMPORT_SISWA_MASAL',
      entitas: 'siswa',
      detail: `Berhasil mengimpor ${payloadRows.length} siswa secara massal`,
    });
  }
  return payloadRows.length;
}

export async function fetchMasterHafalanList(): Promise<MasterHafalanItem[]> {
  const rawRows = await sbSelect<Record<string, unknown>>(
    'master_hafalan',
    'order=urutan.asc&limit=300'
  );
  const rows: MasterHafalanItem[] = rawRows.map((d) => ({
    id: String(d.id),
    kategori: d.kategori as HafalanCategory,
    judul: String(d.judul ?? ''),
    jumlah_ayat: toNumber(d.jumlah_ayat, 1),
    tingkat_kelas: String(d.tingkat_kelas ?? '1-6'),
    keterangan: String(d.keterangan ?? ''),
    urutan: toNumber(d.urutan, 1),
    aktif: Boolean(d.aktif),
  }));
  rows.sort((a, b) => {
    const catCmp = a.kategori.localeCompare(b.kategori);
    if (catCmp !== 0) return catCmp;
    if (a.kategori === "Hafalan Al-Qur'an") {
      const rankA = getJuz30SurahRank(a.judul, a.keterangan);
      const rankB = getJuz30SurahRank(b.judul, b.keterangan);
      if (rankA !== null && rankB !== null) return rankA - rankB;
      if (rankA !== null) return -1;
      if (rankB !== null) return 1;
    }
    const aIsJilid0 = /jilid\s*0/i.test(a.judul);
    const bIsJilid0 = /jilid\s*0/i.test(b.judul);
    if (aIsJilid0 && !bIsJilid0) return -1;
    if (!aIsJilid0 && bIsJilid0) return 1;
    return a.urutan - b.urutan || a.judul.localeCompare(b.judul);
  });
  return rows;
}

export async function saveMasterHafalan(
  id: string | null,
  payload: {
    kategori: HafalanCategory;
    judul: string;
    jumlah_ayat: number;
    tingkat_kelas: string;
    keterangan: string;
    urutan: number;
    aktif: boolean;
  },
  actor: AuthUser
): Promise<string> {
  const judul = clip(payload.judul, 120);
  if (!judul) throw new Error('Judul materi hafalan wajib diisi.');
  const docId = id || newId('mh');
  const stamp = nowIso();
  const dataBody = {
    kategori: payload.kategori,
    judul,
    jumlah_ayat: Math.min(Math.max(Math.trunc(Number(payload.jumlah_ayat) || 1), 1), 500),
    tingkat_kelas: clip(payload.tingkat_kelas || '1-6', 20),
    keterangan: clip(payload.keterangan, 240),
    urutan: Math.min(Math.max(Math.trunc(Number(payload.urutan) || 1), 1), 500),
    aktif: Boolean(payload.aktif),
    updated_at: stamp,
  };
  if (id) {
    await sbUpdate('master_hafalan', `id=eq.${encodeURIComponent(docId)}`, dataBody);
  } else {
    await sbInsert('master_hafalan', {
      id: docId,
      ...dataBody,
      created_at: stamp,
    });
  }
  await writeActivityLog({
    user: actor,
    aksi: id ? 'UBAH_MASTER_HAFALAN' : 'TAMBAH_MASTER_HAFALAN',
    entitas: 'master_hafalan',
    entitasId: docId,
    detail: `${payload.kategori}: ${judul}`,
  });
  return docId;
}

export async function deleteMasterHafalan(id: string, actor: AuthUser): Promise<void> {
  await sbDelete('master_hafalan', `id=eq.${encodeURIComponent(id)}`);
  await writeActivityLog({
    user: actor,
    aksi: 'HAPUS_MASTER_HAFALAN',
    entitas: 'master_hafalan',
    entitasId: id,
  });
}

// ==================== TARGET HAFALAN ====================

function mapTargetRow(d: Record<string, unknown>): TargetHafalanItem {
  return {
    id: String(d.id),
    siswa_id: String(d.siswa_id ?? ''),
    guru_tahfidz_id: (d.guru_tahfidz_id as string | null) ?? null,
    master_hafalan_id: String(d.master_hafalan_id ?? ''),
    ayat_awal: toNumber(d.ayat_awal, 1),
    ayat_akhir: toNumber(d.ayat_akhir, 1),
    semester: d.semester === 'Genap' ? 'Genap' : 'Ganjil',
    tahun_pelajaran: String(d.tahun_pelajaran ?? '2026/2027'),
    batas_waktu: String(d.batas_waktu ?? ''),
    catatan: String(d.catatan ?? ''),
    ditetapkan_oleh: String(d.ditetapkan_oleh ?? ''),
    status: d.status === 'Tercapai' ? 'Tercapai' : 'Berjalan',
    nama_siswa: d.nama_siswa ? String(d.nama_siswa) : undefined,
    nama_kelas: d.nama_kelas ? String(d.nama_kelas) : undefined,
    nama_guru_tahfidz: (d.nama_guru_tahfidz as string | null) ?? null,
    kategori: d.kategori as HafalanCategory | undefined,
    judul_hafalan: d.judul_hafalan ? String(d.judul_hafalan) : undefined,
    jumlah_ayat: toNullableNumber(d.jumlah_ayat) ?? undefined,
    nama_penetap: d.nama_penetap ? String(d.nama_penetap) : undefined,
  };
}

export async function fetchTargetHafalanList(user: AuthUser): Promise<TargetHafalanItem[]> {
  if (user.role === 'GURU') {
    if (!user.guru_id) return [];
    const authorizedSiswas = await fetchSiswaList(user);
    const authorizedIds = new Set(authorizedSiswas.map((s) => s.id));
    if (authorizedIds.size === 0) return [];
    const rawRows = await sbSelect<Record<string, unknown>>(
      'target_hafalan',
      'order=created_at.desc&limit=1000'
    );
    return rawRows.map(mapTargetRow).filter((item) => authorizedIds.has(item.siswa_id));
  }

  if (user.role === 'SISWA') {
    if (!user.siswa_id) return [];
    const rawRows = await sbSelect<Record<string, unknown>>(
      'target_hafalan',
      `siswa_id=eq.${encodeURIComponent(user.siswa_id)}&order=created_at.desc&limit=300`
    );
    return rawRows.map(mapTargetRow);
  }

  const rawRows = await sbSelect<Record<string, unknown>>(
    'target_hafalan',
    'order=created_at.desc&limit=1000'
  );
  return rawRows.map(mapTargetRow);
}

export async function createTargetHafalan(
  payload: {
    siswa: SiswaItem;
    master: MasterHafalanItem;
    ayat_awal: number;
    ayat_akhir: number;
    semester: 'Ganjil' | 'Genap';
    tahun_pelajaran: string;
    batas_waktu: string;
    catatan: string;
  },
  actor: AuthUser
): Promise<string> {
  const docId = newId('tgt');
  const aAwal = Math.max(1, Math.trunc(payload.ayat_awal) || 1);
  const aAkhir = Math.max(aAwal, Math.trunc(payload.ayat_akhir) || aAwal);
  const stamp = nowIso();

  await sbInsert('target_hafalan', {
    id: docId,
    siswa_id: payload.siswa.id,
    guru_tahfidz_id: payload.siswa.guru_tahfidz_id || null,
    master_hafalan_id: payload.master.id,
    ayat_awal: aAwal,
    ayat_akhir: aAkhir,
    semester: payload.semester,
    tahun_pelajaran: clip(payload.tahun_pelajaran || '2026/2027', 20),
    batas_waktu: clip(payload.batas_waktu, 20),
    catatan: clip(payload.catatan, 300),
    ditetapkan_oleh: actor.uid,
    nama_penetap: clip(actor.nama_lengkap, 120),
    status: 'Berjalan',
    nama_siswa: clip(payload.siswa.nama, 120),
    nama_kelas: clip(payload.siswa.nama_kelas || '', 30),
    nama_guru_tahfidz: clip(payload.siswa.nama_guru_tahfidz || '', 120),
    kategori: payload.master.kategori,
    judul_hafalan: clip(payload.master.judul, 120),
    jumlah_ayat: payload.master.jumlah_ayat,
    created_at: stamp,
    updated_at: stamp,
  });
  await writeActivityLog({
    user: actor,
    aksi: 'TAMBAH_TARGET_HAFALAN',
    entitas: 'target_hafalan',
    entitasId: docId,
    detail: `${payload.siswa.nama} - ${payload.master.judul} (${formatRentangHafalan(
      aAwal,
      aAkhir,
      payload.master.kategori,
      payload.master.judul
    )})`,
  });
  return docId;
}

export async function createTargetHafalanPerKelas(
  payload: {
    kelas: KelasItem;
    siswas: SiswaItem[];
    master: MasterHafalanItem;
    ayat_awal: number;
    ayat_akhir: number;
    semester: 'Ganjil' | 'Genap';
    tahun_pelajaran: string;
    batas_waktu: string;
    catatan: string;
  },
  actor: AuthUser
): Promise<number> {
  if (payload.siswas.length === 0) {
    throw new Error('Tidak ada siswa aktif pada kelas yang dipilih.');
  }
  const aAwal = Math.max(1, Math.trunc(payload.ayat_awal) || 1);
  const aAkhir = Math.max(aAwal, Math.trunc(payload.ayat_akhir) || aAwal);
  const tp = clip(payload.tahun_pelajaran || '2026/2027', 20);
  const batas = clip(payload.batas_waktu, 20);
  const catatan = clip(payload.catatan, 300);
  const namaPenetap = clip(actor.nama_lengkap, 120);
  const judulHafalan = clip(payload.master.judul, 120);
  const stamp = nowIso();

  const rows = payload.siswas.map((siswa) => ({
    id: newId('tgt'),
    siswa_id: siswa.id,
    guru_tahfidz_id: siswa.guru_tahfidz_id || null,
    master_hafalan_id: payload.master.id,
    ayat_awal: aAwal,
    ayat_akhir: aAkhir,
    semester: payload.semester,
    tahun_pelajaran: tp,
    batas_waktu: batas,
    catatan,
    ditetapkan_oleh: actor.uid,
    nama_penetap: namaPenetap,
    status: 'Berjalan',
    nama_siswa: clip(siswa.nama, 120),
    nama_kelas: clip(siswa.nama_kelas || payload.kelas.nama_kelas || '', 30),
    nama_guru_tahfidz: clip(siswa.nama_guru_tahfidz || '', 120),
    kategori: payload.master.kategori,
    judul_hafalan: judulHafalan,
    jumlah_ayat: payload.master.jumlah_ayat,
    created_at: stamp,
    updated_at: stamp,
  }));

  await sbInsert('target_hafalan', rows);
  await writeActivityLog({
    user: actor,
    aksi: 'TAMBAH_TARGET_KELAS',
    entitas: 'target_hafalan',
    entitasId: payload.kelas.id,
    detail: `Kelas ${payload.kelas.nama_kelas} (${payload.siswas.length} siswa) - ${payload.master.judul} (${formatRentangHafalan(
      aAwal,
      aAkhir,
      payload.master.kategori,
      payload.master.judul
    )})`,
  });

  return payload.siswas.length;
}

export async function updateTargetHafalanStatus(
  target: TargetHafalanItem,
  nextStatus: 'Berjalan' | 'Tercapai'
): Promise<void> {
  await sbUpdate('target_hafalan', `id=eq.${encodeURIComponent(target.id)}`, {
    status: nextStatus,
    updated_at: nowIso(),
  });
}

export async function deleteTargetHafalan(id: string): Promise<void> {
  await sbDelete('target_hafalan', `id=eq.${encodeURIComponent(id)}`);
}

// ==================== SETORAN SEKOLAH ====================

function mapSetoranRow(d: Record<string, unknown>): SetoranSekolahItem {
  return {
    id: String(d.id),
    siswa_id: String(d.siswa_id ?? ''),
    guru_id: String(d.guru_id ?? ''),
    guru_tahfidz_id: (d.guru_tahfidz_id as string | null) ?? null,
    master_hafalan_id: String(d.master_hafalan_id ?? ''),
    tanggal: String(d.tanggal ?? ''),
    ayat_awal: toNumber(d.ayat_awal, 1),
    ayat_akhir: toNumber(d.ayat_akhir, 1),
    nilai: toNumber(d.nilai, 0),
    predikat: String(d.predikat ?? ''),
    catatan: String(d.catatan ?? ''),
    nama_siswa: d.nama_siswa ? String(d.nama_siswa) : undefined,
    nis: d.nis ? String(d.nis) : undefined,
    nama_kelas: d.nama_kelas ? String(d.nama_kelas) : undefined,
    nama_guru: d.nama_guru ? String(d.nama_guru) : undefined,
    kategori: d.kategori as HafalanCategory | undefined,
    judul_hafalan: d.judul_hafalan ? String(d.judul_hafalan) : undefined,
  };
}

export async function fetchSetoranSekolahList(user: AuthUser): Promise<SetoranSekolahItem[]> {
  if (user.role === 'GURU') {
    if (!user.guru_id) return [];
    const authorizedSiswas = await fetchSiswaList(user);
    const authorizedIds = new Set(authorizedSiswas.map((s) => s.id));
    if (authorizedIds.size === 0) return [];

    const rawRows = await sbSelect<Record<string, unknown>>(
      'setoran_sekolah',
      'order=tanggal.desc&limit=1000'
    );
    const rows = rawRows.map(mapSetoranRow).filter((item) => authorizedIds.has(item.siswa_id));
    rows.sort((a, b) => b.tanggal.localeCompare(a.tanggal));
    return rows;
  }

  if (user.role === 'SISWA') {
    if (!user.siswa_id) return [];
    const rawRows = await sbSelect<Record<string, unknown>>(
      'setoran_sekolah',
      `siswa_id=eq.${encodeURIComponent(user.siswa_id)}&order=tanggal.desc&limit=300`
    );
    const rows = rawRows.map(mapSetoranRow);
    rows.sort((a, b) => b.tanggal.localeCompare(a.tanggal));
    return rows;
  }

  const rawRows = await sbSelect<Record<string, unknown>>(
    'setoran_sekolah',
    'order=tanggal.desc&limit=1000'
  );
  const rows = rawRows.map(mapSetoranRow);
  rows.sort((a, b) => b.tanggal.localeCompare(a.tanggal));
  return rows;
}

export async function createSetoranSekolah(
  payload: {
    siswa: SiswaItem;
    master: MasterHafalanItem;
    guruId: string;
    guruNama: string;
    tanggal: string;
    ayat_awal: number;
    ayat_akhir: number;
    nilai: number;
    catatan: string;
  },
  actor: AuthUser
): Promise<{ id: string; predikat: string }> {
  const docId = newId('set');
  const aAwal = Math.max(1, Math.trunc(payload.ayat_awal) || 1);
  const aAkhir = Math.max(aAwal, Math.trunc(payload.ayat_akhir) || aAwal);
  const nilaiNum = Math.min(Math.max(Number(payload.nilai), 0), 100);
  const predikat = computePredikat(nilaiNum);

  await sbInsert('setoran_sekolah', {
    id: docId,
    siswa_id: payload.siswa.id,
    guru_id: payload.guruId,
    guru_tahfidz_id: payload.siswa.guru_tahfidz_id || payload.guruId,
    master_hafalan_id: payload.master.id,
    tanggal: clip(payload.tanggal, 20),
    ayat_awal: aAwal,
    ayat_akhir: aAkhir,
    nilai: nilaiNum,
    predikat,
    catatan: clip(payload.catatan, 500),
    nama_siswa: clip(payload.siswa.nama, 120),
    nis: clip(payload.siswa.nis, 30),
    nama_kelas: clip(payload.siswa.nama_kelas || '', 30),
    nama_guru: clip(payload.guruNama, 120),
    kategori: payload.master.kategori,
    judul_hafalan: clip(payload.master.judul, 120),
    created_at: nowIso(),
  });
  await writeActivityLog({
    user: actor,
    aksi: 'INPUT_SETORAN_SEKOLAH',
    entitas: 'setoran_sekolah',
    entitasId: docId,
    detail: `${payload.siswa.nama}, ${payload.master.judul}, Nilai ${nilaiNum} (${predikat})`,
  });
  return { id: docId, predikat };
}

export async function deleteSetoranSekolah(id: string, actor: AuthUser): Promise<void> {
  await sbDelete('setoran_sekolah', `id=eq.${encodeURIComponent(id)}`);
  await writeActivityLog({
    user: actor,
    aksi: 'HAPUS_SETORAN_SEKOLAH',
    entitas: 'setoran_sekolah',
    entitasId: id,
  });
}

// ==================== HAFALAN RUMAH & EVALUASI ====================

function mapLaporanRow(d: Record<string, unknown>): LaporanRumahItem {
  return {
    id: String(d.id),
    siswa_id: String(d.siswa_id ?? ''),
    guru_tahfidz_id: (d.guru_tahfidz_id as string | null) ?? null,
    master_hafalan_id: String(d.master_hafalan_id ?? ''),
    jenis_kegiatan: d.jenis_kegiatan === 'Murojaah' ? 'Murojaah' : 'Hafalan Baru',
    tanggal: String(d.tanggal ?? ''),
    ayat_awal: toNumber(d.ayat_awal, 1),
    ayat_akhir: toNumber(d.ayat_akhir, 1),
    durasi_menit: toNumber(d.durasi_menit, 15),
    catatan_siswa: String(d.catatan_siswa ?? ''),
    status_aktivitas: (d.status_aktivitas as StatusAktivitas) || 'Sudah dilaporkan',
    status_evaluasi: (d.status_evaluasi as StatusEvaluasi) || 'Belum dievaluasi',
    nilai_evaluasi: toNullableNumber(d.nilai_evaluasi),
    catatan_guru: String(d.catatan_guru ?? ''),
    dievaluasi_oleh: (d.dievaluasi_oleh as string | null) ?? null,
    dievaluasi_at: (d.dievaluasi_at as string | null) ?? null,
    nama_siswa: d.nama_siswa ? String(d.nama_siswa) : undefined,
    nis: d.nis ? String(d.nis) : undefined,
    nama_kelas: d.nama_kelas ? String(d.nama_kelas) : undefined,
    nama_guru_tahfidz: (d.nama_guru_tahfidz as string | null) ?? null,
    kategori: d.kategori as HafalanCategory | undefined,
    judul_hafalan: d.judul_hafalan ? String(d.judul_hafalan) : undefined,
    nama_evaluator: d.nama_evaluator ? String(d.nama_evaluator) : undefined,
    audio_id: (d.audio_id as string | null) ?? null,
    audio_url: (d.audio_url as string | null) ?? null,
    audio_mime: (d.audio_mime as string | null) ?? null,
    audio_size: toNullableNumber(d.audio_size),
    audio_durasi: toNullableNumber(d.audio_durasi),
  };
}

export function clearPortalCaches(): void {
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('sikha_portal_')) keysToRemove.push(k);
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore storage errors
  }
}

function normNameKey(val?: string | null): string {
  return (val || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function normKelasKey(val?: string | null): string {
  return (val || '')
    .trim()
    .toLowerCase()
    .replace(/^kelas\s*/i, '')
    .replace(/[^a-z0-9]/g, '');
}

export async function fetchLaporanRumahList(user: AuthUser): Promise<LaporanRumahItem[]> {
  if (user.role === 'GURU') {
    if (!user.guru_id) return [];
    const authorizedSiswas = await fetchSiswaList(user);
    const authorizedIds = new Set(authorizedSiswas.map((s) => s.id));
    const authorizedKelasNames = new Set(
      authorizedSiswas.map((s) => normKelasKey(s.nama_kelas)).filter(Boolean)
    );
    if (authorizedIds.size === 0 && authorizedKelasNames.size === 0) return [];

    const rawRows = await sbSelect<Record<string, unknown>>(
      'laporan_rumah',
      'order=created_at.desc&limit=1000'
    );
    const rows = rawRows.map(mapLaporanRow).filter((item) => {
      if (authorizedIds.has(item.siswa_id)) return true;
      if (
        item.siswa_id.startsWith('siswa_qr_') &&
        item.nama_kelas &&
        authorizedKelasNames.has(normKelasKey(item.nama_kelas))
      ) {
        return true;
      }
      return false;
    });
    rows.sort((a, b) => b.tanggal.localeCompare(a.tanggal));
    return rows;
  }

  if (user.role === 'SISWA') {
    if (!user.siswa_id) return [];
    const rawRows = await sbSelect<Record<string, unknown>>(
      'laporan_rumah',
      `siswa_id=eq.${encodeURIComponent(user.siswa_id)}&order=created_at.desc&limit=300`
    );
    const rows = rawRows.map(mapLaporanRow);
    rows.sort((a, b) => b.tanggal.localeCompare(a.tanggal));
    return rows;
  }

  const rawRows = await sbSelect<Record<string, unknown>>(
    'laporan_rumah',
    'order=created_at.desc&limit=1000'
  );
  const rows = rawRows.map(mapLaporanRow);
  rows.sort((a, b) => b.tanggal.localeCompare(a.tanggal));
  return rows;
}

export interface SyncHafalanResult {
  linkedCount: number;
  failedCount: number;
  totalSiswa: number;
  totalKelas: number;
  totalLaporan: number;
  latestTanggal: string | null;
}

/**
 * Clears cached portal data and links historical QR laporan_rumah rows
 * (siswa_qr_*) or rows with missing metadata to official siswa records.
 */
export async function syncLaporanRumahWithSiswa(actor: AuthUser): Promise<SyncHafalanResult> {
  clearPortalCaches();

  const [siswas, kelases, laporans] = await Promise.all([
    fetchSiswaList(actor),
    fetchKelasList(actor),
    fetchLaporanRumahList(actor),
  ]);

  const activeSiswas = siswas.filter((s) => s.aktif !== false);
  const siswaById = new Map<string, SiswaItem>();
  const byNameKelas = new Map<string, SiswaItem>();
  const byNameUnique = new Map<string, SiswaItem | null>();

  activeSiswas.forEach((s) => {
    siswaById.set(s.id, s);
    const nk = `${normNameKey(s.nama)}|${normKelasKey(s.nama_kelas)}`;
    byNameKelas.set(nk, s);

    const nm = normNameKey(s.nama);
    if (nm) {
      if (!byNameUnique.has(nm)) {
        byNameUnique.set(nm, s);
      } else {
        // Ambiguous name across multiple classes
        byNameUnique.set(nm, null);
      }
    }
  });

  let linkedCount = 0;
  let failedCount = 0;

  for (const lap of laporans) {
    const existing = siswaById.get(lap.siswa_id);
    const matched =
      existing ||
      byNameKelas.get(`${normNameKey(lap.nama_siswa)}|${normKelasKey(lap.nama_kelas)}`) ||
      byNameUnique.get(normNameKey(lap.nama_siswa)) ||
      null;

    if (!matched) continue;

    const needsLink =
      lap.siswa_id !== matched.id ||
      (!lap.nama_kelas && Boolean(matched.nama_kelas)) ||
      (!lap.nis && Boolean(matched.nis)) ||
      (!lap.guru_tahfidz_id && Boolean(matched.guru_tahfidz_id)) ||
      (!lap.nama_guru_tahfidz && Boolean(matched.nama_guru_tahfidz));

    if (!needsLink) continue;

    try {
      await sbUpdate('laporan_rumah', `id=eq.${encodeURIComponent(lap.id)}`, {
        siswa_id: matched.id,
        nis: matched.nis || lap.nis || '',
        nama_siswa: matched.nama,
        nama_kelas: matched.nama_kelas || lap.nama_kelas || '',
        guru_tahfidz_id: matched.guru_tahfidz_id ?? lap.guru_tahfidz_id ?? null,
        nama_guru_tahfidz: matched.nama_guru_tahfidz ?? lap.nama_guru_tahfidz ?? '',
        updated_at: nowIso(),
      });
      linkedCount += 1;
    } catch {
      failedCount += 1;
    }
  }

  let latestTanggal: string | null = null;
  laporans.forEach((l) => {
    if (l.tanggal && (!latestTanggal || l.tanggal > latestTanggal)) {
      latestTanggal = l.tanggal;
    }
  });

  await writeActivityLog({
    user: actor,
    aksi: 'SINKRON_DATA_MUROJAAH',
    entitas: 'laporan_rumah',
    entitasId: 'sync',
    detail: `Sinkronisasi data: ${linkedCount} laporan ditautkan ke data siswa resmi (${failedCount} gagal).`,
  }).catch(() => {});

  return {
    linkedCount,
    failedCount,
    totalSiswa: activeSiswas.length,
    totalKelas: kelases.length,
    totalLaporan: laporans.length,
    latestTanggal,
  };
}

export async function fetchSiswaByKelasForPortal(kelasId: string): Promise<SiswaItem[]> {
  const rawRows = await sbSelect<Record<string, unknown>>(
    'siswa',
    `kelas_id=eq.${encodeURIComponent(kelasId)}&order=nama.asc&limit=150`
  );
  const rows = rawRows.map(mapSiswaRow).filter((s) => s.aktif !== false);
  rows.sort((a, b) => a.nama.localeCompare(b.nama));
  return rows;
}

export async function createLaporanRumah(
  payload: {
    siswa: SiswaItem;
    master: MasterHafalanItem;
    jenis_kegiatan: 'Hafalan Baru' | 'Murojaah';
    tanggal: string;
    ayat_awal: number;
    ayat_akhir: number;
    durasi_menit: number;
    catatan_siswa: string;
    status_aktivitas: StatusAktivitas;
  },
  actor: AuthUser
): Promise<string> {
  const docId = newId('lap');
  const aAwal = Math.max(1, Math.trunc(payload.ayat_awal) || 1);
  const aAkhir = Math.max(aAwal, Math.trunc(payload.ayat_akhir) || aAwal);
  const durasi = Math.min(Math.max(Math.trunc(payload.durasi_menit) || 10, 1), 600);
  const stamp = nowIso();

  await sbInsert('laporan_rumah', {
    id: docId,
    siswa_id: payload.siswa.id,
    guru_tahfidz_id: payload.siswa.guru_tahfidz_id || null,
    master_hafalan_id: payload.master.id,
    jenis_kegiatan: payload.jenis_kegiatan,
    tanggal: clip(payload.tanggal, 20),
    ayat_awal: aAwal,
    ayat_akhir: aAkhir,
    durasi_menit: durasi,
    catatan_siswa: clip(payload.catatan_siswa, 500),
    status_aktivitas: payload.status_aktivitas,
    status_evaluasi: 'Belum dievaluasi',
    nilai_evaluasi: null,
    catatan_guru: '',
    dievaluasi_oleh: null,
    dievaluasi_at: null,
    nama_evaluator: '',
    nama_siswa: clip(payload.siswa.nama, 120),
    nis: clip(payload.siswa.nis, 30),
    nama_kelas: clip(payload.siswa.nama_kelas || '', 30),
    nama_guru_tahfidz: clip(payload.siswa.nama_guru_tahfidz || '', 120),
    kategori: payload.master.kategori,
    judul_hafalan: clip(payload.master.judul, 120),
    audio_id: null,
    audio_url: null,
    audio_mime: null,
    audio_size: null,
    audio_durasi: null,
    created_at: stamp,
    updated_at: stamp,
  });

  void writeActivityLog({
    user: actor,
    aksi: 'LAPOR_HAFALAN_RUMAH',
    entitas: 'laporan_rumah',
    entitasId: docId,
    detail: `${payload.jenis_kegiatan} ${payload.master.judul} (${payload.status_aktivitas})`,
  });
  return docId;
}

export async function attachAudioToLaporanRumah(
  laporanId: string,
  audioMeta: {
    audio_id: string;
    audio_url?: string;
    mime_type: string;
    file_size: number;
    durasi_detik: number;
  }
): Promise<void> {
  const safeSize = Math.max(0, Math.trunc(Number(audioMeta.file_size) || 0));
  const safeDurasi = Math.max(0, Math.round(Number(audioMeta.durasi_detik) || 0));
  await sbUpdate('laporan_rumah', `id=eq.${encodeURIComponent(laporanId)}`, {
    audio_id: clip(audioMeta.audio_id, 160),
    audio_url: audioMeta.audio_url ? clip(audioMeta.audio_url, 500) : null,
    audio_mime: clip(audioMeta.mime_type || 'audio/webm', 60),
    audio_size: safeSize,
    audio_durasi: safeDurasi,
    updated_at: nowIso(),
  });
}

export async function clearAudioFromLaporanRumah(laporanId: string): Promise<void> {
  await sbUpdate('laporan_rumah', `id=eq.${encodeURIComponent(laporanId)}`, {
    audio_id: null,
    audio_url: null,
    audio_mime: null,
    audio_size: null,
    audio_durasi: null,
    updated_at: nowIso(),
  });
}

export function subscribeMurojaahNotifications(
  user: AuthUser,
  onUpdate: (items: MurojaahNotificationItem[], newArrivals: MurojaahNotificationItem[]) => void
): () => void {
  if (!user.aktif || (user.role !== 'ADMIN' && user.role !== 'GURU')) {
    return () => {};
  }

  let cancelled = false;
  let timerId: number | null = null;
  let authorizedIds: Set<string> | null = null;
  let authorizedKelasNames: Set<string> | null = null;
  let isFirst = true;
  const knownIds = new Set<string>();

  const poll = async () => {
    if (cancelled || document.hidden) return;
    try {
      const rows = await sbSelect<Record<string, unknown>>(
        'laporan_rumah',
        'select=id,siswa_id,nama_siswa,nama_kelas,judul_hafalan,jenis_kegiatan,tanggal,audio_id,status_evaluasi,created_at&order=created_at.desc&limit=40'
      );
      if (cancelled) return;

      const allItems: MurojaahNotificationItem[] = [];
      for (const d of rows) {
        const siswaId = String(d.siswa_id ?? '');
        const namaKelas = String(d.nama_kelas ?? '');

        if (user.role === 'GURU' && authorizedIds && authorizedKelasNames) {
          const matchDirect = authorizedIds.has(siswaId);
          const matchQrClass =
            siswaId.startsWith('siswa_qr_') &&
            namaKelas &&
            authorizedKelasNames.has(namaKelas.trim().toLowerCase());
          if (!matchDirect && !matchQrClass) continue;
        }

        const createdMs =
          Date.parse(String(d.created_at ?? '')) ||
          Date.parse(String(d.tanggal ?? '')) ||
          Date.now();

        allItems.push({
          id: String(d.id),
          nama_siswa: String(d.nama_siswa || 'Siswa'),
          nama_kelas: namaKelas || '-',
          judul_hafalan: String(d.judul_hafalan || 'Hafalan'),
          jenis_kegiatan: d.jenis_kegiatan === 'Murojaah' ? 'Murojaah' : 'Hafalan Baru',
          tanggal: String(d.tanggal ?? ''),
          has_audio: Boolean(d.audio_id),
          status_evaluasi: (d.status_evaluasi as StatusEvaluasi) || 'Belum dievaluasi',
          created_at_ms: createdMs,
        });
      }

      const newArrivals: MurojaahNotificationItem[] = [];
      if (isFirst) {
        allItems.forEach((item) => knownIds.add(item.id));
        isFirst = false;
      } else {
        for (const item of allItems) {
          if (!knownIds.has(item.id)) {
            knownIds.add(item.id);
            if (item.status_evaluasi === 'Belum dievaluasi') {
              newArrivals.push(item);
            }
          }
        }
      }

      onUpdate(allItems, newArrivals);
    } catch (err) {
      console.warn('Polling notifikasi murojaah tertunda:', err);
    }
  };

  const start = async () => {
    if (user.role === 'GURU') {
      try {
        const authorizedSiswas = await fetchSiswaList(user);
        authorizedIds = new Set(authorizedSiswas.map((s) => s.id));
        authorizedKelasNames = new Set(
          authorizedSiswas.map((s) => (s.nama_kelas || '').trim().toLowerCase()).filter(Boolean)
        );
      } catch {
        authorizedIds = new Set();
        authorizedKelasNames = new Set();
      }
    }
    if (cancelled) return;

    await poll();
    if (cancelled) return;
    timerId = window.setInterval(() => {
      void poll();
    }, 25_000);
  };

  const onVisChange = () => {
    if (!document.hidden && !cancelled) {
      void poll();
    }
  };
  document.addEventListener('visibilitychange', onVisChange);

  void start();

  return () => {
    cancelled = true;
    document.removeEventListener('visibilitychange', onVisChange);
    if (timerId !== null) window.clearInterval(timerId);
  };
}

export async function updateLaporanStatusAktivitas(
  laporanId: string,
  statusAktivitas: StatusAktivitas
): Promise<void> {
  const existing = await sbSelectOne<{ status_evaluasi?: string }>(
    'laporan_rumah',
    `select=status_evaluasi&id=eq.${encodeURIComponent(laporanId)}`
  );
  if (existing?.status_evaluasi === 'Sudah dievaluasi') {
    throw new Error(
      'Laporan ini sudah dievaluasi oleh guru tahfidz sehingga statusnya tidak dapat diubah lagi.'
    );
  }
  await sbUpdate('laporan_rumah', `id=eq.${encodeURIComponent(laporanId)}`, {
    status_aktivitas: statusAktivitas,
    updated_at: nowIso(),
  });
}

export async function saveEvaluasiGuru(
  laporan: LaporanRumahItem,
  payload: {
    status_evaluasi: StatusEvaluasi;
    nilai_evaluasi: number | null;
    catatan_guru: string;
  },
  actor: AuthUser
): Promise<void> {
  const current = getCurrentAuthUser();
  const evaluatorUid = current?.id || actor.uid;
  const safeNilai =
    payload.nilai_evaluasi === null || !Number.isFinite(payload.nilai_evaluasi)
      ? null
      : Math.min(Math.max(Math.round(payload.nilai_evaluasi * 100) / 100, 0), 100);
  const stamp = nowIso();

  await sbUpdate('laporan_rumah', `id=eq.${encodeURIComponent(laporan.id)}`, {
    status_evaluasi: payload.status_evaluasi,
    nilai_evaluasi: safeNilai,
    catatan_guru: clip(payload.catatan_guru, 500),
    dievaluasi_oleh: evaluatorUid,
    dievaluasi_at: stamp.slice(0, 19).replace('T', ' '),
    nama_evaluator: clip(actor.nama_lengkap, 120),
    updated_at: stamp,
  });
  await writeActivityLog({
    user: actor,
    aksi: 'EVALUASI_HAFALAN_RUMAH',
    entitas: 'laporan_rumah',
    entitasId: laporan.id,
    detail: `${laporan.nama_siswa || laporan.siswa_id}: ${payload.status_evaluasi}${
      safeNilai !== null ? ` (${safeNilai})` : ''
    }`,
  });
}

export async function deleteLaporanRumah(id: string): Promise<void> {
  await sbDelete('laporan_rumah', `id=eq.${encodeURIComponent(id)}`);
}

// ==================== MONITORING & LAPORAN AGGREGATION ====================

export async function fetchMonitoringSummary(user: AuthUser): Promise<MonitoringSummary> {
  const [siswas, setorans, laporans, targets] = await Promise.all([
    fetchSiswaList(user),
    fetchSetoranSekolahList(user),
    fetchLaporanRumahList(user),
    fetchTargetHafalanList(user),
  ]);

  const activeSiswas = siswas.filter((s) => s.aktif);
  const perSiswa = activeSiswas.map((s) => {
    const sSetorans = setorans.filter((x) => x.siswa_id === s.id);
    const sLaporans = laporans.filter((x) => x.siswa_id === s.id);
    const sTargets = targets.filter((x) => x.siswa_id === s.id);
    const avgNilai =
      sSetorans.length > 0
        ? Number((sSetorans.reduce((acc, cur) => acc + cur.nilai, 0) / sSetorans.length).toFixed(1))
        : 0;
    return {
      id: s.id,
      nama: s.nama,
      nama_kelas: s.nama_kelas || null,
      tingkat: s.tingkat ?? null,
      nama_guru: s.nama_guru_tahfidz || null,
      jumlah_setoran_sekolah: sSetorans.length,
      rata_nilai_sekolah: avgNilai,
      jumlah_hafalan_baru: sLaporans.filter((x) => x.jenis_kegiatan === 'Hafalan Baru').length,
      jumlah_murojaah: sLaporans.filter((x) => x.jenis_kegiatan === 'Murojaah').length,
      antrean_evaluasi: sLaporans.filter((x) => x.status_evaluasi === 'Belum dievaluasi').length,
      total_target: sTargets.length,
      target_tercapai: sTargets.filter((x) => x.status === 'Tercapai').length,
    };
  });

  const totalSiswa = perSiswa.length;
  const totalSetoranSekolah = perSiswa.reduce((a, b) => a + b.jumlah_setoran_sekolah, 0);
  const totalHafalanBaruRumah = perSiswa.reduce((a, b) => a + b.jumlah_hafalan_baru, 0);
  const totalMurojaah = perSiswa.reduce((a, b) => a + b.jumlah_murojaah, 0);
  const totalTarget = perSiswa.reduce((a, b) => a + b.total_target, 0);
  const targetTercapai = perSiswa.reduce((a, b) => a + b.target_tercapai, 0);
  const belumDievaluasi = perSiswa.reduce((a, b) => a + b.antrean_evaluasi, 0);
  const gradedStudents = perSiswa.filter((s) => s.rata_nilai_sekolah > 0);
  const rataRataNilai =
    gradedStudents.length > 0
      ? Number(
          (
            gradedStudents.reduce((a, b) => a + b.rata_nilai_sekolah, 0) / gradedStudents.length
          ).toFixed(1)
        )
      : 0;

  const classMap = new Map<
    string,
    {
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
    }
  >();

  for (const row of perSiswa) {
    const key = row.nama_kelas || 'Belum Ada Kelas';
    const sTargets = targets.filter((x) => x.siswa_id === row.id);
    const juz30Targets = sTargets.filter((x) => x.kategori === "Hafalan Al-Qur'an");
    const fashTargets = sTargets.filter((x) => x.kategori === 'Fashohati / Jilid Dasar');

    const curr = classMap.get(key) || {
      nama_kelas: key,
      jumlah_siswa: 0,
      setoran_sekolah: 0,
      hafalan_baru: 0,
      murojaah: 0,
      target_tercapai: 0,
      total_target: 0,
      juz30_total: 0,
      juz30_tercapai: 0,
      juz30_persen: 0,
      fashohati_total: 0,
      fashohati_tercapai: 0,
      fashohati_persen: 0,
    };
    curr.jumlah_siswa += 1;
    curr.setoran_sekolah += row.jumlah_setoran_sekolah;
    curr.hafalan_baru += row.jumlah_hafalan_baru;
    curr.murojaah += row.jumlah_murojaah;
    curr.target_tercapai += row.target_tercapai;
    curr.total_target += row.total_target;
    curr.juz30_total += juz30Targets.length;
    curr.juz30_tercapai += juz30Targets.filter((x) => x.status === 'Tercapai').length;
    curr.fashohati_total += fashTargets.length;
    curr.fashohati_tercapai += fashTargets.filter((x) => x.status === 'Tercapai').length;
    classMap.set(key, curr);
  }

  const perKelas = Array.from(classMap.values()).map((c) => ({
    ...c,
    juz30_persen: c.juz30_total > 0 ? Math.round((c.juz30_tercapai / c.juz30_total) * 100) : 0,
    fashohati_persen:
      c.fashohati_total > 0 ? Math.round((c.fashohati_tercapai / c.fashohati_total) * 100) : 0,
  }));

  const monthMap = new Map<
    string,
    { bulan: string; setoran_sekolah: number; hafalan_baru: number; murojaah: number }
  >();
  for (const s of setorans) {
    const b = s.tanggal.slice(0, 7);
    if (!b) continue;
    const curr = monthMap.get(b) || { bulan: b, setoran_sekolah: 0, hafalan_baru: 0, murojaah: 0 };
    curr.setoran_sekolah += 1;
    monthMap.set(b, curr);
  }
  for (const l of laporans) {
    const b = l.tanggal.slice(0, 7);
    if (!b) continue;
    const curr = monthMap.get(b) || { bulan: b, setoran_sekolah: 0, hafalan_baru: 0, murojaah: 0 };
    if (l.jenis_kegiatan === 'Hafalan Baru') curr.hafalan_baru += 1;
    else curr.murojaah += 1;
    monthMap.set(b, curr);
  }
  const bulanan = Array.from(monthMap.values()).sort((a, b) => a.bulan.localeCompare(b.bulan));

  const evalCounts = new Map<StatusEvaluasi, number>([
    ['Belum dievaluasi', 0],
    ['Sudah dievaluasi', 0],
    ['Perlu pengulangan', 0],
  ]);
  for (const l of laporans) {
    evalCounts.set(l.status_evaluasi, (evalCounts.get(l.status_evaluasi) ?? 0) + 1);
  }
  const rekapEvaluasi = Array.from(evalCounts.entries()).map(([status_evaluasi, jumlah]) => ({
    status_evaluasi,
    jumlah,
  }));

  return {
    kpis: {
      totalSiswa,
      totalSetoranSekolah,
      totalHafalanBaruRumah,
      totalMurojaah,
      targetTercapai,
      totalTarget,
      belumDievaluasi,
      rataRataNilai,
    },
    perSiswa,
    perKelas,
    bulanan,
    rekapEvaluasi,
  };
}

export async function seedSampleSchoolData(actor: AuthUser): Promise<{
  guruCount: number;
  siswaCount: number;
}> {
  const existingGurus = await sbSelect<{ id: string }>('guru', 'select=id&limit=1');
  if (existingGurus.length > 0) {
    throw new Error('Data guru/siswa sudah tersedia di Supabase.');
  }

  await seedDefaultCurriculumAndClassesOnce();
  const [kelases, masters] = await Promise.all([fetchKelasList(), fetchMasterHafalanList()]);

  const k1a = kelases.find((k) => k.nama_kelas === '1A') || kelases[0];
  const k3a = kelases.find((k) => k.nama_kelas === '3A') || kelases[0];
  const k5a = kelases.find((k) => k.nama_kelas === '5A') || kelases[0];
  const k6a = kelases.find((k) => k.nama_kelas === '6A') || kelases[0];

  const stamp = nowIso();
  const g1Id = 'guru_yusuf';
  const g2Id = 'guru_aminah';
  const g1Nama = 'Ustadz Muhammad Yusuf, S.Pd.I';
  const g2Nama = 'Ustadzah Siti Aminah, S.Pd.I';

  await sbUpsert(
    'guru',
    [
      {
        id: g1Id,
        nip: '198704122015031002',
        nama: g1Nama,
        no_hp: '081234567801',
        email: 'yusuf@misyuriyah.sch.id',
        spesialisasi: 'Tahfidz Juz 30 & Fashohati',
        aktif: true,
        kelas_ids: [],
        created_at: stamp,
        updated_at: stamp,
      },
      {
        id: g2Id,
        nip: '199008192018022004',
        nama: g2Nama,
        no_hp: '081234567802',
        email: 'aminah@misyuriyah.sch.id',
        spesialisasi: "Tahfidz Al-Qur'an Juz 30",
        aktif: true,
        kelas_ids: [],
        created_at: stamp,
        updated_at: stamp,
      },
    ],
    'id'
  );

  const sampleSiswas = [
    {
      id: 'sis_zaki',
      nisn: '0181234501',
      nis: '260101',
      nama: 'Ahmad Zaki Pratama',
      jk: 'L' as const,
      kelas: k1a,
      guruId: g2Id,
      guruNama: g2Nama,
      wali: 'Bapak Hendra',
      hp: '085611223301',
    },
    {
      id: 'sis_aisyah',
      nisn: '0161234502',
      nis: '240304',
      nama: 'Aisyah Putri Rahmawati',
      jk: 'P' as const,
      kelas: k3a,
      guruId: g1Id,
      guruNama: g1Nama,
      wali: 'Ibu Fatimah',
      hp: '085611223302',
    },
    {
      id: 'sis_farhan',
      nisn: '0141234503',
      nis: '220508',
      nama: 'Muhammad Farhan Hakim',
      jk: 'L' as const,
      kelas: k5a,
      guruId: g1Id,
      guruNama: g1Nama,
      wali: 'Bapak Ridwan',
      hp: '085611223303',
    },
    {
      id: 'sis_zahra',
      nisn: '0131234504',
      nis: '210612',
      nama: 'Zahra Nabila Husna',
      jk: 'P' as const,
      kelas: k6a,
      guruId: g2Id,
      guruNama: g2Nama,
      wali: 'Ibu Khadijah',
      hp: '085611223304',
    },
  ];

  await sbUpsert(
    'siswa',
    sampleSiswas.map((s) => ({
      id: s.id,
      nisn: s.nisn,
      nis: s.nis,
      nama: s.nama,
      jenis_kelamin: s.jk,
      kelas_id: s.kelas?.id ?? null,
      nama_kelas: s.kelas?.nama_kelas ?? null,
      tingkat: s.kelas?.tingkat ?? null,
      guru_tahfidz_id: s.guruId,
      nama_guru_tahfidz: s.guruNama,
      nama_wali: s.wali,
      no_hp_wali: s.hp,
      aktif: true,
      created_at: stamp,
      updated_at: stamp,
    })),
    'id'
  );

  const m1 = masters[0];
  const m2 = masters[1] || masters[0];
  if (m1) {
    await sbUpsert(
      'target_hafalan',
      {
        id: 'tgt_sample_1',
        siswa_id: 'sis_zaki',
        guru_tahfidz_id: g2Id,
        master_hafalan_id: m1.id,
        ayat_awal: 1,
        ayat_akhir: m1.jumlah_ayat,
        semester: 'Ganjil',
        tahun_pelajaran: '2026/2027',
        batas_waktu: '2026-12-20',
        catatan: 'Target kelas 1 semester ganjil',
        ditetapkan_oleh: actor.uid,
        nama_penetap: actor.nama_lengkap,
        status: 'Tercapai',
        nama_siswa: 'Ahmad Zaki Pratama',
        nama_kelas: k1a?.nama_kelas || '1A',
        nama_guru_tahfidz: g2Nama,
        kategori: m1.kategori,
        judul_hafalan: m1.judul,
        jumlah_ayat: m1.jumlah_ayat,
        created_at: stamp,
        updated_at: stamp,
      },
      'id'
    );
    await sbUpsert(
      'setoran_sekolah',
      {
        id: 'set_sample_1',
        siswa_id: 'sis_zaki',
        guru_id: g2Id,
        guru_tahfidz_id: g2Id,
        master_hafalan_id: m1.id,
        tanggal: '2026-11-12',
        ayat_awal: 1,
        ayat_akhir: m1.jumlah_ayat,
        nilai: 92,
        predikat: 'Mumtaz',
        catatan: 'Makhraj huruf sudah jelas dan lancar.',
        nama_siswa: 'Ahmad Zaki Pratama',
        nis: '260101',
        nama_kelas: k1a?.nama_kelas || '1A',
        nama_guru: g2Nama,
        kategori: m1.kategori,
        judul_hafalan: m1.judul,
        created_at: stamp,
      },
      'id'
    );
    await sbUpsert(
      'laporan_rumah',
      {
        id: 'lap_sample_1',
        siswa_id: 'sis_zaki',
        guru_tahfidz_id: g2Id,
        master_hafalan_id: m2.id,
        jenis_kegiatan: 'Hafalan Baru',
        tanggal: '2026-11-26',
        ayat_awal: 1,
        ayat_akhir: m2.jumlah_ayat,
        durasi_menit: 20,
        catatan_siswa: 'Mengulang bersama ibu setelah Maghrib.',
        status_aktivitas: 'Selesai menurut siswa',
        status_evaluasi: 'Belum dievaluasi',
        nilai_evaluasi: null,
        catatan_guru: '',
        dievaluasi_oleh: null,
        dievaluasi_at: null,
        nama_evaluator: '',
        nama_siswa: 'Ahmad Zaki Pratama',
        nis: '260101',
        nama_kelas: k1a?.nama_kelas || '1A',
        nama_guru_tahfidz: g2Nama,
        kategori: m2.kategori,
        judul_hafalan: m2.judul,
        audio_id: null,
        audio_url: null,
        audio_mime: null,
        audio_size: null,
        audio_durasi: null,
        created_at: stamp,
        updated_at: stamp,
      },
      'id'
    );
  }

  await writeActivityLog({
    user: actor,
    aksi: 'MUAT_DATA_CONTOH',
    entitas: 'system',
    detail: 'Memuat 2 guru tahfidz dan 4 siswa contoh ke Supabase',
  });
  return { guruCount: 2, siswaCount: 4 };
}
