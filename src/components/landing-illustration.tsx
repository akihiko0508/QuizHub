export function LandingIllustration() {
  return (
    <div aria-label="Ilustrasi QuizHub" className="hero-art" role="img">
      <div aria-hidden="true" className="art-grid" />
      <div aria-hidden="true" className="art-orbit orbit-one" />
      <div aria-hidden="true" className="art-orbit orbit-two" />
      <div aria-hidden="true" className="art-sparkle sparkle-one">
        ✳
      </div>
      <div aria-hidden="true" className="art-sparkle sparkle-two">
        ✳
      </div>
      <div className="art-caption">
        <span className="caption-index">QH—01</span>
        <p>
          Banyak hal
          <br />
          dimulai dari
          <br />
          <span>bertanya.</span>
        </p>
        <span aria-hidden="true" className="caption-arrow">
          ↗
        </span>
      </div>
      <div aria-hidden="true" className="art-sticker">
        <span>THINK</span>
        <span className="sticker-star">✳</span>
        <span>AGAIN</span>
      </div>
      <span aria-hidden="true" className="art-footnote">
        KEEP YOUR CURIOSITY CLOSE
      </span>
    </div>
  );
}
