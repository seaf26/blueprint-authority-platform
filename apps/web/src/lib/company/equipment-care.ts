import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

/**
 * Machines that stop and machines that are serviced (spec 376, owner request 29 Dec 2026). The API decides who may do
 * each step and counts the time lost and the hours since a service; this file holds the shapes and the words. Private to
 * the contractor's company. No money anywhere here.
 */
export type CareFile = { id: string; kind: "photo" | "voice" };
export type BreakdownChoice = "repair" | "swap" | "rental-company";
export type BreakdownStep = {
  kind: "reported" | "also-reported" | "by-hand" | BreakdownChoice | "replaced" | "time" | "fixed" | "off-list";
  note: string | null;
  /** The part, the other machine and project, or the time before a correction. */
  detail: string | null;
  by: string;
  at: string;
  savedOnPhoneAt: string | null;
  files: CareFile[];
};
export type WorkAtRisk = {
  bookingId: string;
  contractId: string;
  projectId: string;
  project: string;
  wanted: string;
  purpose: string | null;
  state: "approved" | "sent" | "arrived";
  fromOn: string;
  untilOn: string;
};
export type Breakdown = {
  id: string;
  machineId: string;
  machineName: string;
  machineCode: string;
  contractId: string | null;
  projectId: string | null;
  project: string | null;
  rented: boolean;
  rentedFrom: string | null;
  state: "open" | "fixed" | "off-list";
  choice: BreakdownChoice | null;
  partNote: string | null;
  reportedBy: string;
  stoppedAt: string;
  closedAt: string | null;
  minutesLost: number;
  steps: BreakdownStep[];
  atRisk: WorkAtRisk[];
  canEdit: boolean;
  recordVersion: number;
};
export type RentedStops = {
  machineId: string;
  name: string;
  code: string;
  rentedFrom: string | null;
  days: { on: string; hours: number }[];
};
export type BreakdownList = {
  today: string;
  canEdit: boolean;
  seesHours: boolean;
  breakdowns: Breakdown[];
  month: string;
  rented: RentedStops[];
};
export type ReportMachine = { id: string; code: string; name: string; stopped: boolean };
export type SiteBreakdowns = { today: string; machines: ReportMachine[]; breakdowns: Breakdown[] };

export type ServicePlan = {
  everyHours: number | null;
  everyMonths: number | null;
  lastServiceOn: string;
  lastServiceMeter: number | null;
};
export type ServiceCount = {
  hours: number;
  source: "meter" | "reports";
  otherHours: number | null;
  meterLower: boolean;
  hoursLeft: number | null;
  dueOn: string | null;
  daysLeft: number | null;
  state: "ok" | "soon" | "due";
  expectedOn: string | null;
};
export type PlannedService = {
  id: string;
  fromOn: string;
  untilOn: string;
  note: string | null;
  by: string | null;
  missed: boolean;
  recordVersion: number;
};
export type DoneService = {
  id: string;
  on: string;
  doneBy: string | null;
  byRentalCompany: boolean;
  work: string;
  partsNote: string | null;
  hourMeter: number | null;
  recordedBy: string | null;
  correctedBy: string | null;
  correctedOn: string | null;
  files: CareFile[];
  recordVersion: number;
};
export type ServiceMachine = {
  id: string;
  code: string;
  name: string;
  rented: boolean;
  rentedFrom: string | null;
  project: string | null;
  status: "working" | "stopped" | "free";
  meterNow: number | null;
  meterOn: string | null;
  plan: (ServicePlan & { recordVersion: number }) | null;
  last: { on: string; meter: number | null } | null;
  count: ServiceCount | null;
  suggestedOn: string | null;
  planned: PlannedService[];
  done: DoneService[];
};
export type ServiceList = { today: string; canEdit: boolean; seesHours: boolean; machines: ServiceMachine[] };

export const isBreakdownList = (value: unknown): value is BreakdownList => {
  const list = value as Partial<BreakdownList> | null;
  return !!list && Array.isArray(list.breakdowns) && Array.isArray(list.rented) && typeof list.month === "string";
};
export const isSiteBreakdowns = (value: unknown): value is SiteBreakdowns => {
  const site = value as Partial<SiteBreakdowns> | null;
  return !!site && Array.isArray(site.machines) && Array.isArray(site.breakdowns);
};
export const isServiceList = (value: unknown): value is ServiceList => {
  const list = value as Partial<ServiceList> | null;
  return !!list && Array.isArray(list.machines) && list.machines.every((machine) => Array.isArray(machine.planned));
};

