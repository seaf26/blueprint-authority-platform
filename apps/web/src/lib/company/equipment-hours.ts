import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

/**
 * Hours, fuel and operator of each machine, filled in with the daily report (spec 375). They stay inside the contractor's
 * company: the owner's company and the consultant never get them. No money anywhere here.
 */
export type DayFigures = { worked: number; idle: number; fuel: number; operator: string | null; note: string | null };
export type HoursDay = {
  date: string;
  project: string;
  by: string;
  /** null: a correction took this machine off the day. */
  entry: DayFigures | null;
  perHour: number | null;
  /** Set only when the day's fuel is clearly above this usual use. */
  usualPerHour: number | null;
  overOneDay: boolean;
  old: { entry: DayFigures | null; reason: string | null }[];
};
export type HoursMachine = {
  id: string;
  code: string;
  name: string;
  worked: number;
  idle: number;
  fuel: number;
  perHour: number | null;
  days: HoursDay[];
};
export type HoursMonth = { today: string; month: string; allSites: boolean; machines: HoursMachine[] };

export type Operator = { name: string; nameAr: string | null; personId: string | null };
export type SiteMachine = {
  id: string;
  code: string;
  name: string;
  status: "working" | "stopped" | "free";
  usualPerHour: number | null;
  already: { by: string; worked: number; idle: number }[];
};
export type SiteMachines = {
  today: string;
  date: string;
  canAsk: boolean;
  /** Only whoever writes the daily report records the hours that go with it. */
  canRecord: boolean;
  machines: SiteMachine[];
  operators: Operator[];
};

export const isHoursMonth = (value: unknown): value is HoursMonth =>
  Array.isArray((value as Partial<HoursMonth> | null)?.machines) &&
  typeof (value as Partial<HoursMonth>).month === "string";
export const isSiteMachines = (value: unknown): value is SiteMachines => {
  const site = value as Partial<SiteMachines> | null;
  return !!site && Array.isArray(site.machines) && Array.isArray(site.operators);
};

export const hoursCopy = {
  en: {
    title: "Hours",
    intro:
      "Hours, fuel and operators, as recorded in the daily reports. Idle hours are shown, not charged. Only your company sees this.",
    ownSites: "You see the machines on your own sites.",
    failed: "The hours could not be loaded. Try again in a moment.",
    notYours: "This page is for the Equipment Manager, the Contractor Director and site staff.",
    month: "Month",
    before: "Month before",
    after: "Month after",
    none: "No machine hours in this month. They come from the daily reports.",
    worked: "Worked",
    idle: "Idle",
    fuel: "Fuel",
    perHour: "Litres an hour",
    hours: "{count} h",
    litres: "{count} L",
    total: "Total",
    date: "Date",
    project: "Project",
    operator: "Operator",
    noOperator: "Not written",
    by: "Recorded by {name}",
    high: "High fuel: usually about {usual} litres an hour",
    over: "More than 24 hours recorded on this day",
    corrected: "Corrected",
    was: "Was: {figures}",
    wasNothing: "This machine was not on the report before.",
    removed: "Taken off this day by a correction",
    reason: "Reason: {reason}",
    // In the daily report
    today: "Machines on this day",
    todayHelp:
      "Fill in the machines you checked and leave the others empty. Only your company sees the hours, fuel and operator.",
    workedField: "Hours worked",
    idleField: "Hours idle",
    fuelField: "Fuel, litres",
    noteField: "Note",
    already: "Already recorded today: {name}, {worked} worked, {idle} idle.",
    highNow: "{machine} used {rate} litres an hour. It usually uses about {usual}. Check the figure or add a note.",
    wrong: "Check the hours of {machines}. Worked and idle together cannot be more than 24.",
    addToReport: "Write these machines in the report",
    addHelp: "The owner and the consultant see only the names in the report.",
    saveFailed: "The machine hours were not saved, so the report was not sent. Check your connection and try again.",
    locked: "This report was already sent, so its machine hours cannot change. Send a correction instead.",
    correct: "To correct machine hours, change them here, then write the reason below and send the correction.",
    offline: "No signal: showing the machines this phone last saw here.",
  },
  ar: {
    title: "الساعات",
    intro:
      "الساعات والوقود والمشغّلون كما سُجلت في التقارير اليومية. ساعات التوقف تُعرض ولا تُحسب تكلفة. لا يرى هذا إلا شركتك.",
    ownSites: "ترى المعدات الموجودة في مواقعك فقط.",
    failed: "تعذّر تحميل الساعات. حاول مرة أخرى بعد قليل.",
    notYours: "هذه الصفحة لمدير المعدات ومدير المقاول وفريق الموقع.",
    month: "الشهر",
    before: "الشهر السابق",
    after: "الشهر التالي",
    none: "لا توجد ساعات معدات في هذا الشهر. تأتي الساعات من التقارير اليومية.",
    worked: "عمل",
    idle: "توقف",
    fuel: "وقود",
    perHour: "لتر في الساعة",
    hours: "{count} س",
    litres: "{count} لتر",
    total: "الإجمالي",
    date: "التاريخ",
    project: "المشروع",
    operator: "المشغّل",
    noOperator: "غير مكتوب",
    by: "سجلها {name}",
    high: "وقود مرتفع: المعتاد حوالي {usual} لتر في الساعة",
    over: "سُجل أكثر من ٢٤ ساعة في هذا اليوم",
    corrected: "صُححت",
    was: "كانت: {figures}",
    wasNothing: "لم تكن هذه المعدة في التقرير من قبل.",
    removed: "أُزيلت من هذا اليوم بتصحيح",
    reason: "السبب: {reason}",
    today: "المعدات في هذا اليوم",
    todayHelp: "املأ بيانات المعدات التي راجعتها واترك الباقي فارغًا. لا يرى الساعات والوقود والمشغّل إلا شركتك.",
    workedField: "ساعات العمل",
    idleField: "ساعات التوقف",
    fuelField: "الوقود باللتر",
    noteField: "ملاحظة",
    already: "مسجل اليوم بالفعل: {name}، عمل {worked}، توقف {idle}.",
    highNow: "استهلكت {machine} {rate} لتر في الساعة، والمعتاد حوالي {usual}. راجع الرقم أو أضف ملاحظة.",
    wrong: "راجع ساعات {machines}. لا يمكن أن يزيد مجموع العمل والتوقف عن ٢٤ ساعة.",
    addToReport: "اكتب هذه المعدات في التقرير",
    addHelp: "يرى المالك والاستشاري في التقرير الأسماء فقط.",
    saveFailed: "لم تُحفظ ساعات المعدات، لذلك لم يُرسل التقرير. تحقق من الاتصال وحاول مرة أخرى.",
    locked: "أُرسل هذا التقرير بالفعل، فلا يمكن تغيير ساعات معداته. أرسل تصحيحًا بدلًا من ذلك.",
    correct: "لتصحيح ساعات المعدات غيّرها هنا، ثم اكتب السبب بالأسفل وأرسل التصحيح.",
    offline: "لا توجد إشارة: هذه آخر معدات رآها هذا الهاتف هنا.",
  },
} as const;

export const figure = (value: number, locale: DashboardLocale) =>
  new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB", { maximumFractionDigits: 2 }).format(value);
