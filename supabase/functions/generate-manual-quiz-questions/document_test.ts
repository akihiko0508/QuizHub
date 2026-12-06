// deno-lint-ignore no-import-prefix
import { strToU8, zipSync } from "npm:fflate@0.8.3";
import { extractOfficeText } from "./document.ts";

Deno.test("extracts Word paragraphs and decodes XML entities", () => {
  const bytes = zipSync({
    "word/document.xml": strToU8(
      "<w:document><w:body><w:p><w:r><w:t>Quiz &amp; belajar</w:t></w:r></w:p><w:p><w:r><w:t>Baris kedua</w:t></w:r></w:p></w:body></w:document>",
    ),
  }, { level: 6 });
  const text = extractOfficeText(bytes, "docx");

  if (text !== "Quiz & belajar\nBaris kedua") {
    throw new Error(`Unexpected extracted Word text: ${text}`);
  }
});

Deno.test("extracts PowerPoint slide text in slide order", () => {
  const bytes = zipSync({
    "ppt/slides/slide2.xml": strToU8(
      "<p:sld><a:p><a:r><a:t>Slide dua</a:t></a:r></a:p></p:sld>",
    ),
    "ppt/slides/slide1.xml": strToU8(
      "<p:sld><a:p><a:r><a:t>Slide satu</a:t></a:r></a:p></p:sld>",
    ),
  }, { level: 6 });
  const text = extractOfficeText(bytes, "pptx");

  if (text !== "Slide satu\nSlide dua") {
    throw new Error(`Unexpected extracted PowerPoint text: ${text}`);
  }
});
