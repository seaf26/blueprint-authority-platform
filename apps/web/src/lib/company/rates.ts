/**
 * Each company's private unit-rate library, price build-ups and output check (spec 346; owner answer 9 Dec: each
 * company keeps its own, private). The API (`RateLibraryValues`) is the authority on limits and sums; the costing here
 * mirrors it so the forms can show totals while typing.
 */
import { parseCsv } from "@/lib/boq-csv.mjs";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

export const PART_KINDS = ["material", "labour", "equipment"] as const;
export type PartKind = (typeof PART_KINDS)[number];
export const DISCIPLINES = [
  "structural",
  "architectural",
  "mechanical",
  "electrical",
  "plumbing",
  "civil",
  "landscape",
  "general",
] as const;
export type Discipline = (typeof DISCIPLINES)[number];

export type RatePart = {
  kind: PartKind;
  name: string;
  unit: string;
  quantity: number;
  wastePct: number;
  unitCost: number;
};
export type RateItemInput = {
  code: string;
  description: string;
  unit: string;
  discipline: Discipline | null;
  crew: string | null;
  outputPerDay: number | null;
  notes: string | null;
  parts: RatePart[];
};
export type Cost = { material: number; labour: number; equipment: number; total: number };
export type RateItem = RateItemInput & {
  id: string;
  /** Null, with no parts, for a contractor's site people: they never see costs (spec 364). */
  cost: Cost | null;
  recordVersion: number;
  updatedAt: string;
  // Spec 359: the work-items library fields. Older items have no subcategory ("Not grouped").
  subcategoryId: string | null;
  nameAr: string | null;
  nameEn: string | null;
  descriptionAr: string | null;
  descriptionEn: string | null;
  defaultQuantity: number | null;
  active: boolean;
};
export type RateLibrary = { items: RateItem[]; canEdit: boolean; canSeeCosts: boolean };

export type BuildupLineInput = {
  ref: string | null;
  description: string;
  unit: string | null;
  quantity: number | null;
  rateItemId: string | null;
  manualRate: number | null;
};
export type BuildupLine = BuildupLineInput & {
  rateItemCode: string | null;
  rateItemMissing: boolean;
  directCost: number | null;
  unitRate: number | null;
  amount: number | null;
};
export type BuildupInput = {
  title: string;
  reference: string | null;
  currency: string;
  overheadPct: number;
  profitPct: number;
  lines: BuildupLineInput[];
};
export type Buildup = Omit<BuildupInput, "lines"> & {
  id: string;
  lines: BuildupLine[];
  direct: number;
  total: number;
  unpriced: number;
  recordVersion: number;
  updatedAt: string;
  canEdit: boolean;
  items: RateItem[];
};
export type BuildupSummary = {
  id: string;
  title: string;
  reference: string | null;
  currency: string;
  lineCount: number;
  total: number;
  unpriced: number;
  updatedAt: string;
};
export type BuildupList = { buildups: BuildupSummary[]; canEdit: boolean };

export type OutputRow = {
  reportId: string;
  date: string;
  reportState: string;
  activity: string | null;
  location: string | null;
  rateItemId: string;
  itemCode: string | null;
  itemDescription: string | null;
  itemMissing: boolean;
  unit: string | null;
  quantityDone: number;
  crews: number;
  norm: number | null;
  variancePct: number | null;
};
export type OutputSummary = {
  rateItemId: string;
  code: string;
  description: string;
  unit: string;
  outputPerDay: number | null;
  quantity: number;
  crewDays: number;
  days: number;
  perCrewDay: number | null;
  variancePct: number | null;
};
export type OutputCheck = {
  contracts: { id: string; projectId: string; project: string }[];
  contractId: string | null;
  rows: OutputRow[];
  summary: OutputSummary[];
};

const round = (value: number, places: number) => Math.round(value * 10 ** places) / 10 ** places;

