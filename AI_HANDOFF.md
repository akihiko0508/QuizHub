# QuizHub — AI Handoff

> **Nama proyek:** QuizHub
> **Tujuan dokumen:** Serah terima konteks teknis dan produk kepada AI agent berikutnya.
> **Terakhir diperbarui:** 2026-12-06
> **Kondisi saat ditulis:** Aplikasi Next.js dengan autentikasi Supabase, quiz pilihan ganda, Classroom, analisis/generasi AI, progres murid, Quiz Puzzle, Flashcard mandiri, Hyper Runner, dan Arcade Quiz. Hyper Runner memakai attempt quiz pilihan ganda yang sama dan ditampilkan sebagai “Arcade Quiz” di Classroom; tipe internalnya tetap `hyper_runner`. Arcade Quiz memiliki bank khusus `arcade_quizzes`, form manual, dan generator AI dari file materi melalui Edge Function `generate-manual-quiz-questions`; Arcade meminta dua opsi dan membatasi soal AI hingga 140 karakter per pertanyaan dan 40 karakter per opsi, dengan posisi jawaban benar diacak. Edge Function versi 3 telah di-deploy dan diverifikasi aktif di `quizhub-staging` (berlabel production) pada 2026-12-06 dengan persetujuan pengguna. Migration `20261206190000_create_arcade_quiz_bank.sql` juga telah diterapkan langsung ke target itu dengan persetujuan pengguna. Migration `20261218100000_add_hyper_runner_quiz.sql` pernah diterapkan langsung ke target itu pada 2026-12-06; migration batas dua opsi `20261219100000_limit_hyper_runner_to_two_options.sql` masih lokal dan belum diterapkan. Tabel ledger `supabase_migrations.schema_migrations` tidak ada di target; jangan jalankan `db push` tanpa rekonsiliasi migrasi terlebih dahulu. Worktree Git berisi banyak perubahan belum di-commit.
> **Peringatan kesegaran:** Cocokkan seluruh catatan dengan repository, Supabase, dan Git terbaru sebelum bertindak. Status migrasi remote tidak selaras dengan catatan migration CLI; jangan menjalankan `db push` secara membabi buta.
> **Perubahan terbaru:** Attempt Arcade tersimpan terpisah, skornya dihitung melalui RPC, rincian hasil dapat dibuka dari Progres Saya, dan analisis AI memakai persetujuan opsional. Migration `20261220100000_arcade_quiz_attempts.sql` diterapkan langsung ke `quizhub-staging` setelah persetujuan; function `analyze-classroom-results` versi 11 aktif. Ledger migrasi tetap tidak tersedia di target, jadi jangan jalankan `db push` tanpa rekonsiliasi.

Dokumen ini sengaja tidak berisi nilai API key, password, token, secret, atau isi file environment. Nilai environment lokal tidak diperiksa.

## 1. Identitas dan gambaran proyek

QuizHub adalah platform belajar interaktif berbasis web. Tujuannya membuat pembuatan quiz, latihan mandiri, pembelajaran dalam kelas, dan peninjauan hasil berada dalam satu alur.

### Pengguna dan kebutuhan

- **Murid:** membuat atau mengikuti quiz, mengerjakan quiz mandiri maupun tugas Classroom, melihat hasil dan progres, serta meminta analisis pembelajaran AI.
- **Guru:** membuat Classroom, mengundang murid, mengelola anggota, menyiapkan quiz, menjalankan sesi quiz, dan meninjau hasil kelas.
- **Pemilik quiz:** membuat quiz pilihan ganda atau Puzzle, termasuk menyusun soal dari materi sumber.

Tidak ditemukan spesifikasi produk yang lebih rinci tentang sekolah/jenjang, monetisasi, atau fitur masa depan selain yang disebut dalam repo dan percakapan yang tersedia. Jangan mengarang keputusan produk tersebut.

### Alur utama

1. Pengguna mendaftar atau masuk dengan email/password atau Google.
2. Dari dashboard, pengguna memilih **Belajar Mandiri**, **Classroom**, atau **Progres Saya**.
   Tombol **Kembali** mengikuti browser history, serta mundur melalui langkah
   internal Arcade; tombol **Home** adalah tujuan langsung terpisah dan
   disembunyikan saat sudah di dashboard.
3. Quiz mandiri dapat dibuat manual atau dibantu AI dari dokumen. Soal AI masuk ke editor untuk ditinjau sebelum disimpan.
4. Quiz dapat dikerjakan dengan timer yang tersimpan di server. Jawaban disimpan per attempt; skor dihitung server-side.
5. Di Classroom, guru membuat kelas dan membagikan kode undangan enam digit. Guru menugaskan quiz, menyimpan tugas sebagai draft, memulai/mengakhiri sesi, lalu meninjau laporan.
6. Setelah quiz selesai, murid dapat melihat hasil dan meminta analisis AI sesuai alur persetujuan di UI. Progres menggabungkan hasil quiz mandiri dan Classroom.
7. Dalam Quiz Puzzle, setiap soal memiliki gambar tersendiri. Murid menyusun dan memutar kepingan; soal/jawaban baru dibuka setelah puzzle selesai.
8. Flashcard hanya tersedia di Belajar Mandiri. Pertanyaan dan jawaban benar diambil dari quiz individu milik pengguna; Classroom tidak menyediakan atau mengakses Flashcard.

