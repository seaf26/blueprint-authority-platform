const LOCALES = { en: "en-GB", ar: "ar-EG" };

export function formatBillingNumber(value, locale) {
  if (!Number.isFinite(value) || !(locale in LOCALES)) {
    throw new TypeError("A finite billing value and supported locale are required.");
  }

  const languageTag = LOCALES[locale];
  if (value === 0) return new Intl.NumberFormat(languageTag).format(value);

  const requiredFractionDigits = 16 - Math.floor(Math.log10(Math.abs(value)));
  if (requiredFractionDigits > 100) {
    return new Intl.NumberFormat(languageTag, {
      notation: "scientific",
      maximumSignificantDigits: 17,
    }).format(value);
  }

  return new Intl.NumberFormat(languageTag, {
    maximumFractionDigits: Math.max(20, requiredFractionDigits),
  }).format(value);
}
