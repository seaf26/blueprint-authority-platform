import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { csrfToken } from "@/lib/onboarding-client";

import { PAPER_TYPE_NAMES, SOON_DAYS } from "./machine-papers.mjs";

export { daysText, PAPER_TYPES, paperName, paperTimeLeft } from "./machine-papers.mjs";

/**
 * A contractor's own machines and their papers (spec 367, owner decisions 23 Dec 2026). The API is the authority on who
 * changes the list, what may be shared and when a machine is stopped; this file holds the shapes, the words and the calls.
 */
export type PaperType = "machine-licence" | "inspection" | "insurance" | "operator-licence" | "other";
export const MACHINE_STATUSES = ["working", "stopped", "free"] as const;
export type MachineStatus = (typeof MACHINE_STATUSES)[number];
export const PAPER_FILE_TYPES = "application/pdf,image/jpeg,image/png,image/webp";
export const MAX_PAPER_BYTES = 10 * 1024 * 1024;

export type PaperInput = {
  type: PaperType;
  title: string | null;
  holderName: string | null;
  validUntil: string;
  mustHave: boolean;
};
export type Paper = PaperInput & {
  id: string;
  daysLeft: number;
  mediaType: string;
  filename: string;
  canShare: boolean;
  /** "old": renewed after sharing, so the Resident Engineer still sees the copy before this one. */
  shared: "yes" | "no" | "old";
  recordVersion: number;
  oldCopies: { id: string; validUntil: string }[];
};
export type MachineInput = {
  code: string;
  name: string;
  ownership: "owned" | "rented";
  rentedFrom: string | null;
  rentEndsOn: string | null;
  contractId: string | null;
  placeNote: string | null;
  status: MachineStatus;
  onList: boolean;
};
export type Machine = MachineInput & {
  id: string;
  project: string | null;
  recordVersion: number;
  /** False once the machine has been sent through a booking: its place then follows arrivals and returns (spec 375). */
  placeByHand: boolean;
  /** Where it is booked now, or next. */
  booking: { state: "approved" | "sent" | "arrived"; project: string; fromOn: string; untilOn: string } | null;
  blocked: boolean;
  papers: Paper[];
};
export type EquipmentSite = { contractId: string; projectId: string; project: string };
export type EquipmentList = {
  today: string;
  canEdit: boolean;
  managers: string[];
  canGiveRole: boolean;
  seesHours: boolean;
  sites: EquipmentSite[];
  machines: Machine[];
};
export type SharedPaper = Omit<PaperInput, "mustHave"> & { id: string; daysLeft: number; mediaType: string };
export type SharedMachine = { name: string; code: string; papers: SharedPaper[] };
export type SharedPapers = { today: string; machines: SharedMachine[] };

export const isEquipmentList = (value: unknown): value is EquipmentList => {
  const list = value as Partial<EquipmentList> | null;
  return !!list && Array.isArray(list.machines) && Array.isArray(list.sites) && Array.isArray(list.managers);
};
export const isSharedPapers = (value: unknown): value is SharedPapers =>
  Array.isArray((value as Partial<SharedPapers> | null)?.machines);

