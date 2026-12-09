/**
 * Printed AMC layouts for records the system already keeps (owner request 2026-12-08, batch 2): inspection request
 * (#1), RFI (#4), drawing submittal (#6), change request (#13), change value (#14), NCR (#26), NCR log (#27) and
 * inspection request log (#28). Nothing here changes a record: each mapper turns an existing read into a paper sheet.
 * Labels carry both languages; text people typed is printed as entered.
 */

import {
  checkText,
  DISCIPLINE_TEXT,
  frequencyText,
  type ItpPlan,
  PARTY_TEXT,
  POINT_LETTER,
  scopeText,
} from "@/lib/site/itp";

import { projectDay } from "./site-forms";

export type Text2 = { en: string; ar: string };

export type PaperBlock =
  | { kind: "fields"; items: { label: Text2; value: string; ltr?: boolean }[] }
  | { kind: "text"; label: Text2; value: string }
  | { kind: "choices"; label: Text2; options: { label: Text2; checked: boolean }[] }
  | {
      kind: "table";
      label: Text2 | null;
      columns: { label: Text2; numeric?: boolean }[];
      rows: string[][];
      printRows?: number;
    }
  | { kind: "part"; title: Text2 };

export type PaperSignature = { label: Text2; who: string | null; at: string | null; image?: string | null };

export type PaperDoc = {
  title: Text2;
  number: string;
  issued: string;
  blocks: PaperBlock[];
  signatures: PaperSignature[];
};

export type RecordKind =
  | "ir"
  | "ir-log"
  | "rfi"
  | "drawing"
  | "ncr"
  | "ncr-log"
  | "change-request"
  | "change-value"
  | "meeting"
  | "itp"
  | "quality-report"
  | "concrete"
  | "risks"
  | "change-log";

export const RECORD_KINDS: RecordKind[] = [
  "ir",
  "ir-log",
  "rfi",
  "drawing",
  "ncr",
  "ncr-log",
  "change-request",
  "change-value",
  "meeting",
  "itp",
  "quality-report",
  "concrete",
  "risks",
  "change-log",
];

/** Kinds that print a whole register rather than one record. */
export const LOG_KINDS = new Set<RecordKind>(["ir-log", "ncr-log"]);

const t = (en: string, ar: string): Text2 => ({ en, ar });

export const RECORD_TITLES: Record<RecordKind, Text2> = {
  ir: t("Inspection Request (IR)", "طلب فحص (IR)"),
  "ir-log": t("Inspection Request Log", "سجل طلبات الفحص"),
  rfi: t("Request for Information (RFI)", "طلب استيضاح (RFI)"),
  drawing: t("Drawing Submittal Form", "طلب اعتماد رسومات"),
  ncr: t("Non-Conformance Report (NCR)", "تقرير عدم مطابقة (NCR)"),
  "ncr-log": t("Non-Conformance Log", "سجل حالات عدم المطابقة"),
  "change-request": t("Change Request (RC)", "طلب تغيير (RC)"),
  "change-value": t("Change Value", "قيمة التغيير"),
  meeting: t("Minutes of Meeting", "محضر اجتماع"),
  itp: t("Inspection and Test Plan (ITP)", "خطة الفحص والاختبار (ITP)"),
  "quality-report": t("Monthly Quality Report", "تقرير الجودة الشهري"),
  concrete: t("Concrete Poured against Planned", "متابعة كميات الخرسانة المصبوبة"),
  risks: t("Risk Register", "سجل المخاطر"),
  "change-log": t("Change Log", "سجل التغييرات"),
};

const CODES: Record<RecordKind, string> = {
  ir: "IR",
  "ir-log": "IRL",
  rfi: "RFI",
  drawing: "DSF",
  ncr: "NCR",
  "ncr-log": "NCL",
  "change-request": "RC",
  "change-value": "CV",
  meeting: "MOM",
  itp: "ITP",
  "quality-report": "QR",
  concrete: "CQ",
  risks: "RSK",
  "change-log": "CHL",
};

export function paperNumber(kind: RecordKind, number: number | null): string {
  return number === null ? "" : `${CODES[kind]}-${String(number).padStart(3, "0")}`;
}

