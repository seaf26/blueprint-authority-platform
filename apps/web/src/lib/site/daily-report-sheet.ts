import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

/**
 * Paper-form details of a daily report (owner request 2026-12-08), matching the AMC "تقرير متابعة الأعمال" sheet.
 * The API (`DailyReportSheets`) is the authority on limits; these mirror them so the form can stop early.
 */

export const WEATHER_CONDITIONS = ["very-good", "good", "moderate", "rainy", "unworkable"] as const;
export type WeatherCondition = (typeof WEATHER_CONDITIONS)[number];

/** quantityDone, unit, crews and rateItemId (spec 346) and itemCode (spec 381) are optional; older rows do not have them. */
export type ActivityRow = {
  activity: string | null;
  location: string | null;
  hours: string | null;
  quantityDone?: number | null;
  unit?: string | null;
  crews?: number | null;
  rateItemId?: string | null;
  /** The contract's BOQ item, so the store can compare what was built with what was used. */
  itemCode?: string | null;
};
export type MaterialRow = { material: string | null; quantity: string | null; notes: string | null };
export type StaffRow = { role: string | null; count: number | null };
export type WorkerRow = { trade: string | null; count: number | null; notes: string | null };
export type EquipmentRow = { name: string | null; count: number | null; location: string | null; notes: string | null };

export type DailyReportSheet = {
  weatherCondition: WeatherCondition | null;
  temperature: string | null;
  humidity: string | null;
  notes: string | null;
  activities: ActivityRow[];
  materials: MaterialRow[];
  staff: StaffRow[];
  workers: WorkerRow[];
  equipment: EquipmentRow[];
};

export type SheetTable = "activities" | "materials" | "staff" | "workers" | "equipment";

/**
 * Column order and limits per table; "count" columns are whole numbers, "number" columns may have decimals, and
 * "rateItem" picks an item of the contractor's own private rate library (spec 346); "boqItem" a BOQ item (spec 381).
 */
export type SheetColumn = { key: string; kind: "text" | "count" | "number" | "rateItem" | "boqItem"; max: number };
export const SHEET_COLUMNS: Record<SheetTable, SheetColumn[]> = {
  activities: [
    { key: "activity", kind: "text", max: 300 },
    { key: "location", kind: "text", max: 160 },
    { key: "itemCode", kind: "boqItem", max: 128 },
    { key: "hours", kind: "text", max: 20 },
    { key: "quantityDone", kind: "number", max: 1_000_000_000 },
    { key: "unit", kind: "text", max: 20 },
    { key: "crews", kind: "count", max: 100000 },
    { key: "rateItemId", kind: "rateItem", max: 0 },
  ],
  materials: [
    { key: "material", kind: "text", max: 200 },
    { key: "quantity", kind: "text", max: 60 },
    { key: "notes", kind: "text", max: 300 },
  ],
  staff: [
    { key: "role", kind: "text", max: 120 },
    { key: "count", kind: "count", max: 100000 },
  ],
  workers: [
    { key: "trade", kind: "text", max: 120 },
    { key: "count", kind: "count", max: 100000 },
    { key: "notes", kind: "text", max: 300 },
  ],
  equipment: [
    { key: "name", kind: "text", max: 160 },
    { key: "count", kind: "count", max: 100000 },
    { key: "location", kind: "text", max: 160 },
    { key: "notes", kind: "text", max: 300 },
  ],
};

export const SHEET_TABLES = Object.keys(SHEET_COLUMNS) as SheetTable[];
export const MAX_SHEET_ROWS = 40;

export function emptySheet(): DailyReportSheet {
  return {
    weatherCondition: null,
    temperature: null,
    humidity: null,
    notes: null,
    activities: [],
    materials: [],
    staff: [],
    workers: [],
    equipment: [],
  };
}

export function emptyRow(table: SheetTable): Record<string, string | number | null> {
  return Object.fromEntries(SHEET_COLUMNS[table].map((column) => [column.key, null]));
}