### Konsep dan keputusan produk yang sudah ditetapkan

- Quiz Puzzle tetap menggunakan soal pilihan ganda dan sistem timer/attempt yang sudah ada.
- Kartu gambar Puzzle dirender lokal dari teks soal ketika quiz disimpan. Pembuatan kartu tidak memakai Gemini atau unggahan gambar manual; generator soal dari sumber materi tetap menggunakan AI secara terpisah.
- Grid puzzle diacak antara 2×2, 2×3, dan 3×3. Kepingan dapat diseret dan diputar 90 derajat.
- Quiz Puzzle dapat dibuat untuk Belajar Mandiri atau langsung untuk Classroom.
- File materi untuk generator soal saat ini dibatasi 4 MB. Upload tanpa batas belum didukung; alur saat ini mengirim Base64 melalui Edge Function. File lebih besar memerlukan pendekatan upload terpisah, misalnya Gemini Files API.
- Soal yang dibuat AI dapat ditinjau/diedit, lalu soal manual dapat ditambahkan setelahnya.

## 2. Teknologi dan struktur

### Stack dan cara penggunaannya

| Area | Teknologi | Penggunaan |
|---|---|---|
| Web | Next.js 16 App Router, React 19, TypeScript strict | Route halaman berada di `src/app`; sebagian halaman memakai Server Components untuk autentikasi/data, interaksi editor dan quiz memakai Client Components. |
| Styling | Tailwind CSS 4 dan CSS kustom | Tailwind diimpor dari `src/app/globals.css`; aturan visual utama memakai variabel CSS dan komponen/class kustom. |
| Auth/backend/database | Supabase Auth, PostgreSQL, PostgREST RPC, RLS | Browser/server memakai klien Supabase SSR. Hak akses utama ditetapkan di database, bukan hanya UI. |
| File dan gambar | Supabase Storage | Gambar Classroom dan kartu teks Puzzle disimpan di bucket privat dengan kebijakan akses. Kartu Puzzle dibuat lokal di browser. |
| Backend terkelola | Supabase Edge Functions (Deno) | Menangani join Classroom, generasi soal, dan analisis hasil. Function ilustrasi Puzzle lama masih aktif, tetapi tidak dipanggil UI saat ini. |
| AI | Google Gemini | Dipanggil dari Edge Functions untuk generasi soal dan analisis; kartu Puzzle tidak menggunakan Gemini. Secret tetap server-side. |
| Ekstraksi dokumen | `fflate` | Membaca konten XML dari DOCX/PPTX; PDF/TXT/Markdown diproses di Edge Function sesuai format. |
| Pemeriksaan | ESLint, TypeScript, Deno test/check | `package.json` tidak memiliki script `test`; tes backend dijalankan dengan Deno. |

Dependency utama tercantum di [package.json](./package.json): `next`, `react`, `react-dom`, `@supabase/ssr`, `@supabase/supabase-js`, `fflate`, `tailwindcss`, `@tailwindcss/turbopack`, ESLint, TypeScript, dan Supabase CLI.

### Arsitektur aplikasi

- Route yang membutuhkan login memanggil `requireAuthenticatedClaims()` dari [guards.ts](./src/lib/auth/guards.ts). Halaman dashboard menggunakan Suspense/loading saat memuat.
- [proxy.ts](./src/proxy.ts) memanggil [update-session.ts](./src/lib/supabase/update-session.ts) untuk memperbarui cookie sesi Supabase.
- [server.ts](./src/lib/supabase/server.ts) membuat klien server dengan cookie Next.js; [client.ts](./src/lib/supabase/client.ts) membuat klien browser.
- UI mengakses data lewat RPC Supabase dan query yang dilindungi RLS. RPC penting menggunakan `SECURITY DEFINER`, `search_path` yang dikunci, dan grant eksplisit.
- Edge Functions dikonfigurasi dengan `verify_jwt = true` di [config.toml](./supabase/config.toml). Fungsi yang perlu bertindak atas nama pengguna meneruskan access token ke Supabase; service-role hanya untuk kebutuhan server seperti join Classroom.
- CSS global mendefinisikan palet utama: paper `#f7f5ef`, ink `#171717`, muted `#65635e`, purple `#6154e8`, dan lime `#d3f36b`. Gaya mengarah ke modern/minimal dengan aksen neobrutalism (outline dan shadow tegas).
- [next.config.ts](./next.config.ts) memakai `cacheComponents`, partial prefetching, dan loader Tailwind Turbopack. Versi Next.js ini bukan versi lama; baca dokumentasi yang terpasang di `node_modules/next/dist/docs/` sebelum perubahan Next.

### Folder dan file utama

