const ARABIC = /\p{Script=Arabic}/u;
const SEPARATOR = / (?:\||–|—) /;

/**
 * People often type a title once in both languages, for example "Ground Floor Plan – مسقط الدور الأرضي". On screen we
 * show only the reader's side. Anything that is not exactly one English half and one Arabic half is left as written.
 * Use it for reading only: never for a field that is edited and saved back.
 *
 * @template {string | null | undefined} T
 * @param {T} text
 * @param {"en" | "ar"} locale
 * @returns {T | string}
 */
export function oneLanguage(text, locale) {
  if (!text) return text;
  const parts = text.split(SEPARATOR);
  if (parts.length !== 2 || ARABIC.test(parts[0]) === ARABIC.test(parts[1])) return text;
  const arabic = ARABIC.test(parts[0]) ? 0 : 1;
  const part = parts[locale === "ar" ? arabic : 1 - arabic].trim();
  return /\p{L}/u.test(part) ? part : text;
}