export function isSheet(value: unknown): value is DailyReportSheet {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const sheet = value as Record<string, unknown>;
  return (
    (sheet.weatherCondition === null || WEATHER_CONDITIONS.includes(sheet.weatherCondition as WeatherCondition)) &&
    SHEET_TABLES.every((table) => Array.isArray(sheet[table]))
  );
}

/** Sheet ready to send: trimmed text, blank rows removed (the API does the same). */
const countOrNull = (value: unknown) => (Number.isSafeInteger(value) ? value : null);
const numberOrNull = (value: unknown) => {
  const number = typeof value === "string" ? Number(value.replace(/,/g, "")) : value;
  return typeof number === "number" &&
    Number.isFinite(number) &&
    number >= 0 &&
    (typeof value !== "string" || value.trim() !== "")
    ? Math.round(number * 1000) / 1000
    : null;
};
const uuidOrNull = (value: unknown) =>
  typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value)
    ? value
    : null;
const textOrNull = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);
const cellFor: Record<SheetColumn["kind"], (value: unknown) => unknown> = {
  count: countOrNull,
  number: numberOrNull,
  rateItem: uuidOrNull,
  boqItem: textOrNull,
  text: textOrNull,
};

export function cleanSheet(sheet: DailyReportSheet): DailyReportSheet {
  const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);
  const clean = {
    ...sheet,
    temperature: text(sheet.temperature),
    humidity: text(sheet.humidity),
    notes: text(sheet.notes),
  };
  for (const table of SHEET_TABLES) {
    const rows = (sheet[table] as Record<string, unknown>[]).map((row) =>
      Object.fromEntries(SHEET_COLUMNS[table].map((column) => [column.key, cellFor[column.kind](row[column.key])])),
    );
    (clean as Record<string, unknown>)[table] = rows.filter((row) => Object.values(row).some((cell) => cell !== null));
  }
  return clean;
}

export function sheetHasContent(sheet: DailyReportSheet): boolean {
  const clean = cleanSheet(sheet);
  const filled = [clean.weatherCondition, clean.temperature, clean.humidity, clean.notes].some(
    (value) => value !== null,
  );
  return filled || SHEET_TABLES.some((table) => clean[table].length > 0);
}

