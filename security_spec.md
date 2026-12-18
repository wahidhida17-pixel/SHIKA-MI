# SIKHA MI — Firestore Security Specification

## 1. Data Invariants
1. **Default-Deny Catch-All**: Semua path yang tidak didefinisikan secara eksplisit ditolak (`allow read, write: if false;`).
2. **Verified Email Identity**: Semua operasi tulis dan baca terautentikasi mewajibkan `request.auth != null && request.auth.token.email_verified == true`.
3. **Bootstrapped Admin & Zero Self-Escalation**: Hanya email terverifikasi `wahidhida17@gmail.com` atau akun dengan dokumen `/users/{uid}` berstatus `aktif == true && role == 'ADMIN'` yang memiliki hak penuh `isAdmin()`. Pengguna non-admin yang mendaftar mandiri tanpa undangan hanya dapat membuat dokumen `/users/{uid}` dengan `role == 'SISWA'` dan `aktif == false`.
4. **Invite Integrity**: Undangan peran pada `/user_invites/{inviteId}` hanya dapat dibuat/diubah oleh Admin. Pengguna hanya dapat mengklaim undangan yang `email`-nya cocok persis dengan `request.auth.token.email` terverifikasi dan hanya boleh mengisi `claimed_uid == request.auth.uid`.
5. **Relational & RBAC Scoping**:
   - `SISWA` hanya boleh membaca dan membuat laporan untuk `siswa_id` miliknya sendiri.
   - `GURU` hanya boleh membaca/menilai/menginput setoran & target untuk siswa dengan `guru_tahfidz_id` sesuai `guru_id` miliknya.
   - `SISWA` tidak dapat membuat/mengubah `setoran_sekolah`, `target_hafalan`, `master_hafalan`, `kelas`, `guru`, atau `pengaturan`.
6. **Evaluation Isolation & Terminal State Locking**:
   - Saat `laporan_rumah` dibuat oleh siswa, `status_evaluasi` wajib `'Belum dievaluasi'`, `nilai_evaluasi == null`, dan `dievaluasi_oleh == null`.
   - Siswa dilarang mengubah `status_evaluasi`, `nilai_evaluasi`, `catatan_guru`, atau `dievaluasi_oleh`.
   - Setelah `status_evaluasi == 'Sudah dievaluasi'`, siswa dilarang mengubah atau menghapus laporan tersebut.
7. **PII Isolation**: Koleksi `users`, `user_invites`, `guru`, dan `siswa` membatasi akses `get` dan `list` secara ketat ke pemilik, pembimbing resmi, atau Admin (tidak ada blanket `isSignedIn()`).
8. **Temporal & Key Integrity**: Semua `createdAt` dan `updatedAt` divalidasi terhadap `request.time`. Seluruh field pada `create` wajib memenuhi `hasAll` dan `hasOnly`; setiap `update` menggunakan `affectedKeys().hasOnly(...)` dan membungkus fungsi `isValid[Entity]()`.
9. **ID Poisoning Guard**: Seluruh parameter path ID divalidasi dengan `isValidId(id)` (`^[a-zA-Z0-9_-]+$`, panjang <= 128) dan setiap string divalidasi batas `.size()`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unverified Admin Email Spoof**: Login token `email: "wahidhida17@gmail.com"`, `email_verified: false` mencoba menulis `/pengaturan/app_config` -> `PERMISSION_DENIED`.
2. **Self-Privilege Escalation on Signup**: Pengguna biasa membuat `/users/{uid}` dengan `role: "ADMIN", aktif: true` -> `PERMISSION_DENIED`.
3. **Role Mutation via Profile Update**: Guru mengubah field `role: "ADMIN"` atau `siswa_id` pada `/users/{uid}` miliknya -> `PERMISSION_DENIED`.
4. **Shadow/Ghost Field Injection**: Menulis `/laporan_rumah/{id}` dengan tambahan field gelap `isVerified: true` -> `PERMISSION_DENIED`.
5. **Student Self-Evaluation Bypass**: Siswa membuat `/laporan_rumah/{id}` dengan `status_evaluasi: "Sudah dievaluasi", nilai_evaluasi: 100` -> `PERMISSION_DENIED`.
6. **Student Modifying Teacher Grade**: Siswa memanggil `update` pada `/laporan_rumah/{id}` dengan `catatan_guru: "Lulus"` -> `PERMISSION_DENIED`.
7. **Terminal State Violation**: Siswa menghapus atau mengedit `/laporan_rumah/{id}` yang sudah berstatus `"Sudah dievaluasi"` -> `PERMISSION_DENIED`.
8. **Cross-Student Data Scraping**: Siswa A melakukan query `list` pada `/laporan_rumah` tanpa filter `siswa_id == siswaA` -> `PERMISSION_DENIED`.
9. **Cross-Teacher Unauthorized Grading**: Guru A mengevaluasi `/laporan_rumah/{id}` milik siswa binaan Guru B -> `PERMISSION_DENIED`.
10. **Orphaned Reference Write**: Guru membuat `/setoran_sekolah/{id}` dengan `siswa_id: "non_existent_id"` -> `PERMISSION_DENIED`.
11. **Path ID Poisoning**: Menulis dokumen dengan ID sepanjang 500 karakter atau karakter `../admin` -> `PERMISSION_DENIED`.
12. **Client Timestamp Tampering & Log Mutation**: Membuat `/laporan_rumah/{id}` dengan `createdAt` palsu di masa depan, atau mencoba `update`/`delete` pada `/log_aktivitas/{id}` -> `PERMISSION_DENIED`.