const DISCIPLINES: Record<string, Text2> = {
  civil: t("Civil", "مدني"),
  structural: t("Structural", "إنشائي"),
  architectural: t("Architectural", "معماري"),
  mechanical: t("Mechanical", "ميكانيكا"),
  electrical: t("Electrical", "كهرباء"),
  plumbing: t("Plumbing", "صحي"),
  mep: t("MEP", "كهروميكانيك"),
};

/** Discipline as printed; unknown values print as stored. */
export function disciplineText(value: string | null | undefined, locale: "en" | "ar"): string {
  if (!value) return "";
  const known = DISCIPLINES[value.toLowerCase()];
  return known ? known[locale] : value;
}

const PAPER_DISCIPLINES = ["mechanical", "electrical", "architectural", "civil"] as const;

function disciplineBoxes(value: string | null): PaperBlock {
  const normal = value?.toLowerCase() === "structural" ? "civil" : value?.toLowerCase();
  return {
    kind: "choices",
    label: t("Discipline", "القسم"),
    options: PAPER_DISCIPLINES.map((one) => ({ label: DISCIPLINES[one], checked: normal === one })),
  };
}

// ---------- Inspection requests (register from /site/registers/inspection-requests) ----------

export type IrRegisterItem = {
  id: string;
  inspectionNumber: number | null;
  resubmissionOf: string | null;
  workItem: { code: string; description: string; unit: string | null } | null;
  drawing: { number: string; title: string; revision: number } | null;
  location: string;
  activity: string;
  discipline: string;
  inspectionType: string;
  state: string;
  window: { start: string; end: string } | null;
  submittedAt: string | null;
  dueAt: string | null;
  submittedBy: string;
  submittedBySignature?: string | null;
  result: {
    grade: string;
    reason: string | null;
    decidedAt: string | null;
    decidedBy: string;
    decidedBySignature?: string | null;
  } | null;
};

export const GRADE_TEXT: Record<string, Text2> = {
  A: t("A — Accepted", "A — مقبول"),
  B: t("B — Accepted with conditions", "B — مقبول بملاحظات"),
  C: t("C — Corrections required, re-inspect", "C — يلزم التصحيح وإعادة الفحص"),
  D: t("D — Rejected, NCR raised", "D — مرفوض وصدر تقرير عدم مطابقة"),
};

export const IR_STATE_TEXT: Record<string, Text2> = {
  submitted: t("Waiting for the consultant", "بانتظار الاستشاري"),
  claimed: t("With the consultant", "لدى الاستشاري"),
  graded: t("Answered", "تم الرد"),
  accepted: t("Accepted", "مقبول"),
  "accepted-with-conditions": t("Accepted with conditions", "مقبول بملاحظات"),
  "correction-required": t("Corrections required", "يلزم التصحيح"),
  rejected: t("Rejected", "مرفوض"),
  "ncr-issued": t("Rejected, NCR raised", "مرفوض وصدر تقرير عدم مطابقة"),
};

function stateText(map: Record<string, Text2>, value: string, locale: "en" | "ar"): string {
  return map[value]?.[locale] ?? value;
}

