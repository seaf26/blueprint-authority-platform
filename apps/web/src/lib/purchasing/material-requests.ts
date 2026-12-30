import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

/** Requests to buy from a contractor's site and their approval (spec 364; named material-request in code): shapes and words, English and Arabic. */

export type ConsultantApproval = "approved" | "waiting" | "refused" | "none";
export type RequestStatus = "waiting-manager" | "waiting-director" | "approved" | "sent-back" | "cancelled";

export type WorkItem = {
  id: string;
  code: string;
  description: string;
  unit: string | null;
  signedQuantity: string | null;
  link: { itemId: string; code: string; nameEn: string | null; nameAr: string | null; unit: string } | null;
  /** Null when the need is not known. */
  materials: { name: string; unit: string; need: string; askedBefore: string }[] | null;
  askedBefore: { name: string; unit: string; quantity: string }[];
  consultantApproval: ConsultantApproval;
};

export type RequestLine = {
  material: string;
  detail: string | null;
  unit: string;
  quantity: string;
  need: string | null;
  askedBefore: string;
  listed: boolean | null;
  /** How far buying is: a stage and a day, never a supplier or a price. */
  buying: { state: "asking" | "chosen" | "ordered"; arrivesBy: string | null } | null;
};

export type MaterialRequest = {
  id: string;
  number: number;
  round: number;
  status: RequestStatus;
  workItemId: string;
  itemCode: string;
  itemDescription: string | null;
  neededBy: string;
  place: string;
  note: string | null;
  overNeed: boolean;
  overNeedReason: string | null;
  lines: RequestLine[];
  consultantApproval: ConsultantApproval;
  requestedBy: string;
  submittedAt: string;
  savedOnPhoneAt: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  approverJob: "contractor-site-manager" | "contractor-director" | null;
  approvers: string[];
  isMine: boolean;
  canDecide: boolean;
  canResend: boolean;
  canCancel: boolean;
  recordVersion: number;
  history: {
    action: "sent" | "sent-back" | "moved-to-director" | "approved" | "cancelled";
    by: string;
    at: string;
    note: string | null;
  }[];
};

export type MaterialRequestBoard = {
  canAsk: boolean;
  canLink: boolean;
  canOpenPurchasing: boolean;
  today: string;
  timeZone: string;
  workItems: WorkItem[];
  requests: MaterialRequest[];
};

export type LibraryItem = {
  id: string;
  code: string;
  nameEn: string | null;
  nameAr: string | null;
  unit: string;
  materials: string[];
};

export function isMaterialRequestBoard(value: unknown): value is MaterialRequestBoard {
  if (value === null || typeof value !== "object") return false;
  const board = value as Partial<MaterialRequestBoard>;
  return typeof board.canAsk === "boolean" && Array.isArray(board.workItems) && Array.isArray(board.requests);
}

export const requestLabel = (number: number) => `PR-${String(number).padStart(3, "0")}`;

/** "126.000" as a person reads it: 126, or ١٢٦ on an Arabic screen. */
export function quantityText(quantity: string, locale: DashboardLocale) {
  return new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB", { maximumFractionDigits: 3 }).format(
    Number(quantity),
  );
}