| Lokasi | Fungsi |
|---|---|
| [src/app/](./src/app/) | Halaman App Router: auth, dashboard, quiz, Classroom, laporan, dan progres. |
| [src/components/](./src/components/) | UI reusable untuk autentikasi, workspace quiz/Classroom, attempt, laporan, navigasi, dan puzzle. |
| [src/lib/supabase/](./src/lib/supabase/) | Pembuatan klien Supabase, konfigurasi, URL situs, dan refresh sesi. |
| [src/lib/auth/](./src/lib/auth/) | Guard autentikasi halaman. |
| [src/lib/puzzle/](./src/lib/puzzle/) | Geometri/layout puzzle dan validasi layout lokal. |
| [supabase/migrations/](./supabase/migrations/) | Seluruh perubahan database/RLS/RPC/trigger/Storage dalam urutan timestamp nama file. |
| [supabase/functions/](./supabase/functions/) | Edge Functions Deno, helper parsing/analisis, serta tes. |
| [public/](./public/) | Aset publik statis. |

### Route yang ditemukan

- `/` redirects to `/dashboard`.
- `/login`, `/register`, `/forgot-password`, `/reset-password`, `/auth/callback` autentikasi.
- `/dashboard` menu Belajar Mandiri.
- `/dashboard/quiz-pilihan-ganda` editor/daftar quiz pilihan ganda.
- `/dashboard/quiz-pilihan-ganda/[quizId]` detail/mulai quiz.
- `/dashboard/quiz-pilihan-ganda/sesi/[attemptId]` attempt dan hasil.
- `/dashboard/quiz-puzzle` editor/daftar Quiz Puzzle mandiri.
- `/dashboard/quiz-flashcard` sesi belajar Flashcard dari quiz individu.
- `/dashboard/classroom`, `/dashboard/classroom/[classroomId]` daftar/detail Classroom.
- `/dashboard/classroom/[classroomId]/quiz-baru` builder quiz Classroom.
- `/dashboard/classroom/[classroomId]/quiz-puzzle` builder Puzzle Classroom.
- `/dashboard/classroom/[classroomId]/hasil/[assignmentId]` laporan assignment.
- `/dashboard/progres` progres murid.

### Environment dan cara menjalankan

Variabel yang diperlukan:

| Nama | Fungsi/lokasi |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | URL proyek Supabase; dibaca browser/server. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key Supabase untuk klien browser/server; jangan diganti service-role key. |
| `NEXT_PUBLIC_SITE_URL` | URL aplikasi untuk redirect auth, misalnya localhost saat development. |
| `GEMINI_API_KEY` | Secret Supabase Edge Functions untuk permintaan Gemini. |
| `GEMINI_MODEL` | Secret opsional untuk model generasi teks; default terlihat di source/README. |
| `GEMINI_IMAGE_MODEL` | Secret opsional yang hanya dipakai function ilustrasi Puzzle legacy yang masih ter-deploy. |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | Environment runtime Edge Functions. |
| `SUPABASE_SERVICE_ROLE_KEY` | Secret server-side untuk operasi join Classroom yang membutuhkan service role. Jangan pernah dipakai di browser. |
| `JOIN_CLASSROOM_ALLOWED_ORIGINS` | Allowlist origin CORS untuk fungsi join Classroom. |

Jangan menaruh secret Gemini/service-role di `NEXT_PUBLIC_*`, browser code, dokumentasi, atau Git. File `.env.local` dan `.env.local.main-backup` ditemukan di root; isinya tidak dibaca. `.gitignore` mengabaikan `.env*`, tetapi tetap pastikan file backup tidak dibagikan atau di-commit.

Langkah lokal:

```powershell
npm install
npm run dev
```

Buka `http://localhost:3000`; route root mengarahkan ke `/dashboard`. Untuk auth lokal, atur `NEXT_PUBLIC_SITE_URL` dan Redirect URLs/Site URL Supabase sesuai instruksi README; Google OAuth juga perlu callback URI pada provider Google. Autentikasi/dashboard memerlukan konfigurasi Supabase.

Perintah verifikasi yang tersedia:

```powershell
npm run lint
npx tsc --noEmit
npm run build
deno test supabase/functions
deno check supabase/functions/generate-puzzle-illustration/index.ts
```

## 3. Progress fitur

Status di bawah membedakan keberadaan implementasi dari verifikasi penggunaan. “Dilaporkan pemilik” berasal dari percakapan yang tersedia; fitur tersebut tidak otomatis dianggap lolos pengujian end-to-end saat dokumen dibuat.