export function irPaper(item: IrRegisterItem, timeZone: string, locale: "en" | "ar"): PaperDoc {
  const day = (iso: string | null) => projectDay(iso, timeZone);
  const grade = item.result?.grade ?? null;
  return {
    title: RECORD_TITLES.ir,
    number: paperNumber("ir", item.inspectionNumber),
    issued: day(item.submittedAt),
    blocks: [
      {
        kind: "fields",
        items: [
          { label: t("Work to be inspected", "العمل المطلوب للفحص"), value: item.activity },
          { label: t("Inspection type", "نوع الفحص"), value: item.inspectionType },
          {
            label: t("BOQ item", "بند المقايسة"),
            value: item.workItem ? `${item.workItem.code} — ${item.workItem.description}` : "",
          },
          {
            label: t("Drawing no.", "رقم اللوحة"),
            value: item.drawing ? `${item.drawing.number} rev ${item.drawing.revision}` : "",
            ltr: true,
          },
          { label: t("Area / grid", "المنطقة"), value: item.location },
          {
            label: t("Inspection date", "تاريخ الفحص"),
            value: item.window ? `${item.window.start} → ${item.window.end}` : "",
            ltr: true,
          },
          { label: t("Answer due", "موعد الرد"), value: day(item.dueAt), ltr: true },
          { label: t("Status", "الحالة"), value: stateText(IR_STATE_TEXT, item.state, locale) },
        ],
      },
      disciplineBoxes(item.discipline),
      { kind: "part", title: t("Consultant result", "نتيجة الاستشاري") },
      {
        kind: "choices",
        label: t("Result", "النتيجة"),
        options: [
          { label: t("Approved", "مقبول"), checked: grade === "A" },
          { label: t("Approved as noted", "مقبول بملاحظات"), checked: grade === "B" },
          { label: t("Not approved", "غير مقبول"), checked: grade === "C" || grade === "D" },
        ],
      },
      {
        kind: "fields",
        items: [
          { label: t("Grade", "الدرجة"), value: grade ? (GRADE_TEXT[grade]?.[locale] ?? grade) : "" },
          { label: t("Inspected on", "تاريخ الفحص الفعلي"), value: day(item.result?.decidedAt ?? null), ltr: true },
        ],
      },
      { kind: "text", label: t("Consultant comments", "ملاحظات الاستشاري"), value: item.result?.reason ?? "" },
    ],
    signatures: [
      {
        label: t("Contractor", "المقاول"),
        who: item.submittedBy || null,
        at: day(item.submittedAt),
        image: item.submittedBySignature ?? null,
      },
      {
        label: t("Consultant engineer", "المهندس الاستشاري"),
        who: item.result?.decidedBy ? item.result.decidedBy : null,
        at: day(item.result?.decidedAt ?? null),
        image: item.result?.decidedBySignature ?? null,
      },
      { label: t("Supervision team leader", "قائد طاقم الإشراف"), who: null, at: null },
    ],
  };
}

export function irLogPaper(items: IrRegisterItem[], timeZone: string, locale: "en" | "ar"): PaperDoc {
  const day = (iso: string | null) => projectDay(iso, timeZone);
  return {
    title: RECORD_TITLES["ir-log"],
    number: "",
    issued: day(new Date().toISOString()),
    blocks: [
      {
        kind: "table",
        label: null,
        columns: [
          { label: t("IR no.", "رقم الطلب") },
          { label: t("Submitted", "تاريخ التقديم") },
          { label: t("Work / activity", "العمل") },
          { label: t("Area", "المنطقة") },
          { label: t("Discipline", "القسم") },
          { label: t("Drawing", "اللوحة") },
          { label: t("Answered", "تاريخ الرد") },
          { label: t("Result", "النتيجة") },
          { label: t("Remarks", "ملاحظات") },
        ],
        rows: items.map((item) => [
          paperNumber("ir", item.inspectionNumber),
          day(item.submittedAt),
          item.activity,
          item.location,
          disciplineText(item.discipline, locale),
          item.drawing?.number ?? "",
          day(item.result?.decidedAt ?? null),
          item.result
            ? (GRADE_TEXT[item.result.grade]?.[locale] ?? item.result.grade)
            : stateText(IR_STATE_TEXT, item.state, locale),
          item.result?.reason ?? "",
        ]),
        printRows: 18,
      },
    ],
    signatures: [
      { label: t("Prepared by", "إعداد"), who: null, at: null },
      { label: t("Resident engineer", "المهندس المقيم"), who: null, at: null },
    ],
  };
}

// ---------- Shop drawings (register from /site/registers/shop-drawings) ----------

export type DrawingRegisterItem = {
  id: string;
  submittalNumber: number;
  discipline: string;
  drawingNumber: string;
  revision: number;
  title: string;
  status: string;
  reason: string | null;
  submittedAt: string | null;
  reviewedAt: string | null;
  submittedBy: string;
  reviewedBy: string;
  submittedBySignature?: string | null;
  reviewedBySignature?: string | null;
};

export const DRAWING_STATUS_TEXT: Record<string, Text2> = {
  submitted: t("Under review", "قيد المراجعة"),
  approved: t("Approved", "معتمد"),
  "approved-for-field": t("Approved for site", "معتمد للتنفيذ"),
  "revise-and-resubmit": t("Revise and resubmit", "يعدل ويعاد تقديمه"),
  rejected: t("Rejected", "مرفوض"),
};

