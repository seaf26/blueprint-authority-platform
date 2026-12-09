/**
 * Poured concrete against the contract quantity (spec 343): the API's view, the page text in both languages, and the
 * A4 sheet printed on the contract letterhead. Information only; nothing is blocked.
 */

import { type PaperBlock, type PaperDoc, RECORD_TITLES, type Text2 } from "./forms/record-papers";

export type ConcreteLine = {
  code: string;
  description: string;
  unit: string | null;
  inCurrentVersion: boolean;
  contractQuantity: number | null;
  requested: number;
  permitted: number;
  poured: number;
  pours: number;
  accepted: number;
  usedPercent: number | null;
  left: number | null;
  overContract: boolean;
};

export type ConcretePour = {
  number: number;
  castDate: string | null;
  code: string | null;
  elements: string;
  poured: number;
  rejected: number;
  permitted: number | null;
  permitNumbers: number[];
  flag: "overPermit" | "noPermit" | null;
};

export type ConcreteView = {
  canEdit: boolean;
  tolerancePercent: number | null;
  recordVersion: number;
  lines: ConcreteLine[];
  pours: ConcretePour[];
  totals: {
    contractQuantity: number;
    poured: number;
    withoutLine: number;
    overPermit: number;
    noPermit: number;
    overContract: number;
  };
};

export const concreteCopy = {
  en: {
    pageTitle: "Concrete: poured against planned",
    intro:
      "For each BOQ line in m³: the contract quantity, what pour permits asked for and permitted, what casting reports poured (trucks not rejected) and what inspections accepted. Each pour is checked against the permit for the same line and date. Information only: nothing is blocked.",
    pickContract: "Open this page from a contract to see its concrete.",
    openInspections: "Open inspections",
    print: "Print / save PDF",
    tilePoured: "Poured (m³)",
    tileContract: "Contract quantity (m³)",
    tileOverPermit: "Pours over permit",
    tileNoPermit: "Pours without a permit",
    tileWithoutLine: "Pours without a BOQ line",
    tolerance: "Mark lines poured over the contract quantity by more than",
    toleranceNone: "No tolerance set: lines over the contract quantity are shown, not marked.",
    toleranceSet: (value: number) => `Lines poured more than ${value}% over the contract quantity are marked.`,
    toleranceHint: "Leave empty to show the figures only. Set by the consultant's site or resident engineer.",
    save: "Save",
    saving: "Saving…",
    saved: "Saved.",
    conflict: "Someone changed this setting. Reload the page and try again.",
    invalid: "Enter a number from 0 to 100, or leave it empty.",
    forbidden: "Only the consultant's site or resident engineer can change this.",
    failed: "Could not save. Try again.",
    loadFailed: "The concrete view could not be loaded for this contract.",
  },
  ar: {
    pageTitle: "الخرسانة: المصبوب مقابل المخطط",
    intro:
      "لكل بند مقايسة بالمتر المكعب: كمية العقد، وما طُلب وصُرّح به في تصاريح الصب، وما صُب في سجلات الصبات (السيارات غير المرفوضة)، وما قُبل في الفحوص. تُقارن كل صبة بتصريح نفس البند والتاريخ. للعلم فقط: لا يتوقف أي شيء.",
    pickContract: "افتح هذه الصفحة من عقد لعرض خرسانته.",
    openInspections: "فتح طلبات الفحص",
    print: "طباعة / حفظ PDF",
    tilePoured: "المصبوب (م٣)",
    tileContract: "كمية العقد (م٣)",
    tileOverPermit: "صبات أكثر من التصريح",
    tileNoPermit: "صبات بدون تصريح",
    tileWithoutLine: "صبات بدون بند مقايسة",
    tolerance: "تمييز البنود التي يزيد المصبوب فيها عن كمية العقد بأكثر من",
    toleranceNone: "لم تُحدد نسبة سماح: تظهر البنود الزائدة عن كمية العقد دون تمييز.",
    toleranceSet: (value: number) => `تُميَّز البنود التي يزيد المصبوب فيها عن كمية العقد بأكثر من ${value}٪.`,
    toleranceHint: "اتركها فارغة لعرض الأرقام فقط. يحددها مهندس الموقع أو المهندس المقيم للاستشاري.",
    save: "حفظ",
    saving: "جارٍ الحفظ…",
    saved: "تم الحفظ.",
    conflict: "غيّر شخص آخر هذا الإعداد. أعد تحميل الصفحة وحاول مرة أخرى.",
    invalid: "أدخل رقمًا من 0 إلى 100، أو اتركه فارغًا.",
    forbidden: "يغير هذا مهندس الموقع أو المهندس المقيم للاستشاري فقط.",
    failed: "تعذر الحفظ. حاول مرة أخرى.",
    loadFailed: "تعذر تحميل عرض الخرسانة لهذا العقد.",
  },
} as const;