export const PHOTO_TYPES = "image/jpeg,image/png,image/webp";
export const MAX_SERVICE_PHOTOS = 6;

/** "6 months" or "٦ أشهر": the number with its word, in the form the language needs. */
export function unitText(value: number, unit: "month" | "day" | "hour" | "minute", locale: DashboardLocale): string {
  return new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    style: "unit",
    unit,
    unitDisplay: "long",
    maximumFractionDigits: 1,
  }).format(value);
}

/** "3 days, 4 hours" in the reader's language; minutes only when it is less than an hour. */
export function durationText(minutes: number, locale: DashboardLocale): string {
  const part = (value: number, unit: "day" | "hour" | "minute") => unitText(value, unit, locale);
  if (minutes < 60) return part(minutes, "minute");
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  return [days > 0 ? part(days, "day") : "", hours > 0 || days === 0 ? part(hours, "hour") : ""]
    .filter(Boolean)
    .join(locale === "ar" ? " و" : ", ");
}

/** A moment as a date and time box shows it, in Egypt's time. */
export function cairoInput(value: string): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Africa/Cairo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date(value))
      .map(({ type, value: text }) => [type, text]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

/** What needs someone first: due, then soon, then the rest with a plan, then machines without one. */
export function byServiceUrgency(a: ServiceMachine, b: ServiceMachine): number {
  const place = (machine: ServiceMachine) => (machine.count ? ["due", "soon", "ok"].indexOf(machine.count.state) : 3);
  return place(a) - place(b) || a.name.localeCompare(b.name) || a.code.localeCompare(b.code);
}

export const breakdownCopy = {
  en: {
    title: "Breakdowns",
    intro: "Machines that have stopped, what is being done, and the time lost. Only your company sees this.",
    failed: "The breakdowns could not be loaded. Try again in a moment.",
    report: "A machine has stopped",
    now: "Stopped now",
    none: "No machine is stopped.",
    noneHelp:
      "Anyone from your company on a site can report a stopped machine from the Site page, also with no signal.",
    finished: "Fixed in the last 60 days",
    state: { open: "Stopped", fixed: "Fixed", "off-list": "Off the list" },
    lostSoFar: "{time} lost so far",
    lost: "{time} lost",
    lostHelp: "Counted by the clock, nights and days off included.",
    stopped: "Stopped {when}. Reported by {name}.",
    fixedOn: "Working again since {when}.",
    choiceNow: {
      none: "Waiting for a decision",
      repair: "Being repaired",
      swap: "Its work goes to another machine",
      "rental-company": "The rental company was called",
    },
    rentedFrom: "Rented from {company}",
    rented: "Rented",
    part: "Waiting for this part: {part}",
    atRisk: "Booked work at risk",
    atRiskLine: "{project}, {from} to {until}",
    giveOther: "Give to another machine",
    history: "What happened",
    line: {
      reported: "{name} reported it",
      "also-reported": "{name} reported it too",
      "by-hand": "{name} marked it stopped",
      repair: "{name}: repair it",
      swap: "{name}: use another machine",
      "rental-company": "{name}: call the rental company",
      replaced: "{name} gave the work to {detail}",
      time: "{name} corrected when it stopped. It was {detail}.",
      fixed: "{name} marked it fixed",
      "off-list": "{name} took it off the list",
    },
    savedOnPhone: "Saved on the phone {when}, sent when there was signal",
    photo: "Photo",
    photoOf: "Photo of {machine}",
    voiceOf: "Voice note about {machine}",
    decide: "Decide what to do",
    change: "Change",
    fix: "It works again",
    // Forms
    machine: "Which machine?",
    chooseMachine: "Choose a machine",
    alreadyStopped: "{machine} (already stopped)",
    alreadyHelp: "This machine is already marked stopped. Your report is added to it.",
    photoField: "Photo",
    voiceTitle: "Voice note (optional)",
    voiceHelp: "Say what happened, up to 2 minutes. Only your company can listen.",
    note: "What happened?",
    notePlaceholder: "It starts, then cuts out",
    needsOne: "Add a photo, a voice note, or a few words.",
    send: "Report it",
    sending: "Sending…",
    sent: "Reported. The machine is marked stopped and the Equipment Manager is told.",
    another: "Report another machine",
    noMachines: "No machine is on this site now.",
    noMachinesHelp: "A machine appears here once its arrival is confirmed on the Machines page.",
    fromPhone: "No signal: these are the machines this phone last saw on this site.",
    decideTitle: "What happens with {machine}?",
    choices: {
      repair: "Repair it",
      swap: "Use another machine",
      "rental-company": "Call the rental company",
    },
    choiceHelp: {
      repair: "Your mechanic or a workshop fixes it.",
      swap: "Then give each booked job to another machine.",
      "rental-company": "{company} repairs or replaces it.",
    },
    planNote: "Anything to add?",
    partField: "Is it waiting for a part?",
    partPlaceholder: "Fuel pump",
    stoppedAtField: "When did it stop?",
    stoppedAtHelp: "Change it only if the report came late.",
    save: "Save",
    fixTitle: "{machine} works again",
    fixedAtField: "When was it fixed?",
    fixNote: "What was done?",
    fixHelp: "The machine can be booked and sent again.",
    fixSave: "Mark it fixed",
    replaceTitle: "Give this work to another machine",
    replaceSave: "Give it the work",
    replaceOut: "The stopped machine stays on the site until the site records that it left.",
    optional: "optional",
    // Rented machines
    rentedTitle: "Rented machines: stopped days",
    rentedIntro: "Check these days against the rental bill.",
    rentedNone: "No rented machine was stopped in this month.",
    rentedDays: "Stopped on {days}, {time} in all",
    rentedDay: "{hours} of 24 hours",
    month: "Month",
    // Site page
    siteTitle: "Stopped on this site",
    siteOnly: "Report a machine that has stopped on this site. Only your company sees this.",
    errors: {
      VERSION_CONFLICT: "Someone changed this first. Reload the page and try again.",
      MACHINE_NOT_HERE: "This machine is no longer on this site.",
      MACHINE_OFF_LIST: "This machine is not on the list any more.",
      MACHINE_BUSY: "That machine is already booked on some of these days.",
      MACHINE_STOPPED: "That machine has stopped too. Choose another one.",
      SERVICE_DAY: "That machine has a service planned on some of these days.",
      PAPER_EXPIRED: "A paper that machine must have has ended. Choose another one.",
      WRONG_TIME: "This time cannot be right. It must be after the last repair and not later than now.",
      FORBIDDEN: "You can no longer do this. Reload the page.",
      EQUIPMENT_NOT_FOUND: "This is no longer there. Reload the page.",
      VALIDATION_FAILED: "Something here is not right. Check each box, and that the file is a photo.",
      TOO_BIG: "This photo is larger than 10 MB. Choose a smaller one.",
      failed: "It was not saved. Check your connection and try again.",
    },
  },
  ar: {
    title: "الأعطال",
    intro: "المعدات التي توقفت، وما الذي يجري بشأنها، والوقت الضائع. لا يرى هذا إلا شركتك.",
    failed: "تعذّر تحميل الأعطال. حاول مرة أخرى بعد قليل.",
    report: "توقفت معدة",
    now: "متوقفة الآن",
    none: "لا توجد معدة متوقفة.",
    noneHelp: "يمكن لأي شخص من شركتك في الموقع الإبلاغ عن معدة متوقفة من صفحة الموقع، حتى بدون إشارة.",
    finished: "أُصلحت خلال آخر ٦٠ يومًا",
    state: { open: "متوقفة", fixed: "أُصلحت", "off-list": "خارج القائمة" },
    lostSoFar: "ضاع حتى الآن {time}",
    lost: "ضاع {time}",
    lostHelp: "محسوب بالساعة، ويشمل الليل وأيام الإجازة.",
    stopped: "توقفت {when}. أبلغ عنها {name}.",
    fixedOn: "تعمل من جديد منذ {when}.",
    choiceNow: {
      none: "في انتظار قرار",
      repair: "قيد الإصلاح",
      swap: "عملها ينتقل إلى معدة أخرى",
      "rental-company": "تم الاتصال بشركة التأجير",
    },
    rentedFrom: "مستأجرة من {company}",
    rented: "مستأجرة",
    part: "في انتظار هذه القطعة: {part}",
    atRisk: "أعمال محجوزة مهددة",
    atRiskLine: "{project}، من {from} إلى {until}",
    giveOther: "انقله إلى معدة أخرى",
    history: "ما الذي حدث",
    line: {
      reported: "أبلغ عنها {name}",
      "also-reported": "أبلغ عنها أيضًا {name}",
      "by-hand": "سجّلها متوقفة {name}",
      repair: "{name}: إصلاحها",
      swap: "{name}: استخدام معدة أخرى",
      "rental-company": "{name}: الاتصال بشركة التأجير",
      replaced: "نقل {name} العمل إلى {detail}",
      time: "صحّح {name} وقت التوقف. كان {detail}.",
      fixed: "سجّل {name} أنها أُصلحت",
      "off-list": "أخرجها {name} من القائمة",
    },
    savedOnPhone: "حُفظ على الهاتف {when} وأُرسل عند توفر الإشارة",
    photo: "الصورة",
    photoOf: "صورة {machine}",
    voiceOf: "ملاحظة صوتية عن {machine}",
    decide: "قرر ما يجب عمله",
    change: "تغيير",
    fix: "عادت للعمل",
    machine: "أي معدة؟",
    chooseMachine: "اختر معدة",
    alreadyStopped: "{machine} (متوقفة بالفعل)",
    alreadyHelp: "هذه المعدة مسجلة متوقفة بالفعل، وسيُضاف بلاغك إليها.",
    photoField: "صورة",
    voiceTitle: "ملاحظة صوتية (اختياري)",
    voiceHelp: "قل ما حدث، حتى دقيقتين. لا يسمعها إلا شركتك.",
    note: "ماذا حدث؟",
    notePlaceholder: "تعمل ثم تنطفئ",
    needsOne: "أضف صورة أو ملاحظة صوتية أو بضع كلمات.",
    send: "إبلاغ",
    sending: "جارٍ الإرسال…",
    sent: "تم الإبلاغ. سُجلت المعدة متوقفة وأُبلغ مدير المعدات.",
    another: "الإبلاغ عن معدة أخرى",
    noMachines: "لا توجد معدات في هذا الموقع الآن.",
    noMachinesHelp: "تظهر المعدة هنا بعد تأكيد وصولها من صفحة المعدات.",
    fromPhone: "لا توجد إشارة: هذه آخر معدات رآها هذا الهاتف في الموقع.",
    decideTitle: "ماذا نفعل بشأن {machine}؟",
    choices: {
      repair: "إصلاحها",
      swap: "استخدام معدة أخرى",
      "rental-company": "الاتصال بشركة التأجير",
    },
    choiceHelp: {
      repair: "يصلحها الميكانيكي أو ورشة.",
      swap: "ثم انقل كل عمل محجوز إلى معدة أخرى.",
      "rental-company": "تصلحها {company} أو تستبدلها.",
    },
    planNote: "هل تريد إضافة شيء؟",
    partField: "هل تنتظر قطعة غيار؟",
    partPlaceholder: "طلمبة وقود",
    stoppedAtField: "متى توقفت؟",
    stoppedAtHelp: "غيّره فقط إذا وصل البلاغ متأخرًا.",
    save: "حفظ",
    fixTitle: "عادت {machine} للعمل",
    fixedAtField: "متى أُصلحت؟",
    fixNote: "ماذا تم؟",
    fixHelp: "يمكن حجز المعدة وإرسالها من جديد.",
    fixSave: "سجّل أنها أُصلحت",
    replaceTitle: "نقل هذا العمل إلى معدة أخرى",
    replaceSave: "انقل العمل إليها",
    replaceOut: "تبقى المعدة المتوقفة في الموقع حتى يسجل الموقع خروجها.",
    optional: "اختياري",
    rentedTitle: "المعدات المستأجرة: أيام التوقف",
    rentedIntro: "راجع هذه الأيام مع فاتورة التأجير.",
    rentedNone: "لم تتوقف أي معدة مستأجرة في هذا الشهر.",
    rentedDays: "توقفت في {days}، بإجمالي {time}",
    rentedDay: "{hours} من ٢٤ ساعة",
    month: "الشهر",
    siteTitle: "متوقفة في هذا الموقع",
    siteOnly: "أبلغ عن معدة توقفت في هذا الموقع. لا يرى هذا إلا شركتك.",
    errors: {
      VERSION_CONFLICT: "غيّر شخص آخر هذا قبلك. أعد تحميل الصفحة وحاول مرة أخرى.",
      MACHINE_NOT_HERE: "لم تعد هذه المعدة في هذا الموقع.",
      MACHINE_OFF_LIST: "لم تعد هذه المعدة في القائمة.",
      MACHINE_BUSY: "تلك المعدة محجوزة في بعض هذه الأيام.",
      MACHINE_STOPPED: "تلك المعدة متوقفة أيضًا. اختر غيرها.",
      SERVICE_DAY: "لتلك المعدة صيانة محددة في بعض هذه الأيام.",
      PAPER_EXPIRED: "انتهت ورقة إلزامية لتلك المعدة. اختر غيرها.",
      WRONG_TIME: "لا يمكن أن يكون هذا الوقت صحيحًا. يجب أن يكون بعد آخر إصلاح وليس بعد الآن.",
      FORBIDDEN: "لم يعد بإمكانك فعل هذا. أعد تحميل الصفحة.",
      EQUIPMENT_NOT_FOUND: "لم يعد هذا موجودًا. أعد تحميل الصفحة.",
      VALIDATION_FAILED: "يوجد خطأ في البيانات. راجع كل خانة، وتأكد أن الملف صورة.",
      TOO_BIG: "حجم الصورة أكبر من ١٠ ميجابايت. اختر صورة أصغر.",
      failed: "لم يتم الحفظ. تحقق من الاتصال وحاول مرة أخرى.",
    },
  },
} as const;

export const serviceCopy = {
  en: {
    title: "Service",
    intro: "When each machine needs its next service, and the work already done. Only your company sees this.",
    failed: "The services could not be loaded. Try again in a moment.",
    none: "No machines yet.",
    noneHelp: "Add machines on the Machines page, then set how often each one is serviced.",
    state: { ok: "Not due yet", soon: "Due soon", due: "Due now", none: "No service plan" },
    noPlan: "Set how often this machine is serviced and the app counts for you.",
    noPlanReader: "The Equipment Manager has not set a service plan for this machine.",
    everyHours: "Every {hours}",
    everyMonths: "Every {months}",
    everyBoth: "Every {hours} or {months}, whichever comes first",
    hoursLeft: "{hours} left",
    hoursOver: "{hours} over",
    daysLeft: "{days} left, until {date}",
    daysOver: "{days} over, since {date}",
    dueToday: "Due today",
    lastDone: "Last service {date}.",
    countMeter: "{hours} since then, by the hour meter.",
    countReports: "{hours} since then, by the daily reports.",
    otherHours: "The daily reports say {hours}. The hour meter wins.",
    meterLower: "The hour meter now shows less than at the last service, so the daily reports are counted.",
    expected: "At this pace, due around {date}.",
    meterNow: "Hour meter about {hours}, last read {date}",
    noMeter: "No hour-meter reading yet",
    plannedFor: "Service planned for {date}",
    plannedDays: "Service planned {from} to {until}",
    missed: "The planned day has passed and no work is recorded.",
    suggest: "{date} is free and before it is due.",
    suggestFirst: "{date} is the first free day.",
    suggestFree: "{date} is free.",
    rentalDoes: "{company} services this machine. The app only reminds you to ask.",
    rentalCompany: "The rental company",
    done: "Work done",
    doneBy: "Done by {name}",
    parts: "Parts: {parts}",
    meterAt: "Hour meter {hours}",
    recordedBy: "Recorded by {name}",
    correctedBy: "Corrected by {name}, {date}",
    older: "Older work",
    photoOf: "Photo {number} of the work on {machine}, {date}",
    setPlan: "Set a service plan",
    changePlan: "Change plan",
    enterMeter: "Enter hour meter",
    planDay: "Plan a day",
    planThisDay: "Plan {date}",
    recordWork: "Record the work",
    changeDay: "Change day",
    cancelDay: "Cancel this day",
    cancelSure: "Cancel this service day?",
    cancelYes: "Yes, cancel it",
    keep: "Keep it",
    correct: "Correct",
    // Forms
    planTitle: "How often is {machine} serviced?",
    everyHoursField: "Every how many hours?",
    everyMonthsField: "Every how many months?",
    everyHelp: "Fill one, or both. With both, whichever comes first counts.",
    needsEvery: "Fill the hours, the months, or both.",
    lastOnField: "When was the last service?",
    lastMeterField: "Hour meter at that service",
    lastMeterHelp: "Leave it empty if you do not know. Then the daily reports are counted.",
    save: "Save",
    meterTitle: "Hour meter of {machine}",
    meterField: "What does it show now?",
    meterSure: "This is lower than the last reading. Was the meter changed?",
    meterYes: "Yes, save it",
    dayTitle: "Plan a service for {machine}",
    dayChangeTitle: "Change the service day of {machine}",
    dayHelp: "The machine cannot be booked on this day.",
    from: "From",
    until: "Until",
    dayNote: "What will be done?",
    daySave: "Plan it",
    recordTitle: "Work done on {machine}",
    recordCorrectTitle: "Correct the work on {machine}",
    doneOnField: "Day",
    workField: "What was done?",
    workPlaceholder: "Changed the oil and filters",
    doneByField: "Who did it?",
    doneByPlaceholder: "The mechanic's name",
    partsField: "Parts used",
    partsPlaceholder: "Oil filter, 20 litres of oil",
    meterAtField: "Hour meter",
    meterAtHelp: "The next count starts from here.",
    photosField: "Photos",
    photosHelp: "Up to 6 photos.",
    photosMore: "Photos already saved are kept.",
    recordSave: "Save the work",
    optional: "optional",
    errors: {
      VERSION_CONFLICT: "Someone changed this first. Reload the page and try again.",
      MACHINE_BUSY: "The machine is booked on some of these days. Choose another day.",
      SERVICE_DAY: "A service is already planned on some of these days.",
      RENTED_SERVICE: "The rental company services this machine, so no day is planned here.",
      METER_LOWER: "This is lower than the last reading.",
      MACHINE_OFF_LIST: "This machine is not on the list any more.",
      FORBIDDEN: "You can no longer do this. Reload the page.",
      EQUIPMENT_NOT_FOUND: "This is no longer there. Reload the page.",
      VALIDATION_FAILED: "Something here is not right. Check each box, the dates, and that each file is a photo.",
      TOO_BIG: "One photo is larger than 10 MB. Choose a smaller one.",
      TOO_MANY: "Choose up to 6 photos.",
      failed: "It was not saved. Check your connection and try again.",
    },
  },
  ar: {
    title: "الصيانة",
    intro: "متى تحتاج كل معدة إلى صيانتها القادمة، والأعمال التي تمت. لا يرى هذا إلا شركتك.",
    failed: "تعذّر تحميل الصيانة. حاول مرة أخرى بعد قليل.",
    none: "لا توجد معدات بعد.",
    noneHelp: "أضف المعدات من صفحة المعدات، ثم حدد كل كم تُصان كل واحدة.",
    state: { ok: "لم يحن موعدها", soon: "موعدها قريب", due: "حان موعدها", none: "بدون خطة صيانة" },
    noPlan: "حدد كل كم تُصان هذه المعدة، والتطبيق يحسب لك.",
    noPlanReader: "لم يحدد مدير المعدات خطة صيانة لهذه المعدة بعد.",
    everyHours: "كل {hours}",
    everyMonths: "كل {months}",
    everyBoth: "كل {hours} أو {months}، أيهما أقرب",
    hoursLeft: "متبقٍ {hours}",
    hoursOver: "تجاوزت بمقدار {hours}",
    daysLeft: "متبقٍ {days}، حتى {date}",
    daysOver: "تأخرت {days}، منذ {date}",
    dueToday: "موعدها اليوم",
    lastDone: "آخر صيانة {date}.",
    countMeter: "{hours} منذ ذلك الحين حسب عداد الساعات.",
    countReports: "{hours} منذ ذلك الحين حسب التقارير اليومية.",
    otherHours: "التقارير اليومية تقول {hours}. العداد هو المعتمد.",
    meterLower: "عداد الساعات الآن أقل مما كان عند آخر صيانة، لذلك تُحسب التقارير اليومية.",
    expected: "بهذا المعدل يحين موعدها حوالي {date}.",
    meterNow: "عداد الساعات حوالي {hours}، آخر قراءة {date}",
    noMeter: "لا توجد قراءة لعداد الساعات بعد",
    plannedFor: "صيانة محددة يوم {date}",
    plannedDays: "صيانة محددة من {from} إلى {until}",
    missed: "مرّ اليوم المحدد ولم يُسجل أي عمل.",
    suggest: "يوم {date} متاح وقبل موعد الصيانة.",
    suggestFirst: "يوم {date} هو أول يوم متاح.",
    suggestFree: "يوم {date} متاح.",
    rentalDoes: "{company} تتولى صيانة هذه المعدة. التطبيق يذكّرك فقط لتطلبها.",
    rentalCompany: "شركة التأجير",
    done: "الأعمال التي تمت",
    doneBy: "نفّذها {name}",
    parts: "القطع: {parts}",
    meterAt: "عداد الساعات {hours}",
    recordedBy: "سجّلها {name}",
    correctedBy: "صحّحها {name}، {date}",
    older: "أعمال أقدم",
    photoOf: "صورة {number} لأعمال {machine}، {date}",
    setPlan: "حدد خطة صيانة",
    changePlan: "تغيير الخطة",
    enterMeter: "أدخل عداد الساعات",
    planDay: "حدد يومًا",
    planThisDay: "حدد يوم {date}",
    recordWork: "سجّل العمل",
    changeDay: "تغيير اليوم",
    cancelDay: "إلغاء هذا اليوم",
    cancelSure: "هل تلغي يوم الصيانة هذا؟",
    cancelYes: "نعم، ألغِه",
    keep: "أبقِه",
    correct: "تصحيح",
    planTitle: "كل كم تُصان {machine}؟",
    everyHoursField: "كل كم ساعة؟",
    everyMonthsField: "كل كم شهر؟",
    everyHelp: "املأ واحدة أو الاثنتين. مع الاثنتين يُحسب الأقرب.",
    needsEvery: "املأ الساعات أو الشهور أو الاثنتين.",
    lastOnField: "متى كانت آخر صيانة؟",
    lastMeterField: "عداد الساعات عند تلك الصيانة",
    lastMeterHelp: "اتركه فارغًا إذا كنت لا تعرفه، وعندها تُحسب التقارير اليومية.",
    save: "حفظ",
    meterTitle: "عداد ساعات {machine}",
    meterField: "ماذا يعرض الآن؟",
    meterSure: "هذا أقل من آخر قراءة. هل تم تغيير العداد؟",
    meterYes: "نعم، احفظه",
    dayTitle: "تحديد صيانة {machine}",
    dayChangeTitle: "تغيير يوم صيانة {machine}",
    dayHelp: "لا يمكن حجز المعدة في هذا اليوم.",
    from: "من",
    until: "إلى",
    dayNote: "ماذا سيتم؟",
    daySave: "حدده",
    recordTitle: "الأعمال التي تمت على {machine}",
    recordCorrectTitle: "تصحيح أعمال {machine}",
    doneOnField: "اليوم",
    workField: "ماذا تم؟",
    workPlaceholder: "تغيير الزيت والفلاتر",
    doneByField: "من نفّذها؟",
    doneByPlaceholder: "اسم الميكانيكي",
    partsField: "القطع المستخدمة",
    partsPlaceholder: "فلتر زيت، ٢٠ لتر زيت",
    meterAtField: "عداد الساعات",
    meterAtHelp: "يبدأ الحساب القادم من هنا.",
    photosField: "الصور",
    photosHelp: "حتى ٦ صور.",
    photosMore: "تبقى الصور المحفوظة من قبل.",
    recordSave: "حفظ العمل",
    optional: "اختياري",
    errors: {
      VERSION_CONFLICT: "غيّر شخص آخر هذا قبلك. أعد تحميل الصفحة وحاول مرة أخرى.",
      MACHINE_BUSY: "المعدة محجوزة في بعض هذه الأيام. اختر يومًا آخر.",
      SERVICE_DAY: "توجد صيانة محددة بالفعل في بعض هذه الأيام.",
      RENTED_SERVICE: "شركة التأجير تتولى صيانة هذه المعدة، لذلك لا يُحدد يوم هنا.",
      METER_LOWER: "هذا أقل من آخر قراءة.",
      MACHINE_OFF_LIST: "لم تعد هذه المعدة في القائمة.",
      FORBIDDEN: "لم يعد بإمكانك فعل هذا. أعد تحميل الصفحة.",
      EQUIPMENT_NOT_FOUND: "لم يعد هذا موجودًا. أعد تحميل الصفحة.",
      VALIDATION_FAILED: "يوجد خطأ في البيانات. راجع كل خانة والتواريخ، وتأكد أن كل ملف صورة.",
      TOO_BIG: "حجم إحدى الصور أكبر من ١٠ ميجابايت. اختر صورة أصغر.",
      TOO_MANY: "اختر حتى ٦ صور.",
      failed: "لم يتم الحفظ. تحقق من الاتصال وحاول مرة أخرى.",
    },
  },
} as const;