export function drawingPaper(item: DrawingRegisterItem, timeZone: string, locale: "en" | "ar"): PaperDoc {
  const day = (iso: string | null) => projectDay(iso, timeZone);
  const approved = item.status === "approved" || item.status === "approved-for-field";
  return {
    title: RECORD_TITLES.drawing,
    number: paperNumber("drawing", item.submittalNumber),
    issued: day(item.submittedAt),
    blocks: [
      { kind: "part", title: t("Filled in by the contractor", "تملأ بمعرفة المقاول") },
      {
        kind: "fields",
        items: [
          { label: t("Submitted by", "مقدم من"), value: item.submittedBy },
          { label: t("Issue no.", "إصدار رقم"), value: String(item.revision), ltr: true },
          { label: t("Discipline", "القسم"), value: disciplineText(item.discipline, locale) },
        ],
      },
      {
        kind: "table",
        label: null,
        columns: [
          { label: t("No.", "مسلسل"), numeric: true },
          { label: t("Drawing no.", "رقم اللوحة") },
          { label: t("Description", "البيان / الوصف") },
          { label: t("Revision", "المراجعة"), numeric: true },
        ],
        rows: [["1", item.drawingNumber, item.title, String(item.revision)]],
        printRows: 4,
      },
      {
        kind: "text",
        label: t("Contractor's undertaking", "تعهد المقاول"),
        value:
          locale === "ar"
            ? "المستندات المرفقة تم تنسيقها ومراجعتها من حيث تطابقها مع العقد وتعتبر مقبولة للاستخدام في هذا المشروع من قبل المقاول."
            : "The attached documents have been coordinated and checked against the contract and are accepted by the contractor for use on this project.",
      },
      { kind: "part", title: t("Filled in by the consultant", "تملأ بمعرفة الاستشاري") },
      {
        kind: "choices",
        label: t("Decision", "القرار"),
        options: [
          { label: t("Approved", "معتمد"), checked: approved },
          { label: t("Revise and resubmit", "يعدل ويعاد تقديمه"), checked: item.status === "revise-and-resubmit" },
          { label: t("Rejected", "مرفوض"), checked: item.status === "rejected" },
        ],
      },
      { kind: "text", label: t("Remarks", "الملاحظات"), value: item.reason ?? "" },
    ],
    signatures: [
      { label: t("Sender", "المرسل"), who: item.submittedBy || null, at: day(item.submittedAt) },
      {
        label: t("Received / reviewed by", "المستلم / المراجع"),
        who: item.reviewedBy || null,
        at: day(item.reviewedAt),
      },
    ],
  };
}

// ---------- RFIs (history from the existing RFI read) ----------

export type RfiItem = {
  id: string;
  rfiNumber: number;
  submittedBy: string;
  submittedBySignature?: string | null;
  state: string;
  subject: string;
  question: string;
  submittedAt: string;
  answer: {
    text: string;
    issuedAt: string | null;
    requiresReinspection: boolean;
    respondedBy: string;
    respondedBySignature?: string | null;
  } | null;
};

export function rfiPaper(item: RfiItem, number: number, timeZone: string, locale: "en" | "ar"): PaperDoc {
  const day = (iso: string | null) => projectDay(iso, timeZone);
  const weekday = new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { weekday: "long", timeZone }).format(
    new Date(item.submittedAt),
  );
  return {
    title: RECORD_TITLES.rfi,
    number: paperNumber("rfi", number),
    issued: day(item.submittedAt),
    blocks: [
      { kind: "fields", items: [{ label: t("Day", "اليوم"), value: weekday }] },
      { kind: "fields", items: [{ label: t("RFI title", "عنوان الاستيضاح"), value: item.subject }] },
      { kind: "text", label: t("Description", "الوصف"), value: item.question },
      { kind: "part", title: t("Consultant answer", "رد الاستشاري") },
      { kind: "text", label: t("Answer", "الرد"), value: item.answer?.text ?? "" },
      {
        kind: "choices",
        label: t("Re-inspection needed", "يلزم إعادة الفحص"),
        options: [
          { label: t("Yes", "نعم"), checked: item.answer?.requiresReinspection === true },
          { label: t("No", "لا"), checked: item.answer?.requiresReinspection === false },
        ],
      },
    ],
    signatures: [
      {
        label: t("Contractor", "المقاول"),
        who: item.submittedBy || null,
        at: day(item.submittedAt),
        image: item.submittedBySignature ?? null,
      },
      {
        label: t("Consultant engineer", "المهندس الاستشاري"),
        who: item.answer?.respondedBy ? item.answer.respondedBy : null,
        at: day(item.answer?.issuedAt ?? null),
        image: item.answer?.respondedBySignature ?? null,
      },
      { label: t("Supervision team leader", "قائد طاقم الإشراف"), who: null, at: null },
    ],
  };
}

