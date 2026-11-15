export function parseTenderTechnicalScore(value) {
  if (typeof value !== "string" || value.trim() === "") return null;

  const score = Number(value);
  return Number.isFinite(score) ? score : null;
}
