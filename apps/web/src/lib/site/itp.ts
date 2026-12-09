/**
 * Inspection and Test Plan of a contract (spec 341): types, labels in both languages and small helpers shared by the
 * page, the editor and the printed plan. The API checks every line; nothing here decides policy.
 */

import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

export type ItpScope = "line" | "prefix" | "discipline";
export type ItpFrequency = "once" | "eachPour" | "perVolume" | "everyDays";
export type ItpPoint = "hold" | "witness" | "review";
export type ItpParty = "contractor" | "consultant";

export const ITP_DISCIPLINES = ["Architectural", "Structural", "Mechanical", "Electrical", "Plumbing"] as const;
export const ITP_SCOPES: ItpScope[] = ["line", "prefix", "discipline"];
export const ITP_FREQUENCIES: ItpFrequency[] = ["once", "eachPour", "perVolume", "everyDays"];
export const ITP_POINTS: ItpPoint[] = ["hold", "witness", "review"];
export const ITP_PARTIES: ItpParty[] = ["contractor", "consultant"];

export type ItpLine = {
  key: string;
  discipline: string;
  scope: ItpScope;
  workItemId: string | null;
  workItemCode: string | null;
  codePrefix: string | null;
  activity: string;
  check: string;
  frequency: ItpFrequency;
  every: number | null;
  point: ItpPoint;
  specRef: string;
  criteria: string;
  responsible: ItpParty;
  dueWithinDays: number | null;
};

export type ItpPlan = {
  id: string;
  contractId: string;
  version: number;
  state: "draft" | "issued" | "superseded";
  title: string;
  lines: ItpLine[];
  issuedAt: string | null;
  issuedBy: string | null;
  issuedBySignature: string | null;
  issuedByCompany: string | null;
  recordVersion: number;
};

export type ItpOverview = {
  canEdit: boolean;
  current: ItpPlan | null;
  draft: ItpPlan | null;
  history: {
    id: string;
    version: number;
    state: "issued" | "superseded";
    issuedAt: string | null;
    issuedBy: string | null;
  }[];
};

export type ItpComplianceLine = ItpLine & {
  required: number;
  done: number;
  pending: number;
  status: "done" | "missing" | "notStarted";
  overdue: boolean;
  dueDate: string | null;
  poured: number;
  pours: number;
};

export type ItpCompliance = {
  plan: { id: string; version: number; title: string; issuedAt: string } | null;
  today: string;
  lines: ItpComplianceLine[];
  summary: { done: number; missing: number; overdue: number; notStarted: number };
};

type Two = { en: string; ar: string };
const t = (en: string, ar: string): Two => ({ en, ar });

export const DISCIPLINE_TEXT: Record<string, Two> = {
  Architectural: t("Architectural", "معماري"),
  Structural: t("Structural", "إنشائي"),
  Mechanical: t("Mechanical", "ميكانيكا"),
  Electrical: t("Electrical", "كهرباء"),
  Plumbing: t("Plumbing", "صحي"),
};

export const SCOPE_TEXT: Record<ItpScope, Two> = {
  line: t("One BOQ line", "بند مقايسة واحد"),
  prefix: t("BOQ codes starting with", "بنود تبدأ بالرمز"),
  discipline: t("Whole discipline", "القسم بالكامل"),
};

export const FREQUENCY_TEXT: Record<ItpFrequency, Two> = {
  once: t("Once", "مرة واحدة"),
  eachPour: t("Each pour", "كل صبة"),
  perVolume: t("Every N m³ poured", "كل N م٣ مصبوبة"),
  everyDays: t("Every N days", "كل N يوم"),
};

export const POINT_TEXT: Record<ItpPoint, Two> = {
  hold: t("Hold point", "نقطة توقف"),
  witness: t("Witness point", "نقطة حضور"),
  review: t("Document review", "مراجعة مستندات"),
};

export const POINT_LETTER: Record<ItpPoint, string> = { hold: "H", witness: "W", review: "R" };

export const PARTY_TEXT: Record<ItpParty, Two> = {
  contractor: t("Contractor", "المقاول"),
  consultant: t("Consultant", "الاستشاري"),
};