export const dailyReportSheetCopy = {
  en: {
    sectionTitle: "Paper form details",
    sectionHint: "These print on the daily report sheet (work follow-up report). Empty rows are left out.",
    weatherCondition: "Weather",
    weather: {
      "very-good": "Very good",
      good: "Good",
      moderate: "Moderate",
      rainy: "Rainy",
      unworkable: "Not workable",
    },
    notSet: "Not set",
    temperature: "Temperature",
    humidity: "Humidity",
    notes: "Notes",
    addRow: "Add row",
    removeRow: "Remove row",
    tables: {
      activities: {
        title: "Work in progress",
        activity: "Activity",
        location: "Location",
        hours: "Working hours",
        quantityDone: "Quantity done",
        unit: "Unit",
        crews: "Crews",
        rateItemId: "Rate library item",
        itemCode: "BOQ item",
      },
      materials: {
        title: "Materials delivered to store",
        material: "Material",
        quantity: "Quantity delivered",
        notes: "Notes",
      },
      staff: { title: "Site management", role: "Position", count: "No." },
      workers: { title: "Workers on site", trade: "Trade", count: "No.", notes: "Notes" },
      equipment: {
        title: "Equipment on site",
        name: "Equipment",
        count: "No.",
        location: "Work location",
        notes: "Notes",
      },
    },
    sheetSaveFailed: "The paper form details did not save. Nothing was issued; please try again.",
    sheetLocked: "This report is already issued, so its paper form details are locked.",
    print: "Print / save as PDF",
    printTitle: "Work follow-up report",
    printSubtitle: "Daily report",
    owner: "Owner",
    projectManager: "Project manager",
    consultant: "Consultant",
    contractor: "Contractor",
    project: "Project",
    reportNumber: "Report no.",
    date: "Date",
    day: "Day",
    days: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
    total: "Total",
    issuesAndDelays: "Issues and delays",
    completedActivities: "Completed today",
    signConsultant: "Consultant's project manager",
    signContractor: "Contractor's project manager",
    signSiteEngineer: "Contractor's site engineer",
    signedBy: "Signed in the system by",
    draftMark: "DRAFT — not issued",
    correctionMark: "Correction of an earlier report",
    loadFailed:
      "This daily report could not be opened for printing. Issued reports open for the contractor's site manager, the consultant's site team and the owner.",
    back: "Back",
    printHint: "Use your browser's Print and choose “Save as PDF” to make the file.",
  },
  ar: {
    sectionTitle: "بيانات النموذج الورقي",
    sectionHint: "تُطبع هذه البيانات في نموذج تقرير متابعة الأعمال. الصفوف الفارغة لا تُطبع.",
    weatherCondition: "حالة الجو",
    weather: { "very-good": "جيد جداً", good: "جيد", moderate: "معتدل", rainy: "ممطر", unworkable: "لا يصلح للعمل" },
    notSet: "غير محدد",
    temperature: "الحرارة",
    humidity: "الرطوبة",
    notes: "ملاحظات",
    addRow: "إضافة صف",
    removeRow: "حذف الصف",
    tables: {
      activities: {
        title: "الأعمال الجارية",
        activity: "النشاط",
        location: "المكان",
        hours: "عدد ساعات العمل",
        quantityDone: "الكمية المنفذة",
        unit: "الوحدة",
        crews: "الأطقم",
        rateItemId: "بند مكتبة الأسعار",
        itemCode: "بند المقايسة",
      },
      materials: { title: "الخامات الموردة بالمخزن", material: "الخامة", quantity: "الكمية الموردة", notes: "ملاحظات" },
      staff: { title: "إدارة التنفيذ", role: "الوظيفة", count: "العدد" },
      workers: { title: "العاملين بالموقع", trade: "المهنة", count: "العدد", notes: "ملاحظات" },
      equipment: {
        title: "معدات بالموقع",
        name: "اسم المعدة",
        count: "العدد",
        location: "مكان العمل",
        notes: "ملاحظات",
      },
    },
    sheetSaveFailed: "لم يتم حفظ بيانات النموذج الورقي. لم يتم إصدار التقرير؛ يرجى المحاولة مرة أخرى.",
    sheetLocked: "تم إصدار هذا التقرير، لذا بيانات النموذج الورقي مقفلة.",
    print: "طباعة / حفظ PDF",
    printTitle: "تقرير متابعة الأعمال",
    printSubtitle: "التقرير اليومي",
    owner: "المالك",
    projectManager: "مدير المشروع",
    consultant: "الاستشاري",
    contractor: "المقاول",
    project: "المشروع",
    reportNumber: "رقم التقرير",
    date: "التاريخ",
    day: "اليوم",
    days: ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"],
    total: "الإجمالي",
    issuesAndDelays: "المعوقات والتأخيرات",
    completedActivities: "أعمال تم إنجازها اليوم",
    signConsultant: "مدير المشروع للاستشاري",
    signContractor: "مدير المشروع للمقاول",
    signSiteEngineer: "مهندس الموقع للمقاول",
    signedBy: "وقّع في النظام",
    draftMark: "مسودة — لم يتم الإصدار",
    correctionMark: "تصحيح لتقرير سابق",
    loadFailed:
      "تعذر فتح هذا التقرير اليومي للطباعة. التقارير المصدرة يفتحها مدير موقع المقاول وفريق الاستشاري بالموقع والمالك.",
    back: "رجوع",
    printHint: "استخدم أمر الطباعة في المتصفح واختر «حفظ بتنسيق PDF» لإنشاء الملف.",
  },
} satisfies Record<DashboardLocale, unknown>;

export type DailyReportSheetCopy = (typeof dailyReportSheetCopy)["en"];