// ---------- Meeting minutes (register from /site/registers/meeting-minutes, spec 340) ----------

export type MeetingItem = {
  id: string;
  number: number;
  meetingType: string;
  meetingDate: string;
  agenda: string;
  decisions: string[];
  attendees: string[];
  actions: { title: string; owner: string; dueDate: string; completedAt: string | null }[];
  issuedBy: { name: string; company: string; signature: string | null };
  issuedAt: string | null;
  supersedes: boolean;
};

export function meetingPaper(item: MeetingItem, timeZone: string, locale: "en" | "ar"): PaperDoc {
  const day = (iso: string | null) => projectDay(iso, timeZone);
  return {
    title: RECORD_TITLES.meeting,
    number: paperNumber("meeting", item.number),
    issued: item.meetingDate,
    blocks: [
      {
        kind: "fields",
        items: [
          { label: t("Meeting", "الاجتماع"), value: item.meetingType },
          { label: t("Date", "التاريخ"), value: item.meetingDate, ltr: true },
          ...(item.supersedes
            ? [{ label: t("Note", "ملاحظة"), value: t("Replaces earlier minutes", "يحل محل محضر سابق")[locale] }]
            : []),
        ],
      },
      {
        kind: "table",
        label: t("Attendees", "الحضور"),
        columns: [
          { label: t("No.", "م"), numeric: true },
          { label: t("Name", "الاسم") },
          { label: t("Signature", "التوقيع") },
        ],
        rows: item.attendees.map((name, index) => [String(index + 1), name, ""]),
        printRows: 4,
      },
      { kind: "text", label: t("Agenda", "جدول الأعمال"), value: item.agenda },
      {
        kind: "table",
        label: t("Decisions", "القرارات"),
        columns: [{ label: t("No.", "م"), numeric: true }, { label: t("Decision", "القرار") }],
        rows: item.decisions.map((text, index) => [String(index + 1), text]),
        printRows: 3,
      },
      {
        kind: "table",
        label: t("Actions", "المهام المطلوبة"),
        columns: [
          { label: t("No.", "م"), numeric: true },
          { label: t("Action", "المهمة") },
          { label: t("By", "المسؤول") },
          { label: t("Due", "الموعد") },
          { label: t("Done", "تم التنفيذ") },
        ],
        rows: item.actions.map((action, index) => [
          String(index + 1),
          action.title,
          action.owner,
          action.dueDate,
          day(action.completedAt),
        ]),
        printRows: 3,
      },
    ],
    signatures: [
      {
        label: t("Issued by", "أصدره"),
        who: item.issuedBy.name || null,
        at: day(item.issuedAt),
        image: item.issuedBy.signature,
      },
      { label: t("Owner representative", "ممثل المالك"), who: null, at: null },
      { label: t("Contractor representative", "ممثل المقاول"), who: null, at: null },
    ],
  };
}

// ---------- NCRs (list from /site/ncrs) ----------

export type NcrItem = {
  ref: { recordId: string };
  discipline: string;
  location: string;
  description: string;
  correctiveAction: string;
  severity: string;
  state: string;
  issuedAt: string;
  deadlineAt: string | null;
  latestResponseRef: { recordId: string } | null;
};

export function ncrPaper(item: NcrItem, number: number, timeZone: string, locale: "en" | "ar"): PaperDoc {
  const day = (iso: string | null) => projectDay(iso, timeZone);
  return {
    title: RECORD_TITLES.ncr,
    number: paperNumber("ncr", number),
    issued: day(item.issuedAt),
    blocks: [
      {
        kind: "fields",
        items: [
          { label: t("Subject", "الموضوع"), value: disciplineText(item.discipline, locale) },
          { label: t("Severity", "الدرجة"), value: item.severity },
          { label: t("Location", "الموقع"), value: item.location },
          { label: t("Close by", "موعد الإغلاق"), value: day(item.deadlineAt), ltr: true },
        ],
      },
      { kind: "text", label: t("Non-conformance", "وصف عدم المطابقة"), value: item.description },
      {
        kind: "text",
        label: t("Corrective action required", "الإجراء التصحيحي المطلوب"),
        value: item.correctiveAction,
      },
      { kind: "part", title: t("Contractor", "المقاول") },
      {
        kind: "choices",
        label: t("Contractor response", "رد المقاول"),
        options: [
          { label: t("Response sent", "تم الرد"), checked: item.latestResponseRef !== null },
          { label: t("No response yet", "لم يرد بعد"), checked: item.latestResponseRef === null },
        ],
      },
      { kind: "part", title: t("Consultant decision", "قرار الاستشاري") },
      {
        kind: "choices",
        label: t("Decision", "القرار"),
        options: [
          { label: t("Closed", "مغلق"), checked: item.state === "closed" },
          { label: t("Still open", "مفتوح"), checked: item.state !== "closed" },
        ],
      },
    ],
    signatures: [
      { label: t("Consultant (issued)", "الاستشاري (الإصدار)"), who: null, at: day(item.issuedAt) },
      { label: t("Contractor (received)", "استلام المقاول"), who: null, at: null },
      { label: t("Consultant (decision)", "قرار الاستشاري"), who: null, at: null },
    ],
  };
}