export const equipmentCopy = {
  en: {
    title: "Equipment",
    intro: "Your company's machines, where each one is, and the papers it needs. Only your company sees this list.",
    failed: "The list could not be loaded. Try again in a moment.",
    notContractor: "This page is for contractor companies.",
    tabs: { machines: "Machines", bookings: "Bookings", breakdowns: "Breakdowns", services: "Service", hours: "Hours" },
    stoppedSince: "Stopped since {when}, {time} lost so far.",
    service: { due: "Service is due now.", soon: "Service is due soon.", planned: "Service planned for {date}." },
    tabsLabel: "Equipment pages",
    bookedFor: {
      approved: "Booked for {project}, {from} to {until}",
      sent: "On the way to {project}",
      arrived: "At {project} until {until}",
    },
    addMachine: "Add machine",
    changeMachine: "Change",
    addPaper: "Add paper",
    kept: "{names} looks after this list.",
    keptByDirector: "Nobody is Equipment Manager yet, so the Contractor Director looks after this list.",
    giveRole: "Give someone the Equipment Manager role",
    warnings: "Warnings come 30 days before a paper ends, 7 days before, and on its last day.",
    empty: "No machines yet.",
    emptyHelp: "Add the first machine, then add its papers so you are warned before they end.",
    emptyReader: "Machines appear here once they are added to the list.",
    noMatch: "No machine matches.",
    search: "Search by name or code",
    filters: "Show",
    all: "All",
    blockedFilter: "Cannot be sent",
    soonFilter: "Papers ending",
    offFilter: "Off the list",
    yard: "Company yard",
    owned: "Owned",
    rentedFrom: "Rented from {company}",
    rented: "Rented",
    rentUntil: "until {date}",
    status: { working: "Working", stopped: "Stopped", free: "Free" },
    blocked: "Cannot be sent to a project",
    blockedWhy: "{paper} has ended. Add the renewed paper to use this machine again.",
    papers: "Papers",
    noPapers: "No papers yet.",
    types: PAPER_TYPE_NAMES.en,
    mustHave: "Must have",
    validUntil: "Valid until {date}",
    open: "Open",
    openPaper: "Open {paper}",
    renew: "Renew",
    share: "Share",
    shareNew: "Share the new copy",
    stopSharing: "Stop sharing",
    sharedYes: "The Resident Engineer sees this paper.",
    sharedOld: "The Resident Engineer still sees the copy before this one.",
    oldCopies: "Older copies",
    oldCopy: "Was valid until {date}",
    // Forms
    machineTitleNew: "Add a machine",
    machineTitleChange: "Change this machine",
    name: "Machine",
    namePlaceholder: "Excavator",
    code: "Code or plate number",
    ownership: "Owned or rented",
    rentedFromField: "Rental company",
    rentEndsOn: "Rent ends on",
    place: "Where it is now",
    placeBlocked: "It cannot be moved to a project until its ended paper is renewed.",
    placeFollows: "Its place follows its bookings: it changes when the site confirms an arrival or a return.",
    placeNote: "Place in more detail",
    optional: "optional",
    statusField: "Status",
    offList: "Take it off the list",
    offListHelp: "For a machine you sold or gave back. Its papers are kept and no warnings are sent.",
    paperTitleNew: "Add a paper",
    paperTitleRenew: "Renew: {paper}",
    paperTitleChange: "Change: {paper}",
    paperType: "Kind of paper",
    paperTitleField: "Name of the paper",
    holderName: "Operator's name",
    validUntilField: "Valid until",
    mustHaveField: "This machine must have this paper",
    mustHaveHelp:
      "When it ends, the machine cannot be sent to a project until the paper is renewed. Your company decides.",
    file: "Photo or PDF of the paper",
    fileHelp: "PDF or photo, up to 10 MB.",
    renewHelp: "The old copy is kept under this paper.",
    save: "Save",
    saving: "Saving…",
    cancel: "Cancel",
    remove: "Remove this paper",
    removeSure: "Remove it? You will not be able to open it here again.",
    removeYes: "Yes, remove",
    // Resident Engineer
    sharedTitle: "Machine papers",
    sharedIntro: "Safety papers of the contractor's machines on this site. You see only what the contractor shared.",
    sharedNone: "The contractor has not shared any machine papers yet.",
    sharedPick: "Choose a contract to see its machine papers.",
    sharedNotYours: "Only the Resident Engineer of this contract sees these papers.",
    openSite: "Open Site",
    errors: {
      VERSION_CONFLICT: "Someone changed this first. Reload the page and try again.",
      DUPLICATE_CODE: "Another machine already has this code.",
      PAPER_EXPIRED: "A paper this machine must have has ended. Renew it, then move the machine.",
      PLACE_FOLLOWS_BOOKING: "This machine moves by its bookings. Use the Bookings page.",
      MACHINE_BOOKED: "This machine is booked or on a site. Finish or cancel the booking first.",
      MACHINE_STOPPED: "This machine has stopped. Mark it fixed on the Breakdowns page before moving it to a project.",
      PAPER_LIMIT_REACHED: "This machine already has the most papers it can hold.",
      FORBIDDEN: "You can no longer change this list. Reload the page.",
      VALIDATION_FAILED: "Something here is not right. Check each box, and that the file is a PDF or a photo.",
      TOO_BIG: "This file is larger than 10 MB. Choose a smaller one.",
      failed: "It was not saved. Check your connection and try again.",
    },
  },
  ar: {
    title: "المعدات",
    intro: "معدات شركتك، ومكان كل معدة، والأوراق التي تحتاجها. لا يرى هذه القائمة إلا شركتك.",
    failed: "تعذّر تحميل القائمة. حاول مرة أخرى بعد قليل.",
    notContractor: "هذه الصفحة لشركات المقاولات.",
    tabs: { machines: "المعدات", bookings: "الحجوزات", breakdowns: "الأعطال", services: "الصيانة", hours: "الساعات" },
    stoppedSince: "متوقفة منذ {when}، وضاع حتى الآن {time}.",
    service: { due: "حان موعد الصيانة.", soon: "موعد الصيانة قريب.", planned: "صيانة محددة يوم {date}." },
    tabsLabel: "صفحات المعدات",
    bookedFor: {
      approved: "محجوزة لمشروع {project} من {from} إلى {until}",
      sent: "في الطريق إلى {project}",
      arrived: "في {project} حتى {until}",
    },
    addMachine: "إضافة معدة",
    changeMachine: "تعديل",
    addPaper: "إضافة ورقة",
    kept: "المسؤول عن هذه القائمة: {names}.",
    keptByDirector: "لا يوجد مدير معدات بعد، لذلك يتولى مدير المقاول هذه القائمة.",
    giveRole: "امنح شخصًا دور مدير المعدات",
    warnings: "تصل التنبيهات قبل انتهاء الورقة بـ ٣٠ يومًا، وقبلها بـ ٧ أيام، وفي آخر يوم لها.",
    empty: "لا توجد معدات بعد.",
    emptyHelp: "أضف أول معدة، ثم أضف أوراقها ليصلك تنبيه قبل انتهائها.",
    emptyReader: "تظهر المعدات هنا بعد إضافتها إلى القائمة.",
    noMatch: "لا توجد معدة مطابقة.",
    search: "ابحث بالاسم أو الكود",
    filters: "عرض",
    all: "الكل",
    blockedFilter: "لا يمكن إرسالها",
    soonFilter: "أوراق تنتهي",
    offFilter: "خارج القائمة",
    yard: "ساحة الشركة",
    owned: "مملوكة",
    rentedFrom: "مستأجرة من {company}",
    rented: "مستأجرة",
    rentUntil: "حتى {date}",
    status: { working: "تعمل", stopped: "متوقفة", free: "متاحة" },
    blocked: "لا يمكن إرسالها إلى مشروع",
    blockedWhy: "انتهت صلاحية {paper}. أضف الورقة المجددة لاستخدام المعدة من جديد.",
    papers: "الأوراق",
    noPapers: "لا توجد أوراق بعد.",
    types: PAPER_TYPE_NAMES.ar,
    mustHave: "إلزامية",
    validUntil: "صالحة حتى {date}",
    open: "فتح",
    openPaper: "فتح {paper}",
    renew: "تجديد",
    share: "مشاركة",
    shareNew: "مشاركة النسخة الجديدة",
    stopSharing: "إيقاف المشاركة",
    sharedYes: "يرى المهندس المقيم هذه الورقة.",
    sharedOld: "ما زال المهندس المقيم يرى النسخة السابقة.",
    oldCopies: "النسخ السابقة",
    oldCopy: "كانت صالحة حتى {date}",
    machineTitleNew: "إضافة معدة",
    machineTitleChange: "تعديل المعدة",
    name: "المعدة",
    namePlaceholder: "حفار",
    code: "الكود أو رقم اللوحة",
    ownership: "مملوكة أم مستأجرة",
    rentedFromField: "شركة التأجير",
    rentEndsOn: "ينتهي الإيجار في",
    place: "مكانها الآن",
    placeBlocked: "لا يمكن نقلها إلى مشروع قبل تجديد الورقة المنتهية.",
    placeFollows: "يتبع مكانها حجوزاتها: يتغير عندما يؤكد الموقع وصولها أو خروجها.",
    placeNote: "المكان بالتفصيل",
    optional: "اختياري",
    statusField: "الحالة",
    offList: "إخراجها من القائمة",
    offListHelp: "لمعدة بعتها أو أعدتها. تبقى أوراقها محفوظة ولا تُرسل تنبيهات.",
    paperTitleNew: "إضافة ورقة",
    paperTitleRenew: "تجديد: {paper}",
    paperTitleChange: "تعديل: {paper}",
    paperType: "نوع الورقة",
    paperTitleField: "اسم الورقة",
    holderName: "اسم المشغّل",
    validUntilField: "صالحة حتى",
    mustHaveField: "هذه الورقة إلزامية للمعدة",
    mustHaveHelp: "عند انتهائها لا يمكن إرسال المعدة إلى مشروع حتى تُجدد الورقة. شركتك هي التي تقرر.",
    file: "صورة الورقة أو ملف PDF",
    fileHelp: "ملف PDF أو صورة، بحد أقصى ١٠ ميجابايت.",
    renewHelp: "تبقى النسخة القديمة محفوظة مع هذه الورقة.",
    save: "حفظ",
    saving: "جارٍ الحفظ…",
    cancel: "إلغاء",
    remove: "حذف هذه الورقة",
    removeSure: "هل تحذفها؟ لن تتمكن من فتحها هنا مرة أخرى.",
    removeYes: "نعم، احذفها",
    sharedTitle: "أوراق المعدات",
    sharedIntro: "أوراق السلامة لمعدات المقاول في هذا الموقع. ترى فقط ما شاركه المقاول.",
    sharedNone: "لم يشارك المقاول أي أوراق معدات بعد.",
    sharedPick: "اختر عقدًا لعرض أوراق معداته.",
    sharedNotYours: "لا يرى هذه الأوراق إلا المهندس المقيم لهذا العقد.",
    openSite: "افتح الموقع",
    errors: {
      VERSION_CONFLICT: "غيّر شخص آخر هذا قبلك. أعد تحميل الصفحة وحاول مرة أخرى.",
      DUPLICATE_CODE: "توجد معدة أخرى بهذا الكود.",
      PAPER_EXPIRED: "انتهت ورقة إلزامية لهذه المعدة. جددها ثم انقل المعدة.",
      PLACE_FOLLOWS_BOOKING: "تنتقل هذه المعدة عن طريق حجوزاتها. استخدم صفحة الحجوزات.",
      MACHINE_BOOKED: "هذه المعدة محجوزة أو في موقع. أنهِ الحجز أو ألغه أولًا.",
      MACHINE_STOPPED: "هذه المعدة متوقفة. سجّل أنها أُصلحت من صفحة الأعطال قبل نقلها إلى مشروع.",
      PAPER_LIMIT_REACHED: "وصلت هذه المعدة إلى أقصى عدد من الأوراق.",
      FORBIDDEN: "لم يعد بإمكانك تعديل هذه القائمة. أعد تحميل الصفحة.",
      VALIDATION_FAILED: "يوجد خطأ في البيانات. راجع كل خانة، وتأكد أن الملف PDF أو صورة.",
      TOO_BIG: "حجم الملف أكبر من ١٠ ميجابايت. اختر ملفًا أصغر.",
      failed: "لم يتم الحفظ. تحقق من الاتصال وحاول مرة أخرى.",
    },
  },
} as const;