export const itpCopy = {
  en: {
    pageTitle: "Inspection and Test Plan",
    intro:
      "What must be inspected or tested, on which part of the work and how often, compared with what was recorded. Information only: nothing is blocked.",
    pickContract: "Open this page from a contract to see its plan.",
    openInspections: "Open inspections",
    noPlan: "No plan has been issued for this contract yet.",
    noPlanEditor: "No plan has been issued yet. Start a draft to write one.",
    version: "Version",
    issuedBy: "Issued by",
    issuedOn: "Issued on",
    startDraft: "Start a new version",
    startFirst: "Start the plan",
    draftTitle: "Draft",
    draftHint: "Only the consultant side sees the draft. Issuing it replaces the current version, which is kept.",
    planTitle: "Plan title",
    addLine: "Add line",
    removeLine: "Remove",
    save: "Save draft",
    saving: "Saving…",
    saved: "Saved.",
    issue: "Issue this version",
    issueConfirm: "Issue this version to every party on the contract?",
    issued: "Issued.",
    print: "Print / save PDF",
    printDraft: "Print draft",
    history: "Versions",
    superseded: "Superseded",
    current: "Current",
    compliance: "Done against the plan",
    today: "As of",
    summaryDone: "Done",
    summaryMissing: "Missing",
    summaryOverdue: "Overdue",
    summaryNotStarted: "Not started",
    colNo: "No.",
    colActivity: "Activity",
    colScope: "Scope",
    colCheck: "Check",
    colFrequency: "How often",
    colPoint: "Point",
    colRequired: "Needed",
    colDone: "Done",
    colPending: "Waiting",
    colStatus: "Status",
    statusDone: "Done",
    statusMissing: "Missing",
    statusNotStarted: "No work yet",
    overdueSince: "Overdue since",
    dueBy: "Due by",
    poured: "poured",
    discipline: "Discipline",
    scope: "Scope",
    boqLine: "BOQ line",
    codePrefix: "Code starts with",
    activity: "Activity",
    check: "Checked by",
    inspection: "Inspection request",
    frequency: "How often",
    every: "N",
    everyVolume: "m³",
    everyDays: "days",
    point: "Point",
    responsible: "Responsible",
    specRef: "Specification ref.",
    criteria: "Acceptance criteria",
    dueWithinDays: "Overdue after (days)",
    dueWithinHint: "Leave empty to show a missing check without an overdue date.",
    pickBoq: "— Pick a BOQ line —",
    failed: "That did not work. Reload and try again.",
    forbidden: "Only the consultant site or resident engineer can change the plan.",
    conflict: "The plan changed or a draft already exists. Reload the page.",
    invalid: "Some lines are not complete. Each needs an activity, and the scope details for its kind.",
    empty: "Add at least one line before issuing.",
  },
  ar: {
    pageTitle: "خطة الفحص والاختبار",
    intro:
      "ما يجب فحصه أو اختباره، وعلى أي جزء من الأعمال، وكم مرة، مقارنةً بما تم تسجيله. للعلم فقط: لا يتم إيقاف أي خطوة.",
    pickContract: "افتح هذه الصفحة من عقد لعرض خطته.",
    openInspections: "فتح الفحوصات",
    noPlan: "لم يتم إصدار خطة لهذا العقد بعد.",
    noPlanEditor: "لم يتم إصدار خطة بعد. ابدأ مسودة لكتابتها.",
    version: "الإصدار",
    issuedBy: "أصدرها",
    issuedOn: "تاريخ الإصدار",
    startDraft: "بدء إصدار جديد",
    startFirst: "بدء الخطة",
    draftTitle: "مسودة",
    draftHint: "المسودة يراها الاستشاري فقط. إصدارها يحل محل الإصدار الحالي مع الاحتفاظ به.",
    planTitle: "عنوان الخطة",
    addLine: "إضافة بند",
    removeLine: "حذف",
    save: "حفظ المسودة",
    saving: "جارٍ الحفظ…",
    saved: "تم الحفظ.",
    issue: "إصدار هذه النسخة",
    issueConfirm: "إصدار هذه النسخة لكل أطراف العقد؟",
    issued: "تم الإصدار.",
    print: "طباعة / حفظ PDF",
    printDraft: "طباعة المسودة",
    history: "الإصدارات",
    superseded: "ملغى بإصدار أحدث",
    current: "الحالي",
    compliance: "المنفذ مقارنةً بالخطة",
    today: "حتى تاريخ",
    summaryDone: "منفذ",
    summaryMissing: "ناقص",
    summaryOverdue: "متأخر",
    summaryNotStarted: "لم يبدأ",
    colNo: "م",
    colActivity: "النشاط",
    colScope: "النطاق",
    colCheck: "الفحص",
    colFrequency: "التكرار",
    colPoint: "النقطة",
    colRequired: "المطلوب",
    colDone: "المنفذ",
    colPending: "قيد الانتظار",
    colStatus: "الحالة",
    statusDone: "منفذ",
    statusMissing: "ناقص",
    statusNotStarted: "لا أعمال بعد",
    overdueSince: "متأخر منذ",
    dueBy: "مطلوب قبل",
    poured: "مصبوب",
    discipline: "القسم",
    scope: "النطاق",
    boqLine: "بند المقايسة",
    codePrefix: "الرمز يبدأ بـ",
    activity: "النشاط",
    check: "يتم الفحص بواسطة",
    inspection: "طلب فحص",
    frequency: "التكرار",
    every: "N",
    everyVolume: "م٣",
    everyDays: "يوم",
    point: "النقطة",
    responsible: "المسؤول",
    specRef: "مرجع المواصفات",
    criteria: "معايير القبول",
    dueWithinDays: "يعتبر متأخرًا بعد (يوم)",
    dueWithinHint: "اتركه فارغًا لإظهار الفحص الناقص بدون تاريخ تأخير.",
    pickBoq: "— اختر بند مقايسة —",
    failed: "لم تنجح العملية. أعد تحميل الصفحة وحاول مرة أخرى.",
    forbidden: "مهندس الموقع أو المهندس المقيم للاستشاري فقط يمكنه تعديل الخطة.",
    conflict: "تغيرت الخطة أو توجد مسودة بالفعل. أعد تحميل الصفحة.",
    invalid: "بعض البنود غير مكتملة. كل بند يحتاج نشاطًا وتفاصيل النطاق حسب نوعه.",
    empty: "أضف بندًا واحدًا على الأقل قبل الإصدار.",
  },
} satisfies Record<DashboardLocale, Record<string, string>>;