| Fitur | Status | Implementasi dan bukti | Yang belum/patut diperiksa |
|---|---|---|---|
| Landing dan visual dasar | **Selesai** (frontend) | Landing tersedia di [page.tsx](./src/app/page.tsx); palet dan gaya berada di [globals.css](./src/app/globals.css). Build pernah lulus. | Belum ada audit visual responsif/aksesibilitas menyeluruh pada berbagai ukuran/perangkat. |
| Auth dan sign out | **Frontend selesai** | Email/password, Google OAuth, pendaftaran, reset password, callback dan sign out ada di [auth-form.tsx](./src/components/auth/auth-form.tsx), [callback/route.ts](./src/app/auth/callback/route.ts), dan [actions.ts](./src/app/auth/actions.ts). Tombol Keluar tersedia di header dashboard utama. Menu profil sementara dihapus setelah alur sesi browser bermasalah. | Verifikasi sign out menggunakan akun login setelah perubahan terakhir. |
| Quiz pilihan ganda manual | **Selesai** menurut laporan pemilik | Builder mendukung 1–50 soal, 2–6 pilihan, tepat satu jawaban benar; RPC menyimpan dan memvalidasi server-side. Attempt, timer, simpan jawaban, scoring dan hasil diimplementasikan. Pemilik sebelumnya melaporkan quiz manual dapat dianalisis. | Tidak diulang sebagai pengguna login saat investigasi dokumentasi ini. Pastikan migrasi database dan RLS proyek tetap cocok dengan source. |
| Generasi soal AI dari materi | **Selesai** menurut laporan pemilik | Edge Function menerima PDF/DOCX/PPTX/TXT/Markdown, memvalidasi file dan jumlah soal, lalu memasukkan hasil ke editor. DOCX/PPTX diekstrak di `document.ts`. Tes ekstraksi Office lulus. | Batas saat ini 4 MB; bukan unlimited. Validasi end-to-end Gemini/kuota tidak dijalankan ulang. |
| Attempt, timer, dan analisis hasil | **Selesai** untuk alur yang pernah dilaporkan | Attempt disimpan di backend; scoring terjadi server-side. Analisis memakai RPC bukti attempt milik pengguna dan Edge Function Gemini. Pemilik sebelumnya melaporkan analisis quiz manual berhasil setelah perbaikan format. | Uji ulang consent/opt-out, hasil quiz yang dibuat AI, timeout, dan respons Gemini pada akun test. Analisis bergantung pada secret/model dan kuota. |
| Classroom dan undangan | **Sebagian selesai** | Schema/RPC meliputi kelas, membership guru/murid, kode enam digit, join, rotasi kode, perubahan role, transfer owner, penghapusan, dan cleanup Storage. Join berjalan lewat Edge Function dengan service-role di server. | Jangan anggap semua aksi sudah diuji pada proyek aktif. Verifikasi batas akses guru/murid dan alur cleanup dengan akun test. |
| Assignment Classroom dan laporan | **Perlu diverifikasi** | Draft/active/closed, timer assignment, start/end sesi, hasil murid dan laporan per soal/opsi memiliki implementasi database dan UI. | Uji dua peran, beberapa murid, assignment Puzzle dan MCQ, status belum mulai/sedang/selesai, dan aturan lock quiz. |
| Progres murid | **Diimplementasikan** | `/dashboard/progres` memanggil `get_my_quiz_progress`; ringkasan menghitung jumlah selesai, rata-rata berbobot, nilai terbaik, serta maksimal 50 attempt terakhir dari quiz mandiri, Classroom, dan Arcade. Hasil Arcade membuka rincian jawaban tersimpan. | Migration Arcade diterapkan langsung ke target, tetapi tidak tercatat di ledger remote. Verifikasi pemilik attempt, progres, dan link hasil melalui akun test. |
| Quiz Puzzle | **Perlu diverifikasi end-to-end** | Builder membuat kartu PNG putih dari teks soal secara lokal saat menyimpan, lalu mengunggahnya ke bucket privat melalui Storage; tidak memanggil AI untuk ilustrasi. Panduan singkat tersedia di builder. Jigsaw drag/rotate/snap, gate soal, state lokal per attempt/soal, dan integrasi assignment tetap tersedia. RPC/kolom/bucket sudah diverifikasi sebelumnya. | Belum ada uji login end-to-end setelah perubahan kartu lokal pada alur simpan, solo, dan Classroom. Quiz lama tetap memakai gambar yang sudah tersimpan sampai diedit/disimpan ulang. |
| Arcade Quiz (runner 3D) | **Diimplementasikan; bank, attempt, dan analisis aktif remote** | Runner memakai Three.js di `/dashboard/arcade-quiz`. Bank dan form Arcade terpisah dari tabel quiz lain; form mendukung soal manual dan draft AI dari file materi. Hasil attempt dihitung server-side, menyimpan jawaban/kunci, ditampilkan sebagai rincian, dan masuk ke progres. Analisis AI memakai consent opsional dan RPC khusus pemilik. | Migration attempt diterapkan langsung ke `quizhub-staging` (berlabel production) dan tidak tercatat dalam ledger. Edge Function analisis v11 dan generator v3 aktif di target. Uji create→play→save→Progres Saya dan consent AI dengan akun test. |
| Flashcard mandiri | **Perlu diverifikasi** | `/dashboard/quiz-flashcard` mengambil quiz individu lewat RPC daftar MCQ/Puzzle, memuat pertanyaan dan jawaban benar melalui tabel dengan RLS pemilik, membalik kartu, menjadwalkan ulasan Sulit setelah satu kartu dan Sedang setelah dua kartu, serta merangkum progres dalam state sesi. Mode "Buat sendiri" memungkinkan kartu flashcard ad-hoc yang disimpan di state sesi. | Tidak ada penyimpanan rating; uji kepemilikan quiz, mode "Buat sendiri", validasi input, tambah/hapus kartu, dan layout mobile. |

### File terkait per fitur