export type EquipmentCopy = (typeof equipmentCopy)[DashboardLocale];

/** Keeps a name written in the other direction, such as "Omar Zaki (Site Engineer)" in an Arabic line, in one piece. */
export const isolate = (value: string) => (/\p{L}/u.test(value) ? `\u2068${value}\u2069` : value);

export const fillText = (text: string, values: Record<string, string>) =>
  text.replace(/\{(\w+)\}/g, (whole, key: string) => isolate(values[key] ?? whole));

/** A plain calendar date, shown as written whatever the reader's time zone. */
export function dayText(value: string, locale: DashboardLocale): string {
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { dateStyle: "medium", timeZone: "UTC" }).format(
    new Date(`${value}T00:00:00Z`),
  );
}

export const endingSoon = (machine: Machine) => machine.papers.some((paper) => paper.daysLeft <= SOON_DAYS);
const nearest = (machine: Machine) => Math.min(Number.POSITIVE_INFINITY, ...machine.papers.map((p) => p.daysLeft));
/** What needs someone first: stopped by a paper, then the paper that ends soonest, then by name. */
export const byUrgency = (a: Machine, b: Machine) => {
  if (a.blocked !== b.blocked) return a.blocked ? -1 : 1;
  if (endingSoon(a) !== endingSoon(b)) return endingSoon(a) ? -1 : 1;
  if (endingSoon(a) && nearest(a) !== nearest(b)) return nearest(a) - nearest(b);
  return a.name.localeCompare(b.name) || a.code.localeCompare(b.code);
};

