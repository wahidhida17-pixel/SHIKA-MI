import type { User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, isFirestoreOfflineError, OperationType } from '../firebase';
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

function formatTs(ts: unknown): string {
  if (ts instanceof Timestamp) {
    return ts.toDate().toISOString().replace('T', ' ').slice(0, 19);
  }
  if (typeof ts === 'string') return ts;
  return '';
}

function newId(prefix: string): string {
  const uuid =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}_${Date.now().toString(36)}_${uuid}`;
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

export function formatMasterOptionLabel(m: Pick<MasterHafalanItem, 'kategori' | 'judul' | 'jumlah_ayat' | 'keterangan'>): string {
  const unit = isJilidKategori(m.kategori, m.judul) ? 'hal.' : 'ayat';
  if (m.kategori === "Hafalan Al-Qur'an") {
    const rank = getJuz30SurahRank(m.judul, m.keterangan);
    return rank ? `${rank}. ${m.judul} (${m.jumlah_ayat} ${unit})` : `${m.judul} (${m.jumlah_ayat} ${unit})`;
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
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const logId = newId('log');
  const path = `log_aktivitas/${logId}`;
  try {
    await setDoc(doc(db, 'log_aktivitas', logId), {
      user_id: uid,
      username: clip(params.user?.email || auth.currentUser?.email || 'sistem', 200),
      role: clip(params.user?.role || 'SYSTEM', 30),
      aksi: clip(params.aksi, 80),
      entitas: clip(params.entitas, 60),
      entitas_id: clip(params.entitasId || '', 128),
      detail: clip(params.detail || '', 500),
      createdAt: serverTimestamp(),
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
  const path = 'pengaturan/app_config';
  const maxAttempts = 3;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const snap = await getDoc(doc(db, 'pengaturan', 'app_config'));
      if (!snap.exists()) {
        return { ...DEFAULT_PENGATURAN };
      }
      const d = snap.data();
      const result: Record<string, string> = {
        nama_instansi: String(d.nama_instansi ?? DEFAULT_PENGATURAN.nama_instansi),
        alamat_instansi: String(d.alamat_instansi ?? DEFAULT_PENGATURAN.alamat_instansi),
        kepala_madrasah: String(d.kepala_madrasah ?? DEFAULT_PENGATURAN.kepala_madrasah),
        nip_kepala_madrasah: String(d.nip_kepala_madrasah ?? ''),
        kota_surat: String(d.kota_surat ?? DEFAULT_PENGATURAN.kota_surat),
        tahun_pelajaran_aktif: String(d.tahun_pelajaran_aktif ?? DEFAULT_PENGATURAN.tahun_pelajaran_aktif),
        semester_aktif: String(d.semester_aktif ?? DEFAULT_PENGATURAN.semester_aktif),
        max_audio_mb: String(d.max_audio_mb ?? DEFAULT_PENGATURAN.max_audio_mb),
        catatan_pengumuman: String(d.catatan_pengumuman ?? DEFAULT_PENGATURAN.catatan_pengumuman),
        logo_url: String(d.logo_url ?? ''),
        login_image_url: String(d.login_image_url ?? ''),
        kop_logo_kiri_url: String(d.kop_logo_kiri_url ?? ''),
        kop_logo_kanan_url: String(d.kop_logo_kanan_url ?? ''),
        ttd_kepala_url: String(d.ttd_kepala_url ?? ''),
        kop_dokumen: String(d.kop_dokumen ?? DEFAULT_PENGATURAN.kop_dokumen),
      };
      writeCachedPengaturan(result);
      return result;
    } catch (err) {
      if (isFirestoreOfflineError(err)) {
        if (attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, 800 * attempt));
          continue;
        }
        return readCachedPengaturan() || { ...DEFAULT_PENGATURAN };
      }
      if (auth.currentUser) {
        handleFirestoreError(err, OperationType.GET, path);
      }
      return readCachedPengaturan() || { ...DEFAULT_PENGATURAN };
    }
  }
  return readCachedPengaturan() || { ...DEFAULT_PENGATURAN };
}

export async function savePengaturanMap(
  settings: Record<string, string>,
  actor: AuthUser
): Promise<void> {
  const path = 'pengaturan/app_config';
  const payload = {
    nama_instansi: clip(settings.nama_instansi || DEFAULT_PENGATURAN.nama_instansi, 120),
    alamat_instansi: clip(settings.alamat_instansi ?? '', 240),
    kepala_madrasah: clip(settings.kepala_madrasah ?? '', 120),
    nip_kepala_madrasah: clip(settings.nip_kepala_madrasah ?? '', 60),
    kota_surat: clip(settings.kota_surat || DEFAULT_PENGATURAN.kota_surat, 80),
    tahun_pelajaran_aktif: clip(settings.tahun_pelajaran_aktif || '2026/2027', 20),
    semester_aktif: settings.semester_aktif === 'Genap' ? 'Genap' : 'Ganjil',
    max_audio_mb: clip(String(Math.min(Math.max(Number(settings.max_audio_mb) || 10, 1), 25)), 10),
    catatan_pengumuman: clip(settings.catatan_pengumuman ?? '', 500),
    logo_url: clip(settings.logo_url ?? '', 180_000),
    login_image_url: clip(settings.login_image_url ?? '', 180_000),
    kop_logo_kiri_url: clip(settings.kop_logo_kiri_url ?? '', 180_000),
    kop_logo_kanan_url: clip(settings.kop_logo_kanan_url ?? '', 180_000),
    ttd_kepala_url: clip(settings.ttd_kepala_url ?? '', 180_000),
    kop_dokumen: clip(settings.kop_dokumen ?? '', 600),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'pengaturan', 'app_config'), payload, { merge: true });
    await writeActivityLog({
      user: actor,
      aksi: 'UBAH_PENGATURAN',
      entitas: 'pengaturan',
      entitasId: 'app_config',
      detail: 'Memperbarui pengaturan aplikasi dan branding madrasah',
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function ensureDefaultMasterCatalog(force = false): Promise<void> {
  if (defaultCatalogChecked && !force) return;
  try {
    const existingSnap = await getDocs(query(collection(db, 'master_hafalan'), limit(200)));
    const existingDocs = existingSnap.docs.map((d) => ({
      id: d.id,
      kategori: String(d.data().kategori ?? ''),
      judul: String(d.data().judul ?? ''),
      keterangan: String(d.data().keterangan ?? ''),
    }));

    const batch = writeBatch(db);
    let pendingWrites = 0;

    // Ensure Fashohati Jilid 0 / Dasar exists
    const hasJilid0 = existingDocs.some(
      (d) =>
        d.id === 'mh_jilid_0' ||
        (d.kategori === 'Fashohati / Jilid Dasar' && /jilid\s*0/i.test(d.judul))
    );
    if (!hasJilid0) {
      batch.set(doc(db, 'master_hafalan', 'mh_jilid_0'), {
        kategori: 'Fashohati / Jilid Dasar',
        judul: 'Fashohati Jilid 0 / Dasar',
        jumlah_ayat: 30,
        tingkat_kelas: '1',
        keterangan: 'Metode Fashohati Jilid 0 / Dasar (Halaman 1–30)',
        urutan: 1,
        aktif: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      pendingWrites += 1;
    }

    // Collect normalized keys and surah numbers already present in master_hafalan
    const existingSurahKeys = new Set<string>();
    const existingSurahNos = new Set<number>();
    existingDocs
      .filter((d) => d.kategori === "Hafalan Al-Qur'an")
      .forEach((d) => {
        existingSurahKeys.add(normalizeSurahKey(d.judul));
        const m = /ke-(\d{2,3})\b/i.exec(d.keterangan);
        if (m) existingSurahNos.add(Number(m[1]));
      });

    // Skip surahs that already exist, add missing surahs from the 37 Juz 30 list
    for (const s of JUZ_30_SURAHS) {
      const alreadyExists =
        existingSurahNos.has(s.surahNo) ||
        s.aliases.some((alias) => existingSurahKeys.has(alias));
      if (alreadyExists) continue;

      batch.set(doc(db, 'master_hafalan', `mh_surah_${s.surahNo}`), {
        kategori: "Hafalan Al-Qur'an",
        judul: s.judul,
        jumlah_ayat: s.jumlah_ayat,
        tingkat_kelas: s.tingkat_kelas,
        keterangan: `Juz 30 — Surah ke-${s.surahNo}`,
        urutan: s.rank,
        aktif: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      pendingWrites += 1;
    }

    if (pendingWrites > 0) {
      await batch.commit();
    }
    defaultCatalogChecked = true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'master_hafalan');
  }
}

async function seedDefaultCurriculumAndClassesOnce(): Promise<void> {
  const cfgRef = doc(db, 'pengaturan', 'app_config');
  try {
    const cfgSnap = await getDoc(cfgRef);
    if (cfgSnap.exists()) {
      await ensureDefaultMasterCatalog(false);
      return;
    }

    const batch = writeBatch(db);
    batch.set(cfgRef, {
      ...DEFAULT_PENGATURAN,
      updatedAt: serverTimestamp(),
    });

    const defaultClasses: Array<[string, number, string]> = [
      ['1A', 1, 'Ustadzah Siti Aminah, S.Pd.I'],
      ['1B', 1, 'Ustadzah Nur Hidayah, S.Pd'],
      ['2A', 2, 'Ustadz Muhammad Yusuf, S.Pd.I'],
      ['3A', 3, 'Ustadzah Fatimah Azzahra, S.Pd'],
      ['4A', 4, 'Ustadz Abdul Rohman, S.Pd.I'],
      ['5A', 5, 'Ustadz Khairul Anam, S.Ag'],
      ['6A', 6, 'Ustadzah Dewi Masitoh, S.Pd.I'],
    ];
    defaultClasses.forEach(([nama_kelas, tingkat, wali_kelas], idx) => {
      batch.set(doc(db, 'kelas', `kls_${idx + 1}`), {
        nama_kelas,
        tingkat,
        wali_kelas,
        tahun_pelajaran: '2026/2027',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    const jilidItems: Array<[string, string, number, string, string, number]> = [
      ['mh_jilid_0', 'Fashohati Jilid 0 / Dasar', 30, '1', 'Metode Fashohati Jilid 0 / Dasar (Halaman 1–30)', 1],
      ['mh_jilid_1', 'Fashohati Jilid 1', 30, '1', 'Metode Fashohati Jilid 1 (Halaman 1–30)', 2],
      ['mh_jilid_2', 'Fashohati Jilid 2', 30, '2', 'Metode Fashohati Jilid 2 (Halaman 1–30)', 3],
      ['mh_jilid_3', 'Fashohati Jilid 3', 30, '3', 'Metode Fashohati Jilid 3 (Halaman 1–30)', 4],
      ['mh_jilid_4', 'Fashohati Jilid 4', 30, '4', 'Metode Fashohati Jilid 4 (Halaman 1–30)', 5],
      ['mh_jilid_5', 'Fashohati Jilid 5', 30, '5', 'Metode Fashohati Jilid 5 (Halaman 1–30)', 6],
    ];

    JUZ_30_SURAHS.forEach((s) => {
      batch.set(doc(db, 'master_hafalan', `mh_surah_${s.surahNo}`), {
        kategori: "Hafalan Al-Qur'an",
        judul: s.judul,
        jumlah_ayat: s.jumlah_ayat,
        tingkat_kelas: s.tingkat_kelas,
        keterangan: `Juz 30 — Surah ke-${s.surahNo}`,
        urutan: s.rank,
        aktif: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    jilidItems.forEach(([docId, judul, jumlah_ayat, tingkat_kelas, keterangan, urutan]) => {
      batch.set(doc(db, 'master_hafalan', docId), {
        kategori: 'Fashohati / Jilid Dasar',
        judul,
        jumlah_ayat,
        tingkat_kelas,
        keterangan,
        urutan,
        aktif: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    await batch.commit();
    defaultCatalogChecked = true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'pengaturan/app_config');
  }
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

export async function syncUserProfileOnAuth(fbUser: FirebaseUser): Promise<AuthUser> {
  const email = (fbUser.email || '').toLowerCase();
  const userPath = `users/${fbUser.uid}`;
  const userRef = doc(db, 'users', fbUser.uid);

  let snap;
  const maxAttempts = 3;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      snap = await getDoc(userRef);
      break;
    } catch (err) {
      if (isFirestoreOfflineError(err)) {
        if (attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, 900 * attempt));
          continue;
        }
        const cached = readCachedUserProfile(fbUser.uid);
        if (cached) {
          return cached;
        }
        if (email === BOOTSTRAPPED_ADMIN_EMAIL && fbUser.emailVerified) {
          return {
            id: fbUser.uid,
            uid: fbUser.uid,
            email,
            nama_lengkap: clip(fbUser.displayName || 'Administrator Madrasah', 120),
            role: 'ADMIN',
            aktif: true,
            guru_id: null,
            siswa_id: null,
          };
        }
        throw new Error(
          'Koneksi ke Firestore sedang terputus. Periksa jaringan internet lalu muat ulang halaman.'
        );
      }
      handleFirestoreError(err, OperationType.GET, userPath);
    }
  }

  try {
    if (snap && snap.exists()) {
      const d = snap.data();
      let guruId = (d.guru_id as string | null) ?? null;
      const role = (d.role as UserRole) || 'SISWA';
      if (role === 'GURU' && !guruId && email) {
        try {
          const gQuery = query(collection(db, 'guru'), where('email', '==', email), limit(1));
          const gSnap = await getDocs(gQuery);
          if (!gSnap.empty) {
            guruId = gSnap.docs[0].id;
            await updateDoc(userRef, { guru_id: guruId, updatedAt: serverTimestamp() });
          }
        } catch {}
      }
      const authUser: AuthUser = {
        id: fbUser.uid,
        uid: fbUser.uid,
        email: String(d.email ?? email),
        nama_lengkap: String(d.nama_lengkap ?? fbUser.displayName ?? email),
        role,
        aktif: Boolean(d.aktif),
        guru_id: guruId,
        siswa_id: (d.siswa_id as string | null) ?? null,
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
    if (email === BOOTSTRAPPED_ADMIN_EMAIL && fbUser.emailVerified) {
      const nama = clip(fbUser.displayName || 'Administrator Madrasah', 120);
      await setDoc(userRef, {
        uid: fbUser.uid,
        email,
        nama_lengkap: nama,
        role: 'ADMIN',
        aktif: true,
        guru_id: null,
        siswa_id: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      try {
        await seedDefaultCurriculumAndClassesOnce();
      } catch {}
      const adminUser: AuthUser = {
        id: fbUser.uid,
        uid: fbUser.uid,
        email,
        nama_lengkap: nama,
        role: 'ADMIN',
        aktif: true,
        guru_id: null,
        siswa_id: null,
      };
      writeCachedUserProfile(adminUser);
      try {
        await writeActivityLog({
          user: adminUser,
          aksi: 'SETUP_ADMIN_FIREBASE',
          entitas: 'users',
          entitasId: fbUser.uid,
          detail: 'Inisialisasi akun Administrator utama di Firebase Firestore',
        });
      } catch {}
      return adminUser;
    }

    // Check pre-registered user_invites matching verified Google email
    const invitesQ = query(
      collection(db, 'user_invites'),
      where('email', '==', fbUser.email || email),
      limit(5)
    );
    const inviteSnaps = await getDocs(invitesQ);
    const unclaimed = inviteSnaps.docs.find((docSnap) => docSnap.data().claimed_uid === null);

    if (unclaimed) {
      const inv = unclaimed.data();
      const nama = clip(inv.nama_lengkap || fbUser.displayName || email, 120);
      const batch = writeBatch(db);
      batch.set(userRef, {
        uid: fbUser.uid,
        email,
        nama_lengkap: nama,
        role: inv.role as UserRole,
        aktif: Boolean(inv.aktif),
        guru_id: (inv.guru_id as string | null) ?? null,
        siswa_id: (inv.siswa_id as string | null) ?? null,
        invite_id: unclaimed.id,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'user_invites', unclaimed.id), {
        claimed_uid: fbUser.uid,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();

      const authUser: AuthUser = {
        id: fbUser.uid,
        uid: fbUser.uid,
        email,
        nama_lengkap: nama,
        role: inv.role as UserRole,
        aktif: Boolean(inv.aktif),
        guru_id: (inv.guru_id as string | null) ?? null,
        siswa_id: (inv.siswa_id as string | null) ?? null,
      };
      writeCachedUserProfile(authUser);
      if (authUser.role === 'ADMIN' && authUser.aktif) {
        try {
          await seedDefaultCurriculumAndClassesOnce();
        } catch {}
      }
      return authUser;
    }

    // Uninvited Google login -> create inactive SISWA record awaiting admin activation
    const fallbackName = clip(fbUser.displayName || email.split('@')[0] || 'Pengguna Baru', 120);
    await setDoc(userRef, {
      uid: fbUser.uid,
      email,
      nama_lengkap: fallbackName,
      role: 'SISWA',
      aktif: false,
      guru_id: null,
      siswa_id: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const newUser: AuthUser = {
      id: fbUser.uid,
      uid: fbUser.uid,
      email,
      nama_lengkap: fallbackName,
      role: 'SISWA',
      aktif: false,
      guru_id: null,
      siswa_id: null,
    };
    writeCachedUserProfile(newUser);
    return newUser;
  } catch (err) {
    if (isFirestoreOfflineError(err)) {
      const cached = readCachedUserProfile(fbUser.uid);
      if (cached) return cached;
      throw new Error(
        'Koneksi ke Firestore sedang terputus. Periksa jaringan internet lalu muat ulang halaman.'
      );
    }
    handleFirestoreError(err, OperationType.WRITE, userPath);
  }
}

export async function fetchUsersAndInvites(): Promise<{
  users: UserAccount[];
  invites: UserInviteItem[];
}> {
  try {
    const [uSnap, iSnap, gSnap, sSnap] = await Promise.all([
      getDocs(query(collection(db, 'users'), limit(300))),
      getDocs(query(collection(db, 'user_invites'), limit(300))),
      getDocs(query(collection(db, 'guru'), limit(200))),
      getDocs(query(collection(db, 'siswa'), limit(500))),
    ]);

    const guruMap = new Map<string, string>();
    gSnap.docs.forEach((d) => guruMap.set(d.id, String(d.data().nama ?? '')));

    const siswaMap = new Map<string, { nama: string; nama_kelas: string | null }>();
    sSnap.docs.forEach((d) =>
      siswaMap.set(d.id, {
        nama: String(d.data().nama ?? ''),
        nama_kelas: (d.data().nama_kelas as string | null) ?? null,
      })
    );

    const users: UserAccount[] = uSnap.docs.map((d) => {
      const data = d.data();
      const guruId = (data.guru_id as string | null) ?? null;
      const siswaId = (data.siswa_id as string | null) ?? null;
      const sInfo = siswaId ? siswaMap.get(siswaId) : undefined;
      return {
        id: d.id,
        uid: String(data.uid ?? d.id),
        email: String(data.email ?? ''),
        nama_lengkap: String(data.nama_lengkap ?? ''),
        role: (data.role as UserRole) || 'SISWA',
        aktif: Boolean(data.aktif),
        guru_id: guruId,
        siswa_id: siswaId,
        nama_guru: guruId ? guruMap.get(guruId) || null : null,
        nama_siswa: sInfo?.nama || null,
        nama_kelas: sInfo?.nama_kelas || null,
        createdAt: formatTs(data.createdAt),
        updatedAt: formatTs(data.updatedAt),
      };
    });

    const invites: UserInviteItem[] = iSnap.docs
      .filter((d) => d.data().claimed_uid === null)
      .map((d) => {
        const data = d.data();
        const guruId = (data.guru_id as string | null) ?? null;
        const siswaId = (data.siswa_id as string | null) ?? null;
        const sInfo = siswaId ? siswaMap.get(siswaId) : undefined;
        return {
          id: d.id,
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
    users.sort((a, b) => roleRank[a.role] - roleRank[b.role] || a.nama_lengkap.localeCompare(b.nama_lengkap));
    invites.sort((a, b) => roleRank[a.role] - roleRank[b.role] || a.nama_lengkap.localeCompare(b.nama_lengkap));

    return { users, invites };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
  }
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
  if (!email.includes('@')) throw new Error('Alamat email Google tidak valid.');
  const nama_lengkap = clip(payload.nama_lengkap, 120);
  if (nama_lengkap.length < 2) throw new Error('Nama lengkap wajib diisi.');

  const inviteId = newId('inv');
  const path = `user_invites/${inviteId}`;
  try {
    await setDoc(doc(db, 'user_invites', inviteId), {
      email,
      nama_lengkap,
      role: payload.role,
      aktif: Boolean(payload.aktif),
      guru_id: payload.role === 'GURU' && payload.guru_id ? payload.guru_id : null,
      siswa_id: payload.role === 'SISWA' && payload.siswa_id ? payload.siswa_id : null,
      claimed_uid: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await writeActivityLog({
      user: actor,
      aksi: 'UNDANG_PENGGUNA',
      entitas: 'user_invites',
      entitasId: inviteId,
      detail: `Menambahkan akses email ${email} (${payload.role})`,
    });
    return inviteId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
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
  const path = `users/${userId}`;
  try {
    await updateDoc(doc(db, 'users', userId), {
      nama_lengkap: clip(payload.nama_lengkap, 120),
      role: payload.role,
      aktif: Boolean(payload.aktif),
      guru_id: payload.role === 'GURU' && payload.guru_id ? payload.guru_id : null,
      siswa_id: payload.role === 'SISWA' && payload.siswa_id ? payload.siswa_id : null,
      updatedAt: serverTimestamp(),
    });
    await writeActivityLog({
      user: actor,
      aksi: 'UBAH_PENGGUNA',
      entitas: 'users',
      entitasId: userId,
      detail: `Memperbarui peran=${payload.role}, aktif=${payload.aktif}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteUserAccount(userId: string, actor: AuthUser): Promise<void> {
  if (userId === actor.uid) {
    throw new Error('Tidak dapat menghapus akun yang sedang digunakan.');
  }
  const path = `users/${userId}`;
  try {
    await deleteDoc(doc(db, 'users', userId));
    await writeActivityLog({
      user: actor,
      aksi: 'HAPUS_PENGGUNA',
      entitas: 'users',
      entitasId: userId,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function deleteUserInvite(inviteId: string, actor: AuthUser): Promise<void> {
  const path = `user_invites/${inviteId}`;
  try {
    await deleteDoc(doc(db, 'user_invites', inviteId));
    await writeActivityLog({
      user: actor,
      aksi: 'HAPUS_UNDANGAN',
      entitas: 'user_invites',
      entitasId: inviteId,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ==================== LOG AKTIVITAS ====================

export async function fetchLogs(maxItems = 150): Promise<LogAktivitasItem[]> {
  try {
    const q = query(
      collection(db, 'log_aktivitas'),
      orderBy('createdAt', 'desc'),
      limit(Math.min(maxItems, 300))
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        user_id: String(data.user_id ?? ''),
        username: String(data.username ?? ''),
        role: String(data.role ?? ''),
        aksi: String(data.aksi ?? ''),
        entitas: String(data.entitas ?? ''),
        entitas_id: String(data.entitas_id ?? ''),
        detail: String(data.detail ?? ''),
        created_at: formatTs(data.createdAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'log_aktivitas');
  }
}

// ==================== KELAS, GURU, SISWA, MASTER HAFALAN ====================

export async function fetchKelasList(user?: AuthUser): Promise<KelasItem[]> {
  try {
    let assignedKelasIds: string[] = [];
    let resolvedGuruId = user?.guru_id;

    if (user?.role === 'GURU') {
      if (!resolvedGuruId && user.email) {
        const gQuery = query(collection(db, 'guru'), where('email', '==', user.email.toLowerCase()), limit(1));
        const gSnap = await getDocs(gQuery);
        if (!gSnap.empty) {
          resolvedGuruId = gSnap.docs[0].id;
          const d = gSnap.docs[0].data();
          if (Array.isArray(d.kelas_ids)) {
            assignedKelasIds = d.kelas_ids.map(String);
          }
        }
      } else if (resolvedGuruId) {
        const gSnap = await getDoc(doc(db, 'guru', resolvedGuruId));
        if (gSnap.exists()) {
          const d = gSnap.data();
          if (Array.isArray(d.kelas_ids)) {
            assignedKelasIds = d.kelas_ids.map(String);
          }
        }
      }
    }

    const q = query(
      collection(db, 'kelas'),
      where('tingkat', '>=', 1),
      where('tingkat', '<=', 6),
      limit(100)
    );
    const snap = await getDocs(q);
    let rows: KelasItem[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        nama_kelas: String(data.nama_kelas ?? ''),
        tingkat: Number(data.tingkat ?? 1),
        wali_kelas: String(data.wali_kelas ?? ''),
        tahun_pelajaran: String(data.tahun_pelajaran ?? '2026/2027'),
      };
    });

    if (user?.role === 'GURU') {
      if (assignedKelasIds.length > 0) {
        rows = rows.filter((k) => assignedKelasIds.includes(k.id));
      } else {
        return [];
      }
    }

    rows.sort((a, b) => a.tingkat - b.tingkat || a.nama_kelas.localeCompare(b.nama_kelas));
    return rows;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'kelas');
  }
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
  const path = `kelas/${docId}`;
  try {
    if (id) {
      await updateDoc(doc(db, 'kelas', docId), {
        nama_kelas,
        tingkat,
        wali_kelas: clip(payload.wali_kelas, 120),
        tahun_pelajaran: clip(payload.tahun_pelajaran || '2026/2027', 20),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'kelas', docId), {
        nama_kelas,
        tingkat,
        wali_kelas: clip(payload.wali_kelas, 120),
        tahun_pelajaran: clip(payload.tahun_pelajaran || '2026/2027', 20),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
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
  } catch (err) {
    handleFirestoreError(err, id ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteKelas(id: string, actor: AuthUser): Promise<void> {
  const path = `kelas/${id}`;
  try {
    await deleteDoc(doc(db, 'kelas', id));
    await writeActivityLog({ user: actor, aksi: 'HAPUS_KELAS', entitas: 'kelas', entitasId: id });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fetchGuruList(user: AuthUser): Promise<GuruItem[]> {
  try {
    if (user.role === 'SISWA') return [];
    if (user.role === 'GURU') {
      if (!user.guru_id) return [];
      const snap = await getDoc(doc(db, 'guru', user.guru_id));
      if (!snap.exists()) return [];
      const d = snap.data();
      return [
        {
          id: snap.id,
          nip: String(d.nip ?? ''),
          nama: String(d.nama ?? ''),
          no_hp: String(d.no_hp ?? ''),
          email: String(d.email ?? ''),
          spesialisasi: String(d.spesialisasi ?? "Tahfidz Al-Qur'an"),
          aktif: Boolean(d.aktif),
          kelas_ids: Array.isArray(d.kelas_ids) ? d.kelas_ids.map(String) : [],
        },
      ];
    }

    const snap = await getDocs(query(collection(db, 'guru'), limit(200)));
    const rows: GuruItem[] = snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: docSnap.id,
        nip: String(d.nip ?? ''),
        nama: String(d.nama ?? ''),
        no_hp: String(d.no_hp ?? ''),
        email: String(d.email ?? ''),
        spesialisasi: String(d.spesialisasi ?? "Tahfidz Al-Qur'an"),
        aktif: Boolean(d.aktif),
        kelas_ids: Array.isArray(d.kelas_ids) ? d.kelas_ids.map(String) : [],
      };
    });
    rows.sort((a, b) => a.nama.localeCompare(b.nama));
    return rows;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'guru');
  }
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
  const path = `guru/${docId}`;
  try {
    const guruBody = {
      nip: clip(payload.nip, 40),
      nama,
      no_hp: clip(payload.no_hp, 30),
      email: clip(payload.email, 200),
      spesialisasi: clip(payload.spesialisasi || "Tahfidz Al-Qur'an", 120),
      aktif: Boolean(payload.aktif),
      kelas_ids: Array.isArray(payload.kelas_ids) ? payload.kelas_ids : [],
    };

    if (id) {
      await updateDoc(doc(db, 'guru', docId), {
        ...guruBody,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'guru', docId), {
        id: docId,
        ...guruBody,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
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
  } catch (err) {
    handleFirestoreError(err, id ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteGuru(id: string, actor: AuthUser): Promise<void> {
  const path = `guru/${id}`;
  try {
    await deleteDoc(doc(db, 'guru', id));
    await writeActivityLog({ user: actor, aksi: 'HAPUS_GURU', entitas: 'guru', entitasId: id });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fetchSiswaList(user: AuthUser): Promise<SiswaItem[]> {
  try {
    if (user.role === 'SISWA') {
      if (!user.siswa_id) return [];
      const snap = await getDoc(doc(db, 'siswa', user.siswa_id));
      if (!snap.exists()) return [];
      const d = snap.data();
      return [
        {
          id: snap.id,
          nisn: String(d.nisn ?? ''),
          nis: String(d.nis ?? ''),
          nama: String(d.nama ?? ''),
          jenis_kelamin: d.jenis_kelamin === 'P' ? 'P' : 'L',
          kelas_id: (d.kelas_id as string | null) ?? null,
          nama_kelas: (d.nama_kelas as string | null) ?? null,
          tingkat: typeof d.tingkat === 'number' ? d.tingkat : null,
          guru_tahfidz_id: (d.guru_tahfidz_id as string | null) ?? null,
          nama_guru_tahfidz: (d.nama_guru_tahfidz as string | null) ?? null,
          nama_wali: String(d.nama_wali ?? ''),
          no_hp_wali: String(d.no_hp_wali ?? ''),
          aktif: Boolean(d.aktif),
        },
      ];
    }

    if (user.role === 'GURU') {
      let resolvedGuruId = user.guru_id;
      let assignedKelasIds: string[] = [];
      if (!resolvedGuruId && user.email) {
        const gQuery = query(collection(db, 'guru'), where('email', '==', user.email.toLowerCase()), limit(1));
        const gSnap = await getDocs(gQuery);
        if (!gSnap.empty) {
          resolvedGuruId = gSnap.docs[0].id;
          const d = gSnap.docs[0].data();
          if (Array.isArray(d.kelas_ids)) {
            assignedKelasIds = d.kelas_ids.map(String);
          }
        }
      } else if (resolvedGuruId) {
        const gSnap = await getDoc(doc(db, 'guru', resolvedGuruId));
        const gData = gSnap.exists() ? gSnap.data() : null;
        if (gData && Array.isArray(gData.kelas_ids)) {
          assignedKelasIds = gData.kelas_ids.map(String);
        }
      }

      const snap = await getDocs(query(collection(db, 'siswa'), limit(500)));
      let rows: SiswaItem[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          nisn: String(d.nisn ?? ''),
          nis: String(d.nis ?? ''),
          nama: String(d.nama ?? ''),
          jenis_kelamin: d.jenis_kelamin === 'P' ? 'P' : 'L',
          kelas_id: (d.kelas_id as string | null) ?? null,
          nama_kelas: (d.nama_kelas as string | null) ?? null,
          tingkat: typeof d.tingkat === 'number' ? d.tingkat : null,
          guru_tahfidz_id: (d.guru_tahfidz_id as string | null) ?? null,
          nama_guru_tahfidz: (d.nama_guru_tahfidz as string | null) ?? null,
          nama_wali: String(d.nama_wali ?? ''),
          no_hp_wali: String(d.no_hp_wali ?? ''),
          aktif: Boolean(d.aktif),
        };
      });

      if (assignedKelasIds.length > 0) {
        rows = rows.filter((s) => (s.kelas_id && assignedKelasIds.includes(s.kelas_id)) || s.guru_tahfidz_id === resolvedGuruId);
      } else if (resolvedGuruId) {
        rows = rows.filter((s) => s.guru_tahfidz_id === resolvedGuruId);
      }

      rows.sort(
        (a, b) =>
          (a.tingkat ?? 99) - (b.tingkat ?? 99) ||
          (a.nama_kelas || '').localeCompare(b.nama_kelas || '') ||
          a.nama.localeCompare(b.nama)
      );
      return rows;
    }

    const snap = await getDocs(query(collection(db, 'siswa'), limit(500)));
    const rows: SiswaItem[] = snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: docSnap.id,
        nisn: String(d.nisn ?? ''),
        nis: String(d.nis ?? ''),
        nama: String(d.nama ?? ''),
        jenis_kelamin: d.jenis_kelamin === 'P' ? 'P' : 'L',
        kelas_id: (d.kelas_id as string | null) ?? null,
        nama_kelas: (d.nama_kelas as string | null) ?? null,
        tingkat: typeof d.tingkat === 'number' ? d.tingkat : null,
        guru_tahfidz_id: (d.guru_tahfidz_id as string | null) ?? null,
        nama_guru_tahfidz: (d.nama_guru_tahfidz as string | null) ?? null,
        nama_wali: String(d.nama_wali ?? ''),
        no_hp_wali: String(d.no_hp_wali ?? ''),
        aktif: Boolean(d.aktif),
      };
    });
    rows.sort(
      (a, b) =>
        (a.tingkat ?? 99) - (b.tingkat ?? 99) ||
        (a.nama_kelas || '').localeCompare(b.nama_kelas || '') ||
        a.nama.localeCompare(b.nama)
    );
    return rows;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'siswa');
  }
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
  const path = `siswa/${docId}`;
  try {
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
      updatedAt: serverTimestamp(),
    };

    if (id) {
      await updateDoc(doc(db, 'siswa', docId), dataBody);
      // Sync denormalized guru_tahfidz_id on student's related documents if needed
      const [tSnap, sSnap, lSnap] = await Promise.all([
        getDocs(query(collection(db, 'target_hafalan'), where('siswa_id', '==', docId), limit(200))),
        getDocs(query(collection(db, 'setoran_sekolah'), where('siswa_id', '==', docId), limit(200))),
        getDocs(query(collection(db, 'laporan_rumah'), where('siswa_id', '==', docId), limit(200))),
      ]);
      const batch = writeBatch(db);
      let hasChanges = false;
      tSnap.docs.forEach((d) => {
        if (d.data().guru_tahfidz_id !== dataBody.guru_tahfidz_id) {
          batch.update(d.ref, {
            guru_tahfidz_id: dataBody.guru_tahfidz_id,
            nama_guru_tahfidz: dataBody.nama_guru_tahfidz,
            updatedAt: serverTimestamp(),
          });
          hasChanges = true;
        }
      });
      sSnap.docs.forEach((d) => {
        if (d.data().guru_tahfidz_id !== dataBody.guru_tahfidz_id) {
          batch.update(d.ref, { guru_tahfidz_id: dataBody.guru_tahfidz_id });
          hasChanges = true;
        }
      });
      lSnap.docs.forEach((d) => {
        if (d.data().guru_tahfidz_id !== dataBody.guru_tahfidz_id) {
          batch.update(d.ref, {
            guru_tahfidz_id: dataBody.guru_tahfidz_id,
            nama_guru_tahfidz: dataBody.nama_guru_tahfidz,
            updatedAt: serverTimestamp(),
          });
          hasChanges = true;
        }
      });
      if (hasChanges) {
        await batch.commit();
      }
    } else {
      await setDoc(doc(db, 'siswa', docId), {
        id: docId,
        ...dataBody,
        createdAt: serverTimestamp(),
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
  } catch (err) {
    handleFirestoreError(err, id ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteSiswa(id: string, actor: AuthUser): Promise<void> {
  const path = `siswa/${id}`;
  try {
    await deleteDoc(doc(db, 'siswa', id));
    await writeActivityLog({ user: actor, aksi: 'HAPUS_SISWA', entitas: 'siswa', entitasId: id });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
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
  try {
    let activeKelases = kelases;
    if (activeKelases.length === 0) {
      const kSnap = await getDocs(query(collection(db, 'kelas'), limit(50)));
      activeKelases = kSnap.docs.map((d) => ({
        id: d.id,
        nama_kelas: String(d.data().nama_kelas ?? ''),
        tingkat: Number(d.data().tingkat ?? 1),
        wali_kelas: String(d.data().wali_kelas ?? ''),
        tahun_pelajaran: String(d.data().tahun_pelajaran ?? '2026/2027'),
      }));
    }

    const defaultGuru = gurus[0] ?? null;
    let count = 0;
    const batch = writeBatch(db);

    for (const item of list.slice(0, 400)) {
      const nama = clip(item.nama, 120);
      if (nama.length < 2) continue;
      const kelasMatch = matchKelasByName(item.kelas_nama, activeKelases);
      const docId = newId('sis');

      batch.set(doc(db, 'siswa', docId), {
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
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      count++;
    }
    if (count > 0) {
      await batch.commit();
      await writeActivityLog({
        user: actor,
        aksi: 'IMPORT_SISWA_MASAL',
        entitas: 'siswa',
        detail: `Berhasil mengimpor ${count} siswa secara massal`,
      });
    }
    return count;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'siswa');
  }
}

export async function fetchMasterHafalanList(): Promise<MasterHafalanItem[]> {
  try {
    const q = query(
      collection(db, 'master_hafalan'),
      where('urutan', '>=', 1),
      where('urutan', '<=', 500),
      limit(200)
    );
    const snap = await getDocs(q);
    const rows: MasterHafalanItem[] = snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: docSnap.id,
        kategori: d.kategori as HafalanCategory,
        judul: String(d.judul ?? ''),
        jumlah_ayat: Number(d.jumlah_ayat ?? 1),
        tingkat_kelas: String(d.tingkat_kelas ?? '1-6'),
        keterangan: String(d.keterangan ?? ''),
        urutan: Number(d.urutan ?? 1),
        aktif: Boolean(d.aktif),
      };
    });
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
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'master_hafalan');
  }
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
  const path = `master_hafalan/${docId}`;
  try {
    const dataBody = {
      kategori: payload.kategori,
      judul,
      jumlah_ayat: Math.min(Math.max(Math.trunc(Number(payload.jumlah_ayat) || 1), 1), 500),
      tingkat_kelas: clip(payload.tingkat_kelas || '1-6', 20),
      keterangan: clip(payload.keterangan, 240),
      urutan: Math.min(Math.max(Math.trunc(Number(payload.urutan) || 1), 1), 500),
      aktif: Boolean(payload.aktif),
      updatedAt: serverTimestamp(),
    };
    if (id) {
      await updateDoc(doc(db, 'master_hafalan', docId), dataBody);
    } else {
      await setDoc(doc(db, 'master_hafalan', docId), {
        ...dataBody,
        createdAt: serverTimestamp(),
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
  } catch (err) {
    handleFirestoreError(err, id ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteMasterHafalan(id: string, actor: AuthUser): Promise<void> {
  const path = `master_hafalan/${id}`;
  try {
    await deleteDoc(doc(db, 'master_hafalan', id));
    await writeActivityLog({
      user: actor,
      aksi: 'HAPUS_MASTER_HAFALAN',
      entitas: 'master_hafalan',
      entitasId: id,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ==================== TARGET HAFALAN ====================

export async function fetchTargetHafalanList(user: AuthUser): Promise<TargetHafalanItem[]> {
  try {
    if (user.role === 'GURU') {
      if (!user.guru_id) return [];
      const authorizedSiswas = await fetchSiswaList(user);
      const authorizedIds = new Set(authorizedSiswas.map((s) => s.id));
      if (authorizedIds.size === 0) return [];

      const snap = await getDocs(query(collection(db, 'target_hafalan'), limit(500)));
      const rows: TargetHafalanItem[] = snap.docs
        .map((docSnap) => {
          const d = docSnap.data();
          return {
            id: docSnap.id,
            siswa_id: String(d.siswa_id ?? ''),
            guru_tahfidz_id: (d.guru_tahfidz_id as string | null) ?? null,
            master_hafalan_id: String(d.master_hafalan_id ?? ''),
            ayat_awal: Number(d.ayat_awal ?? 1),
            ayat_akhir: Number(d.ayat_akhir ?? 1),
            semester: (d.semester === 'Genap' ? 'Genap' : 'Ganjil') as 'Ganjil' | 'Genap',
            tahun_pelajaran: String(d.tahun_pelajaran ?? '2026/2027'),
            batas_waktu: String(d.batas_waktu ?? ''),
            catatan: String(d.catatan ?? ''),
            ditetapkan_oleh: String(d.ditetapkan_oleh ?? ''),
            status: (d.status === 'Tercapai' ? 'Tercapai' : 'Berjalan') as 'Berjalan' | 'Tercapai',
            nama_siswa: d.nama_siswa ? String(d.nama_siswa) : undefined,
            nama_kelas: d.nama_kelas ? String(d.nama_kelas) : undefined,
            nama_guru_tahfidz: (d.nama_guru_tahfidz as string | null) ?? null,
            kategori: d.kategori as HafalanCategory | undefined,
            judul_hafalan: d.judul_hafalan ? String(d.judul_hafalan) : undefined,
            jumlah_ayat: typeof d.jumlah_ayat === 'number' ? d.jumlah_ayat : undefined,
            nama_penetap: d.nama_penetap ? String(d.nama_penetap) : undefined,
          };
        })
        .filter((item) => authorizedIds.has(item.siswa_id));
      rows.reverse();
      return rows;
    }

    let q;
    if (user.role === 'ADMIN') {
      q = query(collection(db, 'target_hafalan'), limit(500));
    } else {
      if (!user.siswa_id) return [];
      q = query(
        collection(db, 'target_hafalan'),
        where('siswa_id', '==', user.siswa_id),
        limit(200)
      );
    }

    const snap = await getDocs(q);
    const rows: TargetHafalanItem[] = snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: docSnap.id,
        siswa_id: String(d.siswa_id ?? ''),
        guru_tahfidz_id: (d.guru_tahfidz_id as string | null) ?? null,
        master_hafalan_id: String(d.master_hafalan_id ?? ''),
        ayat_awal: Number(d.ayat_awal ?? 1),
        ayat_akhir: Number(d.ayat_akhir ?? 1),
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
        jumlah_ayat: typeof d.jumlah_ayat === 'number' ? d.jumlah_ayat : undefined,
        nama_penetap: d.nama_penetap ? String(d.nama_penetap) : undefined,
      };
    });
    rows.reverse();
    return rows;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'target_hafalan');
  }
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
  const path = `target_hafalan/${docId}`;
  const aAwal = Math.max(1, Math.trunc(payload.ayat_awal) || 1);
  const aAkhir = Math.max(aAwal, Math.trunc(payload.ayat_akhir) || aAwal);

  try {
    await setDoc(doc(db, 'target_hafalan', docId), {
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
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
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
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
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

  try {
    const chunkSize = 400;
    for (let i = 0; i < payload.siswas.length; i += chunkSize) {
      const chunk = payload.siswas.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      chunk.forEach((siswa) => {
        const docId = newId('tgt');
        batch.set(doc(db, 'target_hafalan', docId), {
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
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      await batch.commit();
    }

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
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'target_hafalan');
  }
}

export async function updateTargetHafalanStatus(
  target: TargetHafalanItem,
  nextStatus: 'Berjalan' | 'Tercapai'
): Promise<void> {
  const path = `target_hafalan/${target.id}`;
  try {
    await updateDoc(doc(db, 'target_hafalan', target.id), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteTargetHafalan(id: string): Promise<void> {
  const path = `target_hafalan/${id}`;
  try {
    await deleteDoc(doc(db, 'target_hafalan', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ==================== SETORAN SEKOLAH ====================

export async function fetchSetoranSekolahList(user: AuthUser): Promise<SetoranSekolahItem[]> {
  try {
    if (user.role === 'GURU') {
      if (!user.guru_id) return [];
      const authorizedSiswas = await fetchSiswaList(user);
      const authorizedIds = new Set(authorizedSiswas.map((s) => s.id));
      if (authorizedIds.size === 0) return [];

      const snap = await getDocs(query(collection(db, 'setoran_sekolah'), limit(500)));
      const rows: SetoranSekolahItem[] = snap.docs
        .map((docSnap) => {
          const d = docSnap.data();
          return {
            id: docSnap.id,
            siswa_id: String(d.siswa_id ?? ''),
            guru_id: String(d.guru_id ?? ''),
            guru_tahfidz_id: (d.guru_tahfidz_id as string | null) ?? null,
            master_hafalan_id: String(d.master_hafalan_id ?? ''),
            tanggal: String(d.tanggal ?? ''),
            ayat_awal: Number(d.ayat_awal ?? 1),
            ayat_akhir: Number(d.ayat_akhir ?? 1),
            nilai: Number(d.nilai ?? 0),
            predikat: String(d.predikat ?? ''),
            catatan: String(d.catatan ?? ''),
            nama_siswa: d.nama_siswa ? String(d.nama_siswa) : undefined,
            nis: d.nis ? String(d.nis) : undefined,
            nama_kelas: d.nama_kelas ? String(d.nama_kelas) : undefined,
            nama_guru: d.nama_guru ? String(d.nama_guru) : undefined,
            kategori: d.kategori as HafalanCategory | undefined,
            judul_hafalan: d.judul_hafalan ? String(d.judul_hafalan) : undefined,
          };
        })
        .filter((item) => authorizedIds.has(item.siswa_id));
      rows.sort((a, b) => b.tanggal.localeCompare(a.tanggal));
      return rows;
    }

    let q;
    if (user.role === 'ADMIN') {
      q = query(collection(db, 'setoran_sekolah'), limit(500));
    } else {
      if (!user.siswa_id) return [];
      q = query(
        collection(db, 'setoran_sekolah'),
        where('siswa_id', '==', user.siswa_id),
        limit(200)
      );
    }

    const snap = await getDocs(q);
    const rows: SetoranSekolahItem[] = snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: docSnap.id,
        siswa_id: String(d.siswa_id ?? ''),
        guru_id: String(d.guru_id ?? ''),
        guru_tahfidz_id: (d.guru_tahfidz_id as string | null) ?? null,
        master_hafalan_id: String(d.master_hafalan_id ?? ''),
        tanggal: String(d.tanggal ?? ''),
        ayat_awal: Number(d.ayat_awal ?? 1),
        ayat_akhir: Number(d.ayat_akhir ?? 1),
        nilai: Number(d.nilai ?? 0),
        predikat: String(d.predikat ?? ''),
        catatan: String(d.catatan ?? ''),
        nama_siswa: d.nama_siswa ? String(d.nama_siswa) : undefined,
        nis: d.nis ? String(d.nis) : undefined,
        nama_kelas: d.nama_kelas ? String(d.nama_kelas) : undefined,
        nama_guru: d.nama_guru ? String(d.nama_guru) : undefined,
        kategori: d.kategori as HafalanCategory | undefined,
        judul_hafalan: d.judul_hafalan ? String(d.judul_hafalan) : undefined,
      };
    });
    rows.sort((a, b) => b.tanggal.localeCompare(a.tanggal));
    return rows;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'setoran_sekolah');
  }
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
  const path = `setoran_sekolah/${docId}`;
  const aAwal = Math.max(1, Math.trunc(payload.ayat_awal) || 1);
  const aAkhir = Math.max(aAwal, Math.trunc(payload.ayat_akhir) || aAwal);
  const nilaiNum = Math.min(Math.max(Number(payload.nilai), 0), 100);
  const predikat = computePredikat(nilaiNum);

  try {
    await setDoc(doc(db, 'setoran_sekolah', docId), {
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
      createdAt: serverTimestamp(),
    });
    await writeActivityLog({
      user: actor,
      aksi: 'INPUT_SETORAN_SEKOLAH',
      entitas: 'setoran_sekolah',
      entitasId: docId,
      detail: `${payload.siswa.nama}, ${payload.master.judul}, Nilai ${nilaiNum} (${predikat})`,
    });
    return { id: docId, predikat };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteSetoranSekolah(id: string, actor: AuthUser): Promise<void> {
  const path = `setoran_sekolah/${id}`;
  try {
    await deleteDoc(doc(db, 'setoran_sekolah', id));
    await writeActivityLog({
      user: actor,
      aksi: 'HAPUS_SETORAN_SEKOLAH',
      entitas: 'setoran_sekolah',
      entitasId: id,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ==================== HAFALAN RUMAH & EVALUASI ====================

export async function fetchLaporanRumahList(user: AuthUser): Promise<LaporanRumahItem[]> {
  try {
    if (user.role === 'GURU') {
      if (!user.guru_id) return [];
      const authorizedSiswas = await fetchSiswaList(user);
      const authorizedIds = new Set(authorizedSiswas.map((s) => s.id));
      const authorizedKelasNames = new Set(
        authorizedSiswas.map((s) => (s.nama_kelas || '').trim().toLowerCase()).filter(Boolean)
      );
      if (authorizedIds.size === 0 && authorizedKelasNames.size === 0) return [];

      const snap = await getDocs(query(collection(db, 'laporan_rumah'), limit(500)));
      const rows: LaporanRumahItem[] = snap.docs
        .map((docSnap) => {
          const d = docSnap.data();
          return {
            id: docSnap.id,
            siswa_id: String(d.siswa_id ?? ''),
            guru_tahfidz_id: (d.guru_tahfidz_id as string | null) ?? null,
            master_hafalan_id: String(d.master_hafalan_id ?? ''),
            jenis_kegiatan: (d.jenis_kegiatan === 'Murojaah' ? 'Murojaah' : 'Hafalan Baru') as 'Hafalan Baru' | 'Murojaah',
            tanggal: String(d.tanggal ?? ''),
            ayat_awal: Number(d.ayat_awal ?? 1),
            ayat_akhir: Number(d.ayat_akhir ?? 1),
            durasi_menit: Number(d.durasi_menit ?? 15),
            catatan_siswa: String(d.catatan_siswa ?? ''),
            status_aktivitas: (d.status_aktivitas as StatusAktivitas) || 'Sudah dilaporkan',
            status_evaluasi: (d.status_evaluasi as StatusEvaluasi) || 'Belum dievaluasi',
            nilai_evaluasi: typeof d.nilai_evaluasi === 'number' ? d.nilai_evaluasi : null,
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
            audio_mime: (d.audio_mime as string | null) ?? null,
            audio_size: typeof d.audio_size === 'number' ? d.audio_size : null,
            audio_durasi: typeof d.audio_durasi === 'number' ? d.audio_durasi : null,
          };
        })
        .filter((item) => {
          if (authorizedIds.has(item.siswa_id)) return true;
          if (
            item.siswa_id.startsWith('siswa_qr_') &&
            item.nama_kelas &&
            authorizedKelasNames.has(item.nama_kelas.trim().toLowerCase())
          ) {
            return true;
          }
          return false;
        });
      rows.sort((a, b) => b.tanggal.localeCompare(a.tanggal));
      return rows;
    }

    let q;
    if (user.role === 'ADMIN') {
      q = query(collection(db, 'laporan_rumah'), limit(500));
    } else {
      if (!user.siswa_id) return [];
      q = query(
        collection(db, 'laporan_rumah'),
        where('siswa_id', '==', user.siswa_id),
        limit(200)
      );
    }

    const snap = await getDocs(q);
    const rows: LaporanRumahItem[] = snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: docSnap.id,
        siswa_id: String(d.siswa_id ?? ''),
        guru_tahfidz_id: (d.guru_tahfidz_id as string | null) ?? null,
        master_hafalan_id: String(d.master_hafalan_id ?? ''),
        jenis_kegiatan: d.jenis_kegiatan === 'Murojaah' ? 'Murojaah' : 'Hafalan Baru',
        tanggal: String(d.tanggal ?? ''),
        ayat_awal: Number(d.ayat_awal ?? 1),
        ayat_akhir: Number(d.ayat_akhir ?? 1),
        durasi_menit: Number(d.durasi_menit ?? 15),
        catatan_siswa: String(d.catatan_siswa ?? ''),
        status_aktivitas: (d.status_aktivitas as StatusAktivitas) || 'Sudah dilaporkan',
        status_evaluasi: (d.status_evaluasi as StatusEvaluasi) || 'Belum dievaluasi',
        nilai_evaluasi: typeof d.nilai_evaluasi === 'number' ? d.nilai_evaluasi : null,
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
        audio_mime: (d.audio_mime as string | null) ?? null,
        audio_size: typeof d.audio_size === 'number' ? d.audio_size : null,
        audio_durasi: typeof d.audio_durasi === 'number' ? d.audio_durasi : null,
      };
    });
    rows.sort((a, b) => b.tanggal.localeCompare(a.tanggal));
    return rows;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'laporan_rumah');
  }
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
  const path = `laporan_rumah/${docId}`;
  const aAwal = Math.max(1, Math.trunc(payload.ayat_awal) || 1);
  const aAkhir = Math.max(aAwal, Math.trunc(payload.ayat_akhir) || aAwal);
  const durasi = Math.min(Math.max(Math.trunc(payload.durasi_menit) || 10, 1), 600);

  try {
    await setDoc(doc(db, 'laporan_rumah', docId), {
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
      audio_mime: null,
      audio_size: null,
      audio_durasi: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await writeActivityLog({
      user: actor,
      aksi: 'LAPOR_HAFALAN_RUMAH',
      entitas: 'laporan_rumah',
      entitasId: docId,
      detail: `${payload.jenis_kegiatan} ${payload.master.judul} (${payload.status_aktivitas})`,
    });
    return docId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function attachAudioToLaporanRumah(
  laporanId: string,
  audioMeta: { audio_id: string; mime_type: string; file_size: number; durasi_detik: number }
): Promise<void> {
  const path = `laporan_rumah/${laporanId}`;
  const safeSize = Math.max(0, Math.trunc(Number(audioMeta.file_size) || 0));
  const safeDurasi = Math.max(0, Math.round(Number(audioMeta.durasi_detik) || 0));
  try {
    await updateDoc(doc(db, 'laporan_rumah', laporanId), {
      audio_id: clip(audioMeta.audio_id, 160),
      audio_mime: clip(audioMeta.mime_type || 'audio/webm', 60),
      audio_size: safeSize,
      audio_durasi: safeDurasi,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function clearAudioFromLaporanRumah(laporanId: string): Promise<void> {
  const path = `laporan_rumah/${laporanId}`;
  try {
    await updateDoc(doc(db, 'laporan_rumah', laporanId), {
      audio_id: null,
      audio_mime: null,
      audio_size: null,
      audio_durasi: null,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export function subscribeMurojaahNotifications(
  user: AuthUser,
  onUpdate: (items: MurojaahNotificationItem[], newArrivals: MurojaahNotificationItem[]) => void
): () => void {
  if (!user.aktif || (user.role !== 'ADMIN' && user.role !== 'GURU')) {
    return () => {};
  }

  let unsubSnapshot: (() => void) | null = null;
  let cancelled = false;

  const start = async () => {
    let authorizedIds: Set<string> | null = null;
    let authorizedKelasNames: Set<string> | null = null;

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

    let isFirst = true;
    const knownIds = new Set<string>();
    const q = query(
      collection(db, 'laporan_rumah'),
      orderBy('createdAt', 'desc'),
      limit(40)
    );

    unsubSnapshot = onSnapshot(
      q,
      (snap) => {
        const mapDoc = (docSnap: typeof snap.docs[number]): MurojaahNotificationItem | null => {
          const d = docSnap.data();
          const siswaId = String(d.siswa_id ?? '');
          const namaKelas = String(d.nama_kelas ?? '');

          if (user.role === 'GURU' && authorizedIds && authorizedKelasNames) {
            const matchDirect = authorizedIds.has(siswaId);
            const matchQrClass =
              siswaId.startsWith('siswa_qr_') &&
              namaKelas &&
              authorizedKelasNames.has(namaKelas.trim().toLowerCase());
            if (!matchDirect && !matchQrClass) {
              return null;
            }
          }

          const createdMs =
            d.createdAt instanceof Timestamp
              ? d.createdAt.toMillis()
              : Date.parse(String(d.tanggal ?? '')) || Date.now();

          return {
            id: docSnap.id,
            nama_siswa: String(d.nama_siswa || 'Siswa'),
            nama_kelas: namaKelas || '-',
            judul_hafalan: String(d.judul_hafalan || 'Hafalan'),
            jenis_kegiatan: d.jenis_kegiatan === 'Murojaah' ? 'Murojaah' : 'Hafalan Baru',
            tanggal: String(d.tanggal ?? ''),
            has_audio: Boolean(d.audio_id),
            status_evaluasi: (d.status_evaluasi as StatusEvaluasi) || 'Belum dievaluasi',
            created_at_ms: createdMs,
          };
        };

        const allItems = snap.docs
          .map(mapDoc)
          .filter((x): x is MurojaahNotificationItem => x !== null);

        const newArrivals: MurojaahNotificationItem[] = [];
        if (isFirst) {
          allItems.forEach((item) => knownIds.add(item.id));
          isFirst = false;
        } else {
          snap.docChanges().forEach((chg) => {
            if (chg.type === 'added' && !knownIds.has(chg.doc.id)) {
              knownIds.add(chg.doc.id);
              const mapped = allItems.find((x) => x.id === chg.doc.id);
              if (mapped && mapped.status_evaluasi === 'Belum dievaluasi') {
                newArrivals.push(mapped);
              }
            }
          });
        }

        onUpdate(allItems, newArrivals);
      },
      (err) => {
        console.warn('Listener notifikasi murojaah berhenti:', err);
      }
    );
  };

  void start();

  return () => {
    cancelled = true;
    if (unsubSnapshot) unsubSnapshot();
  };
}

export async function updateLaporanStatusAktivitas(
  laporanId: string,
  statusAktivitas: StatusAktivitas
): Promise<void> {
  const path = `laporan_rumah/${laporanId}`;
  try {
    const snap = await getDoc(doc(db, 'laporan_rumah', laporanId));
    if (snap.exists() && snap.data().status_evaluasi === 'Sudah dievaluasi') {
      throw new Error('Laporan ini sudah dievaluasi oleh guru tahfidz sehingga statusnya tidak dapat diubah lagi.');
    }
    await updateDoc(doc(db, 'laporan_rumah', laporanId), {
      status_aktivitas: statusAktivitas,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    if (err instanceof Error && err.message.includes('sudah dievaluasi')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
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
  const path = `laporan_rumah/${laporan.id}`;
  const evaluatorUid = auth.currentUser?.uid || actor.uid;
  const safeNilai =
    payload.nilai_evaluasi === null || !Number.isFinite(payload.nilai_evaluasi)
      ? null
      : Math.min(Math.max(Math.round(payload.nilai_evaluasi * 100) / 100, 0), 100);
  try {
    await updateDoc(doc(db, 'laporan_rumah', laporan.id), {
      status_evaluasi: payload.status_evaluasi,
      nilai_evaluasi: safeNilai,
      catatan_guru: clip(payload.catatan_guru, 500),
      dievaluasi_oleh: evaluatorUid,
      dievaluasi_at: new Date().toISOString().slice(0, 19).replace('T', ' '),
      nama_evaluator: clip(actor.nama_lengkap, 120),
      updatedAt: serverTimestamp(),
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
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteLaporanRumah(id: string): Promise<void> {
  const path = `laporan_rumah/${id}`;
  try {
    await deleteDoc(doc(db, 'laporan_rumah', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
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
    fashohati_persen: c.fashohati_total > 0 ? Math.round((c.fashohati_tercapai / c.fashohati_total) * 100) : 0,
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
  const existingGurus = await getDocs(query(collection(db, 'guru'), limit(1)));
  if (!existingGurus.empty) {
    throw new Error('Data guru/siswa sudah tersedia di Firestore.');
  }

  await seedDefaultCurriculumAndClassesOnce();
  const [kelases, masters] = await Promise.all([fetchKelasList(), fetchMasterHafalanList()]);

  const k1a = kelases.find((k) => k.nama_kelas === '1A') || kelases[0];
  const k3a = kelases.find((k) => k.nama_kelas === '3A') || kelases[0];
  const k5a = kelases.find((k) => k.nama_kelas === '5A') || kelases[0];
  const k6a = kelases.find((k) => k.nama_kelas === '6A') || kelases[0];

  const batch = writeBatch(db);
  const g1Id = 'guru_yusuf';
  const g2Id = 'guru_aminah';
  const g1Nama = 'Ustadz Muhammad Yusuf, S.Pd.I';
  const g2Nama = 'Ustadzah Siti Aminah, S.Pd.I';

  batch.set(doc(db, 'guru', g1Id), {
    id: g1Id,
    nip: '198704122015031002',
    nama: g1Nama,
    no_hp: '081234567801',
    email: 'yusuf@misyuriyah.sch.id',
    spesialisasi: 'Tahfidz Juz 30 & Fashohati',
    aktif: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'guru', g2Id), {
    id: g2Id,
    nip: '199008192018022004',
    nama: g2Nama,
    no_hp: '081234567802',
    email: 'aminah@misyuriyah.sch.id',
    spesialisasi: "Tahfidz Al-Qur'an Juz 30",
    aktif: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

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

  for (const s of sampleSiswas) {
    batch.set(doc(db, 'siswa', s.id), {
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
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const m1 = masters[0];
  const m2 = masters[1] || masters[0];
  if (m1) {
    batch.set(doc(db, 'target_hafalan', 'tgt_sample_1'), {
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
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'setoran_sekolah', 'set_sample_1'), {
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
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'laporan_rumah', 'lap_sample_1'), {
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
      audio_mime: null,
      audio_size: null,
      audio_durasi: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  await batch.commit();
  await writeActivityLog({
    user: actor,
    aksi: 'MUAT_DATA_CONTOH',
    entitas: 'system',
    detail: 'Memuat 2 guru tahfidz dan 4 siswa contoh ke Firestore',
  });
  return { guruCount: 2, siswaCount: 4 };
}