const en = {
  pageTitle: "Requests to buy",
  intro: "Site asks your company to buy the material a BOQ line needs, and one person in your own company approves it.",
  privateNote: "Only your company sees these requests. They show quantities and dates, never prices.",
  pickContract: "Open a contract's Site first, then come back to its requests to buy.",
  notAllowed: "Requests to buy are for the contractor's site team, Director and Buyer on this contract.",
  loadFailed: "The requests to buy could not be loaded. Reload the page in a moment.",
  openSite: "Open Site",
  openPurchasing: "Suppliers and rules",
  openPrices: "Prices from suppliers",
  ask: "Ask to buy material",
  close: "Close",
  form: {
    title: "Request to buy",
    intro: "Pick the BOQ line the material is for, then say what you need, when and where.",
    changeTitle: "Change {number} and send it again",
    boqLine: "BOQ line",
    pickLine: "Choose a BOQ line",
    noLines: "This contract has no BOQ lines yet, so a request to buy cannot be made.",
    signed: "Signed quantity: {quantity} {unit}",
    needTitle: "What this line needs",
    needRow: "{name}: needs {need} {unit}, asked before {asked} {unit}",
    unknown: "What this line needs is not known yet. The request still goes to your Site Manager.",
    unknownForManager: "What this line needs is not known yet. The request still goes to your Director.",
    material: "Material",
    detail: "Type or size (optional)",
    detailHint: "For example: 16 mm",
    quantity: "Quantity",
    unit: "Unit",
    unitHint: "For example: ton",
    addLine: "Add another material",
    removeLine: "Remove material {n}",
    neededBy: "Needed on site by",
    place: "Place on site",
    placeHint: "For example: Block A, second floor",
    note: "Note (optional)",
    overTitle: "This is above what the line needs",
    overText: "Write why. The request goes to the Director.",
    unlisted: "Not in the linked library item: {names}.",
    reason: "Why more is needed",
    send: "Send request",
    resend: "Send again",
    sending: "Sending…",
    sent: "Request {number} was sent.",
    checkFields: "Fill in the BOQ line, each material with its unit and quantity, the date and the place.",
    alreadySent: "This request already reached the office with other details. Check the list before sending again.",
    fromPhone: "No signal: these BOQ lines are the copy kept on this phone at {when}.",
    seeAll: "See all requests to buy",
  },
  approval: {
    approved: "The consultant approved this material.",
    waiting: "The consultant has not answered the material submittal yet.",
    refused: "The consultant did not approve this material.",
    none: "No material submittal was sent to the consultant for this line.",
  },
  filter: { waiting: "Waiting", approved: "Approved", "sent-back": "Sent back", cancelled: "Cancelled", all: "All" },
  empty: {
    waiting: "No request is waiting.",
    approved: "No approved requests yet.",
    "sent-back": "No request was sent back.",
    cancelled: "No cancelled requests.",
    all: "No requests to buy yet.",
  },
  status: {
    "waiting-manager": "Waiting for the Site Manager",
    "waiting-director": "Waiting for the Director",
    approved: "Approved",
    "sent-back": "Sent back",
    cancelled: "Cancelled",
  },
  forYou: "Waiting for you",
  waitingOn: "Waiting for: {names}",
  nobody: {
    "contractor-site-manager":
      "Nobody else on this contract holds the Site Manager job, so this request cannot be approved. Your company admin can give the job in Role access.",
    "contractor-director":
      "Nobody else on this contract holds the Director job, so this request cannot be approved. Your company admin can give the job in Role access.",
  },
  ownRequest: "You wrote this request, so someone else approves it.",
  round: "Sent {n} times",
  neededOn: "Needed on site by {date}",
  askedBy: "Asked by {name} on {date}",
  savedOnPhone: "Written on site {saved} with no signal",
  above: "Above the need",
  noReason: "No reason was written: the request was made without signal, before the need could be checked.",
  columns: { material: "Material", asked: "Asked now", before: "Asked before", need: "Line needs" },
  notKnown: "Not known",
  notListed: "Not in the linked library item",
  buying: {
    asking: "Prices are being asked for",
    chosen: "Supplier chosen, arrives by {date}",
    ordered: "Ordered, arrives by {date}",
  },
  approve: "Approve",
  sendBack: "Send back",
  noteApprove: "Note (optional)",
  noteBack: "What must change",
  confirmBack: "Send back",
  confirmApprove: "Approve request",
  keep: "Go back",
  cancelRequest: "Cancel request",
  cancelReason: "Why it is cancelled",
  cancelNote: "Why it is cancelled (optional)",
  confirmCancel: "Cancel this request",
  change: "Change and send again",
  saving: "Saving…",
  history: "History",
  actions: {
    sent: "Sent",
    "sent-back": "Sent back",
    "moved-to-director": "Moved to the Director: now above the need",
    approved: "Approved",
    cancelled: "Cancelled",
  },
  links: {
    title: "What each BOQ line needs",
    intro:
      "Link a BOQ line to an item in your library. The app then works out the need: signed quantity × quantity per unit, plus waste.",
    find: "Find a BOQ line",
    notLinked: "Not linked",
    linkedTo: "Linked to {code} · {name}",
    link: "Link to a library item",
    change: "Change the link",
    remove: "Remove the link",
    findItem: "Find a library item by code or name",
    noItems: "No library item matches. Items need at least one material to be used here.",
    use: "Use this item",
    unitsTitle: "The units are written differently",
    unitsText: "The BOQ line is in “{boq}” and the library item is in “{item}”. Link them only if they mean the same.",
    unitsConfirm: "They mean the same, link them",
    noQuantity: "This line has no signed quantity, so its need cannot be worked out.",
    more: "Show more lines",
    loading: "Loading your library…",
  },
  errors: {
    beingBought: "Suppliers are already being asked for its prices, so it cannot be cancelled now.",
    conflict: "Someone changed this request. The list is now up to date; try again.",
    invalid: "Some values are not allowed. Check the request and try again.",
    forbidden: "Your job does not allow this step.",
    own: "Nobody approves their own request.",
    needsDirector: "This request is now above what the line needs, so it went to the Director.",
    reason: "Write why more is needed than the line needs.",
    gone: "You no longer have access to these requests.",
    failed: "That did not work. Try again in a moment.",
  },
};

