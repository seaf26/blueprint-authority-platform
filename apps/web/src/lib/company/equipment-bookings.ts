import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import type { EquipmentSite, PaperType } from "./equipment";

/**
 * Booking a contractor's machine for a project and sending it there (spec 375, owner decisions 23 Dec 2026). The API
 * decides who may do each step and says so in `can`; this file holds the shapes and the words.
 */
export type BookingState = "asked" | "approved" | "refused" | "cancelled" | "sent" | "arrived" | "returned";
export type BookingStep = "approve" | "refuse" | "changeDates" | "send" | "cancel" | "arrive" | "return";
export type BookingMove = { id: string; on: string; by: string; hourMeter: number | null; note: string | null };
export type Booking = {
  id: string;
  contractId: string;
  projectId: string;
  project: string;
  machineId: string | null;
  machineName: string | null;
  machineCode: string | null;
  wanted: string;
  purpose: string | null;
  fromOn: string;
  untilOn: string;
  state: BookingState;
  reason: string | null;
  askedBy: string;
  decidedBy: string | null;
  overdue: boolean;
  paperEnds: { type: PaperType; title: string | null; validUntil: string } | null;
  rentEndsOn: string | null;
  /** The booked machine has an open breakdown, so this work is at risk (spec 376). */
  machineStopped: boolean;
  arrival: BookingMove | null;
  return: BookingMove | null;
  can: Record<BookingStep, boolean>;
  recordVersion: number;
};
export type BookingSite = EquipmentSite & { work: string[] };
/** A planned service day; it takes its place in the calendar and blocks bookings (spec 376). */
export type ServiceDays = { id: string; machineId: string; fromOn: string; untilOn: string };
export type BookingList = {
  today: string;
  canEdit: boolean;
  seesHours: boolean;
  sites: BookingSite[];
  bookings: Booking[];
  services: ServiceDays[];
};

export const isBookingList = (value: unknown): value is BookingList => {
  const list = value as Partial<BookingList> | null;
  return (
    !!list &&
    Array.isArray(list.bookings) &&
    Array.isArray(list.services) &&
    Array.isArray(list.sites) &&
    typeof list.today === "string"
  );
};

