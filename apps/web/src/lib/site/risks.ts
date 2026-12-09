/**
 * Risk register of a contract (spec 344): the API's shapes, the page text in both languages, and the A4 register
 * printed on the contract letterhead with its 5×5 heat map. Information only.
 */

import { DISCIPLINE_TEXT } from "@/lib/site/itp";

import { type PaperBlock, type PaperDoc, RECORD_TITLES, type Text2 } from "./forms/record-papers";

export type RiskStatus = "open" | "watching" | "closed";
export type RiskBand = "low" | "medium" | "high" | "extreme";

export type RiskInput = {
  title: string;
  description: string | null;
  category: string;
  discipline: string | null;
  likelihood: number;
  impact: number;
  ownerAccountId: string | null;
  response: string;
  actions: string | null;
  reviewDate: string | null;
  status: RiskStatus;
};

export type Risk = RiskInput & {
  id: string;
  number: number;
  score: number;
  band: RiskBand;
  ownerName: string | null;
  reviewDue: boolean;
  raisedBy: { name: string; company: string };
  raisedAt: string;
  closedAt: string | null;
  recordVersion: number;
  canEdit: boolean;
  history: { action: "raised" | "changed" | "closed" | "reopened"; by: string; at: string; fields: string[] }[];
};

export type RiskRegister = {
  canRaise: boolean;
  canClose: boolean;
  today: string;
  people: { id: string; name: string; company: string; side: "owner" | "contractor" | "consultant" }[];
  risks: Risk[];
};

const t = (en: string, ar: string): Text2 => ({ en, ar });

export const CATEGORY_TEXT: Record<string, Text2> = {
  design: t("Design", "التصميم"),
  "site-conditions": t("Site conditions", "ظروف الموقع"),
  safety: t("Safety", "السلامة"),
  quality: t("Quality", "الجودة"),
  schedule: t("Schedule", "البرنامج الزمني"),
  cost: t("Cost", "التكلفة"),
  procurement: t("Procurement", "التوريدات"),
  approvals: t("Approvals", "الاعتمادات"),
  environment: t("Environment", "البيئة"),
  other: t("Other", "أخرى"),
};

export const RESPONSE_TEXT: Record<string, Text2> = {
  avoid: t("Avoid", "تجنب"),
  reduce: t("Reduce", "تقليل"),
  transfer: t("Transfer", "نقل"),
  accept: t("Accept", "قبول"),
};

export const STATUS_TEXT: Record<RiskStatus, Text2> = {
  open: t("Open", "مفتوح"),
  watching: t("Watching", "تحت المتابعة"),
  closed: t("Closed", "مغلق"),
};

export const BAND_TEXT: Record<RiskBand, Text2> = {
  low: t("Low", "منخفض"),
  medium: t("Medium", "متوسط"),
  high: t("High", "مرتفع"),
  extreme: t("Extreme", "حرج"),
};

export const ACTION_TEXT: Record<Risk["history"][number]["action"], Text2> = {
  raised: t("Raised", "سُجّل"),
  changed: t("Changed", "عُدّل"),
  closed: t("Closed", "أُغلق"),
  reopened: t("Reopened", "أعيد فتحه"),
};

export const SCALE_TEXT: Record<number, Text2> = {
  1: t("1 Very low", "١ ضعيف جدًا"),
  2: t("2 Low", "٢ ضعيف"),
  3: t("3 Medium", "٣ متوسط"),
  4: t("4 High", "٤ مرتفع"),
  5: t("5 Very high", "٥ مرتفع جدًا"),
};

export function band(score: number): RiskBand {
  if (score >= 20) return "extreme";
  if (score >= 10) return "high";
  if (score >= 5) return "medium";
  return "low";
}