export type ItpCopy = (typeof itpCopy)[DashboardLocale];

/** The scope as one short line: "C-04", "C-*" or "Structural". */
export function scopeText(
  line: Pick<ItpLine, "scope" | "workItemCode" | "codePrefix" | "discipline">,
  locale: DashboardLocale,
) {
  if (line.scope === "line") return line.workItemCode ?? "";
  if (line.scope === "prefix") return `${line.codePrefix ?? ""}*`;
  return DISCIPLINE_TEXT[line.discipline]?.[locale] ?? line.discipline;
}

/** How often, with the number filled in: "Every 50 m³ poured". */
export function frequencyText(line: Pick<ItpLine, "frequency" | "every">, locale: DashboardLocale) {
  const text = FREQUENCY_TEXT[line.frequency]?.[locale] ?? line.frequency;
  return line.every === null ? text : text.replace("N", String(line.every));
}

/** The check as named on the plan: "Inspection request" or the form's title. */
export function checkText(check: string, formTitles: Record<string, Two>, locale: DashboardLocale) {
  if (check === "inspection") return itpCopy[locale].inspection;
  return formTitles[check]?.[locale] ?? check;
}

export function newLineKey(): string {
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `l-${random
    .replace(/[^a-z0-9-]/gi, "")
    .toLowerCase()
    .slice(0, 36)}`;
}

/** The line as sent to the API: only the fields it accepts. */
export function lineInput(line: ItpLine): Record<string, unknown> {
  return {
    key: line.key,
    discipline: line.discipline,
    scope: line.scope,
    workItemId: line.scope === "line" ? line.workItemId : null,
    codePrefix: line.scope === "prefix" ? (line.codePrefix ?? "") : null,
    activity: line.activity,
    check: line.check,
    frequency: line.frequency,
    every: line.frequency === "perVolume" || line.frequency === "everyDays" ? line.every : null,
    point: line.point,
    specRef: line.specRef,
    criteria: line.criteria,
    responsible: line.responsible,
    dueWithinDays: line.dueWithinDays,
  };
}

export function itpHref(path: string, projectId: string, contractId: string, extra: Record<string, string> = {}) {
  return `${path}?${new URLSearchParams({ projectId, contractId, ...extra }).toString()}`;
}