export function ncrLogPaper(items: NcrItem[], timeZone: string, locale: "en" | "ar"): PaperDoc {
  const day = (iso: string | null) => projectDay(iso, timeZone);
  return {
    title: RECORD_TITLES["ncr-log"],
    number: "",
    issued: day(new Date().toISOString()),
    blocks: [
      {
        kind: "table",
        label: null,
        columns: [
          { label: t("No.", "الرقم المسلسل") },
          { label: t("Issued", "تاريخ الإصدار") },
          { label: t("Subject", "الموضوع") },
          { label: t("Location", "الموقع") },
          { label: t("Description", "الوصف") },
          { label: t("Close by", "موعد الإغلاق") },
          { label: t("Contractor replied", "رد المقاول") },
          { label: t("Status", "الحالة") },
        ],
        rows: items.map((item, index) => [
          paperNumber("ncr", index + 1),
          day(item.issuedAt),
          disciplineText(item.discipline, locale),
          item.location,
          item.description,
          day(item.deadlineAt),
          item.latestResponseRef ? t("Yes", "نعم")[locale] : "",
          (item.state === "closed" ? t("Closed", "مغلق") : t("Open", "مفتوح"))[locale],
        ]),
        printRows: 18,
      },
    ],
    signatures: [
      { label: t("Prepared by", "إعداد"), who: null, at: null },
      { label: t("Resident engineer", "المهندس المقيم"), who: null, at: null },
    ],
  };
}

// ---------- Variation orders (list from /variation-orders) ----------

export type VoVersion = {
  businessVersion: number;
  workItem: { id: string; itemCode: string };
  origin: string;
  reason: string;
  changedScope: string;
  estimatedValue: string;
  currency: string;
  timeImpact: string;
  decisions: { decisionRole: string; decision: string; rationale: string; decidedAt: string }[];
  state: string;
};
export type VoItem = { variationOrderId: string; state: string; versions: VoVersion[] };
export type VoWorkItem = { id: string; itemCode: string; description: string };

function latest(vo: VoItem): VoVersion | null {
  return vo.versions.reduce<VoVersion | null>(
    (best, one) => (best === null || one.businessVersion > best.businessVersion ? one : best),
    null,
  );
}

function decisionOf(version: VoVersion | null, role: string) {
  return version?.decisions.find((one) => one.decisionRole === role) ?? null;
}

const DECISION_TEXT: Record<string, Text2> = {
  approved: t("Approved", "موافق"),
  rejected: t("Rejected", "مرفوض"),
};

