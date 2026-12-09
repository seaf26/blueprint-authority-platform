/**
 * Site paper forms (owner request 2026-12-08: match the AMC paper forms and print them as PDF). The API serves each
 * form's definition (fields, labels in English and Arabic, who opens and who answers); these types and helpers draw
 * the fill-in screen and the printed sheet from it.
 */
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

export type Party = "contractor" | "consultant";
export type Label = { en: string; ar: string };
export type Option = { value: string; label: Label };

type FieldBase = { key: string; label: Label; required: boolean };
export type ColumnDef =
  | { key: string; kind: "text"; label: Label; max: number }
  | { key: string; kind: "number"; label: Label; min: number; max: number; decimals: number }
  | { key: string; kind: "date" | "time" | "computed"; label: Label }
  | { key: string; kind: "choice"; label: Label; options: Option[] };
export type ChecklistItem = { key: string; label: Label; group: Label | null; results: Option[] | null };
export type FieldDef =
  | (FieldBase & { kind: "text" | "longtext"; max: number })
  | (FieldBase & { kind: "date" | "time" | "note" })
  | (FieldBase & { kind: "number"; min: number; max: number; decimals: number })
  | (FieldBase & { kind: "choice"; options: Option[]; multiple: boolean })
  | (FieldBase & { kind: "counts"; cells: { key: string; label: Label }[] })
  | (FieldBase & { kind: "table"; columns: ColumnDef[]; maxRows: number; printRows: number })
  | (FieldBase & { kind: "checklist"; items: ChecklistItem[]; results: Option[] })
  | (FieldBase & { kind: "workItem" });

export type Section = "content" | "reply" | "close";
export type FormDefinition = {
  type: string;
  code: string;
  paperNumber: number;
  title: Label;
  opener: Party;
  responder: Party | null;
  closes: boolean;
  sections: Record<Section, FieldDef[]>;
  signatures: { label: Label; step: Section | null }[];
  distribution: string[];
};

export type Cell = string | number | null;
export type TableRow = Record<string, Cell>;
export type ChecklistLine = { result: string | null; remarks: string | null };
/** A line of the contract's bill of quantities chosen on a form (spec 340). */
export type WorkItemRef = { id: string; code: string };
/** A BOQ line offered by the picker. */
export type WorkItemOption = {
  id: string;
  code: string;
  description: string;
  unit: string | null;
  discipline: string;
  quantity: string;
};
export type FieldValue =
  | string
  | number
  | null
  | string[]
  | Record<string, number | null>
  | TableRow[]
  | Record<string, ChecklistLine>
  | WorkItemRef;
export type FormValues = Record<string, FieldValue>;

export type Person = { name: string; company: string; signature?: string | null };
export type SiteForm = {
  id: string;
  projectId: string;
  contractId: string;
  formType: string;
  formNumber: number | null;
  state: "draft" | "submitted" | "answered" | "closed";
  recordVersion: number;
  content: FormValues;
  reply: FormValues | null;
  close: FormValues | null;
  createdBy: Person;
  repliedBy: Person | null;
  closedBy: Person | null;
  createdAt: string | null;
  submittedAt: string | null;
  repliedAt: string | null;
  closedAt: string | null;
  can: { edit: boolean; reply: boolean; close: boolean };
};
export type SiteFormSummary = Pick<
  SiteForm,
  "id" | "formType" | "formNumber" | "state" | "createdBy" | "createdAt" | "submittedAt" | "repliedAt" | "closedAt"
> & { summary: string | null; waitingOn: Party | null; waitingOnMe: boolean };

export const label = (value: Label, locale: DashboardLocale) => value[locale] || value.en;

/** The chosen option values of a choice field, as a list. */
export function chosenOf(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((one): one is string => typeof one === "string");
  return typeof value === "string" ? [value] : [];
}

export function isDefinitionList(value: unknown): value is FormDefinition[] {
  return (
    Array.isArray(value) &&
    value.every(
      (item) =>
        item !== null &&
        typeof item === "object" &&
        typeof (item as FormDefinition).type === "string" &&
        typeof (item as FormDefinition).sections === "object",
    )
  );
}