/** Direct cost of one unit, by kind and in total; the same sums as the API. */
export function partsCost(parts: RatePart[]): Cost {
  const sums = { material: 0, labour: 0, equipment: 0 };
  for (const part of parts) {
    const quantity = Number(part.quantity) || 0;
    sums[part.kind] += quantity * (1 + (Number(part.wastePct) || 0) / 100) * (Number(part.unitCost) || 0);
  }
  const material = round(sums.material, 2);
  const labour = round(sums.labour, 2);
  const equipment = round(sums.equipment, 2);
  return { material, labour, equipment, total: round(material + labour + equipment, 2) };
}

export function money(value: number | null, locale: DashboardLocale, places = 2): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return value.toLocaleString(locale === "ar" ? "ar-EG" : "en-GB", {
    minimumFractionDigits: places,
    maximumFractionDigits: places,
  });
}

export function plain(value: number | null, locale: DashboardLocale, places = 3): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return value.toLocaleString(locale === "ar" ? "ar-EG" : "en-GB", { maximumFractionDigits: places });
}

/** A typed number, with thousands separators allowed; null for blank or not a number. */
export function numberFrom(raw: string): number | null {
  const text = raw.replace(/[,\s]/g, "");
  if (text === "") return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

function csvCell(value: string | number | null): string {
  const text = value === null ? "" : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** CSV with a byte-order mark so Excel opens Arabic text correctly. */
export function toCsv(rows: (string | number | null)[][]): string {
  return `﻿${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
}

export function downloadCsv(name: string, csv: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

export const LIBRARY_CSV_HEADER = [
  "code",
  "description",
  "unit",
  "discipline",
  "crew",
  "output_per_day",
  "notes",
  "part_kind",
  "part_name",
  "part_unit",
  "part_quantity",
  "part_waste_pct",
  "part_unit_cost",
];

/** One row per part (an item with no parts gets one row with empty part columns). */
export function libraryToCsv(items: RateItem[]): string {
  const rows: (string | number | null)[][] = [LIBRARY_CSV_HEADER];
  for (const item of items) {
    const head = [item.code, item.description, item.unit, item.discipline, item.crew, item.outputPerDay, item.notes];
    if (item.parts.length === 0) rows.push([...head, null, null, null, null, null, null]);
    for (const part of item.parts)
      rows.push([...head, part.kind, part.name, part.unit, part.quantity, part.wastePct, part.unitCost]);
  }
  return toCsv(rows);
}

/** Reads the library CSV back into items (grouped by code); the API checks every value again. */
export function csvToItems(text: string): { ok: true; items: RateItemInput[] } | { ok: false; line: number } {
  const rows = parseCsv(text.replace(/^﻿/, ""));
  const header = (rows[0] ?? []).map((cell) => cell.trim().toLowerCase());
  if (!LIBRARY_CSV_HEADER.every((name) => header.includes(name))) return { ok: false, line: 1 };
  const at = (row: string[], name: string) => (row[header.indexOf(name)] ?? "").trim();
  const items = new Map<string, RateItemInput>();
  for (let index = 1; index < rows.length; index += 1) {
    const row = rows[index];
    if (row.every((cell) => cell.trim() === "")) continue;
    const code = at(row, "code");
    if (code === "") return { ok: false, line: index + 1 };
    let item = items.get(code);
    if (!item) {
      const discipline = at(row, "discipline");
      item = {
        code,
        description: at(row, "description"),
        unit: at(row, "unit"),
        discipline: (DISCIPLINES as readonly string[]).includes(discipline) ? (discipline as Discipline) : null,
        crew: at(row, "crew") || null,
        outputPerDay: numberFrom(at(row, "output_per_day")),
        notes: at(row, "notes") || null,
        parts: [],
      };
      items.set(code, item);
    }
    const kind = at(row, "part_kind");
    if (kind === "") continue;
    if (!(PART_KINDS as readonly string[]).includes(kind)) return { ok: false, line: index + 1 };
    item.parts.push({
      kind: kind as PartKind,
      name: at(row, "part_name"),
      unit: at(row, "part_unit"),
      quantity: numberFrom(at(row, "part_quantity")) ?? 0,
      wastePct: numberFrom(at(row, "part_waste_pct")) ?? 0,
      unitCost: numberFrom(at(row, "part_unit_cost")) ?? 0,
    });
  }
  return { ok: true, items: [...items.values()] };
}

/**
 * BOQ lines from a CSV with a header row. Recognised columns: item_code (or ref / item / no), description, unit,
 * quantity (or qty). Rates in the file are ignored: pricing comes from the library.
 */
export function boqCsvToLines(text: string): { ok: true; lines: BuildupLineInput[] } | { ok: false; line: number } {
  const rows = parseCsv(text.replace(/^﻿/, ""));
  const header = (rows[0] ?? []).map((cell) => cell.trim().toLowerCase());
  const find = (...names: string[]) => header.findIndex((cell) => names.includes(cell));
  const ref = find("item_code", "ref", "item", "no", "no.");
  const description = find("description", "desc");
  const unit = find("unit");
  const quantity = find("quantity", "qty");
  if (description === -1) return { ok: false, line: 1 };
  const lines: BuildupLineInput[] = [];
  for (let index = 1; index < rows.length; index += 1) {
    const row = rows[index];
    const cell = (column: number) => (column === -1 ? "" : (row[column] ?? "").trim());
    if (cell(description) === "") continue;
    lines.push({
      ref: cell(ref).slice(0, 40) || null,
      description: cell(description).slice(0, 300),
      unit: cell(unit).slice(0, 20) || null,
      quantity: numberFrom(cell(quantity)),
      rateItemId: null,
      manualRate: null,
    });
  }
  return lines.length ? { ok: true, lines } : { ok: false, line: 2 };
}

export const ratesCopy = {
  en: {
    libraryTitle: "Work items & rates",
    libraryIntro:
      "Your company's own work items, grouped by category and subcategory in Arabic and English, with unit rates and crew outputs where you keep them. Only people in your company can see them; other companies never do.",
    readOnly:
      "You can read the library. Changes are made by the company administrator, a director, a contracts manager or an estimator.",
    buildupsTitle: "Price build-ups",
    sheetTitle: "Price build-up",
    buildupsIntro:
      "Price a BOQ from your rate library: each line takes its direct cost from a library item (or a rate you type), then overhead and profit are added. Private to your company; print it or save it as CSV for your own bid file. Nothing here is sent to the owner.",
    outputTitle: "Output check",
    byDay: "By day",
    outputIntro:
      "Your site engineers' daily reports against your library's crew output. Only your company sees this; the norms never leave your company.",
    newItem: "New item",
    edit: "Edit",
    remove: "Delete",
    removeConfirm: "Delete this item? Build-up lines that use it will show it as missing.",
    removeBuildupConfirm: "Delete this build-up? This cannot be undone.",
    save: "Save",
    saving: "Saving…",
    saved: "Saved.",
    cancel: "Cancel",
    empty: "The library is empty. Add your first item, or import a CSV.",
    code: "Code",
    description: "Description",
    unit: "Unit",
    discipline: "Discipline",
    disciplines: {
      structural: "Structural",
      architectural: "Architectural",
      mechanical: "Mechanical",
      electrical: "Electrical",
      plumbing: "Plumbing",
      civil: "Civil",
      landscape: "Landscape",
      general: "General",
    },
    none: "—",
    crew: "Crew",
    outputPerDay: "Crew output per day",
    notes: "Notes",
    parts: "Materials, labour and equipment per unit",
    kind: "Type",
    kinds: { material: "Material", labour: "Labour", equipment: "Equipment" },
    name: "Name",
    quantity: "Quantity per unit",
    qty: "Quantity",
    wastePct: "Waste %",
    unitCost: "Unit cost",
    addPart: "Add a line",
    material: "Materials",
    labour: "Labour",
    equipment: "Equipment",
    directCost: "Direct cost per unit",
    exportCsv: "Save as CSV",
    importCsv: "Import CSV",
    importDone: "Imported {added} new items; {skipped} codes were already in the library and were left as they are.",
    importFailed: "The CSV could not be read (row {line}). Use the same columns as “Save as CSV”.",
    conflict: "Someone changed this first. Reload the page and try again.",
    duplicate: "Your library already has an item with this code.",
    invalid:
      "Check the values: code (letters, digits, . _ / -), description and unit are required; quantities must be above 0 and waste 0–100%.",
    denied: "Only the company administrator, a director, a contracts manager or an estimator can change this.",
    failed: "Could not save. Try again.",
    closed: "This page did not open. Storekeepers do not see the company's prices. If that is not your job, try again.",
    newBuildup: "New build-up",
    title: "Title",
    reference: "Tender or BOQ reference",
    currency: "Currency",
    overheadPct: "Overhead %",
    profitPct: "Profit %",
    create: "Create",
    noBuildups: "No build-ups yet.",
    lines: "Lines",
    total: "Total",
    unpriced: "Lines without a price",
    updated: "Updated",
    open: "Open",
    back: "Back",
    ref: "Item",
    rateItem: "Library item",
    manualRate: "Or direct rate",
    unitRate: "Unit rate",
    amount: "Amount",
    missingItem: "The linked item was deleted from the library.",
    addLine: "Add a line",
    pasteBoq: "Import BOQ (CSV)",
    pasteBoqHint:
      "A CSV with a header row: item_code, description, unit, quantity. Rates in the file are ignored. The lines are added below; then link each to a library item.",
    boqFailed: "The BOQ CSV could not be read (row {line}). It needs at least a description column.",
    directTotal: "Direct cost",
    withMarkup: "Total with overhead and profit",
    rateNote:
      "Unit rate = direct cost × (1 + overhead) × (1 + profit). Linked lines follow the library as it is today.",
    print: "Print / save as PDF",
    privateMark: "Private to {company}. Not for the owner or the consultant.",
    printedOn: "Printed",
    chooseContract: "Contract",
    noRows:
      "No daily report activities name a library item yet. In the daily report's “Work in progress” table, fill in the quantity done, unit, crews and library item.",
    date: "Date",
    activity: "Activity",
    done: "Done",
    crews: "Crews",
    norm: "Norm",
    variance: "Against norm",
    perCrewDay: "Per crew-day",
    days: "Days",
    summary: "By library item",
    draft: "Draft",
    issued: "Issued",
    outputLink: "Output check",
    buildupsLink: "Price build-ups",
    costsHidden: "Costs are not shown to site managers, site engineers and document controllers.",
    buildupsClosed:
      "Price build-ups show your company's costs, so site managers, site engineers and document controllers cannot open them. If you need one, ask your director.",
    buildupsUnavailable: "Price build-ups could not be opened. Reload the page to try again.",
    libraryLink: "Rate library",
  },
  ar: {
    libraryTitle: "بنود الأعمال والأسعار",
    libraryIntro:
      "بنود أعمال شركتك مرتبة في أبواب وبنود فرعية بالعربية والإنجليزية، مع أسعار الوحدات ومعدلات إنتاج الأطقم إن وُجدت. لا يراها إلا أفراد شركتك؛ ولا تراها الشركات الأخرى.",
    readOnly: "يمكنك الاطلاع على المكتبة. التعديل لمدير الشركة أو مدير أو مدير عقود أو مهندس تسعير.",
    buildupsTitle: "تحليل الأسعار",
    sheetTitle: "تحليل الأسعار",
    buildupsIntro:
      "سعّر جدول الكميات من مكتبة أسعارك: يأخذ كل بند تكلفته المباشرة من بند في المكتبة (أو سعر تكتبه)، ثم تضاف المصروفات العامة والربح. خاص بشركتك؛ اطبعه أو احفظه CSV لملف عطائك. لا يُرسل شيء منه للمالك.",
    outputTitle: "مراجعة الإنتاجية",
    byDay: "حسب اليوم",
    outputIntro:
      "التقارير اليومية لمهندسي موقعك مقارنة بمعدلات إنتاج الأطقم في مكتبتك. لا تراها إلا شركتك؛ ولا تخرج المعدلات من شركتك.",
    newItem: "بند جديد",
    edit: "تعديل",
    remove: "حذف",
    removeConfirm: "حذف هذا البند؟ ستظهر بنود تحليل الأسعار المرتبطة به كمفقودة.",
    removeBuildupConfirm: "حذف تحليل الأسعار هذا؟ لا يمكن التراجع.",
    save: "حفظ",
    saving: "جارٍ الحفظ…",
    saved: "تم الحفظ.",
    cancel: "إلغاء",
    empty: "المكتبة فارغة. أضف أول بند أو استورد ملف CSV.",
    code: "الكود",
    description: "الوصف",
    unit: "الوحدة",
    discipline: "التخصص",
    disciplines: {
      structural: "إنشائي",
      architectural: "معماري",
      mechanical: "ميكانيكا",
      electrical: "كهرباء",
      plumbing: "صحي",
      civil: "مدني",
      landscape: "لاندسكيب",
      general: "عام",
    },
    none: "—",
    crew: "الطاقم",
    outputPerDay: "إنتاجية الطاقم في اليوم",
    notes: "ملاحظات",
    parts: "الخامات والعمالة والمعدات للوحدة",
    kind: "النوع",
    kinds: { material: "خامة", labour: "عمالة", equipment: "معدة" },
    name: "الاسم",
    quantity: "الكمية للوحدة",
    qty: "الكمية",
    wastePct: "الهالك %",
    unitCost: "سعر الوحدة",
    addPart: "إضافة سطر",
    material: "الخامات",
    labour: "العمالة",
    equipment: "المعدات",
    directCost: "التكلفة المباشرة للوحدة",
    exportCsv: "حفظ CSV",
    importCsv: "استيراد CSV",
    importDone: "تم استيراد {added} بندًا جديدًا؛ و{skipped} كودًا موجود بالفعل في المكتبة وتُرك كما هو.",
    importFailed: "تعذرت قراءة ملف CSV (الصف {line}). استخدم أعمدة «حفظ CSV» نفسها.",
    conflict: "عدّل شخص آخر هذه البيانات. أعد تحميل الصفحة وحاول مرة أخرى.",
    duplicate: "يوجد في مكتبتك بند بهذا الكود.",
    invalid:
      "راجع القيم: الكود (حروف وأرقام و . _ / -) والوصف والوحدة إلزامية؛ والكميات أكبر من صفر والهالك من 0 إلى 100%.",
    denied: "التعديل لمدير الشركة أو مدير أو مدير عقود أو مهندس تسعير فقط.",
    failed: "تعذر الحفظ. حاول مرة أخرى.",
    closed: "لم تُفتح الصفحة. لا يرى أمين المخزن أسعار الشركة. إن لم يكن هذا عملك فحاول مرة أخرى.",
    newBuildup: "تحليل أسعار جديد",
    title: "العنوان",
    reference: "مرجع المناقصة أو المقايسة",
    currency: "العملة",
    overheadPct: "المصروفات العامة %",
    profitPct: "الربح %",
    create: "إنشاء",
    noBuildups: "لا يوجد تحليل أسعار بعد.",
    lines: "البنود",
    total: "الإجمالي",
    unpriced: "بنود بلا سعر",
    updated: "آخر تعديل",
    open: "فتح",
    back: "رجوع",
    ref: "البند",
    rateItem: "بند المكتبة",
    manualRate: "أو سعر مباشر",
    unitRate: "سعر الوحدة",
    amount: "القيمة",
    missingItem: "حُذف البند المرتبط من المكتبة.",
    addLine: "إضافة بند",
    pasteBoq: "استيراد مقايسة (CSV)",
    pasteBoqHint:
      "ملف CSV بصف عناوين: item_code وdescription وunit وquantity. الأسعار في الملف تُتجاهل. تُضاف البنود بالأسفل؛ ثم اربط كل بند ببند في المكتبة.",
    boqFailed: "تعذرت قراءة ملف المقايسة (الصف {line}). يلزم عمود description على الأقل.",
    directTotal: "التكلفة المباشرة",
    withMarkup: "الإجمالي بالمصروفات العامة والربح",
    rateNote:
      "سعر الوحدة = التكلفة المباشرة × (1 + المصروفات العامة) × (1 + الربح). البنود المرتبطة تتبع المكتبة كما هي اليوم.",
    print: "طباعة / حفظ PDF",
    privateMark: "خاص بـ {company}. ليس للمالك أو الاستشاري.",
    printedOn: "تاريخ الطباعة",
    chooseContract: "العقد",
    noRows:
      "لا توجد أنشطة في التقارير اليومية مرتبطة ببند في المكتبة بعد. في جدول «الأعمال الجارية» بالتقرير اليومي، املأ الكمية المنفذة والوحدة وعدد الأطقم وبند المكتبة.",
    date: "التاريخ",
    activity: "النشاط",
    done: "المنفذ",
    crews: "الأطقم",
    norm: "المعدل",
    variance: "مقارنة بالمعدل",
    perCrewDay: "لكل طقم في اليوم",
    days: "الأيام",
    summary: "حسب بند المكتبة",
    draft: "مسودة",
    issued: "صادر",
    outputLink: "مراجعة الإنتاجية",
    buildupsLink: "تحليل الأسعار",
    costsHidden: "لا تظهر التكاليف لمدير الموقع ومهندس الموقع ومراقب الوثائق.",
    buildupsClosed:
      "يعرض تحليل الأسعار تكاليف شركتك، لذلك لا يفتحه مدير الموقع ولا مهندس الموقع ولا مراقب الوثائق. إذا احتجت إليه فاسأل مديرك.",
    buildupsUnavailable: "تعذر فتح تحليل الأسعار. أعد تحميل الصفحة وحاول مرة أخرى.",
    libraryLink: "مكتبة الأسعار",
  },
} as const;

export type RatesCopy = (typeof ratesCopy)["en" | "ar"];

export const fill = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ""));

export function csrfToken(): string {
  const entry = document.cookie
    .split(";")
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith("blueprint-csrf="));
  return entry ? decodeURIComponent(entry.slice("blueprint-csrf=".length)) : "";
}

const ERROR_KEYS: Record<string, keyof RatesCopy> = {
  VERSION_CONFLICT: "conflict",
  DUPLICATE_CODE: "duplicate",
  VALIDATION_FAILED: "invalid",
  FORBIDDEN: "denied",
};

/** The library's wording for an API error code. */
export const ratesError = (code: string, copy: RatesCopy): string => copy[ERROR_KEYS[code] ?? "failed"] as string;

/** Sends one command through the same-origin routes; returns the data or the error text to show. */
export async function sendRates<T>(
  path: string,
  method: "POST" | "PUT",
  body: unknown,
  copy: RatesCopy,
): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  try {
    const response = await fetch(path, {
      method,
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken() },
      body: JSON.stringify(body),
    });
    const payload = (await response.json().catch(() => null)) as { code?: string; data?: T } | null;
    if (response.ok && payload?.data) return { ok: true, data: payload.data };
    return { ok: false, error: copy[ERROR_KEYS[payload?.code ?? ""] ?? "failed"] as string };
  } catch {
    return { ok: false, error: copy.failed };
  }
}