export function changeRequestPaper(
  vo: VoItem,
  number: number,
  workItems: VoWorkItem[],
  timeZone: string,
  locale: "en" | "ar",
): PaperDoc {
  const day = (iso: string | null) => projectDay(iso, timeZone);
  const version = latest(vo);
  const item = workItems.find((one) => one.id === version?.workItem.id);
  const scope = decisionOf(version, "re-scope");
  const value = decisionOf(version, "owner-value");
  return {
    title: RECORD_TITLES["change-request"],
    number: paperNumber("change-request", number),
    issued: day(version?.decisions[0]?.decidedAt ?? null),
    blocks: [
      {
        kind: "fields",
        items: [
          {
            label: t("WBS / BOQ item", "Wbs no / بند المقايسة"),
            value: item ? `${item.itemCode} — ${item.description}` : (version?.workItem.itemCode ?? ""),
          },
          { label: t("Raised by", "مطلوب بواسطة"), value: version?.origin ?? "" },
          { label: t("Revision", "رقم الإصدار"), value: String(version?.businessVersion ?? ""), ltr: true },
        ],
      },
      { kind: "text", label: t("Proposed change", "التغيير المقترح"), value: version?.changedScope ?? "" },
      { kind: "text", label: t("Reason", "السبب"), value: version?.reason ?? "" },
      {
        kind: "fields",
        items: [
          { label: t("Time needed", "الوقت المطلوب"), value: version?.timeImpact ?? "" },
          {
            label: t("Estimated value", "القيمة المتوقعة"),
            value: version ? `${version.estimatedValue} ${version.currency}` : "",
            ltr: true,
          },
        ],
      },
      { kind: "part", title: t("Approvals", "الموافقات") },
      {
        kind: "fields",
        items: [
          {
            label: t("Scope (consultant)", "النطاق (الاستشاري)"),
            value: scope ? (DECISION_TEXT[scope.decision]?.[locale] ?? scope.decision) : "",
          },
          {
            label: t("Value (owner)", "القيمة (المالك)"),
            value: value ? (DECISION_TEXT[value.decision]?.[locale] ?? value.decision) : "",
          },
        ],
      },
      {
        kind: "text",
        label: t("Notes", "ملاحظات"),
        value: [scope?.rationale, value?.rationale].filter(Boolean).join("\n"),
      },
    ],
    signatures: [
      { label: t("Requested by", "مطلوب بواسطة"), who: null, at: null },
      { label: t("Recommended by (consultant)", "التوصية بواسطة"), who: null, at: day(scope?.decidedAt ?? null) },
      { label: t("Approved by (owner)", "الموافقة بواسطة (العميل)"), who: null, at: day(value?.decidedAt ?? null) },
    ],
  };
}

export function changeValuePaper(
  vo: VoItem,
  number: number,
  workItems: VoWorkItem[],
  timeZone: string,
  _locale: "en" | "ar",
): PaperDoc {
  const day = (iso: string | null) => projectDay(iso, timeZone);
  const version = latest(vo);
  const item = workItems.find((one) => one.id === version?.workItem.id);
  const value = decisionOf(version, "owner-value");
  const amount = version ? Number(version.estimatedValue) : Number.NaN;
  const addition = Number.isFinite(amount) && amount >= 0 ? version?.estimatedValue : "";
  const deduction = Number.isFinite(amount) && amount < 0 ? version?.estimatedValue.replace("-", "") : "";
  return {
    title: RECORD_TITLES["change-value"],
    number: paperNumber("change-value", number),
    issued: day(value?.decidedAt ?? null),
    blocks: [
      {
        kind: "table",
        label: null,
        columns: [
          { label: t("No.", "الرقم") },
          { label: t("Item / specification", "المواصفات") },
          { label: t("Addition", "الإضافة"), numeric: true },
          { label: t("Deduction", "الخصم"), numeric: true },
          { label: t("Expected value", "القيمة المتوقعة"), numeric: true },
          { label: t("Currency", "العملة") },
        ],
        rows: version
          ? [
              [
                "1",
                item ? `${item.itemCode} — ${item.description}` : version.workItem.itemCode,
                addition ?? "",
                deduction ?? "",
                version.estimatedValue,
                version.currency,
              ],
            ]
          : [],
        printRows: 6,
      },
      { kind: "text", label: t("Change", "التغيير"), value: version?.changedScope ?? "" },
      {
        kind: "choices",
        label: t("Owner decision on value", "قرار المالك على القيمة"),
        options: [
          { label: t("Approved", "موافق"), checked: value?.decision === "approved" },
          { label: t("Rejected", "مرفوض"), checked: value?.decision === "rejected" },
        ],
      },
      { kind: "text", label: t("Notes", "ملاحظات"), value: value?.rationale ?? "" },
    ],
    signatures: [
      { label: t("Contractor", "المقاول"), who: null, at: null },
      { label: t("Engineer", "المهندس"), who: null, at: null },
      { label: t("Owner", "المالك"), who: null, at: day(value?.decidedAt ?? null) },
    ],
  };
}

