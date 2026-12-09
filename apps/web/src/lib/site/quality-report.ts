/**
 * Monthly quality report of a contract (spec 342): the API's figures for one calendar month in project time, the
 * page text in both languages, and the A4 sheet printed on the contract letterhead. Information only.
 */

import { DISCIPLINE_TEXT } from "@/lib/site/itp";

import { disciplineText, type PaperBlock, type PaperDoc, RECORD_TITLES, type Text2 } from "./forms/record-papers";
import { projectDay } from "./forms/site-forms";

export type QualityFormCount = { type: string; submitted: number; answered: number; passed: number; failed: number };

type GradeCounts = { submitted: number; A: number; B: number; C: number; D: number; open: number };

export type QualityReport = {
  month: string;
  timeZone: string;
  from: string;
  to: string;
  generatedAt: string;
  inspections: GradeCounts & {
    firstTimePassRate: number | null;
    averageResponseHours: number | null;
    byDiscipline: (GradeCounts & { discipline: string })[];
  };
  materials: QualityFormCount[];
  tests: QualityFormCount[];
  cubes: {
    number: number;
    castDate: string | null;
    testDate: string | null;
    classType: string;
    classStrength: number | null;
    age: string | null;
    cubes: number;
    average: number | null;
    lowest: number | null;
    workItem: string | null;
    belowClass: boolean | null;
    result: string | null;
  }[];
  ncrs: {
    opened: number;
    closed: number;
    openAtEnd: number;
    open: {
      kind: "manual" | "grade-d";
      discipline: string;
      description: string;
      severity: string | null;
      issuedAt: string;
      ageDays: number;
    }[];
  };
  concrete: { pours: number; volume: number; byItem: { code: string | null; pours: number; volume: number }[] };
  itp: {
    version: number;
    asOf: string;
    summary: { done: number; missing: number; overdue: number; notStarted: number };
    compliancePercent: number | null;
  } | null;
};

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** The month asked for, or last month in project time when none (or a bad one) is given. */
export function reportMonth(value: unknown, timeZone: string): string {
  if (typeof value === "string" && MONTH.test(value)) return value;
  const today = projectDay(new Date().toISOString(), timeZone) || new Date().toISOString().slice(0, 10);
  const [year, month] = today.split("-").map(Number);
  return month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, "0")}`;
}

export function monthName(month: string, locale: "en" | "ar"): string {
  const [year, number] = month.split("-").map(Number);
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, number - 1, 1)));
}

export const qualityReportCopy = {
  en: {
    pageTitle: "Monthly quality report",
    intro:
      "Inspections, tests, materials, NCRs and concrete of one month on this contract, counted in project time. Information only. A notice that it is ready goes out on the 1st of each month.",
    pickContract: "Open this page from a contract to see its report.",
    openInspections: "Open inspections",
    month: "Month",
    show: "Show",
    print: "Print / save PDF",
    failed: "The report could not be loaded for this month.",
    tileInspections: "Inspection requests",
    tileFirstPass: "Passed first time",
    tileOpenNcrs: "NCRs open at month end",
    tilePoured: "Concrete poured (m³)",
    tileItp: "ITP checks met",
    none: "—",
  },
  ar: {
    pageTitle: "تقرير الجودة الشهري",
    intro:
      "طلبات الفحص والاختبارات والخامات وحالات عدم المطابقة والخرسانة لشهر واحد على هذا العقد، محسوبة بتوقيت المشروع. للعلم فقط. يصل إشعار بجاهزيته في أول كل شهر.",
    pickContract: "افتح هذه الصفحة من عقد لعرض تقريره.",
    openInspections: "فتح طلبات الفحص",
    month: "الشهر",
    show: "عرض",
    print: "طباعة / حفظ PDF",
    failed: "تعذر تحميل التقرير لهذا الشهر.",
    tileInspections: "طلبات الفحص",
    tileFirstPass: "قبول من أول مرة",
    tileOpenNcrs: "عدم مطابقة مفتوحة آخر الشهر",
    tilePoured: "خرسانة مصبوبة (م٣)",
    tileItp: "فحوص ITP المستوفاة",
    none: "—",
  },
} as const;

const t = (en: string, ar: string): Text2 => ({ en, ar });

const RESULTS: Record<string, Text2> = {
  accepted: t("Accepted", "مقبول"),
  "accepted-with-comments": t("Accepted with comments", "مقبول مع ملاحظات"),
  rejected: t("Rejected", "مرفوض"),
};

const YES_NO: Record<string, Text2> = { true: t("Yes", "نعم"), false: t("No", "لا") };

const percent = (value: number | null) => (value === null ? "—" : `${value}%`);
const num = (value: number | null) => (value === null ? "—" : String(value));

function countTable(label: Text2, rows: QualityFormCount[], titles: Record<string, Text2>, locale: "en" | "ar") {
  return {
    kind: "table",
    label,
    columns: [
      { label: t("Form", "النموذج") },
      { label: t("Submitted", "مقدمة"), numeric: true },
      { label: t("Answered", "تم الرد"), numeric: true },
      { label: t("Passed", "مقبولة"), numeric: true },
      { label: t("Failed", "مرفوضة"), numeric: true },
    ],
    rows: rows.map((row) => [
      titles[row.type]?.[locale] ?? row.type,
      String(row.submitted),
      String(row.answered),
      String(row.passed),
      String(row.failed),
    ]),
    printRows: 1,
  } satisfies PaperBlock;
}

/** The report on the contract letterhead; the signature lines are left blank to sign on paper. */
export function qualityReportPaper(
  report: QualityReport,
  formTitles: Record<string, Text2>,
  locale: "en" | "ar",
): PaperDoc {
  const day = (iso: string) => projectDay(iso, report.timeZone);
  const discipline = (value: string) => DISCIPLINE_TEXT[value]?.[locale] ?? disciplineText(value, locale);
  const { inspections, ncrs, concrete, itp } = report;
  const gradeColumns = [
    { label: t("Submitted", "مقدمة"), numeric: true },
    { label: t("A", "A"), numeric: true },
    { label: t("B", "B"), numeric: true },
    { label: t("C", "C"), numeric: true },
    { label: t("D", "D"), numeric: true },
    { label: t("Not graded", "لم تقيّم"), numeric: true },
  ];
  const gradeRow = (row: GradeCounts) => [row.submitted, row.A, row.B, row.C, row.D, row.open].map(String);
  const blocks: PaperBlock[] = [
    {
      kind: "fields",
      items: [
        { label: t("Month", "الشهر"), value: monthName(report.month, locale) },
        { label: t("Period", "الفترة"), value: `${report.from} → ${report.to}`, ltr: true },
      ],
    },
    { kind: "part", title: t("1. Inspection requests", "١. طلبات الفحص") },
    {
      kind: "fields",
      items: [
        {
          label: t("Passed first time (A or B)", "قبول من أول مرة (A أو B)"),
          value: percent(inspections.firstTimePassRate),
          ltr: true,
        },
        {
          label: t("Average hours to grade", "متوسط ساعات التقييم"),
          value: num(inspections.averageResponseHours),
          ltr: true,
        },
      ],
    },
    {
      kind: "table",
      label: null,
      columns: [{ label: t("Discipline", "القسم") }, ...gradeColumns],
      rows: [
        ...inspections.byDiscipline.map((row) => [discipline(row.discipline), ...gradeRow(row)]),
        [locale === "ar" ? "الإجمالي" : "Total", ...gradeRow(inspections)],
      ],
    },
    { kind: "part", title: t("2. Materials", "٢. الخامات") },
    countTable(t("Submittals and deliveries", "الاعتمادات والتوريدات"), report.materials, formTitles, locale),
    { kind: "part", title: t("3. Tests and inspections on forms", "٣. الاختبارات والفحوص على النماذج") },
    countTable(t("By form", "حسب النموذج"), report.tests, formTitles, locale),
    { kind: "part", title: t("4. Concrete cube tests", "٤. اختبارات مكعبات الخرسانة") },
    {
      kind: "table",
      label: null,
      columns: [
        { label: t("No.", "رقم"), numeric: true },
        { label: t("Cast", "الصب") },
        { label: t("Tested", "الاختبار") },
        { label: t("Age (days)", "العمر (يوم)"), numeric: true },
        { label: t("Class", "الرتبة") },
        { label: t("Cubes", "عدد"), numeric: true },
        { label: t("Average N/mm²", "المتوسط ن/مم²"), numeric: true },
        { label: t("Lowest N/mm²", "الأقل ن/مم²"), numeric: true },
        { label: t("28-day average below class", "متوسط ٢٨ يوم أقل من الرتبة") },
        { label: t("Result", "النتيجة") },
      ],
      rows: report.cubes.map((cube) => [
        String(cube.number),
        cube.castDate ?? "",
        cube.testDate ?? "",
        cube.age ?? "",
        cube.classType,
        String(cube.cubes),
        num(cube.average),
        num(cube.lowest),
        cube.belowClass === null ? "—" : YES_NO[String(cube.belowClass)][locale],
        cube.result ? (RESULTS[cube.result]?.[locale] ?? cube.result) : "",
      ]),
      printRows: 1,
    },
    { kind: "part", title: t("5. Non-conformance reports", "٥. تقارير عدم المطابقة") },
    {
      kind: "fields",
      items: [
        { label: t("Opened in the month", "فتحت خلال الشهر"), value: String(ncrs.opened), ltr: true },
        { label: t("Closed in the month", "أغلقت خلال الشهر"), value: String(ncrs.closed), ltr: true },
        { label: t("Open at month end", "مفتوحة آخر الشهر"), value: String(ncrs.openAtEnd), ltr: true },
      ],
    },
    {
      kind: "table",
      label: t("Still open", "ما زالت مفتوحة"),
      columns: [
        { label: t("Discipline", "القسم") },
        { label: t("Description", "الوصف") },
        { label: t("Issued", "الإصدار") },
        { label: t("Age (days)", "العمر (يوم)"), numeric: true },
      ],
      rows: ncrs.open.map((item) => [
        discipline(item.discipline),
        item.description,
        day(item.issuedAt),
        String(item.ageDays),
      ]),
      printRows: 1,
    },
    { kind: "part", title: t("6. Concrete poured", "٦. الخرسانة المصبوبة") },
    {
      kind: "table",
      label: null,
      columns: [
        { label: t("BOQ line", "بند المقايسة") },
        { label: t("Pours", "عدد الصبات"), numeric: true },
        { label: t("Volume (m³)", "الكمية (م٣)"), numeric: true },
      ],
      rows: [
        ...concrete.byItem.map((item) => [
          item.code ?? (locale === "ar" ? "بدون بند" : "No BOQ line"),
          String(item.pours),
          String(item.volume),
        ]),
        [locale === "ar" ? "الإجمالي" : "Total", String(concrete.pours), String(concrete.volume)],
      ],
    },
    { kind: "part", title: t("7. Inspection and Test Plan", "٧. خطة الفحص والاختبار") },
    itp
      ? {
          kind: "fields",
          items: [
            {
              label: t("Plan version / as of", "إصدار الخطة / حتى"),
              value: `ITP-${String(itp.version).padStart(2, "0")} · ${itp.asOf}`,
              ltr: true,
            },
            { label: t("Lines met", "البنود المستوفاة"), value: percent(itp.compliancePercent), ltr: true },
            {
              label: t("Done / missing / overdue / not started", "تم / ناقص / متأخر / لم يبدأ"),
              value: `${itp.summary.done} / ${itp.summary.missing} / ${itp.summary.overdue} / ${itp.summary.notStarted}`,
              ltr: true,
            },
          ],
        }
      : {
          kind: "text",
          label: t("Plan", "الخطة"),
          value: locale === "ar" ? "لم تصدر خطة بعد." : "No plan issued yet.",
        },
  ];
  return {
    title: RECORD_TITLES["quality-report"],
    number: `QR-${report.month}`,
    issued: day(report.generatedAt),
    blocks,
    signatures: [
      { label: t("Consultant QC engineer", "م. الجودة الاستشاري"), who: null, at: null },
      { label: t("Resident engineer", "المهندس المقيم"), who: null, at: null },
      { label: t("Owner", "المالك"), who: null, at: null },
    ],
  };
}
