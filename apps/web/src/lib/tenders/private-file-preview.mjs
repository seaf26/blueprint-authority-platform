export const PRIVATE_FILE_PREVIEW_MAX_BYTES = 20 * 1024 * 1024;

const unsupported = { status: "unsupported" };

/**
 * Reads a private file for preview. Pass { spreadsheets: true } where the page can show Excel workbooks
 * (view only); without it, workbook bytes stay "unsupported" as before.
 */
export async function readBoundedPrivateFilePreview(
  response,
  maximumBytes = PRIVATE_FILE_PREVIEW_MAX_BYTES,
  { spreadsheets = false, cad = false } = {},
) {
  const declaredLength = Number(response.headers.get("content-length"));
  if (Number.isSafeInteger(declaredLength) && declaredLength > maximumBytes) {
    await response.body?.cancel().catch(() => undefined);
    return unsupported;
  }

  if (!response.body) {
    return unsupported;
  }

  const reader = response.body.getReader();
  const chunks = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maximumBytes) {
        await reader.cancel().catch(() => undefined);
        return unsupported;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  // A DWG starts with its version tag and a DXF is text that opens a SECTION: neither reads as text to a person.
  // Checked on every page, so a drawing never shows as lines of code: pages without a drawing viewer
  // offer the download instead.
  if (isCadDrawing(bytes)) {
    return cad ? { status: "ready", format: "cad" } : unsupported;
  }

  return classifyBytes(bytes, spreadsheets);
}

export function isCadDrawing(bytes) {
  return /^(AC10\d\d|\s*(999\r?\n[^\n]*\r?\n\s*)*0\r?\n\s*SECTION)/.test(
    new TextDecoder().decode(bytes.subarray(0, 4096)),
  );
}

function classifyBytes(bytes, spreadsheets = false) {
  if (bytes.byteLength >= 5 && new TextDecoder().decode(bytes.subarray(0, 5)) === "%PDF-") {
    const pdfBytes = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    return { status: "ready", format: "pdf", bytes: pdfBytes };
  }

  const startsWith = (...signature) =>
    bytes.byteLength >= signature.length && signature.every((value, index) => bytes[index] === value);
  let mediaType = null;
  if (startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) mediaType = "image/png";
  else if (startsWith(0xff, 0xd8, 0xff)) mediaType = "image/jpeg";
  else if (
    bytes.byteLength >= 12 &&
    new TextDecoder().decode(bytes.subarray(0, 4)) === "RIFF" &&
    new TextDecoder().decode(bytes.subarray(8, 12)) === "WEBP"
  )
    mediaType = "image/webp";
  if (mediaType) {
    const imageBytes = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    return { status: "ready", format: "image", bytes: imageBytes, mediaType };
  }

  if (
    spreadsheets &&
    (startsWith(0x50, 0x4b, 0x03, 0x04) || startsWith(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1))
  ) {
    const workbookBytes = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    return { status: "ready", format: "spreadsheet", bytes: workbookBytes };
  }

  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    if (hasUnsupportedControlCharacters(text)) return unsupported;
    return { status: "ready", format: "text", text };
  } catch {
    return unsupported;
  }
}

function hasUnsupportedControlCharacters(text) {
  for (const character of text) {
    const codePoint = character.codePointAt(0);
    if (
      codePoint !== undefined &&
      ((codePoint >= 0 && codePoint <= 8) ||
        codePoint === 11 ||
        codePoint === 12 ||
        (codePoint >= 14 && codePoint <= 31) ||
        (codePoint >= 127 && codePoint <= 159))
    ) {
      return true;
    }
  }
  return false;
}