const t = (en: string, ar: string): Text2 => ({ en, ar });

const FLAGS: Record<string, Text2> = {
  overPermit: t("Over permit", "أكثر من التصريح"),
  noPermit: t("No permit", "بدون تصريح"),
};

export function flagText(flag: ConcretePour["flag"], locale: "en" | "ar"): string {
  return flag ? FLAGS[flag][locale] : "";
}

// Codes print on one line (non-breaking hyphen) and left to right, also on the Arabic sheet.
const NB_HYPHEN = String.fromCharCode(0x2011);
const LTR_START = String.fromCharCode(0x2066);
const LTR_END = String.fromCharCode(0x2069);
const code = (value: string) => `${LTR_START}${value.replaceAll("-", NB_HYPHEN)}${LTR_END}`;

/** BOQ descriptions are often "English | Arabic": print the half in the sheet's language. */
export function descriptionText(value: string, locale: "en" | "ar"): string {
  const parts = value.split(" | ");
  const text = parts.length === 2 ? parts[locale === "ar" ? 1 : 0] : value;
  return text.length > 90 ? `${text.slice(0, 89)}…` : text;
}

const n = (value: number | null) => (value === null ? "—" : String(value));
const permits = (numbers: number[]) => numbers.map((number) => `PP-${String(number).padStart(3, "0")}`).join(", ");

/** Lines and pours on the contract letterhead; the signature lines are left blank to sign on paper. */
export function concretePaper(view: ConcreteView, today: string, locale: "en" | "ar"): PaperDoc {
  const overMark = locale === "ar" ? " ▲ زائد" : " ▲ over";
  const blocks: PaperBlock[] = [
    {
      kind: "fields",
      items: [
        {
          label: t("Over-contract tolerance", "نسبة السماح فوق كمية العقد"),
          value: view.tolerancePercent === null ? t("Not set", "غير محددة")[locale] : `${view.tolerancePercent}%`,
          ltr: view.tolerancePercent !== null,
        },
      ],
    },
    { kind: "part", title: t("1. By BOQ line (m³)", "١. حسب بند المقايسة (م٣)") },
    {
      kind: "table",
      label: null,
      columns: [
        { label: t("BOQ line", "البند") },
        { label: t("Description", "الوصف") },
        { label: t("Contract", "العقد"), numeric: true },
        { label: t("Asked for", "مطلوب"), numeric: true },
        { label: t("Permitted", "مصرح"), numeric: true },
        { label: t("Poured", "مصبوب"), numeric: true },
        { label: t("Accepted", "مقبول"), numeric: true },
        { label: t("Used %", "نسبة"), numeric: true },
        { label: t("Left", "المتبقي"), numeric: true },
      ],
      rows: view.lines.map((line) => [
        code(line.code),
        descriptionText(line.description, locale),
        n(line.contractQuantity),
        String(line.requested),
        String(line.permitted),
        `${line.poured}${line.overContract ? overMark : ""}`,
        String(line.accepted),
        line.usedPercent === null ? "—" : `${line.usedPercent}%`,
        n(line.left),
      ]),
      printRows: 1,
    },
    { kind: "part", title: t("2. Each pour against its permit", "٢. كل صبة مقابل تصريحها") },
    {
      kind: "table",
      label: null,
      columns: [
        { label: t("CR", "السجل") },
        { label: t("Cast", "الصب") },
        { label: t("BOQ line", "البند") },
        { label: t("Elements", "العناصر") },
        { label: t("Permit", "التصريح") },
        { label: t("Permitted", "مصرح"), numeric: true },
        { label: t("Poured", "مصبوب"), numeric: true },
        { label: t("Rejected", "مرفوض"), numeric: true },
        { label: t("Check", "الملاحظة") },
      ],
      rows: view.pours.map((pour) => [
        `CR-${String(pour.number).padStart(3, "0")}`,
        pour.castDate ?? "",
        pour.code ? code(pour.code) : "—",
        pour.elements,
        permits(pour.permitNumbers),
        n(pour.permitted),
        String(pour.poured),
        String(pour.rejected),
        flagText(pour.flag, locale),
      ]),
      printRows: 1,
    },
  ];
  return {
    title: RECORD_TITLES.concrete,
    number: "",
    issued: today,
    blocks,
    signatures: [
      { label: t("Contractor site engineer", "مهندس موقع المقاول"), who: null, at: null },
      { label: t("Consultant QS / site engineer", "مهندس الكميات / الموقع للاستشاري"), who: null, at: null },
      { label: t("Resident engineer", "المهندس المقيم"), who: null, at: null },
    ],
  };
}
