import { BrandMark } from "@/components/brand-mark";
import { LandingIllustration } from "@/components/landing-illustration";

export default function Home() {
  return (
    <main>
      <header className="site-header">
        <div className="shell header-inner">
          <a aria-label="QuizHub — beranda" className="brand-link" href="#">
            <BrandMark />
          </a>
          <a className="header-link" href="#tentang">
            Tentang QuizHub <span aria-hidden="true">↗</span>
          </a>
        </div>
      </header>

      <section aria-labelledby="hero-title" className="hero shell">
        <div className="hero-copy">
          <p className="eyebrow">
            <span aria-hidden="true" className="eyebrow-dot" />
            RUANG BELAJAR INTERAKTIF
          </p>
          <h1 id="hero-title">
            Belajar jadi
            <br />
            <span className="highlight">lebih hidup.</span>
          </h1>
          <p className="hero-description">
            Temukan cara baru untuk memahami hal-hal yang kamu ingin tahu.
            Selangkah demi selangkah, dengan rasa ingin tahu sebagai
            permulaannya.
          </p>
          <a className="button button-primary" href="#tentang">
            Kenali QuizHub <span aria-hidden="true">↗</span>
          </a>
          <div className="hero-note">
            <span aria-hidden="true" className="note-line" />
            BELAJAR DENGAN CARA YANG BERBEDA
          </div>
        </div>

        <LandingIllustration />
      </section>

      <section aria-labelledby="about-title" className="about-section" id="tentang">
        <div className="shell about-inner">
          <p className="section-index">01 / TENTANG</p>
          <div className="about-copy">
            <h2 id="about-title">
              Rasa ingin tahu
              <br />
              adalah awal dari semuanya.
            </h2>
            <p>
              QuizHub adalah platform belajar interaktif yang dirancang untuk
              membuat proses belajar terasa lebih menarik, ringan, dan dekat
              dengan keseharian.
            </p>
          </div>
          <div aria-label="Belajar, berinteraksi, memahami" className="topic-stamp">
            <span>BELAJAR</span>
            <span aria-hidden="true">✳</span>
            <span>PAHAMI</span>
          </div>
        </div>
      </section>

      <footer className="site-footer">
        <div className="shell footer-inner">
          <BrandMark />
          <p>Ruang kecil untuk rasa ingin tahu yang besar.</p>
          <span>© 2026 QuizHub</span>
        </div>
      </footer>
    </main>
  );
}
