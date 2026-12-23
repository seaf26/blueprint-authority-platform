/**
 * The names of a machine's papers and how the days left are said (spec 367). Plain JavaScript, so both the Equipment
 * pages and the bell use the same words, and the tests can load it directly.
 */

/** @typedef {"machine-licence" | "inspection" | "insurance" | "operator-licence" | "other"} PaperType */
/** @typedef {"en" | "ar"} Locale */

export const PAPER_TYPES = /** @type {const} */ ([
  "machine-licence",
  "inspection",
  "insurance",
  "operator-licence",
  "other",
]);

/** The first warning is sent this many days before a paper ends. */
export const SOON_DAYS = 30;

export const PAPER_TYPE_NAMES = {
  en: {
    "machine-licence": "Machine licence",
    inspection: "Inspection certificate",
    insurance: "Insurance",
    "operator-licence": "Operator's licence",
    other: "Other paper",
  },
  ar: {
    "machine-licence": "رخصة المعدة",
    inspection: "شهادة الفحص",
    insurance: "التأمين",
    "operator-licence": "رخصة المشغّل",
    other: "ورقة أخرى",
  },
};

const LEFT = {
  en: { ended: "Ended {days} ago", today: "Last day today", left: "{days} left" },
  ar: { ended: "انتهت منذ {days}", today: "اليوم آخر يوم", left: "متبقٍ {days}" },
};

/**
 * "7 days" / "٧ أيام": Arabic counts one, two, three to ten, and more, each in its own way.
 * @param {number} count
 * @param {Locale} locale
 * @returns {string}
 */
export function daysText(count, locale) {
  const days = Math.abs(count);
  if (locale === "en") return days === 1 ? "1 day" : `${days} days`;
  if (days === 1) return "يوم واحد";
  if (days === 2) return "يومين";
  const number = new Intl.NumberFormat("ar-EG").format(days);
  const lastTwo = days % 100;
  if (lastTwo >= 3 && lastTwo <= 10) return `${number} أيام`;
  return lastTwo >= 11 ? `${number} يومًا` : `${number} يوم`;
}

/**
 * @param {{ type: PaperType; title: string | null }} paper
 * @param {Locale} locale
 * @returns {string}
 */
export function paperName(paper, locale) {
  return paper.type === "other" && paper.title ? paper.title : PAPER_TYPE_NAMES[locale][paper.type];
}

/**
 * @param {number} daysLeft 0 on the last day, below 0 once the paper has ended
 * @param {Locale} locale
 * @returns {{ status: "overdue" | "at-risk" | "approved"; text: string }}
 */
export function paperTimeLeft(daysLeft, locale) {
  const words = LEFT[locale];
  const days = daysText(daysLeft, locale);
  if (daysLeft < 0) return { status: "overdue", text: words.ended.replace("{days}", days) };
  if (daysLeft === 0) return { status: "at-risk", text: words.today };
  return { status: daysLeft <= SOON_DAYS ? "at-risk" : "approved", text: words.left.replace("{days}", days) };
}
