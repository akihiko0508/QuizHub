import Image from "next/image";

export function BrandMark() {
  return (
    <span className="brand-mark">
      <Image
        alt=""
        className="brand-icon"
        height={44}
        src="/quizhub-logo.png"
        width={44}
      />
      <span className="brand-name">QuizHub</span>
    </span>
  );
}
