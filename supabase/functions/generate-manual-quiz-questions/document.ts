// Supabase's hosted bundler requires a pinned npm specifier for this dependency.
// deno-lint-ignore no-import-prefix
import { inflateSync } from "npm:fflate@0.8.3";

const MAX_ARCHIVE_ENTRIES = 1000;
const MAX_XML_ENTRY_BYTES = 2_000_000;
const MAX_TOTAL_XML_BYTES = 5_000_000;
const MAX_EXTRACTED_TEXT_LENGTH = 100_000;

type OfficeFormat = "docx" | "pptx";

type ZipEntry = {
  name: string;
  compressionMethod: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
};

export class SourceDocumentError extends Error {}

function readZipEntries(bytes: Uint8Array): ZipEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const searchStart = Math.max(0, bytes.length - 22 - 0xffff);
  let endOfCentralDirectory = -1;

  for (let offset = bytes.length - 22; offset >= searchStart; offset -= 1) {
    if (view.getUint32(offset, true) === 0x06054b50) {
      endOfCentralDirectory = offset;
      break;
    }
  }

  if (endOfCentralDirectory < 0) {
    throw new SourceDocumentError(
      "File Office tidak memiliki struktur ZIP yang valid.",
    );
  }

  const entryCount = view.getUint16(endOfCentralDirectory + 10, true);
  const centralDirectorySize = view.getUint32(endOfCentralDirectory + 12, true);
  const centralDirectoryOffset = view.getUint32(
    endOfCentralDirectory + 16,
    true,
  );
  const commentLength = view.getUint16(endOfCentralDirectory + 20, true);

  if (
    entryCount === 0xffff ||
    centralDirectorySize === 0xffffffff ||
    centralDirectoryOffset === 0xffffffff ||
    endOfCentralDirectory + 22 + commentLength > bytes.length ||
    centralDirectoryOffset + centralDirectorySize > endOfCentralDirectory ||
    entryCount > MAX_ARCHIVE_ENTRIES
  ) {
    throw new SourceDocumentError(
      "Struktur file Office tidak didukung atau terlalu besar.",
    );
  }

  const decoder = new TextDecoder();
  const entries: ZipEntry[] = [];
  let offset = centralDirectoryOffset;

  for (let index = 0; index < entryCount; index += 1) {
    if (
      offset + 46 > endOfCentralDirectory ||
      view.getUint32(offset, true) !== 0x02014b50
    ) {
      throw new SourceDocumentError("File Office tidak dapat dibaca.");
    }

    const flags = view.getUint16(offset + 8, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const entryCommentLength = view.getUint16(offset + 32, true);
    const recordEnd = offset + 46 + nameLength + extraLength +
      entryCommentLength;

    if (recordEnd > endOfCentralDirectory) {
      throw new SourceDocumentError("File Office tidak dapat dibaca.");
    }

    const name = decoder
      .decode(bytes.subarray(offset + 46, offset + 46 + nameLength))
      .replace(/\\/g, "/");

    if (flags & 1) {
      throw new SourceDocumentError(
        "File Office terenkripsi. Unggah file yang tidak dikunci.",
      );
    }

    entries.push({
      name,
      compressionMethod: view.getUint16(offset + 10, true),
      compressedSize: view.getUint32(offset + 20, true),
      uncompressedSize: view.getUint32(offset + 24, true),
      localHeaderOffset: view.getUint32(offset + 42, true),
    });
    offset = recordEnd;
  }

  return entries;
}

function readZipEntry(bytes: Uint8Array, entry: ZipEntry): Uint8Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const headerOffset = entry.localHeaderOffset;

  if (
    headerOffset + 30 > bytes.length ||
    view.getUint32(headerOffset, true) !== 0x04034b50
  ) {
    throw new SourceDocumentError("Bagian teks pada file Office tidak valid.");
  }

  const fileNameLength = view.getUint16(headerOffset + 26, true);
  const extraLength = view.getUint16(headerOffset + 28, true);
  const dataOffset = headerOffset + 30 + fileNameLength + extraLength;
  const dataEnd = dataOffset + entry.compressedSize;

  if (dataEnd > bytes.length) {
    throw new SourceDocumentError(
      "Bagian teks pada file Office tidak lengkap.",
    );
  }

  const compressed = bytes.subarray(dataOffset, dataEnd);
  let content: Uint8Array;
  try {
    if (entry.compressionMethod === 0) {
      content = compressed;
    } else if (entry.compressionMethod === 8) {
      content = inflateSync(compressed);
    } else {
      throw new SourceDocumentError(
        "Metode kompresi file Office tidak didukung.",
      );
    }
  } catch (error) {
    if (error instanceof SourceDocumentError) throw error;
    throw new SourceDocumentError("Bagian teks pada file Office rusak.");
  }

  if (content.length !== entry.uncompressedSize) {
    throw new SourceDocumentError(
      "Ukuran bagian teks file Office tidak sesuai.",
    );
  }

  return content;
}