- Editor dan generator bersama: [quiz-workspace.tsx](./src/components/quiz-workspace.tsx), [Quiz pilihan ganda](./src/app/dashboard/quiz-pilihan-ganda/page.tsx), [Quiz Puzzle](./src/app/dashboard/quiz-puzzle/page.tsx).
- Preferensi aplikasi dan navigasi dashboard: [app-preferences.tsx](./src/lib/app-preferences.tsx), [dashboard-navigation.tsx](./src/components/dashboard-navigation.tsx).
- Attempt, timer, hasil, analisis dan gate Puzzle: [quiz-attempt.tsx](./src/components/quiz-attempt.tsx), [quiz-start-button.tsx](./src/components/quiz-start-button.tsx).
- Flashcard: [flashcard-session.tsx](./src/components/flashcard-session.tsx), [scheduler.ts](./src/lib/flashcard/scheduler.ts), [quiz-flashcard/page.tsx](./src/app/dashboard/quiz-flashcard/page.tsx).
- Jigsaw: [jigsaw-puzzle.tsx](./src/components/jigsaw-puzzle.tsx), [jigsaw.ts](./src/lib/puzzle/jigsaw.ts).
- Classroom: [classroom-workspace.tsx](./src/components/classroom-workspace.tsx), [classroom-detail.tsx](./src/components/classroom-detail.tsx), [classroom-quiz-assignments.tsx](./src/components/classroom-quiz-assignments.tsx), [classroom-assignment-report.tsx](./src/components/classroom-assignment-report.tsx).
- Progres: [progres/page.tsx](./src/app/dashboard/progres/page.tsx).
- Navigasi: [dashboard-navigation.tsx](./src/components/dashboard-navigation.tsx), [quiz-menu.tsx](./src/components/quiz-menu.tsx).

## 4. Database dan backend

### Tabel dan relasi utama

| Tabel | Peran dan relasi |
|---|---|
| `auth.users` | Identitas yang dikelola Supabase Auth. |
| `public.profiles` | Profil aplikasi; `id` mereferensikan `auth.users.id` dengan cascade. Menyimpan nama tampilan (`display_name`) dan avatar. Trigger membuat profil saat akun dibuat. |
| `public.classrooms` | Kelas; `owner_id` mereferensikan profil guru. Menyimpan nama, deskripsi, path gambar, hash kode undangan dan status. |
| `public.classroom_members` | Join table kelas-pengguna dengan role `teacher`/`student`; primary key gabungan `(classroom_id, user_id)`. |
| `public.classroom_join_attempts` | Batas percobaan join per pengguna; akses langsung klien dicabut. |
| `public.classroom_storage_cleanup_jobs` | Outbox/job retry untuk penghapusan aset Classroom; dikelola fungsi backend. |
| `public.quizzes` | Quiz milik `profiles`; menyimpan judul, deskripsi, durasi, opsional `classroom_id`, dan `quiz_type` (`multiple_choice`/`puzzle`). |
| `public.quiz_questions` | Soal per quiz, berurutan; Puzzle menambahkan `puzzle_image_path`. |
| `public.quiz_options` | Pilihan per soal; satu jawaban benar divalidasi saat pembuatan. Unique `(id, question_id)` mendukung constraint jawaban. |
| `public.quiz_attempts` | Attempt per pengguna/quiz; menyimpan timer, waktu mulai/selesai, skor, total soal, timeout, dan opsional assignment. |
| `public.quiz_attempt_answers` | Jawaban per attempt dan soal; foreign key gabungan memastikan pilihan berasal dari soal yang sama. |
| `public.classroom_quiz_assignments` | Pengaitan quiz ke kelas oleh guru; status draft/active/closed, durasi, waktu mulai/akhir. |
| `storage.objects` / `storage.buckets` | Objek file. Migration membuat bucket privat `puzzle-illustrations`; kebijakan Storage mengatur akses gambar. |

### RLS, policies, triggers, dan fungsi

- RLS aktif pada profiles, classroom, quiz, attempt, assignment, dan tabel sensitif. Data quiz dibatasi ke pemilik atau konteks Classroom yang berhak.
- RPC `SECURITY DEFINER` menjadi batas operasi write penting. Fungsi menetapkan `search_path` dan grant ke role tertentu; validasi kepemilikan/role dilakukan di database.
- Profil: `handle_new_user()` dan `set_profile_updated_at()`; trigger pada insert `auth.users` dan update profil.
- Classroom: trigger update waktu, constraint trigger yang memastikan owner tetap guru, serta RPC untuk create/join/leave/list/remove/role/transfer/rotate/delete dan cleanup.
- Quiz: RPC pembuatan/list/edit/hapus quiz, begin/save/submit attempt, payload attempt, assignment, report, AI evidence, progress, dan Puzzle.
- Join Classroom: Edge Function `join-classroom` memakai service-role untuk RPC tepercaya, validasi sesi/origin, dan rate limit. Jangan memindahkan service-role ke frontend.
- Puzzle: gambar disimpan privat (PNG/JPEG/WebP, 5 MiB). Owner dan peserta attempt yang sesuai dapat membaca; upload memakai path user-scoped; delete menolak objek yang masih direferensikan soal.
- Gate Puzzle adalah UI/state lokal untuk kemajuan puzzle, bukan proteksi anti-cheat server-side. Jawaban tetap disimpan lewat RPC attempt.