export const risksCopy = {
  en: {
    pageTitle: "Risk register",
    intro:
      "Risks on this contract, seen by every party. Anyone on the contract can raise one; the person who raised it, its owner, the owner's project manager or the resident engineer can change it, and only the last two can close it. Information only.",
    pickContract: "Open this page from a contract to see its risks.",
    openInspections: "Open inspections",
    print: "Print / save PDF",
    heatMap: "Open and watched risks by likelihood and impact",
    likelihood: "Likelihood",
    impact: "Impact",
    raise: "Raise a risk",
    edit: "Change",
    cancel: "Cancel",
    save: "Save",
    saving: "Saving…",
    title: "Risk",
    description: "Description",
    category: "Category",
    discipline: "Discipline",
    noDiscipline: "—",
    owner: "Risk owner",
    noOwner: "Not set",
    response: "Response",
    actions: "Actions",
    reviewDate: "Review by",
    status: "Status",
    score: "Score",
    raisedBy: "Raised by",
    history: "History",
    none: "No risks yet.",
    reviewDue: "Review due",
    closedOnly: "Only the owner's project manager or the resident engineer can close or reopen a risk.",
    conflict: "Someone changed this risk. Reload the page and try again.",
    invalid: "Check the fields: a title, likelihood and impact from 1 to 5 are needed.",
    forbidden: "You cannot change this risk.",
    failed: "Could not save. Try again.",
    loadFailed: "The risk register could not be loaded for this contract.",
    showClosed: "Show closed",
  },
  ar: {
    pageTitle: "سجل المخاطر",
    intro:
      "مخاطر هذا العقد ويراها كل الأطراف. يمكن لأي شخص على العقد تسجيل خطر؛ ويعدله من سجله أو المسؤول عنه أو مدير المشروع للمالك أو المهندس المقيم، والأخيران فقط يغلقانه. للعلم فقط.",
    pickContract: "افتح هذه الصفحة من عقد لعرض مخاطره.",
    openInspections: "فتح طلبات الفحص",
    print: "طباعة / حفظ PDF",
    heatMap: "المخاطر المفتوحة وتحت المتابعة حسب الاحتمال والأثر",
    likelihood: "الاحتمال",
    impact: "الأثر",
    raise: "تسجيل خطر",
    edit: "تعديل",
    cancel: "إلغاء",
    save: "حفظ",
    saving: "جارٍ الحفظ…",
    title: "الخطر",
    description: "الوصف",
    category: "الفئة",
    discipline: "القسم",
    noDiscipline: "—",
    owner: "المسؤول عن الخطر",
    noOwner: "غير محدد",
    response: "الاستجابة",
    actions: "الإجراءات",
    reviewDate: "المراجعة قبل",
    status: "الحالة",
    score: "الدرجة",
    raisedBy: "سجله",
    history: "السجل",
    none: "لا توجد مخاطر بعد.",
    reviewDue: "حان موعد المراجعة",
    closedOnly: "يغلق الخطر أو يعيد فتحه مدير المشروع للمالك أو المهندس المقيم فقط.",
    conflict: "عدّل شخص آخر هذا الخطر. أعد تحميل الصفحة وحاول مرة أخرى.",
    invalid: "راجع الحقول: مطلوب عنوان، واحتمال وأثر من ١ إلى ٥.",
    forbidden: "لا يمكنك تعديل هذا الخطر.",
    failed: "تعذر الحفظ. حاول مرة أخرى.",
    loadFailed: "تعذر تحميل سجل المخاطر لهذا العقد.",
    showClosed: "عرض المغلقة",
  },
} as const;

export type RisksCopy = (typeof risksCopy)["en" | "ar"];

/** Codes and dates kept on one line, left to right, inside Arabic tables. */
export function unbroken(value: string): string {
  return value
    ? `${String.fromCharCode(0x2066)}${value.replaceAll("-", String.fromCharCode(0x2011))}${String.fromCharCode(0x2069)}`
    : "";
}

export const riskNumber = (number: number) => `RSK-${String(number).padStart(3, "0")}`;

/** Counts of open and watched risks per likelihood (rows, 5 at the top) and impact (columns 1–5). */
export function heatMap(risks: Risk[]): number[][] {
  const grid = [5, 4, 3, 2, 1].map(() => [0, 0, 0, 0, 0]);
  for (const risk of risks) {
    if (risk.status !== "closed") grid[5 - risk.likelihood][risk.impact - 1] += 1;
  }
  return grid;
}

/** The register on letterhead: heat map, then every risk. Signature lines are left blank. */
export function risksPaper(register: RiskRegister, locale: "en" | "ar"): PaperDoc {
  const grid = heatMap(register.risks);
  const discipline = (value: string | null) => (value ? (DISCIPLINE_TEXT[value]?.[locale] ?? value) : "—");
  const blocks: PaperBlock[] = [
    { kind: "part", title: t("1. Heat map (open and watched)", "١. خريطة المخاطر (المفتوحة وتحت المتابعة)") },
    {
      kind: "table",
      label: null,
      columns: [
        { label: t("Likelihood \\ Impact", "الاحتمال \\ الأثر") },
        ...[1, 2, 3, 4, 5].map((impact) => ({ label: t(String(impact), String(impact)), numeric: true })),
      ],
      rows: grid.map((row, index) => [
        SCALE_TEXT[5 - index][locale],
        ...row.map((count) => (count ? String(count) : "")),
      ]),
    },
    { kind: "part", title: t("2. Risks", "٢. المخاطر") },
    {
      kind: "table",
      label: null,
      columns: [
        { label: t("No.", "رقم") },
        { label: t("Risk", "الخطر") },
        { label: t("Category / discipline", "الفئة / القسم") },
        { label: t("L × I = score", "احتمال × أثر = درجة") },
        { label: t("Owner", "المسؤول") },
        { label: t("Response / actions", "الاستجابة / الإجراءات") },
        { label: t("Review", "المراجعة") },
        { label: t("Status", "الحالة") },
      ],
      rows: register.risks.map((risk) => [
        unbroken(riskNumber(risk.number)),
        risk.title,
        [CATEGORY_TEXT[risk.category]?.[locale] ?? risk.category, risk.discipline ? discipline(risk.discipline) : ""]
          .filter(Boolean)
          .join(" / "),
        `${unbroken(`${risk.likelihood}×${risk.impact}=${risk.score}`)} ${BAND_TEXT[risk.band][locale]}`,
        risk.ownerName ?? "—",
        `${RESPONSE_TEXT[risk.response]?.[locale] ?? risk.response}${risk.actions ? ` — ${risk.actions}` : ""}`,
        unbroken(risk.reviewDate ?? ""),
        STATUS_TEXT[risk.status][locale],
      ]),
      printRows: 3,
    },
  ];
  return {
    title: RECORD_TITLES.risks,
    number: "",
    issued: register.today,
    blocks,
    signatures: [
      { label: t("Contractor", "المقاول"), who: null, at: null },
      { label: t("Resident engineer", "المهندس المقيم"), who: null, at: null },
      { label: t("Owner's project manager", "مدير المشروع للمالك"), who: null, at: null },
    ],
  };
}
