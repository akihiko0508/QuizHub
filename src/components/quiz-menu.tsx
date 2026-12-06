import Link from "next/link";

export function QuizMenu() {
  return (
    <section aria-labelledby="activity-menu-title" className="quiz-menu-section">
      <div className="quiz-menu-heading">
        <p className="classroom-panel-label">PILIH KEGIATAN</p>
        <h2 id="activity-menu-title">Mau belajar apa hari ini?</h2>
        <p>Semua aktivitas belajar akan kamu temukan dari sini.</p>
      </div>

      <div className="quiz-menu-grid">
        <Link className="quiz-menu-card" href="/dashboard/quiz-pilihan-ganda">
          <span aria-hidden="true" className="quiz-menu-icon">
            A
            <span>B</span>
          </span>
          <span className="quiz-menu-card-copy">
            <span className="quiz-menu-card-title">Quiz Pilihan Ganda</span>
            <span className="quiz-menu-card-description">
              Buat dan kelola quiz pilihan ganda.
            </span>
          </span>
          <span aria-hidden="true" className="quiz-menu-arrow">
            ↗
          </span>
        </Link>
        <Link className="quiz-menu-card" href="/dashboard/quiz-puzzle">
          <span aria-hidden="true" className="quiz-menu-icon quiz-menu-icon-puzzle">
            <span />
            <span />
            <span />
            <span />
          </span>
          <span className="quiz-menu-card-copy">
            <span className="quiz-menu-card-title">Quiz Puzzle</span>
            <span className="quiz-menu-card-description">
              Susun ilustrasi untuk membuka soal pilihan ganda.
            </span>
          </span>
          <span aria-hidden="true" className="quiz-menu-arrow">
            ↗
          </span>
        </Link>
        <Link className="quiz-menu-card" href="/dashboard/arcade-quiz">
          <span aria-hidden="true" className="quiz-menu-icon quiz-menu-icon-runner">
            <span>A</span>
          </span>
          <span className="quiz-menu-card-copy">
            <span className="quiz-menu-card-title">Arcade Quiz</span>
            <span className="quiz-menu-card-description">
              Berlari dan pilih gerbang jawaban yang tepat.
            </span>
          </span>
          <span aria-hidden="true" className="quiz-menu-arrow">
            ↗
          </span>
        </Link>
        <Link className="quiz-menu-card" href="/dashboard/quiz-flashcard">
          <span aria-hidden="true" className="quiz-menu-icon quiz-menu-icon-flashcard">
            <span />
            <span>Q</span>
          </span>
          <span className="quiz-menu-card-copy">
            <span className="quiz-menu-card-title">Flashcard</span>
            <span className="quiz-menu-card-description">
              Ulangi materi dan pantau pemahamanmu.
            </span>
          </span>
          <span aria-hidden="true" className="quiz-menu-arrow">
            ↗
          </span>
        </Link>
      </div>
    </section>
  );
}