export function isSiteForm(value: unknown): value is SiteForm {
  const form = value as SiteForm | null;
  return (
    form !== null &&
    typeof form === "object" &&
    typeof form.id === "string" &&
    typeof form.formType === "string" &&
    typeof form.recordVersion === "number" &&
    typeof form.content === "object"
  );
}

/** An empty value of each field, in the shape the API expects. */
export function emptyValues(fields: FieldDef[]): FormValues {
  const values: FormValues = {};
  for (const field of fields) {
    if (field.kind === "note") continue;
    if (field.kind === "choice") values[field.key] = field.multiple ? [] : null;
    else if (field.kind === "counts")
      values[field.key] = Object.fromEntries(field.cells.map((cell) => [cell.key, null]));
    else if (field.kind === "table") values[field.key] = [];
    else if (field.kind === "checklist") values[field.key] = {};
    else values[field.key] = null;
  }
  return values;
}

/** Saved values laid over empty ones, so every field has a value of the right shape. */
export function withDefaults(fields: FieldDef[], saved: FormValues | null | undefined): FormValues {
  const values = emptyValues(fields);
  if (!saved) return values;
  for (const key of Object.keys(values)) {
    if (saved[key] !== undefined && saved[key] !== null) values[key] = saved[key];
  }
  return values;
}

/** Only the stored columns of a table row (computed ones are worked out, never sent). */
export function storedValues(fields: FieldDef[], values: FormValues): FormValues {
  const out: FormValues = {};
  for (const field of fields) {
    if (field.kind === "note") continue;
    const value = values[field.key];
    if (field.kind === "table" && Array.isArray(value)) {
      const keys = field.columns.filter((column) => column.kind !== "computed").map((column) => column.key);
      out[field.key] = (value as TableRow[]).map((row) =>
        Object.fromEntries(keys.map((key) => [key, row[key] ?? null])),
      );
    } else {
      out[field.key] = value ?? null;
    }
  }
  return out;
}

const num = (value: Cell) => (typeof value === "number" && Number.isFinite(value) ? value : null);

/** A saved BOQ item value, or null. */
export function workItemOf(value: unknown): WorkItemRef | null {
  const ref = value as WorkItemRef | null;
  return ref !== null && typeof ref === "object" && typeof ref.id === "string" && typeof ref.code === "string"
    ? ref
    : null;
}

const round = (value: number, decimals: number) => Math.round(value * 10 ** decimals) / 10 ** decimals;

/**
 * Computed table columns:
 *  - cube tests: area = length × width (mm²); density = weight ÷ volume (g/cm³); strength = failing load × 1000 ÷ area (N/mm²);
 *  - airflow test: actual airflow = outlet area × average velocity (m³/min); deviation = (actual − design) ÷ design (%);
 *  - sieve analysis: passing = 100 − cumulative retained (%);
 *  - compaction test: compaction = field dry density ÷ the form's maximum dry density (%).
 */
export function computedCell(column: string, row: TableRow, values?: FormValues): number | null {
  if (column === "airflow" || column === "deviation") {
    const area = num(row.area ?? null);
    const velocity = num(row.velocity ?? null);
    const airflow = area !== null && velocity !== null ? round(area * velocity, 2) : null;
    if (column === "airflow") return airflow;
    const design = num(row.design ?? null);
    return airflow !== null && design ? round(((airflow - design) / design) * 100, 1) : null;
  }
  if (column === "passing") {
    const retained = num(row.cumulativeRetained ?? null);
    return retained === null ? null : round(Math.max(0, 100 - retained), 1);
  }
  if (column === "compaction") {
    const field = num(row.fieldDryDensity ?? null);
    const max = num((values?.maxDryDensity as Cell | undefined) ?? null);
    return field !== null && max ? round((field / max) * 100, 1) : null;
  }
  const length = num(row.length ?? null);
  const width = num(row.width ?? null);
  const height = num(row.height ?? null);
  const area = length !== null && width !== null ? length * width : null;
  if (column === "area") return area;
  if (column === "density") {
    const weight = num(row.weight ?? null);
    const volume = area !== null && height !== null ? (area * height) / 1000 : null;
    return weight !== null && volume ? Math.round((weight / volume) * 1000) / 1000 : null;
  }
  if (column === "strength") {
    const load = num(row.load ?? null);
    return load !== null && area ? Math.round(((load * 1000) / area) * 10) / 10 : null;
  }
  return null;
}