const ar: typeof en = {
  pageTitle: "طلبات الشراء",
  intro: "يطلب الموقع من شركتك شراء المواد التي يحتاجها بند المقايسة، ويعتمد الطلب شخص واحد من شركتك.",
  privateNote: "لا يرى هذه الطلبات إلا شركتك. وهي تعرض الكميات والتواريخ فقط، دون أي أسعار.",
  pickContract: "افتح صفحة الموقع لأحد العقود أولًا، ثم عد إلى طلبات الشراء الخاصة به.",
  notAllowed: "طلبات الشراء لفريق موقع المقاول ومديره ومسؤول المشتريات في هذا العقد.",
  loadFailed: "تعذّر تحميل طلبات الشراء. أعد تحميل الصفحة بعد قليل.",
  openSite: "افتح الموقع",
  openPurchasing: "الموردون والقواعد",
  openPrices: "أسعار الموردين",
  ask: "اطلب شراء مواد",
  close: "إغلاق",
  form: {
    title: "طلب شراء",
    intro: "اختر بند المقايسة الذي تلزمه المواد، ثم اكتب ما تحتاجه ومتى وأين.",
    changeTitle: "عدّل {number} وأرسله مرة أخرى",
    boqLine: "بند المقايسة",
    pickLine: "اختر بند المقايسة",
    noLines: "لا توجد بنود مقايسة في هذا العقد بعد، لذلك لا يمكن تقديم طلب شراء.",
    signed: "الكمية المتعاقد عليها: {quantity} {unit}",
    needTitle: "ما يحتاجه هذا البند",
    needRow: "{name}: يحتاج {need} {unit}، وطُلب من قبل {asked} {unit}",
    unknown: "احتياج هذا البند غير معروف بعد. سيصل الطلب إلى مدير الموقع كالمعتاد.",
    unknownForManager: "احتياج هذا البند غير معروف بعد. سيصل الطلب إلى مدير المقاول كالمعتاد.",
    material: "المادة",
    detail: "النوع أو المقاس (اختياري)",
    detailHint: "مثال: 16 مم",
    quantity: "الكمية",
    unit: "الوحدة",
    unitHint: "مثال: طن",
    addLine: "أضف مادة أخرى",
    removeLine: "احذف المادة {n}",
    neededBy: "مطلوبة في الموقع قبل",
    place: "المكان في الموقع",
    placeHint: "مثال: المبنى أ، الدور الثاني",
    note: "ملاحظة (اختياري)",
    overTitle: "هذه الكمية أعلى من احتياج البند",
    overText: "اكتب السبب. سيذهب الطلب إلى مدير المقاول.",
    unlisted: "غير موجودة في بند المكتبة المرتبط: {names}.",
    reason: "سبب الحاجة إلى كمية أكبر",
    send: "أرسل الطلب",
    resend: "أرسل مرة أخرى",
    sending: "جارٍ الإرسال…",
    sent: "تم إرسال الطلب {number}.",
    checkFields: "اختر بند المقايسة، واكتب كل مادة مع وحدتها وكميتها، ثم التاريخ والمكان.",
    alreadySent: "وصل هذا الطلب من قبل ببيانات أخرى. راجع القائمة قبل الإرسال مرة أخرى.",
    fromPhone: "لا توجد إشارة: بنود المقايسة هذه من النسخة المحفوظة على الهاتف بتاريخ {when}.",
    seeAll: "كل طلبات الشراء",
  },
  approval: {
    approved: "اعتمد الاستشاري هذه المادة.",
    waiting: "لم يرد الاستشاري بعد على طلب اعتماد المادة.",
    refused: "لم يعتمد الاستشاري هذه المادة.",
    none: "لم يُرسل إلى الاستشاري طلب اعتماد مواد لهذا البند.",
  },
  filter: { waiting: "بالانتظار", approved: "معتمدة", "sent-back": "معادة", cancelled: "ملغاة", all: "الكل" },
  empty: {
    waiting: "لا يوجد طلب بالانتظار.",
    approved: "لا توجد طلبات معتمدة بعد.",
    "sent-back": "لا توجد طلبات معادة.",
    cancelled: "لا توجد طلبات ملغاة.",
    all: "لا توجد طلبات شراء بعد.",
  },
  status: {
    "waiting-manager": "بانتظار مدير الموقع",
    "waiting-director": "بانتظار مدير المقاول",
    approved: "معتمد",
    "sent-back": "أُعيد",
    cancelled: "ملغى",
  },
  forYou: "بانتظارك",
  waitingOn: "بانتظار: {names}",
  nobody: {
    "contractor-site-manager":
      "لا يوجد شخص آخر بوظيفة مدير الموقع في هذا العقد، لذلك لا يمكن اعتماد هذا الطلب. يستطيع مسؤول الشركة منح الوظيفة من صفحة صلاحيات الأدوار.",
    "contractor-director":
      "لا يوجد شخص آخر بوظيفة مدير المقاول في هذا العقد، لذلك لا يمكن اعتماد هذا الطلب. يستطيع مسؤول الشركة منح الوظيفة من صفحة صلاحيات الأدوار.",
  },
  ownRequest: "أنت من كتب هذا الطلب، لذلك يعتمده شخص آخر.",
  round: "مرات الإرسال: {n}",
  neededOn: "مطلوب في الموقع قبل {date}",
  askedBy: "طلبه {name} بتاريخ {date}",
  savedOnPhone: "كُتب في الموقع {saved} دون إشارة",
  above: "أعلى من الاحتياج",
  noReason: "لم يُكتب سبب: أُعد الطلب دون إشارة قبل مراجعة الاحتياج.",
  columns: { material: "المادة", asked: "المطلوب الآن", before: "طُلب من قبل", need: "احتياج البند" },
  notKnown: "غير معروف",
  notListed: "غير موجودة في بند المكتبة المرتبط",
  buying: {
    asking: "جارٍ طلب الأسعار",
    chosen: "تم اختيار المورد، تصل قبل {date}",
    ordered: "طُلبت من المورد، تصل قبل {date}",
  },
  approve: "اعتمد",
  sendBack: "أعد الطلب",
  noteApprove: "ملاحظة (اختياري)",
  noteBack: "ما الذي يجب تعديله",
  confirmBack: "أعد الطلب",
  confirmApprove: "اعتمد الطلب",
  keep: "رجوع",
  cancelRequest: "ألغِ الطلب",
  cancelReason: "سبب الإلغاء",
  cancelNote: "سبب الإلغاء (اختياري)",
  confirmCancel: "ألغِ هذا الطلب",
  change: "عدّل وأرسل مرة أخرى",
  saving: "جارٍ الحفظ…",
  history: "السجل",
  actions: {
    sent: "أُرسل",
    "sent-back": "أُعيد",
    "moved-to-director": "انتقل إلى مدير المقاول: أصبح أعلى من الاحتياج",
    approved: "اعتُمد",
    cancelled: "أُلغي",
  },
  links: {
    title: "ما يحتاجه كل بند",
    intro:
      "اربط بند المقايسة ببند من مكتبة شركتك. يحسب التطبيق الاحتياج: الكمية المتعاقد عليها × الكمية لكل وحدة، مع الهالك.",
    find: "ابحث عن بند مقايسة",
    notLinked: "غير مرتبط",
    linkedTo: "مرتبط بـ {code} · {name}",
    link: "اربط ببند من المكتبة",
    change: "غيّر الربط",
    remove: "ألغِ الربط",
    findItem: "ابحث عن بند في المكتبة بالكود أو الاسم",
    noItems: "لا يوجد بند مطابق في المكتبة. يجب أن يحتوي البند على مادة واحدة على الأقل.",
    use: "استخدم هذا البند",
    unitsTitle: "الوحدتان مكتوبتان بشكل مختلف",
    unitsText: "وحدة بند المقايسة «{boq}» ووحدة بند المكتبة «{item}». اربطهما فقط إذا كان المعنى واحدًا.",
    unitsConfirm: "المعنى واحد، اربطهما",
    noQuantity: "لا توجد كمية متعاقد عليها لهذا البند، لذلك لا يمكن حساب احتياجه.",
    more: "اعرض بنودًا أكثر",
    loading: "جارٍ تحميل المكتبة…",
  },
  errors: {
    beingBought: "يُطلب الآن سعر هذه المواد من الموردين، لذلك لا يمكن إلغاء الطلب.",
    conflict: "غيّر أحدهم هذا الطلب. القائمة محدّثة الآن؛ حاول مرة أخرى.",
    invalid: "بعض القيم غير مسموح بها. راجع الطلب وحاول مرة أخرى.",
    forbidden: "وظيفتك لا تسمح بهذه الخطوة.",
    own: "لا يعتمد أحد طلبه بنفسه.",
    needsDirector: "أصبح هذا الطلب أعلى من احتياج البند، لذلك انتقل إلى مدير المقاول.",
    reason: "اكتب سبب الحاجة إلى كمية أكبر من احتياج البند.",
    gone: "لم يعد لديك وصول إلى هذه الطلبات.",
    failed: "لم ينجح ذلك. حاول مرة أخرى بعد قليل.",
  },
};

export const materialRequestsCopy: Record<DashboardLocale, typeof en> = { en, ar };
export type MaterialRequestsCopy = typeof en;

export function materialRequestError(status: number, code: string | undefined, copy: MaterialRequestsCopy) {
  if (code === "NEEDS_DIRECTOR") return copy.errors.needsDirector;
  if (code === "OWN_REQUEST") return copy.errors.own;
  if (code === "REASON_REQUIRED") return copy.errors.reason;
  if (code === "HAS_PRICE_REQUEST") return copy.errors.beingBought;
  if (status === 409) return copy.errors.conflict;
  if (status === 403) return copy.errors.forbidden;
  if (status === 404) return copy.errors.gone;
  if (status === 422) return copy.errors.invalid;
  return copy.errors.failed;
}
