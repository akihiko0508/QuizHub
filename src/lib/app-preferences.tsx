"use client";

import {
  cloneElement,
  createContext,
  isValidElement,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";

export type AppTheme = "light" | "dark";
export type AppLocale = "id" | "en";

type AppPreferencesValue = {
  theme: AppTheme;
  locale: AppLocale;
  setTheme: (theme: AppTheme) => void;
  setLocale: (locale: AppLocale) => void;
  t: (text: string) => string;
};

const translations: Record<string, string> = {
  "PILIH KEGIATAN": "CHOOSE AN ACTIVITY",
  "Mau belajar apa hari ini?": "What would you like to learn today?",
  "Semua aktivitas belajar akan kamu temukan dari sini.":
    "Find all your learning activities here.",
  "Quiz Pilihan Ganda": "Multiple Choice Quiz",
  "Buat dan kelola quiz pilihan ganda.":
    "Create and manage multiple-choice quizzes.",
  "Quiz Puzzle": "Puzzle Quiz",
  "Susun ilustrasi untuk membuka soal pilihan ganda.":
    "Complete the puzzle to reveal a multiple-choice question.",
  "Arcade Quiz": "Arcade Quiz",
  "Berlari dan pilih gerbang jawaban yang tepat.":
    "Run and choose the correct answer gate.",
  Flashcard: "Flashcards",
  "Ulangi materi dan pantau pemahamanmu.":
    "Review material and track your understanding.",
  "Belajar Mandiri": "Independent Study",
  Classroom: "Classroom",
  "Progres Saya": "My Progress",
  Home: "Home",
  Kembali: "Back",
  "Profil": "Profile",
  "Pengaturan": "Settings",
  "Nama lengkap": "Full name",
  "Nama panggilan": "Nickname",
  "Foto profil": "Profile photo",
  "Simpan perubahan": "Save changes",
  "Sedang menyimpan...": "Saving...",
  "Pilih foto": "Choose photo",
  "Gunakan foto JPG, PNG, atau WebP (maks. 5 MB).":
    "Use a JPG, PNG, or WebP image (max. 5 MB).",
  "Tampilan": "Appearance",
  "Mode terang": "Light mode",
  "Mode gelap": "Dark mode",
  Bahasa: "Language",
  "Bahasa Indonesia": "Indonesian",
  "Bahasa Inggris": "English",
  "Keluar": "Sign out",
  "Keluar dari akun": "Sign out",
  "Pengaturan berhasil disimpan.": "Settings saved.",
  "Profil berhasil diperbarui.": "Profile updated.",
  "Nama lengkap wajib diisi.": "Full name is required.",
  "Nama panggilan wajib diisi.": "A nickname is required.",
  "Foto harus berukuran maksimal 5 MB.":
    "The image must be no larger than 5 MB.",
  "Gunakan file JPG, PNG, atau WebP.":
    "Choose a JPG, PNG, or WebP file.",
  "Kembali ke halaman sebelumnya": "Go back to the previous page",
  "Beranda": "Home",
  "+ Buat Arcade Quiz khusus Classroom": "+ Create a Classroom Arcade Quiz",
  "+ Buat quiz baru khusus Classroom": "+ Create a new Classroom quiz",
  "+ Buat quiz Puzzle khusus Classroom": "+ Create a Classroom Puzzle Quiz",
  "+ Tambah kartu": "+ Add card",
  "+ Tambah soal": "+ Add question",
  "Ada batas waktu": "Set a time limit",
  "AI sedang membaca materi dan menyusun draf soal Arcade...":
    "AI is reviewing your material and drafting Arcade questions...",
  "AI sedang membaca materi dan menyusun draf soal...":
    "AI is reviewing your material and drafting questions...",
  "AI sedang menyiapkan ringkasan dan saran belajar untukmu...":
    "AI is preparing your learning summary and recommendations...",
  "Akhiri sesi": "End session",
  "Akhiri sesi dan lihat ringkasan": "End session and view summary",
  "ANALISIS HASIL BELAJAR": "LEARNING ANALYSIS",
  "ANALISIS SOAL": "QUESTION ANALYSIS",
  "Analisis menggunakan soal, jawaban yang kamu pilih, kunci jawaban, dan skor. Data nama serta akun tidak dikirim ke Google Gemini.":
    "The analysis uses the questions, your answers, the answer key, and your score. Your name and account details are not sent to Google Gemini.",
  "Anggota classroom": "Class members",
  "Arcade melatih kecepatan berpikir. Buat pertanyaan langsung dan pilihan jawaban singkat: maksimal 140 karakter untuk soal dan 40 karakter untuk tiap pilihan.":
    "Arcade trains quick thinking. Keep questions and answers concise: up to 140 characters per question and 40 characters per answer.",
  "Arcade Quiz menggunakan dua gerbang jawaban. Pilih quiz yang setiap soalnya memiliki tepat dua pilihan.":
    "Arcade Quiz uses two answer gates. Choose a quiz where every question has exactly two choices.",
  "Attempt masih aktif": "Attempt in progress",
  "Bagian yang bisa kamu pelajari lagi": "Topics to review",
  "Bagikan quiz": "Assign quiz",
  "Banyak hal": "So much to learn",
  "bertanya.": "ask.",
  "Banyak murid belum menguasai soal ini. Pertimbangkan mengulas kembali materi terkait.":
    "Many students have not mastered this question. Consider reviewing the related material.",
  "Bank ini khusus Arcade dan terpisah dari quiz pilihan ganda, Hyper Runner, Puzzle, maupun Classroom. Setiap soal memiliki dua pilihan.":
    "This question bank is exclusive to Arcade and separate from Multiple Choice, Hyper Runner, Puzzle, and Classroom quizzes. Every question has two choices.",
  "Belum ada anggota lain di classroom ini.": "There are no other members in this classroom yet.",
  "Belum ada classroom. Buat classroom atau masukkan kode undangan untuk bergabung.":
    "No classrooms yet. Create one or enter an invite code to join.",
  "Belum ada jawaban dipilih. Jawaban benar:": "No answer selected. Correct answer:",
  "Belum ada murid di classroom ini.": "There are no students in this classroom yet.",
  "Belum ada quiz di classroom ini.": "There are no quizzes in this classroom yet.",
  "Belum ada quiz untuk dimainkan": "No quizzes to play yet",
  "Belum ada quiz untuk dipelajari": "No quizzes to study yet",
  "Belum ada soal dalam laporan ini.": "There are no questions in this report.",
  "Belum mulai": "Not started",
  "Belum punya akun?": "Don't have an account?",
  "Buat analisis belajar AI setelah permainan selesai. Soal, jawaban, kunci, dan skor diproses Google Gemini; nama dan akun tidak dikirim.":
    "Generate an AI learning analysis after the game. Questions, answers, the answer key, and score are processed by Google Gemini; your name and account details are not sent.",
  "Buat analisis belajar AI setelah quiz selesai. Soal, jawaban, dan skor akan diproses Google Gemini; nama dan akun tidak dikirim.":
    "Generate an AI learning analysis after the quiz. Questions, answers, and score are processed by Google Gemini; your name and account details are not sent.",
  "Buat classroom": "Create classroom",
  "Buat kode undangan baru": "Create a new invite code",
  "Buat quiz": "Create quiz",
  "Buat quiz Arcade": "Create Arcade quiz",
  "Buat quiz baru": "Create a new quiz",
  "Buat quiz baru khusus Classroom atau pilih quiz dari Belajar Mandiri.":
    "Create a new Classroom quiz or choose one from Independent Study.",
  "Buat quiz khusus Arcade di sini. Setiap soal memiliki tepat dua pilihan jawaban.":
    "Create an Arcade-only quiz here. Every question has exactly two answer choices.",
  "Buat quiz pilihan ganda atau Puzzle di Belajar Mandiri terlebih dahulu.":
    "Create a Multiple Choice or Puzzle Quiz in Independent Study first.",
  "Buat sendiri": "Create your own",
  "Buka classroom": "Open classroom",
  "Buka Classroom untuk membagikan quiz": "Open Classroom to assign this quiz",
  "Buka review jawaban murid": "Open student answer review",
  "Cara Bermain": "How to play",
  "CARA MEMBUAT PUZZLE": "HOW TO CREATE A PUZZLE",
  "Classroom saya": "My classrooms",
  "Classroom tidak ditemukan atau akunmu bukan anggota kelas ini.":
    "Classroom not found, or your account is not a member of this class.",
  "Coba lagi": "Try again",
  "Coba lakukan": "Try this",
  "Coba simpan lagi": "Try saving again",
  "Dari quiz": "From quiz",
  "Deskripsi": "Description",
  "Dibuat otomatis": "GENERATED AUTOMATICALLY",
  "dijawab": "answered",
  "dimulai dari": "starting from",
  "Durasi": "Duration",
  "Durasi (menit)": "Duration (minutes)",
  "Durasi ini akan digunakan setiap kali quiz dikerjakan.":
    "This duration will be used each time the quiz is taken.",
  "Durasi pengerjaan": "Time limit",
  "Durasi untuk classroom ini": "Duration for this classroom",
  "Durasi:": "Duration:",
  "Edit": "Edit",
  "File materi": "Study material",
  "File sumber hanya dikirim untuk proses generate. Periksa dan edit semua draf sebelum menyimpan bank soal Arcade.":
    "The source file is only sent for generation. Review and edit every draft before saving it to the Arcade question bank.",
  "Flashcard hanya mengambil quiz milikmu di Belajar Mandiri.":
    "Flashcards only use your quizzes from Independent Study.",
  "Gabung classroom": "Join classroom",
  "Game belum berjalan. Tekan tombol mulai saat kamu sudah siap.":
    "The game has not started. Press Start when you are ready.",
  "Ganti quiz": "Change quiz",
  "Generate soal dengan AI": "Generate questions with AI",
  "Gunakan ← / A untuk kiri, → / D untuk kanan (swipe di HP). Tekan atau sentuh untuk mulai.":
    "Use ← / A for left and → / D for right (swipe on mobile). Press or tap to start.",
  "Gunakan pertanyaan yang singkat dan dapat dibaca sekilas.":
    "Use short questions that can be read at a glance.",
  "Hapus": "Delete",
  "Hapus draft": "Delete draft",
  "Hapus soal": "Delete question",
  "HASIL ARCADE QUIZ": "ARCADE QUIZ RESULTS",
  "Hasil belum tersimpan, jadi analisis AI belum tersedia.":
    "The result has not been saved, so AI analysis is not available yet.",
  "HASIL PENGERJAAN": "QUIZ RESULTS",
  "Hasilmu sedang disimpan ke Progres Saya.":
    "Your result is being saved to My Progress.",
  "Hindari soal paragraf panjang atau perhitungan rumit.":
    "Avoid long paragraph questions or complicated calculations.",
  "Ilustrasi puzzle untuk soal ini belum dapat dimuat. Muat ulang halaman atau hubungi guru.":
    "The puzzle illustration for this question could not be loaded. Refresh the page or contact your teacher.",
  "Ingat kata sandi?": "Remember your password?",
  "Jawaban": "Answer",
  "JAWABAN": "ANSWER",
  "Jawaban benar": "Correct answer",
  "Jawaban dan kunci jawaban untuk setiap soal ada di bawah.":
    "Your answers and the answer key for each question are below.",
  "Jawaban murid:": "Student's answer:",
  "Jawaban yang dipilih": "Selected answer",
  "Judul quiz": "Quiz title",
  "Jumlah soal": "Number of questions",
  "Kartu berikutnya tidak tersedia.": "The next card is unavailable.",
  "kartu · pertanyaan ada di sisi depan, jawaban benar di sisi belakang.":
    "cards · questions are on the front, correct answers are on the back.",
  "kartu sudah dinilai": "cards rated",
  "Kartu soal puzzle": "Puzzle question card",
  "Kembali ke pertanyaan": "Return to the question",
  "Ketuk untuk melihat jawaban": "Tap to reveal the answer",
  "Kode lengkap hanya ditampilkan saat dibuat. Bagikan kode ini kepada murid yang perlu bergabung.":
    "The full code is shown only when created. Share it with students who need to join.",
  "Kode lengkap hanya ditampilkan saat dibuat. Jika hilang, buat kode baru dari classroom; kode lama akan berhenti berlaku.":
    "The full code is shown only when created. If it is lost, create a new code from the classroom; the old code will stop working.",
  "Kode undangan": "Invite code",
  "KONTEN YANG KAMU BUAT": "YOUR CONTENT",
  "kosong": "empty",
  "Laki-laki": "Male",
  "Langkah belajar berikutnya": "Next steps for learning",
  "Lanjutkan": "Continue",
  "Lanjutkan dengan Google": "Continue with Google",
  "LAPORAN CLASSROOM": "CLASSROOM REPORT",
  "Lihat hasil": "View results",
  "Lihat Progres Saya": "View My Progress",
  "Lupa kata sandi?": "Forgot password?",
  "Mainkan kembali": "Play again",
  "Masuk": "Sign in",
  "Masukkan kode enam digit yang dibagikan oleh guru.":
    "Enter the six-digit code shared by your teacher.",
  "Materi yang perlu diperhatikan": "Topics that need attention",
  "Memuat akun...": "Loading account...",
  "Memuat classroom...": "Loading classrooms...",
  "Memuat daftar anggota...": "Loading members...",
  "Memuat daftar quiz...": "Loading quizzes...",
  "Memuat detail classroom...": "Loading classroom details...",
  "Memuat laporan hasil...": "Loading results report...",
  "Memuat quiz individu…": "Loading your quizzes…",
  "Memuat quiz...": "Loading quiz...",
  "Memuat sesi quiz...": "Loading quiz session...",
  "Menyiapkan kartu belajar…": "Preparing study cards…",
  "Menyiapkan potongan puzzle...": "Preparing puzzle pieces...",
  "Menyimpan hasil Arcade...": "Saving Arcade result...",
  "MODE PERMAINAN": "GAME MODE",
  "Muat daftar untuk melihat anggota classroom.":
    "Load the list to see classroom members.",
  "Muat ulang": "Reload",
  "Mudah": "Easy",
  "Mudah · dikuasai": "Easy · mastered",
  "Mulai belajar": "Start studying",
  "Mulai Berlari": "Start running",
  "Mulai game fullscreen": "Start fullscreen game",
  "Mulai ruang belajar baru dan bagikan kode enam digit ke murid.":
    "Start a new classroom and share its six-digit code with students.",
  "Mulai sesi": "Start session",
  "Mulai:": "Started:",
  "Murid belum membuka quiz": "Student has not opened the quiz",
  "Murid belum memiliki jawaban tersimpan.": "The student has no saved answers.",
  "Murid menyusun kepingan untuk membaca soal. Pilihan jawaban terbuka setelah puzzle selesai.":
    "Students arrange the pieces to read the question. Answer choices unlock when the puzzle is complete.",
  "Nama classroom": "Classroom name",
  "Nilai:": "Score:",
  "Notes: Cukup input soal nya aja, nanti kepingan puzzle akan kami buat secara otomatis":
    "Note: Just enter the question; we will create the puzzle pieces automatically.",
  "PDF, DOCX, PPTX, TXT, atau Markdown · maks. 4 MB":
    "PDF, DOCX, PPTX, TXT, or Markdown · max. 4 MB",
  "Penguasaan materi": "Mastery",
  "Penjelasan": "Explanation",
  "Perempuan": "Female",
  "Perlu diulang": "Needs review",
  "PERMAINAN DIJEDA": "GAME PAUSED",
  "Pertanyaan": "Question",
  "PERTANYAAN": "QUESTION",
  "Pertanyaan (maks. 140 karakter)": "Question (max. 140 characters)",
  "PESERTA KELAS": "CLASS MEMBERS",
  "Pilih jawaban yang benar": "Choose the correct answer",
  "Pilih Karakter": "Choose a character",
  "PILIH KARAKTER": "CHOOSE A CHARACTER",
  "Pilih karakter, lalu gunakan panah kiri-kanan atau swipe untuk masuk ke gerbang jawaban.":
    "Choose a character, then use the left and right arrows or swipe to enter an answer gate.",
  "Pilih kuis untuk dimainkan": "Choose a quiz to play",
  "Pilih quiz": "Choose a quiz",
  "Pilih quiz lain": "Choose another quiz",
  "Pilih quiz untuk dipelajari": "Choose a quiz to study",
  "Pilih quiz untuk mulai mengerjakan dengan timer atau tanpa batas waktu.":
    "Choose a quiz to start with a timer or no time limit.",
  "Pilihan": "Choices",
  "Pilihan dipilih!": "Choice selected!",
  "Potongan dipilih": "Piece selected",
  "PRATINJAU KARTU": "CARD PREVIEW",
  "Prioritas belajar": "Study priority",
  "Progres dan nilai": "Progress and score",
  "Progres puzzle tidak dapat disimpan di browser ini. Jangan muat ulang halaman sebelum puzzle selesai.":
    "Puzzle progress cannot be saved in this browser. Do not refresh until the puzzle is complete.",
  "Putar 90° ↻": "Rotate 90° ↻",
  "Puzzle selesai:": "Puzzle completed:",
  "Quiz Classroom": "Classroom Quiz",
  "QUIZ CLASSROOM ·": "CLASSROOM QUIZ ·",
  "Quiz saya": "My quizzes",
  "Quiz yang kamu simpan akan muncul di sini.":
    "Quizzes you save will appear here.",
  "Rambut panjang": "Long hair",
  "Rambut pendek": "Short hair",
  "Rata-rata kelas": "Class average",
  "Rekomendasi ini hanya untuk kenyamanan bermain; tidak membatasi jenis materi yang dapat kamu gunakan.":
    "This recommendation is for gameplay comfort only; it does not limit the material you can use.",
  "REKOMENDASI SOAL ARCADE QUIZ": "ARCADE QUIZ QUESTION SUGGESTIONS",
  "RINGKASAN BELAJAR": "STUDY SUMMARY",
  "Ringkasan sesi": "Session summary",
  "RUANG BELAJARMU": "YOUR CLASSROOM",
  "Ruang kecil untuk rasa ingin tahu yang besar.":
    "A small space for big curiosity.",
  "Salin kode": "Copy code",
  "Saya setuju soal, jawaban yang dipilih, kunci jawaban, dan skor diproses Google Gemini untuk membuat analisis. Nama dan akun tidak dikirim.":
    "I agree to have the questions, selected answers, answer key, and score processed by Google Gemini for analysis. My name and account details will not be sent.",
  "Sedang": "Medium",
  "Sedang · perlu diulang": "Medium · review again",
  "SEDANG DIPELAJARI": "CURRENTLY LEARNING",
  "Sedang mengerjakan": "In progress",
  "SEDANG MENGERJAKAN": "IN PROGRESS",
  "Selesai:": "Completed:",
  "Selesaikan puzzle di atas untuk membuka soal dan pilihan jawaban.":
    "Complete the puzzle above to unlock the question and answer choices.",
  "Sesi berakhir": "Session ended",
  "Setiap jawaban, kunci, dan status benar/salah tersimpan di hasil ini.":
    "Every answer, answer key, and correct/incorrect status is saved in these results.",
  "SIAP BELAJAR": "READY TO STUDY",
  "SIMPAN KODE INI": "SAVE THIS CODE",
  "Simpan quiz; kepingan puzzle dibuat akan dibuat otomatis":
    "Save the quiz; puzzle pieces will be generated automatically.",
  "Skor": "Score",
  "Skor:": "Score:",
  "Soal": "Question",
  "SOAL": "QUESTIONS",
  "Soal AI langsung masuk ke editor sebagai draf. Periksa isi dan kuncinya sebelum menyimpan quiz.":
    "AI-generated questions are added to the editor as drafts. Review each question and answer key before saving.",
  "Soal belum tersedia.": "No questions are available yet.",
  "Soal berikutnya →": "Next question →",
  "Sudah dikuasai": "Mastered",
  "Sudah punya akun?": "Already have an account?",
  "Sudah selesai": "Completed",
  "Sulit": "Hard",
  "Sulit · prioritas belajar": "Hard · study priority",
  "SUMBER BELAJAR": "STUDY SOURCE",
  "SUSUN KEPINGAN UNTUK MEMBACA SOAL": "ARRANGE THE PIECES TO READ THE QUESTION",
  "Tandai satu jawaban yang benar.": "Mark one correct answer.",
  "Tanpa batas waktu": "No time limit",
  "Terjawab": "Answered",
  "Total kartu": "Total cards",
  "Tulis pertanyaan dan isi pilihan jawabannya. (bisa manual dan juga generate dari sumber materi kamu).":
    "Write a question and its answer choices. You can enter them manually or generate them from your study material.",
  "ULANGAN · SEBELUMNYA": "REVIEW · PREVIOUS",
  "Ulangi kartu yang masih perlu dipelajari": "Review cards that still need work",
  "Ulangi kata sandi": "Confirm password",
  "UNTUK GURU": "FOR TEACHERS",
  "UNTUK MURID": "FOR STUDENTS",
  "Waktu habis": "Time is up",
  "Waktu habis. Mengakhiri sesi pengerjaan...":
    "Time is up. Ending the quiz session...",
  "Yang sudah kamu kuasai": "What you have mastered",
  "Yuk pahami hasil Arcade-mu": "Let's understand your Arcade results",
  "Yuk pahami hasil quiz-mu": "Let's understand your quiz results",
  "+ Buat quiz": "+ Create quiz",
  "AI belum menghasilkan pilihan pengecoh pendek yang berbeda. Coba generate lagi.":
    "AI did not produce distinct, concise distractors. Try generating again.",
  "Ada pertanyaan hasil AI yang terlalu panjang untuk Arcade. Coba gunakan materi yang lebih ringkas.":
    "Some AI-generated questions are too long for Arcade. Try shorter study material.",
  "Analisis belajar belum dapat dibuat. Silakan coba lagi.":
    "The learning analysis could not be created. Please try again.",
  "Autentikasi belum dikonfigurasi. Periksa variabel Supabase.":
    "Authentication is not configured. Check the Supabase variables.",
  "Classroom belum dapat dibuat. Coba lagi nanti.":
    "The classroom could not be created. Try again later.",
  "Classroom berhasil dibuat. Kode tersimpan di atas; muat ulang untuk memperbarui daftar.":
    "Classroom created. The code is shown above; reload to refresh the list.",
  "Classroom berhasil dibuat. Simpan kode undangan ini.":
    "Classroom created. Save this invitation code.",
  "Daftar anggota tidak dapat dimuat.": "The member list could not be loaded.",
  "Daftar anggota tidak sesuai.": "The member list is invalid.",
  "Daftar classroom tidak dapat dimuat.": "The classroom list could not be loaded.",
  "Daftar classroom tidak dapat dimuat. Coba lagi.":
    "The classroom list could not be loaded. Try again.",
  "Daftar classroom tidak dapat dimuat. Coba muat ulang.":
    "The classroom list could not be loaded. Reload the page.",
  "Daftar ilustrasi puzzle tidak sesuai.": "The puzzle illustration list is invalid.",
  "Daftar quiz belum dapat dimuat. Pastikan migrasi quiz sudah diterapkan ke proyek Supabase yang digunakan.":
    "The quiz list could not be loaded. Make sure the quiz migrations have been applied to the Supabase project.",
  "Daftar quiz classroom belum dapat dimuat.":
    "The Classroom quiz list could not be loaded.",
  "Daftar quiz classroom tidak sesuai.": "The Classroom quiz list is invalid.",
  "Daftar quiz gagal dimuat. Coba muat ulang halaman.":
    "The quiz list could not be loaded. Reload the page.",
  "Daftar soal quiz belum dapat dimuat.": "The quiz questions could not be loaded.",
  "Data ilustrasi puzzle tidak sesuai.": "The puzzle illustration data is invalid.",
  "Data jawaban quiz tidak sesuai.": "The quiz answer data is invalid.",
  "Data laporan tidak sesuai. Periksa migrasi hasil terbaru.":
    "The report data is invalid. Check that the latest results migration has been applied.",
  "Data quiz tidak sesuai.": "The quiz data is invalid.",
  "Data soal Arcade tidak sesuai format.": "The Arcade question data has an invalid format.",
  "Data soal quiz tidak sesuai.": "The quiz question data is invalid.",
  "Detail classroom tidak dapat dimuat.": "Classroom details could not be loaded.",
  "Detail quiz belum dapat dimuat.": "The quiz details could not be loaded.",
  "Durasi harus antara 1 sampai 360 menit.":
    "Duration must be between 1 and 360 minutes.",
  "Hasil Arcade gagal disimpan. Coba lagi.":
    "The Arcade result could not be saved. Try again.",
  "Hasil pengerjaan belum dapat dimuat.": "The quiz result could not be loaded.",
  "Hyper Runner hanya mendukung maksimal dua pilihan jawaban per soal. Hapus pilihan berlebih sebelum menyimpan.":
    "Hyper Runner supports at most two answer choices per question. Remove extra choices before saving.",
  "Arcade Quiz hanya mendukung maksimal dua pilihan jawaban per soal. Hapus pilihan berlebih sebelum menyimpan.":
    "Arcade Quiz supports at most two answer choices per question. Remove extra choices before saving.",
  "Pilihan jawaban Arcade Quiz maksimal 40 karakter. Perpendek jawaban sebelum menyimpan.":
    "Arcade Quiz answers are limited to 40 characters. Shorten the answers before saving.",
  "Pilihan hasil AI untuk Arcade Quiz harus tepat dua dan maksimal 40 karakter. Coba generate lagi.":
    "Arcade Quiz AI choices must be exactly two and no longer than 40 characters. Generate again.",
  "Jawaban belum dapat disimpan. Muat ulang quiz untuk mencoba lagi.":
    "The answer could not be saved. Reload the quiz and try again.",
  "ID pengerjaan atau quiz tidak ditemukan.":
    "The attempt or quiz ID could not be found.",
  "Informasi keanggotaan classroom tidak dapat dimuat.":
    "Class membership information could not be loaded.",
  "Isi judul quiz, soal, dan kedua pilihan jawaban.":
    "Enter the quiz title, question, and both answer choices.",
  "Jawaban belum dapat dikirim. Coba lagi.":
    "Your answer could not be submitted. Try again.",
  "Jawaban belum dapat tersimpan.": "Your answer could not be saved.",
  "Jawaban benar hasil AI terlalu panjang untuk gate Arcade. Coba generate lagi dengan materi yang lebih ringkas.":
    "An AI-generated correct answer is too long for an Arcade gate. Try generating again with shorter material.",
  "Jawaban quiz belum dapat dimuat.": "Quiz answers could not be loaded.",
  "Join berhasil, tetapi daftar classroom belum dapat diperbarui. Coba muat ulang.":
    "You joined the classroom, but the list could not be refreshed. Reload the page.",
  "Join classroom belum dapat diproses.":
    "The classroom join request could not be processed.",
  "Jumlah soal harus antara 1 sampai 50.":
    "The number of questions must be between 1 and 50.",
  "Kata sandi harus terdiri dari minimal 8 karakter.":
    "The password must be at least 8 characters long.",
  "Kode baru aktif. Kode sebelumnya sudah tidak berlaku.":
    "The new code is active. The previous code is no longer valid.",
  "Kode berhasil disalin.": "Code copied.",
  "Kode undangan baru belum dapat dibuat.":
    "A new invitation code could not be created.",
  "Kode undangan baru tidak sesuai.": "The new invitation code is invalid.",
  "Konfirmasi kata sandi tidak cocok.": "The passwords do not match.",
  "Laporan belum dapat diperbarui.": "The report could not be refreshed.",
  "Laporan hasil belum dapat dimuat.": "The results report could not be loaded.",
  "Laporan ini bukan bagian dari classroom tersebut.":
    "This report does not belong to that classroom.",
  "Lokasi ilustrasi puzzle tidak sesuai.":
    "The puzzle illustration location is invalid.",
  "Masukkan alamat email yang valid.": "Enter a valid email address.",
  "Nama harus terdiri dari minimal 2 karakter.":
    "The name must be at least 2 characters long.",
  "Pendaftaran berhasil. Periksa email untuk mengonfirmasi akun sebelum masuk.":
    "Registration successful. Check your email to confirm your account before signing in.",
  "Pertanyaan dan jawaban tidak boleh kosong.":
    "The question and answer cannot be empty.",
  "Perubahan quiz tersimpan, tetapi daftar belum dapat diperbarui. Coba muat ulang.":
    "Quiz changes were saved, but the list could not be refreshed. Reload the page.",
  "Perubahan sesi belum dapat disimpan.": "The session changes could not be saved.",
  "Pilih file materi terlebih dahulu.": "Choose a study material file first.",
  "Pilihan jawaban quiz belum dapat dimuat.":
    "The quiz answer choices could not be loaded.",
  "Quiz Arcade gagal disimpan. Coba lagi.":
    "The Arcade quiz could not be saved. Try again.",
  "Quiz belum dapat dibagikan ke classroom.":
    "The quiz could not be assigned to the classroom.",
  "Quiz belum dapat dihapus. Coba lagi.":
    "The quiz could not be deleted. Try again.",
  "Quiz belum dapat dimuat untuk diedit.":
    "The quiz could not be loaded for editing.",
  "Quiz belum dapat dimulai. Coba lagi.":
    "The quiz could not be started. Try again.",
  "Quiz berhasil dihapus, tetapi daftar belum dapat diperbarui. Coba muat ulang.":
    "The quiz was deleted, but the list could not be refreshed. Reload the page.",
  "Quiz berhasil disimpan, tetapi daftar belum dapat diperbarui. Coba muat ulang.":
    "The quiz was saved, but the list could not be refreshed. Reload the page.",
  "Quiz disimpan sebagai draft. Mulai sesi saat kelas siap.":
    "Quiz saved as a draft. Start the session when the class is ready.",
  "Quiz individu belum dapat dimuat. Coba lagi.":
    "Your quiz could not be loaded. Try again.",
  "Quiz ini belum memiliki soal dengan tepat dua pilihan jawaban. Sesuaikan pilihan di editor quiz, lalu coba lagi.":
    "This quiz has no questions with exactly two answer choices. Update the choices in the quiz editor and try again.",
  "Quiz ini belum memiliki soal untuk dipelajari.":
    "This quiz does not have any questions to study yet.",
  "Quiz tersimpan tetapi ID respons tidak valid.":
    "The quiz was saved, but the response ID is invalid.",
  "Respons analisis belajar tidak sesuai.":
    "The learning analysis response is invalid.",
  "Respons daftar anggota classroom tidak sesuai.":
    "The Classroom member list response is invalid.",
  "Respons daftar quiz classroom tidak sesuai.":
    "The Classroom quiz list response is invalid.",
  "Respons daftar quiz tidak sesuai format.":
    "The quiz list response has an invalid format.",
  "Respons hasil Arcade tidak sesuai format.":
    "The Arcade result response has an invalid format.",
  "Respons join classroom tidak sesuai.":
    "The classroom join response is invalid.",
  "Respons pembuatan classroom tidak sesuai.":
    "The classroom creation response is invalid.",
  "Respons penyimpanan quiz tidak sesuai.":
    "The quiz save response is invalid.",
  "Respons progres quiz tidak sesuai.":
    "The quiz progress response is invalid.",
  "Respons sesi quiz classroom tidak sesuai.":
    "The Classroom quiz session response is invalid.",
  "Respons sesi quiz tidak sesuai.":
    "The quiz session response is invalid.",
  "Respons sesi quiz tidak sesuai. Periksa penerapan migrasi database.":
    "The quiz session response is invalid. Check that the database migrations have been applied.",
  "Respons soal dari AI tidak sesuai format.":
    "The AI question response has an invalid format.",
  "Respons sumber quiz classroom tidak sesuai.":
    "The Classroom quiz source response is invalid.",
  "Sesi login tidak ditemukan.": "The login session could not be found.",
  "Sesi quiz belum dapat dimuat.": "The quiz session could not be loaded.",
  "Sesi quiz belum dapat dimulai.": "The quiz session could not be started.",
  "Soal quiz belum dapat dimuat. Coba lagi.":
    "Quiz questions could not be loaded. Try again.",
  "Soal quiz gagal dimuat. Coba lagi.":
    "Quiz questions could not be loaded. Try again.",
  "Status quiz classroom belum dapat diperbarui.":
    "The Classroom quiz status could not be updated.",
  "Struktur pilihan jawaban tidak sesuai.":
    "The answer choice structure is invalid.",
  "Struktur soal quiz tidak sesuai.": "The quiz question structure is invalid.",
  "Sumber quiz classroom belum dapat dimuat.":
    "The Classroom quiz source could not be loaded.",
  "Tambahkan minimal satu kartu terlebih dahulu.":
    "Add at least one card first.",
  "Teks terlalu panjang (maksimal 500 karakter).":
    "The text is too long (maximum 500 characters).",
  "Tidak dapat menyalin otomatis. Silakan salin kode.":
    "Could not copy automatically. Please copy the code manually.",
  ", kolom": ", columns",
  "· Benar": "· Correct",
  "· Jawaban benar:": "· Correct answer:",
  "· Karakter:": "· Character:",
  "(maks. 40 karakter)": "(max. 40 characters)",
  "(opsional)": "(optional)",
  "% akurasi": "% accuracy",
  "% dikuasai": "% mastered",
  "← Sebelumnya": "← Previous",
  "01 / TENTANG": "01 / ABOUT",
  "adalah awal dari semuanya.": "is where it all begins.",
  "atau dengan email": "or with email",
  "BANK SOAL ARCADE": "ARCADE QUESTION BANK",
  "Baris": "Rows",
  "Batal": "Cancel",
  "Batal edit": "Cancel editing",
  "Batasi pilihan jawaban agar tetap jelas pada gerbang lintasan.":
    "Keep answer choices short and clear on the running gates.",
  "BELAJAR": "LEARN",
  "BELAJAR BERSAMA": "LEARN TOGETHER",
  "BELAJAR DENGAN CARA YANG BERBEDA": "LEARN IN A DIFFERENT WAY",
  "Belajar jadi": "Learning becomes",
  "BELAJAR MANDIRI": "INDEPENDENT STUDY",
  "Belum ada hasil quiz": "No quiz results yet",
  "benar": "correct",
  "BUAT DARI MATERI": "GENERATE FROM MATERIAL",
  "BUAT DARI MATERI ARCADE": "GENERATE ARCADE QUESTIONS",
  "Buat Arcade Quiz untuk kelas": "Create an Arcade Quiz for this class",
  "Buat kuis lari pilihan ganda yang menyenangkan dan mudah dibaca pada handphone.":
    "Create a fun running quiz with answer choices that are easy to read on mobile.",
  "Buat quiz Puzzle": "Create a Puzzle Quiz",
  "Buat quiz sendiri dan simpan soal untuk digunakan nanti.":
    "Create your own quiz and save questions to use later.",
  "Buat quiz untuk kelas": "Create a quiz for this class",
  "Daftar": "Sign up",
  "dari": "of",
  "Dibuat": "Created",
  "DIBUAT OTOMATIS": "GENERATED AUTOMATICALLY",
  "Email": "Email",
  "FITUR BELAJAR": "LEARNING FEATURES",
  "Halo,": "Hello,",
  "Hasil akan muncul di sini setelah kamu menyelesaikan quiz.":
    "Your results will appear here after you complete a quiz.",
  "hasil selesai": "completed results",
  "ARCADE QUIZ KHUSUS CLASSROOM": "CLASSROOM-ONLY ARCADE QUIZ",
  "Hyper Runner Quiz": "Hyper Runner Quiz",
  "Quiz Arcade Quiz khusus Classroom berhasil disimpan.":
    "Classroom-only Arcade Quiz saved successfully.",
  "Istirahat sebentar": "Take a short break",
  "jawaban terpilih": "answer selected",
  "KARTU": "CARDS",
  "KARTU DIBUAT ·": "CARDS CREATED ·",
  "KEEP YOUR CURIOSITY CLOSE": "KEEP YOUR CURIOSITY CLOSE",
  "Kelola ruang kelas, bagikan quiz, atau gabung dengan kode dari guru.":
    "Manage classrooms, assign quizzes, or join with a code from your teacher.",
  "Kenali QuizHub": "Discover QuizHub",
  "Ketuk untuk kembali ke pertanyaan": "Tap to return to the question",
  "lebih hidup.": "more engaging.",
  "Lihat hasil quiz mandiri, Classroom, dan Arcade yang sudah kamu selesaikan.":
    "Review completed Independent Study, Classroom, and Arcade quiz results.",
  "Menampilkan hingga 50 quiz terakhir yang sudah selesai.":
    "Showing up to 50 of your most recent completed quizzes.",
  "Mulai belajar mandiri": "Start independent study",
  "Mulai kerjakan quiz": "Start quiz",
  "murid": "students",
  "murid sudah mulai": "students have started",
  "Nama": "Name",
  "Nilai terbaik": "Best score",
  "PAHAMI": "UNDERSTAND",
  "Pelajari materi melalui kartu tanya-jawab. Balik kartu untuk melihat jawaban dan nilai pemahamanmu.":
    "Study with question-and-answer cards. Flip each card to see the answer and rate your understanding.",
  "PER MURID": "PER STUDENT",
  "PERKEMBANGAN BELAJAR": "LEARNING PROGRESS",
  "PERSIAPAN LATIHAN": "QUIZ PREPARATION",
  "POTONGAN": "PIECES",
  "Progres pengerjaan": "Quiz progress",
  "Quiz ini hanya tersedia untuk Classroom ini dan tidak masuk ke koleksi Belajar Mandiri.":
    "This quiz is only available in this Classroom and will not appear in Independent Study.",
  "QUIZ KHUSUS CLASSROOM": "CLASSROOM-ONLY QUIZ",
  "QUIZ PUZZLE KHUSUS CLASSROOM": "CLASSROOM-ONLY PUZZLE QUIZ",
  "Quiz selesai": "Quizzes completed",
  "QuizHub adalah platform belajar interaktif yang dirancang untuk membuat proses belajar terasa lebih menarik, ringan, dan dekat dengan keseharian.":
    "QuizHub is an interactive learning platform designed to make studying more engaging, approachable, and connected to everyday life.",
  "quizhub": "QuizHub",
  "QUIZHUB": "QUIZHUB",
  "QUIZHUB · PUZZLE": "QUIZHUB · PUZZLE",
  "Rasa ingin tahu": "Curiosity",
  "Rata-rata nilai": "Average score",
  "Riwayat pengerjaan": "Attempt history",
  "RUANG BELAJAR INTERAKTIF": "INTERACTIVE LEARNING SPACE",
  "salah": "incorrect",
  "Sesi ini langsung memakai durasi yang sudah disimpan pada quiz.":
    "This session uses the duration saved with the quiz.",
  "soal": "questions",
  "Susun ilustrasi untuk membuka soal pilihan ganda. Setiap soal memiliki puzzle tersendiri.":
    "Complete an illustration to reveal each multiple-choice question. Every question has its own puzzle.",
  "Teks soal": "Question text",
  "Temukan cara baru untuk memahami hal-hal yang kamu ingin tahu. Selangkah demi selangkah, dengan rasa ingin tahu sebagai permulaannya.":
    "Find new ways to understand the things you are curious about. Take it one step at a time, starting with curiosity.",
  "Tentang QuizHub": "About QuizHub",
  "THINK": "THINK",
  "Tidak ada jawaban yang tersimpan.": "No answers have been saved.",
  "Unggah materi untuk membuat draf soal Arcade dengan tepat dua pilihan. Materi diproses oleh Google Gemini dan tidak disimpan di QuizHub.":
    "Upload study material to draft Arcade questions with exactly two choices. Google Gemini processes the material; QuizHub does not store it.",
  "Unggah materi untuk membuat draf soal pilihan ganda. File dikirim ke Google Gemini untuk diproses dan tidak disimpan di QuizHub.":
    "Upload study material to draft multiple-choice questions. The file is sent to Google Gemini for processing and is not stored in QuizHub.",
  "Buka menu profil": "Open profile menu",
  "Tutup panel": "Close panel",
  "Menu profil": "Profile menu",
  "Memuat profil...": "Loading profile...",
  "Area belajar": "Learning areas",
  "Belajar, berinteraksi, memahami": "Learn, interact, understand",
  "Detail Classroom": "Classroom details",
  "Durasi dalam menit": "Duration in minutes",
  "Hasil Arcade Quiz": "Arcade Quiz results",
  "Ilustrasi QuizHub": "QuizHub illustration",
  "Informasi sesi": "Session information",
  "Keluar dari fullscreen": "Exit fullscreen",
  "Kode undangan terbaru": "Latest invite code",
  "Kontrol perpindahan jalur": "Lane controls",
  "Laporan hasil quiz classroom": "Classroom quiz results report",
  "Lintasan 3D Hyper Runner": "Hyper Runner 3D track",
  "Panduan singkat membuat Quiz Puzzle": "Quick guide to creating a Puzzle Quiz",
  "Papan puzzle. Seret potongan ke kotak yang sesuai.":
    "Puzzle board. Drag each piece into its matching square.",
  "Pilih nomor soal": "Choose a question number",
  "Pindah ke kanan": "Move right",
  "Pindah ke kiri": "Move left",
  "Progres menuju gerbang": "Progress to the gate",
  "Puzzle ilustrasi": "Puzzle illustration",
  "QuizHub — beranda": "QuizHub — home",
  "Rekomendasi soal Arcade Quiz": "Arcade Quiz question suggestions",
  "Ringkasan kelas": "Class summary",
  "Ringkasan pemahaman saat ini": "Current understanding summary",
  "Ringkasan progres quiz": "Quiz progress summary",
  "Sesi pengerjaan quiz": "Quiz attempt session",
  "Tingkat pemahaman": "Understanding level",
  "Contoh: Matematika Kelas 7": "e.g. Grade 7 Mathematics",
  "Contoh: Pecahan dasar": "e.g. Basic fractions",
  "Masukkan kembali kata sandi": "Enter your password again",
  "Minimal 8 karakter": "At least 8 characters",
  "Nama yang ingin ditampilkan": "Name to display",
  "Ringkasan materi atau tujuan quiz": "Study material summary or quiz goal",
  "Tulis jawaban di sini…": "Write your answer here…",
  "Tulis pertanyaan di sini…": "Write your question here…",
  "Tulis pertanyaan...": "Write your question...",
  "nama@email.com": "name@email.com",
  "Buat kata sandi baru.": "Create a new password.",
  "Mulai dari sini.": "Start here.",
  "Selamat datang.": "Welcome.",
  "+ Tambah pilihan": "+ Add choice",
  ", belum dijawab": ", unanswered",
  ", pilih lalu seret": ", select then drag",
  ", puzzle belum selesai": ", puzzle incomplete",
  ", puzzle selesai": ", puzzle complete",
  ", sudah dijawab": ", answered",
  ", terkunci": ", locked",
  "belum dijawab": "unanswered",
  "pilih lalu seret": "select then drag",
  "puzzle belum selesai": "puzzle incomplete",
  "puzzle selesai": "puzzle complete",
  "sudah dijawab": "answered",
  "terkunci": "locked",
  "Aktifkan suara": "Turn sound on",
  "Balik kartu ke pertanyaan": "Flip the card back to the question",
  "Balik kartu untuk melihat jawaban": "Flip the card to see the answer",
  "Balik kartu untuk melihat jawaban.": "Flip the card to see the answer.",
  "Belajar dengan kartu tanya-jawab.": "Study with question-and-answer cards.",
  "Belum ada hasil selesai": "No completed results yet",
  "Benar": "Correct",
  "Berakhir": "Ended",
  "Buat analisis AI": "Generate AI analysis",
  "Buat quiz manual": "Create a quiz manually",
  "Coba analisis lagi": "Try the analysis again",
  "Edit quiz": "Edit quiz",
  "Gabung kelas": "Join a class",
  "Generate soal": "Generate questions",
  "Gunakan soal singkat dan pilihan jawaban ringkas untuk pengalaman Hyper Runner yang lebih mudah dibaca.":
    "Use short questions and concise answer choices for a more readable Hyper Runner experience.",
  "Gunakan soal singkat dan pilihan jawaban ringkas untuk pengalaman Arcade Quiz yang lebih mudah dibaca.":
    "Use short questions and concise answer choices for a more readable Arcade Quiz experience.",
  "Soal Arcade Quiz harus memiliki tepat dua pilihan jawaban.":
    "Arcade Quiz questions must have exactly two answer choices.",
  "HYPER RUNNER": "HYPER RUNNER",
  "Jawaban benar!": "Correct answer!",
  "Jawaban salah": "Wrong answer",
  "Jeda permainan": "Pause game",
  "Karakter Laki-laki": "Male character",
  "Karakter Perempuan": "Female character",
  "Kartu puzzle tetap dibuat otomatis dari teks tiap soal, tanpa AI gambar.":
    "Puzzle cards are generated automatically from each question, without image AI.",
  "Kata sandi": "Password",
  "Kata sandi baru": "New password",
  "Kelola anggota dan quiz untuk kelas ini.":
    "Manage members and quizzes for this class.",
  "Kerjakan quiz": "Take quiz",
  "Khusus Classroom ini": "This Classroom only",
  "Lanjutkan permainan": "Resume game",
  "Lanjutkan quiz": "Resume quiz",
  "Laporan hasil tidak ditemukan.": "The results report was not found.",
  "Lihat quiz yang ditugaskan guru dan progres pengerjaanmu.":
    "View quizzes assigned by your teacher and your progress.",
  "Maksimal dua pilihan": "Maximum of two choices",
  "Matikan suara": "Turn sound off",
  "Membuat draf...": "Creating draft...",
  "Membuat kartu...": "Creating cards...",
  "Menyimpan jawaban...": "Saving answer...",
  "Muat daftar anggota": "Load members",
  "PILIHAN GANDA": "MULTIPLE CHOICE",
  "Perlu dipelajari": "Needs review",
  "Pertanyaanmu akan muncul di sini": "Your questions will appear here",
  "Pilih quiz Puzzle lain": "Choose another Puzzle Quiz",
  "Pilih →": "Choose →",
  "Pilihan jawaban": "Answer choices",
  "Pilihan jawaban (maks. 2)": "Answer choices (max. 2)",
  "Puzzle selesai! Soal dan pilihan jawaban sudah terbuka.":
    "Puzzle complete! The question and answer choices are now unlocked.",
  "Quiz Belajar Mandiri": "Independent Study Quiz",
  "Seberapa baik kamu mengingatnya?": "How well do you remember it?",
  "Sedang berlangsung": "In progress",
  "Sedang ditugaskan · terkunci": "Assigned · locked",
  "Selesaikan quiz": "Complete quiz",
  "Sesi pengerjaan telah berakhir.": "The quiz session has ended.",
  "Sesi quiz tidak ditemukan.": "The quiz session was not found.",
  "Setiap pilihan akan disimpan otomatis.": "Each choice is saved automatically.",
  "Simpan quiz": "Save quiz",
  "Simpan sebagai draft": "Save as draft",
  "Sudah dikerjakan · terkunci": "Completed · locked",
  "Susun soal dan tandai satu jawaban benar untuk setiap soal.":
    "Write questions and mark one correct answer for each.",
  "Teks soal yang kamu tulis akan tampil di sini.":
    "Your question text will appear here.",
  "Tidak dijawab": "Not answered",
  "Tulis soal dan pilih jawabannya. Teks soal otomatis menjadi gambar puzzle tanpa AI.":
    "Write a question and choose its answer. The question text automatically becomes a puzzle image—no AI needed.",
  "Waktu habis. Sesi pengerjaan telah berakhir.":
    "Time is up. The quiz session has ended.",
};

export function translateText(text: string, locale: AppLocale) {
  if (locale === "id") return text;
  const trimmed = text.trim();
  const translated = translations[trimmed];
  const dynamicTranslation = translateDynamicText(trimmed);
  const result = translated ?? dynamicTranslation;
  return result ? text.replace(trimmed, result) : text;
}

function translateDynamicText(text: string) {
  const patterns: Array<[RegExp, (match: RegExpMatchArray) => string]> = [
    [/^\[(Arcade Quiz|Hyper Runner|Puzzle|Pilihan ganda)\] (.+)$/, ([, category, title]) =>
      `[${category === "Pilihan ganda" ? "Multiple choice" : category}] ${title}`],
    [/^Karakter (laki-laki|perempuan)$/, ([, character]) =>
      `Character ${character === "laki-laki" ? "male" : "female"}`],
    [/^Permainan Hyper Runner - (.+)$/, ([, title]) =>
      `Hyper Runner game - ${title}`],
    [/^Sisa waktu (.+)$/, ([, time]) => `Time remaining: ${time}`],
    [/^Progres pengerjaan: (\d+) dari (\d+) soal dijawab(?:, (\d+) dari (\d+) puzzle selesai)?$/, (match) =>
      `Progress: ${match[1]} of ${match[2]} questions answered${match[3] ? `, ${match[3]} of ${match[4]} puzzles complete` : ""}`],
    [/^Soal (\d+)(?:, (belum dijawab|sudah dijawab|puzzle belum selesai|puzzle selesai))?$/, (match) =>
      `Question ${match[1]}${match[2] ? `, ${translations[match[2]] ?? match[2]}` : ""}`],
    [/^Pilihan (\d+)(?: untuk soal (\d+))?$/, (match) =>
      `Choice ${match[1]}${match[2] ? ` for question ${match[2]}` : ""}`],
    [/^Tandai pilihan (\d+) sebagai jawaban benar$/, ([, number]) =>
      `Mark choice ${number} as correct`],
    [/^Hapus pilihan (\d+)$/, ([, number]) => `Delete choice ${number}`],
    [/^Potongan (\d+)-(\d+)(?:, (pilih lalu seret|terkunci))?$/, (match) =>
      `Piece ${match[1]}-${match[2]}${match[3] ? `, ${translations[match[3]] ?? match[3]}` : ""}`],
    [/^Pratinjau kartu puzzle soal (\d+)$/, ([, number]) =>
      `Puzzle card preview for question ${number}`],
    [/^(\d+) dari (\d+) potongan terpasang$/, ([, placed, total]) =>
      `${placed} of ${total} pieces placed`],
    [/^(\d+) benar rata-rata$/, ([, count]) => `${count} correct on average`],
    [/^(\d+)% benar$/, ([, percent]) => `${percent}% correct`],
    [/^(\d+)% kartu dikuasai$/, ([, percent]) =>
      `${percent}% of cards mastered`],
    [/^(\d+) menit$/, ([, minutes]) => `${minutes} min`],
    [/^(\d+) m (\d+) d$/, ([, minutes, seconds]) =>
      `${minutes} min ${seconds} sec`],
    [/^(\d+) detik$/, ([, seconds]) => `${seconds} sec`],
    [/^Sisa kapasitas (\d+) soal\.$/, ([, count]) =>
      `${count} questions remaining.`],
    [/^Pengguna (.+)$/, ([, id]) => `User ${id}`],
    [/^(\d+) kartu$/, ([, count]) => `${count} cards`],
  ];

  for (const [pattern, render] of patterns) {
    const match = text.match(pattern);
    if (match) return render(match);
  }
  return null;
}

function translateNode(node: ReactNode, locale: AppLocale): ReactNode {
  if (typeof node === "string") return translateText(node, locale);
  if (Array.isArray(node)) {
    let changed = false;
    const translated = node.map((child) => {
      const next = translateNode(child, locale);
      changed ||= next !== child;
      return next;
    });
    return changed ? translated : node;
  }
  if (!isValidElement(node)) return node;

  const props = node.props as Record<string, unknown> & {
    children?: ReactNode;
  };
  const nextProps: Record<string, unknown> = {};
  for (const key of ["aria-label", "aria-description", "placeholder", "title", "alt"]) {
    const value = props[key];
    if (typeof value === "string") {
      const translated = translateText(value, locale);
      if (translated !== value) nextProps[key] = translated;
    }
  }

  const children = props.children;
  const nextChildren = translateNode(children, locale);
  if (nextChildren !== children) nextProps.children = nextChildren;
  return Object.keys(nextProps).length
    ? cloneElement(node, nextProps)
    : node;
}

const AppPreferencesContext = createContext<AppPreferencesValue | null>(null);
const preferencesChangedEvent = "quizhub:preferences-changed";

function subscribeToPreferences(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(preferencesChangedEvent, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(preferencesChangedEvent, onChange);
  };
}

function getThemeSnapshot(): AppTheme {
  return window.localStorage.getItem("quizhub-theme") === "dark"
    ? "dark"
    : "light";
}

function getLocaleSnapshot(): AppLocale {
  return window.localStorage.getItem("quizhub-locale") === "en" ? "en" : "id";
}

export function LocalizedContent({
  children,
  locale,
}: {
  children: ReactNode;
  locale?: AppLocale;
}) {
  const context = useContext(AppPreferencesContext);
  return translateNode(children, locale ?? context?.locale ?? "id");
}

export function AppPreferencesProvider({
  children,
}: {
  children: ReactNode;
}) {
  const theme = useSyncExternalStore<AppTheme>(
    subscribeToPreferences,
    getThemeSnapshot,
    () => "light",
  );
  const locale = useSyncExternalStore<AppLocale>(
    subscribeToPreferences,
    getLocaleSnapshot,
    () => "id",
  );

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.lang = locale;
  }, [locale, theme]);

  const setTheme = useCallback((value: AppTheme) => {
    window.localStorage.setItem("quizhub-theme", value);
    window.dispatchEvent(new Event(preferencesChangedEvent));
  }, []);
  const setLocale = useCallback((value: AppLocale) => {
    window.localStorage.setItem("quizhub-locale", value);
    window.dispatchEvent(new Event(preferencesChangedEvent));
  }, []);
  const t = useCallback((text: string) => translateText(text, locale), [locale]);

  const value = useMemo(
    () => ({ theme, locale, setTheme, setLocale, t }),
    [locale, setLocale, setTheme, t, theme],
  );

  return (
    <AppPreferencesContext.Provider value={value}>
      <LocalizedContent locale={locale}>{children}</LocalizedContent>
    </AppPreferencesContext.Provider>
  );
}

export function useAppPreferences() {
  const context = useContext(AppPreferencesContext);
  if (!context) {
    throw new Error(
      "useAppPreferences must be used within AppPreferencesProvider.",
    );
  }
  return context;
}