### Migration lokal dan status remote

Terdapat 17 file migration lokal dalam daftar fitur utama:

1. `20261130220000_create_profiles.sql`
2. `20261201130000_create_classroom.sql`
3. `20261202160000_fix_join_classroom_conflict_ambiguity.sql`
4. `20261204100000_mvp_six_digit_classroom_invites.sql`
5. `20261205100000_create_manual_quizzes.sql`
6. `20261206100000_add_individual_quiz_attempts.sql`
7. `20261207100000_set_quiz_duration_during_creation.sql`
8. `20261208100000_manage_unused_manual_quizzes.sql`
9. `20261209100000_fix_manual_quiz_update_positions.sql`
10. `20261210100000_classroom_quiz_assignments.sql`
11. `20261211100000_classroom_quiz_results.sql`
12. `20261212100000_detailed_classroom_quiz_report.sql`
13. `20261213100000_allow_teacher_quiz_review.sql`
14. `20261214100000_classroom_scoped_quizzes.sql`
15. `20261215100000_student_quiz_ai_analysis.sql`
16. `20261216100000_student_quiz_progress.sql`
17. `20261217100000_quiz_puzzle.sql`
Migration Arcade `20261220100000_arcade_quiz_attempts.sql` dikelola terpisah di bagian Arcade di bawah.

Status penerapan yang diketahui dari pemeriksaan Supabase terakhir:

- CLI menunjuk ke proyek bernama `quizhub-staging`, tetapi menampilkan environment **production**. `.env.local` dan file link Supabase lokal menunjuk proyek yang sama; nilainya tidak ditulis di sini.
- Sebelum migration Puzzle diterapkan, `supabase migration list` menampilkan kolom remote kosong untuk semua migration lokal, walaupun beberapa tabel/RPC prasyarat sudah ada. Artinya ledger migration tidak menggambarkan schema aktual atau pernah dikelola di luar CLI.
- Migration Puzzle kemudian dijalankan langsung sebagai SQL file (bukan `supabase db push`). Query read-only sesudahnya mengonfirmasi kolom `quizzes.quiz_type`, RPC `list_my_puzzle_quizzes()`, dan bucket Puzzle tersedia.
- Karena dijalankan lewat query SQL langsung, **pencatatan version migration di ledger tidak dikonfirmasi**. Status remote historis untuk migration lama juga tidak dapat dipastikan dari daftar CLI. Jangan menjalankan `supabase db push` sebelum membandingkan schema/ledger dan merencanakan repair yang aman.
- Nama file migration Puzzle bertanggal 17 Desember 2026, sedangkan tanggal dokumen ini 5 Desember 2026. Periksa konvensi timestamp dan urutan sebelum menambah atau mengganti nama migration; jangan mengubah versi migration tanpa alasan.

### Edge Functions

| Function | Fungsi | Status remote terakhir |
|---|---|---|
| `join-classroom` | Join kelas dengan kode, validasi pengguna dan layanan RPC tepercaya. | Aktif; versi yang terlihat saat pemeriksaan: 8. |
| `generate-manual-quiz-questions` | Membaca materi dan meminta Gemini menyusun soal pilihan ganda. | Aktif; versi 2. |
| `analyze-classroom-results` | Mengambil bukti attempt milik pengguna lewat RPC, meminta Gemini membuat analisis terstruktur. | Aktif; versi 10. |
| `generate-puzzle-illustration` | Function legacy: meminta Gemini menghasilkan ilustrasi dan menyimpan gambar di bucket privat. UI aplikasi saat ini tidak memanggilnya. | Aktif; versi 1 pada pemeriksaan remote terakhir. Belum dihapus dari remote. |

Semua fungsi di atas memakai `verify_jwt = true`. Environment function juga menggunakan variabel bawaan/secret Supabase, termasuk `SUPABASE_URL`, `SUPABASE_ANON_KEY`, dan untuk join `SUPABASE_SERVICE_ROLE_KEY`. Secret tidak boleh ditulis di dokumentasi atau browser.

### Keamanan credential yang perlu ditangani

Dalam percakapan terdahulu, pemilik menempelkan kunci Gemini. Pemeriksaan daftar secret menunjukkan ada entri yang **namanya tampak berisi kunci yang terekspos**; nilai aslinya tidak ditulis di dokumen ini. Rotasi/revoke kunci tersebut, hapus entri salah nama melalui Supabase Dashboard, lalu perbarui secret `GEMINI_API_KEY` dengan nilai baru. Isi secret yang benar belum diverifikasi. Jangan meminta pemilik mengirim secret di chat.

## 5. Riwayat dan keputusan yang diketahui

### Git dan riwayat commit

- Branch saat diperiksa: `master`.
- Dua commit yang terlihat: `d11c459 Initial QuizHub foundation` dan `ebe108d Implement Supabase authentication and user profiles`.
- Implementasi Classroom, quiz, AI, progres, dan Puzzle terlihat sebagai perubahan lokal yang belum tercermin di commit tersebut. `git status` menunjukkan banyak file modified/untracked; jangan menghapus atau menimpa perubahan itu.
- Histori commit saja tidak menjelaskan seluruh diskusi/keputusan. Catatan berikut berasal dari kode, README, dan ringkasan percakapan yang tersedia; detail di luar itu belum diketahui.

