/**
 * Spec 368: the names of staff papers, in English and Arabic.
 * @type {Record<string, { en: string; ar: string }>}
 */
const PAPER_NAMES = {
  "national-id": { en: "National ID", ar: "بطاقة الرقم القومي" },
  "work-contract": { en: "Work contract", ar: "وثيقة عقد العمل" },
  "syndicate-card": { en: "Syndicate card", ar: "بطاقة النقابة" },
  "safety-training": { en: "Safety training", ar: "شهادة تدريب السلامة" },
  "driving-licence": { en: "Driving licence", ar: "رخصة القيادة" },
  "health-certificate": { en: "Health certificate", ar: "الشهادة الصحية" },
  other: { en: "Another paper", ar: "ورقة أخرى" },
};

/**
 * @param {string} kind
 * @param {"en" | "ar"} locale
 * @returns {string}
 */
export const paperKindName = (kind, locale) => (PAPER_NAMES[kind] ?? PAPER_NAMES.other)[locale];

/**
 * "Another paper" goes by its own title; the other kinds by their kind.
 * @param {{ kind: string; title: string | null }} paper
 * @param {"en" | "ar"} locale
 * @returns {string}
 */
export const paperName = (paper, locale) =>
  paper.kind === "other" && paper.title ? paper.title : paperKindName(paper.kind, locale);
