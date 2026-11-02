export const SITE_EVIDENCE_PREVIEW_MAX_BYTES = 20 * 1024 * 1024;

export function detectSiteEvidenceFormat(value) {
  if (!(value instanceof Uint8Array)) return null;
  if (
    value.length >= 5 &&
    value[0] === 0x25 &&
    value[1] === 0x50 &&
    value[2] === 0x44 &&
    value[3] === 0x46 &&
    value[4] === 0x2d
  )
    return "pdf";
  if (value.length >= 3 && value[0] === 0xff && value[1] === 0xd8 && value[2] === 0xff) return "jpeg";
  if (
    value.length >= 8 &&
    value[0] === 0x89 &&
    value[1] === 0x50 &&
    value[2] === 0x4e &&
    value[3] === 0x47 &&
    value[4] === 0x0d &&
    value[5] === 0x0a &&
    value[6] === 0x1a &&
    value[7] === 0x0a
  )
    return "png";
  if (
    value.length >= 12 &&
    value[0] === 0x52 &&
    value[1] === 0x49 &&
    value[2] === 0x46 &&
    value[3] === 0x46 &&
    value[8] === 0x57 &&
    value[9] === 0x45 &&
    value[10] === 0x42 &&
    value[11] === 0x50
  )
    return "webp";
  return null;
}

export function siteEvidenceMimeType(format) {
  return { pdf: "application/pdf", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" }[format] ?? null;
}