### Keputusan dan masalah sebelumnya

- Fitur dibangun bertahap: fondasi Next.js, autentikasi/profil, Classroom, builder dan attempt MCQ, AI generation, analisis hasil, progres, lalu Puzzle.
- AI-generated questions harus masuk ke editor yang sama agar bisa ditinjau/diedit; soal manual dapat dilanjutkan setelah soal AI. Pemilik sebelumnya melaporkan bug penyimpanan tanpa soal manual telah diperbaiki.
- Analisis pernah gagal karena output AI tidak cocok format dan kemudian dilaporkan aman setelah perbaikan. Jangan mengganti schema output tanpa menyesuaikan validasi/UI dan tes.
- Source file limit pernah dinaikkan; saat ini tetap dibatasi 4 MB karena payload Base64. Jangan menjanjikan unlimited upload tanpa desain upload yang berbeda.
- Screenshot terakhir sebelum dokumentasi menunjukkan Puzzle gagal memanggil Edge Function dan daftar quiz Puzzle gagal dimuat. Pemeriksaan read-only menemukan RPC/kolom/bucket dan Edge Function belum tersedia; setelah mendapat persetujuan pengguna, migration Puzzle diterapkan dan function dideploy. Verifikasi remote setelahnya menunjukkan objek Puzzle tersedia dan function aktif. Penggunaan penuh setelah perbaikan belum dikonfirmasi pemilik.
- Sebelumnya SQL pernah gagal dengan pesan fungsi analisis sudah ada. Selalu periksa migration/schema state sebelum mengeksekusi ulang SQL; jangan menganggap SQL Editor aman untuk paste ulang migration non-idempotent.
- Hydration mismatch pernah terlihat ketika dev server memuat perubahan mode Puzzle; dugaan saat itu server development stale. Belum ada bukti reproduksi atau konfirmasi setelah restart server.
- Jangan mengulang pembuatan fitur yang sudah ada atau membangun ulang proyek dari nol.

## 6. Preferensi pemilik proyek

- Ingin aplikasi benar-benar bekerja, bukan hanya UI.
- Kerja efektif; hindari mengulang pemeriksaan yang sama tanpa alasan, overengineering, dan fitur yang belum diminta.
- Prioritaskan fitur inti dan jangan mengubah sistem yang berjalan baik tanpa alasan jelas.
- AI agent diharapkan aktif memeriksa kode, mengimplementasikan perubahan yang diminta, dan menguji hasilnya.
- Jika pemilik perlu bertindak, beri langkah bertahap dan perintah siap salin; untuk Dashboard, sebutkan menu dan langkah yang jelas.
- Jelaskan istilah teknis dan alasan perubahan penting. Jangan mengklaim berhasil tanpa verifikasi.
- Diskusikan keputusan besar atau ambigu sebelum mengubah konsep aplikasi.
- Desain yang diinginkan: modern, minimalis, bersih, responsif, konsisten; hindari tampilan spreadsheet/poster. Gunakan palet yang sudah ada.

## 7. Roadmap berdasarkan prioritas

### P0 — keamanan dan konsistensi backend

- [ ] **Rotasi kunci Gemini yang terekspos dan bereskan secret salah nama.** Perlu karena credential pernah muncul di percakapan dan entri secret bernama mencurigakan ditemukan. Pemilik harus melakukan rotasi di penyedia Gemini dan mengelola secret di Supabase Dashboard; jangan mengirim nilai baru di chat. Selesai bila kunci lama dicabut, entri salah nama dihapus, secret `GEMINI_API_KEY` baru tersimpan, dan fungsi AI mengembalikan respons valid.
- [ ] **Rekonsiliasi migration ledger tanpa replay migration.** Audit karena daftar migration remote tidak menunjukkan versi yang sudah ada, padahal schema lama tersedia; Puzzle diterapkan lewat direct SQL. Jangan jalankan `db push` dahulu. Bandingkan schema remote dengan semua migration, putuskan migration mana yang benar-benar sudah diterapkan, lalu rencanakan repair ledger dengan persetujuan pemilik. Selesai bila `migration list` mencerminkan schema aktual dan rencana deployment berikutnya aman.
- [ ] **Pastikan target remote benar sebelum perubahan berikutnya.** CLI menyebut `quizhub-staging` tetapi environment `production`; konfirmasi dampak sebelum SQL/deploy lain. Perubahan remote selalu memerlukan persetujuan eksplisit.

### P1 — verifikasi alur yang sudah dibuat