function decodeXmlEntities(value: string): string {
  return value.replace(
    /&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi,
    (entity) => {
      const name = entity.slice(1, -1).toLowerCase();
      if (name === "amp") return "&";
      if (name === "lt") return "<";
      if (name === "gt") return ">";
      if (name === "quot") return '"';
      if (name === "apos") return "'";

      const codePoint = name.startsWith("#x")
        ? Number.parseInt(name.slice(2), 16)
        : Number.parseInt(name.slice(1), 10);
      if (
        !Number.isInteger(codePoint) ||
        codePoint < 0 ||
        codePoint > 0x10ffff ||
        (codePoint >= 0xd800 && codePoint <= 0xdfff)
      ) {
        return "\ufffd";
      }
      return String.fromCodePoint(codePoint);
    },
  );
}

function extractParagraphs(xml: string, format: OfficeFormat): string {
  const paragraphTag = format === "docx" ? "w:p" : "a:p";
  const textTag = format === "docx" ? "w:t" : "a:t";
  const paragraphPattern = new RegExp(
    `<${paragraphTag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${paragraphTag}>`,
    "g",
  );
  const textPattern = new RegExp(
    `<${textTag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${textTag}>`,
    "g",
  );
  const paragraphs: string[] = [];

  for (const paragraph of xml.matchAll(paragraphPattern)) {
    const runs = [...paragraph[1].matchAll(textPattern)].map((run) =>
      decodeXmlEntities(run[1])
    );
    const text = runs.join("").replace(/\u00a0/g, " ").trim();
    if (text) paragraphs.push(text);
  }

  return paragraphs.join("\n");
}

export function extractOfficeText(
  bytes: Uint8Array,
  format: OfficeFormat,
): string {
  const entries = readZipEntries(bytes);
  const selectedEntries = entries
    .filter((entry) =>
      format === "docx"
        ? entry.name === "word/document.xml"
        : /^ppt\/slides\/slide\d+\.xml$/i.test(entry.name)
    )
    .sort((left, right) => {
      if (format === "docx") return 0;
      const leftNumber = Number(left.name.match(/slide(\d+)\.xml$/i)?.[1]);
      const rightNumber = Number(right.name.match(/slide(\d+)\.xml$/i)?.[1]);
      return leftNumber - rightNumber;
    });

  if (selectedEntries.length === 0) {
    throw new SourceDocumentError(
      format === "docx"
        ? "Dokumen Word tidak memiliki teks utama yang dapat dibaca."
        : "Presentasi PowerPoint tidak memiliki slide yang dapat dibaca.",
    );
  }

  let totalXmlBytes = 0;
  let extractedText = "";
  const decoder = new TextDecoder("utf-8", { fatal: true });

  for (const entry of selectedEntries) {
    totalXmlBytes += entry.uncompressedSize;
    if (
      entry.uncompressedSize > MAX_XML_ENTRY_BYTES ||
      totalXmlBytes > MAX_TOTAL_XML_BYTES
    ) {
      throw new SourceDocumentError(
        "Teks di dalam file Office terlalu besar untuk diproses.",
      );
    }

    let xml: string;
    try {
      xml = decoder.decode(readZipEntry(bytes, entry));
    } catch (error) {
      if (error instanceof SourceDocumentError) throw error;
      throw new SourceDocumentError(
        "Teks di dalam file Office bukan UTF-8 yang valid.",
      );
    }
    extractedText += `${extractParagraphs(xml, format)}\n`;
    if (extractedText.length > MAX_EXTRACTED_TEXT_LENGTH) {
      throw new SourceDocumentError(
        "Teks sumber terlalu panjang. Gunakan file yang lebih ringkas.",
      );
    }
  }

  const text = extractedText.trim();
  if (!text) {
    throw new SourceDocumentError(
      "Tidak ada teks yang bisa dibaca. Pastikan file bukan hasil scan gambar.",
    );
  }

  return text;
}