export const recordsCopy = {
  en: {
    title: "Records to print",
    description:
      "Print the records the system already keeps in the paper layout: inspection requests, drawing submittals, RFIs, NCRs and change orders.",
    inspections: "Inspection requests",
    drawings: "Drawing submittals",
    rfis: "RFIs",
    ncrs: "Non-conformance reports",
    changes: "Change orders",
    meetings: "Meeting minutes",
    printLog: "Print the log",
    print: "Print",
    printRequest: "Change request",
    printValue: "Change value",
    none: "Nothing yet, or you cannot see this list.",
    notFound: "This record was not found or you cannot see it.",
  },
  ar: {
    title: "سجلات للطباعة",
    description:
      "اطبع السجلات الموجودة في النظام بشكل النماذج الورقية: طلبات الفحص، طلبات اعتماد الرسومات، طلبات الاستيضاح، تقارير عدم المطابقة وأوامر التغيير.",
    inspections: "طلبات الفحص",
    drawings: "طلبات اعتماد الرسومات",
    rfis: "طلبات الاستيضاح",
    ncrs: "تقارير عدم المطابقة",
    changes: "أوامر التغيير",
    meetings: "محاضر الاجتماعات",
    printLog: "اطبع السجل",
    print: "طباعة",
    printRequest: "طلب التغيير",
    printValue: "قيمة التغيير",
    none: "لا يوجد شيء بعد، أو لا يمكنك رؤية هذه القائمة.",
    notFound: "هذا السجل غير موجود أو لا يمكنك رؤيته.",
  },
} as const;

// ---------- Inspection and Test Plan (spec 341) ----------

/** Left-to-right isolate (LRI … PDI) so codes such as C-* keep their order inside an Arabic table. */
const LTR_START = String.fromCharCode(0x2066);
const LTR_END = String.fromCharCode(0x2069);

/**
 * The contract's ITP as an A4 sheet: one row per line, with the hold/witness/review point letter. The plan number
 * is its version; a draft prints as such and carries no issuer.
 */
export function itpPaper(
  plan: ItpPlan,
  formTitles: Record<string, Text2>,
  timeZone: string,
  locale: "en" | "ar",
): PaperDoc {
  const day = (iso: string | null) => projectDay(iso, timeZone);
  const draft = plan.state === "draft";
  const draftMark = { en: " (draft)", ar: " (مسودة)" };
  return {
    title: RECORD_TITLES.itp,
    number: `ITP-${String(plan.version).padStart(2, "0")}${draft ? draftMark[locale] : ""}`,
    issued: draft ? day(new Date().toISOString()) : day(plan.issuedAt),
    blocks: [
      { kind: "fields", items: [{ label: t("Plan", "الخطة"), value: plan.title }] },
      {
        kind: "table",
        label: null,
        columns: [
          { label: t("No.", "م"), numeric: true },
          { label: t("Discipline", "القسم") },
          { label: t("Activity", "النشاط") },
          { label: t("Scope", "النطاق") },
          { label: t("Check", "الفحص") },
          { label: t("How often", "التكرار") },
          { label: t("H/W/R", "نقطة") },
          { label: t("Spec. ref.", "المرجع") },
          { label: t("Acceptance criteria", "معايير القبول") },
          { label: t("By", "المسؤول") },
        ],
        rows: plan.lines.map((line, index) => [
          String(index + 1),
          DISCIPLINE_TEXT[line.discipline]?.[locale] ?? line.discipline,
          line.activity,
          `${LTR_START}${scopeText(line, locale)}${LTR_END}`,
          checkText(line.check, formTitles, locale),
          frequencyText(line, locale),
          POINT_LETTER[line.point],
          line.specRef,
          line.criteria,
          PARTY_TEXT[line.responsible][locale],
        ]),
        printRows: 12,
      },
      {
        kind: "text",
        label: t("Key", "دليل الرموز"),
        value:
          locale === "ar"
            ? "H = نقطة توقف (لا يستمر العمل قبل الفحص)، W = نقطة حضور (يُخطر الاستشاري ليحضر)، R = مراجعة مستندات."
            : "H = hold point (work does not go on before the check), W = witness point (the consultant is told and may attend), R = document review.",
      },
    ],
    signatures: [
      {
        label: t("Issued by (consultant)", "أصدرها (الاستشاري)"),
        who: draft ? null : (plan.issuedBy ?? null),
        at: draft ? null : day(plan.issuedAt),
        image: draft ? null : plan.issuedBySignature,
      },
      { label: t("Contractor", "المقاول"), who: null, at: null },
      { label: t("Owner", "المالك"), who: null, at: null },
    ],
  };
}