- [ ] **Uji Puzzle sebagai pengguna login.** Upload gambar dan generate AI pada quiz terpisah; simpan; mulai attempt solo dan Classroom; seret/putar kepingan; pastikan soal terkunci sampai selesai, jawaban tersimpan, timer tetap benar, refresh memulihkan progress, submit dan analisis berjalan. Periksa akses gambar oleh pemilik/peserta dan penolakan akses user lain.
- [ ] **Regresi auth, MCQ, AI, Classroom, assignment, report, dan progress.** Gunakan akun guru dan murid terpisah; verifikasi role, status draft/active/closed, timer, score dan ownership. Selesai bila UI serta RPC remote cocok dengan kontrak di source.
- [ ] **Reproduksi hydration mismatch bila masih terjadi.** Restart dev server setelah build; uji sesi login dan rute Puzzle. Jangan ubah markup berdasarkan dugaan tanpa reproduksi.

### P2 — kualitas dan operasi

- [ ] Audit responsivitas dan aksesibilitas keyboard/fokus untuk dashboard, editor, jigsaw, Classroom report, dan auth.
- [ ] Pastikan `.env.local` dan `.env.local.main-backup` tetap lokal/di-ignore, tidak masuk commit atau artifact; file backup belum diperiksa isinya.
- [ ] Pastikan README dan dokumentasi deployment sesuai migration status terkini setelah rekonsiliasi ledger.
- [ ] Tambahkan/pertahankan tes terarah ketika memperbaiki bug baru; saat ini tidak ada script `npm test`.

### P3 — ekspansi produk

- [ ] Jenis quiz tambahan belum dispesifikasikan. Tanyakan kebutuhan dan mekanik sebelum mengusulkan tabel/fitur baru.
- [ ] File materi di atas 4 MB memerlukan pendekatan upload terpisah; prioritaskan hanya jika pemilik mengonfirmasi kebutuhan dan rancangan layanan.

## 8. Kondisi terakhir dan hal tertunda

- Perubahan lokal terbaru: implementasi awal Flashcard mandiri dari data quiz yang sudah ada, dengan antrean ulasan rating lokal dan ringkasan sesi; belum ada perubahan database. **Tambahan terbaru:** mode "Buat sendiri" di Flashcard untuk membuat kartu ad-hoc (pertanyaan+jawaban) dengan input di atas preview kartu dan daftar kartu yang dapat dihapus; kartu disimpan di state lokal. Tes scheduler baru ditambahkan dan belum diuji melalui akun login. Builder Puzzle membuat kartu teks PNG dengan Canvas, menyimpan ke bucket privat yang sama, dan menampilkan panduan singkat. Migration `20261205221727_grant_classroom_status_for_storage_policy.sql` menambahkan izin baca kolom `classrooms.status` untuk role `authenticated`, yang dibutuhkan kebijakan Storage Classroom.
- Grant tersebut diterapkan langsung melalui `supabase db query` ke `quizhub-staging` (berlabel **production**); verifikasi `has_column_privilege` mengembalikan `true`. Query langsung tidak mencatat migration ke ledger. Ledger remote masih diketahui tidak selaras; jangan menjalankan `db push` tanpa rekonsiliasi terlebih dahulu.
- Remote target yang diperiksa adalah `quizhub-staging`, berlabel **production** oleh Supabase CLI.
- Semua empat Edge Functions yang dicantumkan di atas terlihat aktif saat pemeriksaan terakhir. Warning Docker tidak aktif muncul saat deployment, tetapi upload function berhasil.
- Perubahan Puzzle lokal sudah melewati ESLint, `npx tsc --noEmit`, dan `npm run build`. Tes Deno (`deno test supabase/functions`) lulus; validasi visual/browser dan alur autentikasi belum dilakukan untuk perubahan kartu lokal.
- Belum diverifikasi: percobaan ulang upload/simpan Puzzle dengan akun login setelah grant; nilai/validitas secret Gemini; seluruh status migration remote; semua alur kelas/report/progress pada staging/production; reproduksi hydration mismatch.
- Worktree masih memiliki perubahan tracked dan banyak file untracked. HEAD belum berisi semua fitur tersebut. Periksa `git status` sebelum menyunting; jangan melakukan reset/checkout/clean untuk “merapikan”.
- Keputusan yang perlu pemilik: rotasi credential dan penghapusan entri salah nama, metode rekonsiliasi migration ledger, serta fitur quiz tambahan.

## 9. Panduan untuk AI agent berikutnya

1. Baca seluruh `AI_HANDOFF.md` sebelum mulai.
2. Periksa kondisi repository dan backend terbaru; dokumentasi ini dapat tertinggal.
3. Jalankan `git status --short` dan lindungi semua perubahan lokal yang belum di-commit.
4. Pelajari implementasi dan migrasi yang ada sebelum mengusulkan fitur baru.
5. Lanjutkan dari status terakhir; jangan membuat ulang proyek atau fitur yang sudah tersedia.
6. Prioritaskan credential/migration reconciliation dan verifikasi fitur yang sudah dibuat sebelum ekspansi.
7. Minta klarifikasi untuk perubahan besar dan persetujuan eksplisit sebelum operasi remote, migration, deploy, atau perubahan credential.
8. Jangan membaca/menyalin secret ke output atau dokumentasi. Jangan meminta secret melalui chat.
9. Setelah perubahan besar, perbarui `AI_HANDOFF.md` berdasarkan bukti baru: status tests, migration, deployment, keputusan, dan pekerjaan yang tersisa.