export const bookingCopy = {
  en: {
    title: "Bookings",
    intro: "Which machine goes to which project, and when. Only your company sees this.",
    ask: "Ask for a machine",
    book: "Book a machine",
    waiting: "Waiting for an answer",
    now: "Booked, on the way and on site",
    finished: "Finished in the last 60 days",
    none: "No bookings yet.",
    noneKeeper: "Book a machine for a project, or wait for a Site Manager to ask for one.",
    noneSite: "Ask for a machine and the days you need it. The Equipment Manager answers.",
    noneReader: "Bookings appear here once a site asks for a machine.",
    calendar: "Four weeks",
    earlier: "Four weeks before",
    later: "Four weeks after",
    todayButton: "Today",
    freeAll: "Free all these days: {machines}",
    calendarEmpty: "Nothing is booked or planned in these four weeks.",
    state: {
      asked: "Asked for",
      approved: "Booked",
      refused: "Refused",
      cancelled: "Cancelled",
      sent: "On the way",
      arrived: "On site",
      returned: "Returned",
    },
    service: "Service",
    serviceDays: "Service, {days}",
    machineStopped: "This machine has stopped, so this work is at risk.",
    overdue: "Should be back",
    days: "{from} to {until}",
    oneDay: "{from}",
    purpose: "For: {work}",
    askedBy: "Asked by {name}",
    refusedBy: "{name}: {reason}",
    paperEnds: "{paper} ends on {date}, before the booking does. It must be renewed before the machine is sent.",
    paperEndsThere: "{paper} ends on {date}, before the booking does.",
    rentEnds: "The rent ends on {date}, before the booking does.",
    late: "The last day was {date}. Record the return, or change the dates.",
    arrival: "Arrived {date}, {name}",
    return: "Returned {date}, {name}",
    meter: "Hour meter {hours}",
    noMeter: "No hour meter",
    photo: "Photo",
    photoOf: "Photo of {machine}, {date}",
    steps: {
      approve: "Choose a machine",
      refuse: "Refuse",
      changeDates: "Change dates",
      send: "Send it",
      cancel: "Cancel booking",
      arrive: "It arrived",
      return: "It left",
    },
    // Forms
    project: "Project",
    machine: "Machine",
    wanted: "What do you need?",
    wantedPlaceholder: "Wheel loader",
    from: "From",
    until: "Until",
    purposeField: "What is it for?",
    purposePlaceholder: "Backfilling",
    optional: "optional",
    chooseMachine: "Choose a machine",
    nowAt: "{machine} (now at {project})",
    free: "Free on these days",
    notFree: "Cannot be booked",
    why: {
      busy: "booked {from} to {until}, {project}",
      service: "service planned {from} to {until}",
      stopped: "stopped",
      paper: "a must-have paper has ended",
    },
    nothingFree:
      "No machine is free on these days. Change the dates, or refuse and tell the site you will rent or buy one.",
    approveSave: "Approve",
    askSave: "Send the request",
    bookSave: "Book it",
    reason: "Why not?",
    refuseSave: "Refuse",
    datesOut: "The machine is already out, so only the last day can change.",
    datesSave: "Save the dates",
    arriveTitle: "{machine} arrived",
    returnTitle: "{machine} left the site",
    photoField: "Photo of the machine",
    photoHelp: "Take it now, so everyone knows its condition.",
    photoNeeded: "Add a photo of the machine.",
    meterField: "Hour meter reading",
    meterHelp: "Leave it empty if the machine has no hour meter.",
    note: "Anything to note?",
    arriveSave: "Confirm arrival",
    returnSave: "Confirm it left",
    cancelRequest: "Cancel request",
    cancelRequestSure: "Cancel this request?",
    cancelSure: "Cancel this booking?",
    cancelYes: "Yes, cancel it",
    keep: "Keep it",
    saving: "Saving…",
    back: "Close",
    // Site page
    siteTitle: "Machines",
    siteIntro: "Machines on this site, on their way, and asked for. Only your company sees this.",
    sitePick: "Choose a contract to see its machines.",
    siteNotYours: "This page is for the contractor's Site Manager and Site Engineer on this contract.",
    siteNone: "No machines on this site yet.",
    coming: "On the way here",
    here: "On this site",
    asked: "Asked for and booked",
    openSite: "Open Site",
    failed: "The bookings could not be loaded. Try again in a moment.",
    errors: {
      VERSION_CONFLICT: "Someone changed this first. Reload the page and try again.",
      PAPER_EXPIRED: "A paper this machine must have has ended. Renew it on the Machines page first.",
      MACHINE_BUSY: "This machine is already booked on some of these days.",
      MACHINE_STOPPED: "This machine has stopped. Mark it fixed on the Breakdowns page first.",
      SERVICE_DAY: "This machine has a service planned on some of these days.",
      MACHINE_OFF_LIST: "This machine is not on the list any more.",
      METER_TOO_LOW: "The hour meter is lower than it was on arrival. Check the figure.",
      FORBIDDEN: "You can no longer do this. Reload the page.",
      EQUIPMENT_NOT_FOUND: "This booking is no longer there. Reload the page.",
      VALIDATION_FAILED: "Something here is not right. Check each box, the dates, and that the file is a photo.",
      TOO_BIG: "This photo is larger than 10 MB. Choose a smaller one.",
      failed: "It was not saved. Check your connection and try again.",
    },
  },
  ar: {
    title: "الحجوزات",
    intro: "أي معدة تذهب إلى أي مشروع، ومتى. لا يرى هذا إلا شركتك.",
    ask: "اطلب معدة",
    book: "احجز معدة",
    waiting: "في انتظار الرد",
    now: "محجوزة وفي الطريق وفي المواقع",
    finished: "انتهت خلال آخر ٦٠ يومًا",
    none: "لا توجد حجوزات بعد.",
    noneKeeper: "احجز معدة لمشروع، أو انتظر حتى يطلب مدير موقع واحدة.",
    noneSite: "اطلب معدة وحدد الأيام التي تحتاجها فيها، وسيرد مدير المعدات.",
    noneReader: "تظهر الحجوزات هنا بعد أن يطلب موقع معدة.",
    calendar: "أربعة أسابيع",
    earlier: "الأسابيع الأربعة السابقة",
    later: "الأسابيع الأربعة التالية",
    todayButton: "اليوم",
    freeAll: "متاحة كل هذه الأيام: {machines}",
    calendarEmpty: "لا يوجد حجز أو صيانة في هذه الأسابيع الأربعة.",
    state: {
      asked: "مطلوبة",
      approved: "محجوزة",
      refused: "مرفوض",
      cancelled: "ملغى",
      sent: "في الطريق",
      arrived: "في الموقع",
      returned: "عادت",
    },
    service: "صيانة",
    serviceDays: "صيانة، {days}",
    machineStopped: "هذه المعدة متوقفة، لذلك هذا العمل مهدد.",
    overdue: "تأخرت عودتها",
    days: "من {from} إلى {until}",
    oneDay: "{from}",
    purpose: "من أجل: {work}",
    askedBy: "طلبها {name}",
    refusedBy: "{name}: {reason}",
    paperEnds: "تنتهي {paper} في {date} قبل نهاية الحجز. يجب تجديدها قبل إرسال المعدة.",
    paperEndsThere: "تنتهي {paper} في {date} قبل نهاية الحجز.",
    rentEnds: "ينتهي الإيجار في {date} قبل نهاية الحجز.",
    late: "كان آخر يوم {date}. سجّل خروج المعدة أو غيّر التواريخ.",
    arrival: "وصلت {date}، {name}",
    return: "عادت {date}، {name}",
    meter: "عداد الساعات {hours}",
    noMeter: "بدون عداد ساعات",
    photo: "الصورة",
    photoOf: "صورة {machine}، {date}",
    steps: {
      approve: "اختر معدة",
      refuse: "رفض",
      changeDates: "تغيير التواريخ",
      send: "إرسالها",
      cancel: "إلغاء الحجز",
      arrive: "وصلت",
      return: "غادرت",
    },
    project: "المشروع",
    machine: "المعدة",
    wanted: "ماذا تحتاج؟",
    wantedPlaceholder: "لودر",
    from: "من",
    until: "إلى",
    purposeField: "من أجل أي عمل؟",
    purposePlaceholder: "أعمال الردم",
    optional: "اختياري",
    chooseMachine: "اختر معدة",
    nowAt: "{machine} (الآن في {project})",
    free: "متاحة في هذه الأيام",
    notFree: "لا يمكن حجزها",
    why: {
      busy: "محجوزة من {from} إلى {until}، {project}",
      service: "صيانة محددة من {from} إلى {until}",
      stopped: "متوقفة",
      paper: "انتهت ورقة إلزامية لها",
    },
    nothingFree: "لا توجد معدة متاحة في هذه الأيام. غيّر التواريخ، أو ارفض وأخبر الموقع أنك ستستأجر أو تشتري واحدة.",
    approveSave: "موافقة",
    askSave: "إرسال الطلب",
    bookSave: "احجزها",
    reason: "ما سبب الرفض؟",
    refuseSave: "رفض",
    datesOut: "المعدة خرجت بالفعل، لذلك يمكن تغيير آخر يوم فقط.",
    datesSave: "حفظ التواريخ",
    arriveTitle: "وصول {machine}",
    returnTitle: "مغادرة {machine} للموقع",
    photoField: "صورة المعدة",
    photoHelp: "التقطها الآن ليعرف الجميع حالتها.",
    photoNeeded: "أضف صورة للمعدة.",
    meterField: "قراءة عداد الساعات",
    meterHelp: "اتركها فارغة إذا لم يكن للمعدة عداد ساعات.",
    note: "هل من ملاحظة؟",
    arriveSave: "تأكيد الوصول",
    returnSave: "تأكيد المغادرة",
    cancelRequest: "إلغاء الطلب",
    cancelRequestSure: "هل تلغي هذا الطلب؟",
    cancelSure: "هل تلغي هذا الحجز؟",
    cancelYes: "نعم، ألغِه",
    keep: "أبقِه",
    saving: "جارٍ الحفظ…",
    back: "إغلاق",
    siteTitle: "المعدات",
    siteIntro: "المعدات الموجودة في هذا الموقع، والتي في الطريق، والمطلوبة. لا يرى هذا إلا شركتك.",
    sitePick: "اختر عقدًا لعرض معداته.",
    siteNotYours: "هذه الصفحة لمدير الموقع ومهندس الموقع لدى المقاول في هذا العقد.",
    siteNone: "لا توجد معدات في هذا الموقع بعد.",
    coming: "في الطريق إلى هنا",
    here: "في هذا الموقع",
    asked: "مطلوبة ومحجوزة",
    openSite: "افتح الموقع",
    failed: "تعذّر تحميل الحجوزات. حاول مرة أخرى بعد قليل.",
    errors: {
      VERSION_CONFLICT: "غيّر شخص آخر هذا قبلك. أعد تحميل الصفحة وحاول مرة أخرى.",
      PAPER_EXPIRED: "انتهت ورقة إلزامية لهذه المعدة. جددها أولًا من صفحة المعدات.",
      MACHINE_BUSY: "هذه المعدة محجوزة في بعض هذه الأيام.",
      MACHINE_STOPPED: "هذه المعدة متوقفة. سجّل أنها أُصلحت أولًا من صفحة الأعطال.",
      SERVICE_DAY: "لهذه المعدة صيانة محددة في بعض هذه الأيام.",
      MACHINE_OFF_LIST: "لم تعد هذه المعدة في القائمة.",
      METER_TOO_LOW: "قراءة العداد أقل مما كانت عند الوصول. راجع الرقم.",
      FORBIDDEN: "لم يعد بإمكانك فعل هذا. أعد تحميل الصفحة.",
      EQUIPMENT_NOT_FOUND: "لم يعد هذا الحجز موجودًا. أعد تحميل الصفحة.",
      VALIDATION_FAILED: "يوجد خطأ في البيانات. راجع كل خانة والتواريخ، وتأكد أن الملف صورة.",
      TOO_BIG: "حجم الصورة أكبر من ١٠ ميجابايت. اختر صورة أصغر.",
      failed: "لم يتم الحفظ. تحقق من الاتصال وحاول مرة أخرى.",
    },
  },
} as const;

export type BookingCopy = (typeof bookingCopy)[DashboardLocale];