/** The calendar day of an instant in the project's time zone, as YYYY-MM-DD. */
export function projectDay(iso: string | null, timeZone: string): string {
  if (!iso) return "";
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(
      new Date(iso),
    );
  } catch {
    return iso.slice(0, 10);
  }
}

/** Fixed decimals for worked-out cube test columns, so 24 prints as 24.0 like the paper sheet. */
export const COMPUTED_DECIMALS: Record<string, number> = {
  area: 0,
  density: 3,
  strength: 1,
  airflow: 2,
  deviation: 1,
  passing: 1,
  compaction: 1,
};

export function formatNumber(value: number | null | undefined, locale: DashboardLocale, decimals?: number): string {
  if (value === null || value === undefined) return "";
  const digits =
    decimals === undefined
      ? { maximumFractionDigits: 3 }
      : { minimumFractionDigits: decimals, maximumFractionDigits: decimals };
  return new Intl.NumberFormat(locale === "ar" ? "ar-EG-u-nu-latn" : "en-GB", digits).format(value);
}

export const siteFormsCopy = {
  en: {
    noWorkItem: "— No BOQ item —",
    pageTitle: "Site forms",
    pageDescription:
      "The paper site forms, filled in here. A submitted form gets its number on the contract and is answered by the other side. Each form prints on A4 with your companies' logos.",
    pickContract:
      "Open a contract first: go to Inspections, choose the project and contract, then come back to Site forms.",
    openInspections: "Open Inspections",
    newForm: "New form",
    chooseType: "Choose a form",
    start: "Start",
    starting: "Starting…",
    contractorForms: "Contractor forms",
    consultantForms: "Consultant forms",
    filterAll: "All form types",
    waitingForMe: "Waiting for my reply",
    allForms: "All forms",
    noForms: "No forms yet.",
    number: "No.",
    form: "Form",
    summary: "Subject",
    status: "Status",
    by: "By",
    open: "Open",
    print: "Print / save as PDF",
    printHint: "In the print window choose “Save as PDF”, paper size A4.",
    back: "Back",
    backToForms: "All site forms",
    states: { draft: "Draft", submitted: "Waiting for reply", answered: "Answered", closed: "Closed" },
    finalSubmitted: "Submitted",
    waitingOn: { contractor: "Waiting for the contractor", consultant: "Waiting for the consultant" },
    sections: { content: "Form", reply: "Reply", close: "Closing" },
    save: "Save draft",
    saving: "Saving…",
    saved: "Saved.",
    submit: "Submit",
    submitting: "Submitting…",
    sendReply: "Send reply",
    closeForm: "Close the form",
    sending: "Sending…",
    required: "Required",
    missing: "Fill in the required fields first:",
    conflict: "Someone changed this form. Reload the page and try again.",
    forbidden: "Your role on this contract cannot do this step.",
    invalid: "Some values are not allowed. Check the form and try again.",
    failed: "This could not be done. Try again.",
    loadFailed:
      "This form could not be opened. It may be a draft of someone else, or your role cannot read this contract.",
    addRow: "Add row",
    removeRow: "Remove",
    total: "Total",
    result: "Result",
    remarks: "Remarks",
    item: "Item",
    yourTurnReply: "Your side answers this form.",
    yourTurnClose: "Your side closes this form.",
    signedBy: "Signed in the system by",
    signature: "Signature",
    date: "Date",
    name: "Name",
    distribution: "Distribution",
    parties: { owner: "Owner", consultant: "Consultant", contractor: "Contractor", other: "Other" },
    project: "Project",
    owner: "Owner",
    consultant: "Consultant",
    contractor: "Contractor",
    formNo: "Form no.",
    issued: "Date",
    draftMark: "DRAFT — not submitted",
    notAnswered: "Not answered yet",
  },
  ar: {
    noWorkItem: "— بدون بند مقايسة —",
    pageTitle: "النماذج الميدانية",
    pageDescription:
      "نماذج الموقع الورقية تُملأ هنا. النموذج المقدم يأخذ رقمه على العقد ويرد عليه الطرف الآخر. كل نموذج يطبع على ورق A4 بشعارات شركاتكم.",
    pickContract: "افتح العقد أولاً: اذهب إلى صفحة الفحوصات واختر المشروع والعقد، ثم عد إلى النماذج الميدانية.",
    openInspections: "فتح الفحوصات",
    newForm: "نموذج جديد",
    chooseType: "اختر النموذج",
    start: "ابدأ",
    starting: "جارٍ البدء…",
    contractorForms: "نماذج المقاول",
    consultantForms: "نماذج الاستشاري",
    filterAll: "كل أنواع النماذج",
    waitingForMe: "بانتظار ردي",
    allForms: "كل النماذج",
    noForms: "لا توجد نماذج بعد.",
    number: "رقم",
    form: "النموذج",
    summary: "الموضوع",
    status: "الحالة",
    by: "بواسطة",
    open: "فتح",
    print: "طباعة / حفظ PDF",
    printHint: "في نافذة الطباعة اختر «حفظ كملف PDF» ومقاس الورق A4.",
    back: "رجوع",
    backToForms: "كل النماذج الميدانية",
    states: { draft: "مسودة", submitted: "بانتظار الرد", answered: "تم الرد", closed: "مغلق" },
    finalSubmitted: "مقدم",
    waitingOn: { contractor: "بانتظار المقاول", consultant: "بانتظار الاستشاري" },
    sections: { content: "النموذج", reply: "الرد", close: "الإغلاق" },
    save: "حفظ المسودة",
    saving: "جارٍ الحفظ…",
    saved: "تم الحفظ.",
    submit: "تقديم",
    submitting: "جارٍ التقديم…",
    sendReply: "إرسال الرد",
    closeForm: "إغلاق النموذج",
    sending: "جارٍ الإرسال…",
    required: "مطلوب",
    missing: "املأ الحقول المطلوبة أولاً:",
    conflict: "قام شخص آخر بتعديل هذا النموذج. أعد تحميل الصفحة وحاول مرة أخرى.",
    forbidden: "دورك في هذا العقد لا يسمح بهذه الخطوة.",
    invalid: "بعض القيم غير مسموح بها. راجع النموذج وحاول مرة أخرى.",
    failed: "تعذر التنفيذ. حاول مرة أخرى.",
    loadFailed: "تعذر فتح هذا النموذج. قد يكون مسودة لشخص آخر، أو أن دورك لا يسمح بقراءة هذا العقد.",
    addRow: "إضافة صف",
    removeRow: "حذف",
    total: "الإجمالي",
    result: "النتيجة",
    remarks: "ملاحظات",
    item: "البند",
    yourTurnReply: "الرد على هذا النموذج من جهتك.",
    yourTurnClose: "إغلاق هذا النموذج من جهتك.",
    signedBy: "وقّع في النظام",
    signature: "التوقيع",
    date: "التاريخ",
    name: "الاسم",
    distribution: "التوزيع",
    parties: { owner: "المالك", consultant: "الاستشاري", contractor: "المقاول", other: "أخرى" },
    project: "المشروع",
    owner: "المالك",
    consultant: "الاستشاري",
    contractor: "المقاول",
    formNo: "رقم النموذج",
    issued: "التاريخ",
    draftMark: "مسودة — لم تقدم بعد",
    notAnswered: "لم يتم الرد بعد",
  },
} as const;

export type SiteFormsCopy = (typeof siteFormsCopy)[DashboardLocale];

/** Status words for a form, taking into account forms that end at submit or at reply. */
export function stateLabel(
  definition: FormDefinition | undefined,
  state: SiteForm["state"],
  copy: SiteFormsCopy,
): string {
  if (state === "submitted" && definition && definition.responder === null) return copy.finalSubmitted;
  return copy.states[state];
}

export function formHref(base: string, formId: string, projectId: string, contractId: string, print = false) {
  const query = new URLSearchParams({ projectId, contractId }).toString();
  return `${base}/${formId}${print ? "/print" : ""}?${query}`;
}