type Errors = Readonly<Record<string, string>> & { readonly failed: string; readonly VALIDATION_FAILED: string };

/** Sends one change and returns what was saved, or the reason in the reader's language. */
export async function sendChange<T>(
  path: string,
  method: "POST" | "PUT",
  body: unknown,
  errors: Errors,
): Promise<{ ok: true; data: T } | { ok: false; error: string; code?: string; offline?: boolean }> {
  const form = body instanceof FormData;
  try {
    const response = await fetch(path, {
      method,
      credentials: "same-origin",
      headers: { "X-CSRF-Token": csrfToken() ?? "", ...(form ? {} : { "Content-Type": "application/json" }) },
      body: form ? body : JSON.stringify(body),
    });
    const payload = (await response.json().catch(() => null)) as { code?: string; status?: string; data?: T } | null;
    if (response.ok && payload?.data) return { ok: true, data: payload.data };
    const code = payload?.status === "invalid" && response.status === 422 ? "VALIDATION_FAILED" : (payload?.code ?? "");
    return { ok: false, error: errors[code] ?? errors.failed, code };
  } catch {
    return { ok: false, error: errors.failed, offline: true };
  }
}

export async function sendEquipment(
  path: string,
  method: "POST" | "PUT",
  body: unknown,
  copy: EquipmentCopy,
): Promise<{ ok: true; machine: Machine } | { ok: false; error: string }> {
  const result = await sendChange<Machine>(path, method, body, copy.errors);
  return result.ok ? { ok: true, machine: result.data } : result;
}
