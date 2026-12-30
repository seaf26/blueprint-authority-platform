import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

/** Prices from suppliers and the choice of one (spec 364, parts 4 and 5): shapes and words, English and Arabic. */

export type PriceRequestStatus = "asking" | "waiting-director" | "chosen" | "cancelled";

export type PriceLine = {
  id: string;
  material: string;
  detail: string | null;
  unit: string;
  quantity: string;
  plannedUnitMinor?: number | null;
};

export type RequestToAsk = {
  id: string;
  number: number;
  itemCode: string;
  itemDescription: string | null;
  neededBy: string;
  place: string;
  lines: PriceLine[];
};

export type Offer = {
  id: string;
  supplierId: string;
  supplierName: string;
  email: string | null;
  state: "asked" | "priced" | "declined";
  prices: { lineId: string; unitPriceMinor: number | null }[];
  deliveryMinor: number | null;
  /** Null while a material has no price. */
  totalMinor: number | null;
  arrivesBy: string | null;
  validUntil: string | null;
  paymentDays: number | null;
  note: string | null;
  fileName: string | null;
  lastEmailedAt: string | null;
  emailFailed: boolean;
  reminders: number;
  answeredAt: string | null;
  answeredBy: string | null;
  canRemind: boolean;
};

export type PriceRequestAction =
  | "asked"
  | "suppliers-added"
  | "reminded"
  | "price-typed"
  | "price-changed"
  | "declined"
  | "file-attached"
  | "chosen"
  | "chosen-for-approval"
  | "approved"
  | "sent-back"
  | "cancelled";

export type PriceRequest = {
  id: string;
  number: number;
  status: PriceRequestStatus;
  materialRequestNumber: number;
  itemCode: string;
  itemDescription: string | null;
  neededBy: string;
  answerBy: string;
  deliverTo: string;
  message: string | null;
  answersTo: string;
  currency: string;
  /** The purchase order made from the chosen offer, when there is one (spec 382). */
  orderNumber: number | null;
  askedBy: string;
  askedAt: string;
  lines: PriceLine[];
  plannedTotalMinor: number | null;
  offers: Offer[];
  lowestTotalMinor: number | null;
  chosenBeforeMinor: number;
  choice: {
    offerId: string;
    totalMinor: number;
    lowestTotalMinor: number;
    limitMinor: number | null;
    notLowestReason: string | null;
    fewSuppliersReason: string | null;
    by: string;
    at: string;
  } | null;
  decision: { result: "approved" | "sent-back"; by: string; at: string; note: string | null } | null;
  approvers: string[];
  canEdit: boolean;
  canRemind: boolean;
  canDecide: boolean;
  canCancel: boolean;
  recordVersion: number;
  history: { action: PriceRequestAction; by: string; at: string; note: string | null; suppliers: string[] }[];
};

export type PriceRules = { buyerLimitMinor: number | null; currency: string; suppliersToAsk: number };
export type SupplierChoice = { id: string; name: string; sells: string | null; email: string | null };

export type PriceRequestBoard = {
  today: string;
  timeZone: string;
  answersTo: string;
  rules: PriceRules;
  suppliers: SupplierChoice[];
  toAsk: RequestToAsk[];
  priceRequests: PriceRequest[];
};

export function isPriceRequestBoard(value: unknown): value is PriceRequestBoard {
  if (value === null || typeof value !== "object") return false;
  const board = value as Partial<PriceRequestBoard>;
  return (
    typeof board.today === "string" &&
    Array.isArray(board.toAsk) &&
    Array.isArray(board.suppliers) &&
    Array.isArray(board.priceRequests)
  );
}

/** Keeps a name in its own direction inside a sentence, so an amount beside it never jumps to its other side. */
export const asName = (name: string) => `\u2068${name}\u2069`;

export const priceRequestLabel = (number: number) => `RFQ-${String(number).padStart(3, "0")}`;

const en = {
  pageTitle: "Prices from suppliers",
  intro: "Ask suppliers for prices on approved requests to buy, compare their offers and choose one.",
  privateNote: "Only your company's Directors and Buyers see this page.",
  pickContract: "Open a contract's Site first, then come back to its prices.",
  notAllowed: "Prices are for the contractor's Director and Buyer on this contract.",
  loadFailed: "The prices could not be loaded. Reload the page in a moment.",
  openSite: "Open Site",
  materialRequests: "Requests to buy",
  openPurchasing: "Suppliers and rules",
  close: "Go back",
  saving: "Saving…",
  toAsk: {
    title: "Ready to ask for prices",
    none: "Every approved material is already with suppliers.",
    ask: "Ask for prices",
    noSuppliers: "Add a supplier first, then ask for prices.",
  },
  form: {
    title: "Ask for prices on {number}",
    materials: "Materials to ask about",
    suppliers: "Suppliers to ask",
    find: "Find a supplier by name or what they sell",
    noEmail: "No email: call them, or print the price request",
    count: "Suppliers chosen: {n}",
    rule: "Your company's rule is {n} suppliers when an order is above the Buyer's limit. You can ask fewer, and write why when you choose.",
    ruleNoLimit: "Your company's rule is {n} suppliers. You can ask fewer, and write why when you choose.",
    answerBy: "Last day to answer",
    deliverTo: "Deliver to",
    deliverHint: "The supplier reads this address.",
    message: "Message to the suppliers (optional)",
    answersTo: "Answers go to {email}.",
    private: "Each supplier gets its own email. It never shows your budget, the contract or the other suppliers.",
    send: "Send to suppliers",
    sending: "Sending…",
    check: "Choose at least one material and one supplier, then the last day to answer and where to deliver.",
    tooMany: "Ask 10 suppliers at most.",
  },
  sent: "{number} was sent.",
  filter: {
    asking: "Asking",
    "waiting-director": "Waiting for the Director",
    chosen: "Chosen",
    cancelled: "Cancelled",
    all: "All",
  },
  empty: {
    asking: "No prices are being asked for.",
    "waiting-director": "No choice is waiting for the Director.",
    chosen: "No offer chosen yet.",
    cancelled: "No cancelled price requests.",
    all: "No price requests yet.",
  },
  status: {
    asking: "Asking for prices",
    "waiting-director": "Waiting for the Director",
    chosen: "Supplier chosen",
    cancelled: "Cancelled",
  },
  forMaterial: "For request to buy {number}",
  neededOn: "Needed on site by {date}",
  answerBy: "Last day to answer: {date}",
  deliverTo: "Deliver to: {place}",
  askedBy: "Asked by {name} on {date}",
  quantities: "What was asked for",
  columns: {
    supplier: "Supplier",
    unitPrices: "Price of one unit",
    delivery: "Delivery",
    total: "Total before tax",
    arrives: "Arrives by",
  },
  lowest: "Lowest",
  chosenTag: "Chosen",
  notAnswered: "No answer yet",
  willNotOffer: "Will not offer",
  incomplete: "Some prices missing",
  noPrice: "No price",
  free: "Included",
  late: "After the date needed",
  expired: "Price ran out on {date}",
  validUntil: "Price holds until {date}",
  payIn: "Days to pay: {n}",
  emailedAt: "Email sent {date}",
  emailFailed: "The email could not be sent. Check the address, or call them.",
  reminders: "Reminders sent: {n}",
  openFile: "Open their offer",
  attach: "Attach their offer",
  replace: "Replace the file",
  attaching: "Attaching…",
  fileHint: "PDF or photo (JPEG, PNG), up to 10 MB.",
  typePrice: "Type their price",
  changePrice: "Change",
  choose: "Choose",
  offer: {
    title: "Price from {name}",
    intro: "Type prices before tax. The app never adds tax.",
    unitPrice: "{material}: price of one {unit} ({currency})",
    quantity: "Quantity: {quantity} {unit}",
    leaveEmpty: "Leave a price empty if they do not offer that material.",
    delivery: "Delivery cost ({currency})",
    deliveryHint: "Leave empty if it is included.",
    arrivesBy: "Arrives by",
    validUntil: "Price holds until (optional)",
    paymentDays: "Days to pay (optional)",
    note: "Note (optional)",
    declined: "This supplier will not offer",
    total: "Total before tax: {amount}",
    totalLater: "The total shows when every material has a price.",
    save: "Save price",
    saveDeclined: "Save",
    invalid: "Write at least one price as an amount above zero, and the day it arrives. Days to pay are 0 to 365.",
  },
  choice: {
    title: "Choose {name}",
    amount: "{amount} before tax",
    aboveLowest: "{amount} more than the lowest offer.",
    isLowest: "This is the lowest complete offer.",
    onlyOne: "This is the only complete offer.",
    waitingFor: "Suppliers who have not answered: {n}. You can wait or send a reminder first.",
    planned: "Planned for these materials, without delivery: {amount}.",
    overPlan: "This offer's materials are {amount} above the plan.",
    underPlan: "This offer's materials are {amount} below the plan.",
    onPlan: "This offer's materials are exactly on plan.",
    before: "Already chosen for the same request to buy: {amount}. It counts towards the limit.",
    within: "This is within the Buyer's limit of {limit}, so your choice is final.",
    above: "This is above the Buyer's limit of {limit}, so a Director approves it.",
    noLimit: "Your company set no limit for the Buyer, so a Director approves every choice.",
    notLowest: "Why not the lowest offer",
    few: "Why only {n} suppliers were asked (the rule is {rule})",
    confirm: "Choose this offer",
    confirmDirector: "Send to the Director",
  },
  summary: {
    chosen: "Chosen: {name}, {amount} before tax",
    by: "By {name} on {date}",
    moreThanLowest: "{amount} more than the lowest offer",
    lowest: "The lowest complete offer",
    notLowest: "Why not the lowest",
    few: "Why fewer suppliers were asked",
    approved: "Approved by {name} on {date}",
    within: "Within the Buyer's limit, so no approval was needed.",
    sentBack: "{name} sent the choice back on {date}",
    toOrder: "Make the purchase order",
    order: "Open the order {number}",
  },
  forYou: "Waiting for you",
  waitingOn: "Waiting for: {names}",
  nobody:
    "Nobody else on this contract holds the Director job, so this choice cannot be approved. Your company admin can give the job in Role access.",
  approve: "Approve",
  sendBack: "Send back",
  noteApprove: "Note (optional)",
  noteBack: "What must change",
  confirmApprove: "Approve {amount}",
  confirmBack: "Send back",
  remind: "Send a reminder",
  remindText: "Suppliers who have not answered get one more email. Each supplier gets one email a day at most.",
  confirmRemind: "Send reminder",
  addSuppliers: "Ask more suppliers",
  confirmAdd: "Send to them",
  passedDay: "The last day to answer has passed. Send a reminder with a new day first.",
  print: "Print the price request",
  cancelRequest: "Cancel",
  cancelReason: "Why it is cancelled",
  cancelText: "Suppliers are not told. Its materials can then be asked for again.",
  confirmCancel: "Cancel this price request",
  history: "History",
  actions: {
    asked: "Asked for prices",
    "suppliers-added": "Asked more suppliers",
    reminded: "Sent a reminder",
    "price-typed": "Typed a price",
    "price-changed": "Changed a price",
    declined: "Supplier will not offer",
    "file-attached": "Attached an offer",
    chosen: "Chose an offer",
    "chosen-for-approval": "Chose an offer and sent it to the Director",
    approved: "Approved",
    "sent-back": "Sent back",
    cancelled: "Cancelled",
  },
  paper: {
    title: "Price request",
    number: "Number",
    date: "Date",
    supplier: "Supplier",
    neededBy: "Needed on site by",
    deliverTo: "Deliver to",
    answerBy: "Last day to answer",
    answersTo: "Send your answer to",
    index: "No.",
    material: "Material",
    quantity: "Quantity",
    unit: "Unit",
    unitPrice: "Price of one unit, before tax",
    delivery: "Delivery cost",
    arrives: "Delivery date",
    valid: "Price holds until",
    payment: "Payment terms",
    signature: "Name, signature and stamp",
    notFound: "This price request could not be opened.",
  },
  errors: {
    conflict: "Someone changed this price request. The page is now up to date; try again.",
    invalid: "Some values are not allowed. Check them and try again.",
    forbidden: "This step is not possible now, or your job does not allow it.",
    own: "Nobody approves their own choice.",
    asked: "Suppliers are already being asked for one of these materials. The page is now up to date.",
    nobody: "Every supplier has answered, or got an email today.",
    notLowest: "Write why the lowest offer was not chosen.",
    few: "Write why fewer suppliers were asked than your company's rule.",
    gone: "You no longer have access to these prices.",
    file: "The file must be a PDF, JPEG or PNG up to 10 MB.",
    failed: "That did not work. Try again in a moment.",
  },
};

const ar: typeof en = {
  pageTitle: "أسعار الموردين",
  intro: "اطلب أسعار الموردين لطلبات الشراء المعتمدة، وقارن عروضهم، واختر عرضًا واحدًا.",
  privateNote: "لا يرى هذه الصفحة إلا مدير المقاول ومسؤول المشتريات في شركتك.",
  pickContract: "افتح صفحة الموقع لأحد العقود أولًا، ثم عد إلى أسعار الموردين الخاصة به.",
  notAllowed: "الأسعار لمدير المقاول ومسؤول المشتريات في هذا العقد.",
  loadFailed: "تعذّر تحميل الأسعار. أعد تحميل الصفحة بعد قليل.",
  openSite: "افتح الموقع",
  materialRequests: "طلبات الشراء",
  openPurchasing: "الموردون والقواعد",
  close: "رجوع",
  saving: "جارٍ الحفظ…",
  toAsk: {
    title: "جاهزة لطلب الأسعار",
    none: "كل المواد المعتمدة أُرسلت إلى الموردين.",
    ask: "اطلب الأسعار",
    noSuppliers: "أضف موردًا أولًا، ثم اطلب الأسعار.",
  },
  form: {
    title: "طلب أسعار لطلب الشراء {number}",
    materials: "المواد المطلوب سعرها",
    suppliers: "الموردون المطلوب سؤالهم",
    find: "ابحث عن مورد بالاسم أو بما يبيعه",
    noEmail: "لا يوجد بريد إلكتروني: اتصل به أو اطبع طلب الأسعار",
    count: "الموردون المختارون: {n}",
    rule: "قاعدة شركتك: عدد الموردين {n} إذا زاد الأمر عن سقف مسؤول المشتريات. يمكنك سؤال عدد أقل وكتابة السبب عند الاختيار.",
    ruleNoLimit: "قاعدة شركتك: عدد الموردين {n}. يمكنك سؤال عدد أقل وكتابة السبب عند الاختيار.",
    answerBy: "آخر يوم للرد",
    deliverTo: "مكان التسليم",
    deliverHint: "يقرأ المورد هذا العنوان.",
    message: "رسالة إلى الموردين (اختياري)",
    answersTo: "تصل الردود إلى {email}.",
    private: "يصل إلى كل مورد بريد خاص به، ولا يظهر فيه تقديرك للتكلفة ولا العقد ولا الموردون الآخرون.",
    send: "أرسل إلى الموردين",
    sending: "جارٍ الإرسال…",
    check: "اختر مادة واحدة وموردًا واحدًا على الأقل، ثم آخر يوم للرد ومكان التسليم.",
    tooMany: "الحد الأقصى 10 موردين.",
  },
  sent: "تم إرسال {number}.",
  filter: {
    asking: "قيد طلب الأسعار",
    "waiting-director": "بانتظار مدير المقاول",
    chosen: "تم الاختيار",
    cancelled: "ملغاة",
    all: "الكل",
  },
  empty: {
    asking: "لا توجد أسعار مطلوبة الآن.",
    "waiting-director": "لا يوجد اختيار بانتظار مدير المقاول.",
    chosen: "لم يُختر أي عرض بعد.",
    cancelled: "لا توجد طلبات أسعار ملغاة.",
    all: "لا توجد طلبات أسعار بعد.",
  },
  status: {
    asking: "قيد طلب الأسعار",
    "waiting-director": "بانتظار مدير المقاول",
    chosen: "تم اختيار المورد",
    cancelled: "ملغى",
  },
  forMaterial: "لطلب الشراء {number}",
  neededOn: "مطلوبة في الموقع قبل {date}",
  answerBy: "آخر يوم للرد: {date}",
  deliverTo: "مكان التسليم: {place}",
  askedBy: "طلبها {name} بتاريخ {date}",
  quantities: "ما طُلب سعره",
  columns: {
    supplier: "المورد",
    unitPrices: "سعر الوحدة",
    delivery: "النقل",
    total: "الإجمالي قبل الضريبة",
    arrives: "تصل قبل",
  },
  lowest: "الأقل سعرًا",
  chosenTag: "المختار",
  notAnswered: "لم يرد بعد",
  willNotOffer: "لن يقدم عرضًا",
  incomplete: "بعض الأسعار ناقصة",
  noPrice: "لا يوجد سعر",
  free: "ضمن السعر",
  late: "بعد التاريخ المطلوب",
  expired: "انتهى سريان السعر في {date}",
  validUntil: "السعر سارٍ حتى {date}",
  payIn: "أيام السداد: {n}",
  emailedAt: "أُرسل البريد {date}",
  emailFailed: "تعذّر إرسال البريد. راجع العنوان أو اتصل بالمورد.",
  reminders: "التذكيرات المرسلة: {n}",
  openFile: "افتح عرض المورد",
  attach: "أرفق عرض المورد",
  replace: "استبدل الملف",
  attaching: "جارٍ الإرفاق…",
  fileHint: "ملف PDF أو صورة (JPEG أو PNG) حتى 10 ميجابايت.",
  typePrice: "اكتب السعر",
  changePrice: "تعديل",
  choose: "اختر",
  offer: {
    title: "سعر {name}",
    intro: "اكتب الأسعار قبل الضريبة. لا يضيف التطبيق أي ضريبة.",
    unitPrice: "{material}: سعر الوحدة ({unit}) بعملة {currency}",
    quantity: "الكمية: {quantity} {unit}",
    leaveEmpty: "اترك السعر فارغًا إذا كان المورد لا يعرض هذه المادة.",
    delivery: "تكلفة النقل ({currency})",
    deliveryHint: "اتركها فارغة إذا كانت ضمن السعر.",
    arrivesBy: "تصل قبل",
    validUntil: "السعر سارٍ حتى (اختياري)",
    paymentDays: "أيام السداد (اختياري)",
    note: "ملاحظة (اختياري)",
    declined: "لن يقدم هذا المورد عرضًا",
    total: "الإجمالي قبل الضريبة: {amount}",
    totalLater: "يظهر الإجمالي بعد كتابة سعر كل مادة.",
    save: "احفظ السعر",
    saveDeclined: "احفظ",
    invalid: "اكتب سعرًا واحدًا على الأقل أكبر من صفر، وتاريخ الوصول. وأيام السداد من 0 إلى 365.",
  },
  choice: {
    title: "اختيار {name}",
    amount: "{amount} قبل الضريبة",
    aboveLowest: "أعلى من أقل عرض بمبلغ {amount}.",
    isLowest: "هذا أقل عرض مكتمل.",
    onlyOne: "هذا هو العرض المكتمل الوحيد.",
    waitingFor: "الموردون الذين لم يردوا: {n}. يمكنك الانتظار أو إرسال تذكير أولًا.",
    planned: "التكلفة المقدّرة لهذه المواد دون النقل: {amount}.",
    overPlan: "مواد هذا العرض أعلى من التقدير بمبلغ {amount}.",
    underPlan: "مواد هذا العرض أقل من التقدير بمبلغ {amount}.",
    onPlan: "مواد هذا العرض مطابقة للتقدير.",
    before: "سبق اختيار {amount} لطلب الشراء نفسه، ويُحسب ضمن السقف.",
    within: "المبلغ ضمن سقف مسؤول المشتريات ({limit})، لذلك اختيارك نهائي.",
    above: "المبلغ أعلى من سقف مسؤول المشتريات ({limit})، لذلك يعتمده مدير المقاول.",
    noLimit: "لم تحدد شركتك سقفًا لمسؤول المشتريات، لذلك يعتمد مدير المقاول كل اختيار.",
    notLowest: "لماذا لم تختر أقل عرض",
    few: "سبب سؤال هذا العدد فقط من الموردين: {n} (القاعدة {rule})",
    confirm: "اختر هذا العرض",
    confirmDirector: "أرسل إلى مدير المقاول",
  },
  summary: {
    chosen: "المختار: {name}، {amount} قبل الضريبة",
    by: "اختاره {name} بتاريخ {date}",
    moreThanLowest: "أعلى من أقل عرض بمبلغ {amount}",
    lowest: "أقل عرض مكتمل",
    notLowest: "سبب عدم اختيار الأقل",
    few: "سبب سؤال عدد أقل من الموردين",
    approved: "اعتمده {name} بتاريخ {date}",
    within: "ضمن سقف مسؤول المشتريات، لذلك لم يحتج إلى اعتماد.",
    sentBack: "أعاد {name} الاختيار بتاريخ {date}",
    toOrder: "أنشئ أمر الشراء",
    order: "افتح أمر الشراء {number}",
  },
  forYou: "بانتظارك",
  waitingOn: "بانتظار: {names}",
  nobody:
    "لا يوجد شخص آخر بوظيفة مدير المقاول في هذا العقد، لذلك لا يمكن اعتماد هذا الاختيار. يستطيع مسؤول الشركة منح الوظيفة من صفحة صلاحيات الأدوار.",
  approve: "اعتمد",
  sendBack: "أعد الاختيار",
  noteApprove: "ملاحظة (اختياري)",
  noteBack: "ما الذي يجب تعديله",
  confirmApprove: "اعتمد {amount}",
  confirmBack: "أعد الاختيار",
  remind: "أرسل تذكيرًا",
  remindText: "يصل بريد آخر إلى الموردين الذين لم يردوا، بحد أقصى رسالة واحدة يوميًا لكل مورد.",
  confirmRemind: "أرسل التذكير",
  addSuppliers: "اسأل موردين آخرين",
  confirmAdd: "أرسل إليهم",
  passedDay: "انتهى آخر يوم للرد. أرسل تذكيرًا بتاريخ جديد أولًا.",
  print: "اطبع طلب الأسعار",
  cancelRequest: "إلغاء",
  cancelReason: "سبب الإلغاء",
  cancelText: "لا يُبلَّغ الموردون. ويمكن بعدها طلب أسعار هذه المواد من جديد.",
  confirmCancel: "ألغِ طلب الأسعار",
  history: "السجل",
  actions: {
    asked: "طلب الأسعار",
    "suppliers-added": "سأل موردين آخرين",
    reminded: "أرسل تذكيرًا",
    "price-typed": "كتب سعرًا",
    "price-changed": "عدّل سعرًا",
    declined: "المورد لن يقدم عرضًا",
    "file-attached": "أرفق عرضًا",
    chosen: "اختار عرضًا",
    "chosen-for-approval": "اختار عرضًا وأرسله إلى مدير المقاول",
    approved: "اعتُمد",
    "sent-back": "أُعيد",
    cancelled: "أُلغي",
  },
  paper: {
    title: "طلب سعر",
    number: "الرقم",
    date: "التاريخ",
    supplier: "المورد",
    neededBy: "مطلوبة في الموقع قبل",
    deliverTo: "مكان التسليم",
    answerBy: "آخر يوم للرد",
    answersTo: "يُرسل الرد إلى",
    index: "م",
    material: "المادة",
    quantity: "الكمية",
    unit: "الوحدة",
    unitPrice: "سعر الوحدة قبل الضريبة",
    delivery: "تكلفة النقل",
    arrives: "تاريخ التسليم",
    valid: "السعر سارٍ حتى",
    payment: "شروط السداد",
    signature: "الاسم والتوقيع والختم",
    notFound: "تعذّر فتح طلب السعر هذا.",
  },
  errors: {
    conflict: "غيّر أحدهم طلب الأسعار هذا. الصفحة محدّثة الآن؛ حاول مرة أخرى.",
    invalid: "بعض القيم غير مسموح بها. راجعها وحاول مرة أخرى.",
    forbidden: "هذه الخطوة غير ممكنة الآن، أو أن وظيفتك لا تسمح بها.",
    own: "لا يعتمد أحد اختياره بنفسه.",
    asked: "يُطلب الآن سعر إحدى هذه المواد من الموردين. الصفحة محدّثة الآن.",
    nobody: "رد كل الموردين، أو وصلهم بريد اليوم.",
    notLowest: "اكتب سبب عدم اختيار أقل عرض.",
    few: "اكتب سبب سؤال عدد من الموردين أقل من قاعدة شركتك.",
    gone: "لم يعد لديك وصول إلى هذه الأسعار.",
    file: "يجب أن يكون الملف PDF أو JPEG أو PNG وبحجم لا يزيد على 10 ميجابايت.",
    failed: "لم ينجح ذلك. حاول مرة أخرى بعد قليل.",
  },
};

export const priceRequestsCopy: Record<DashboardLocale, typeof en> = { en, ar };
export type PriceRequestsCopy = typeof en;

export function priceRequestError(status: number, code: string | undefined, copy: PriceRequestsCopy) {
  if (code === "ALREADY_ASKED") return copy.errors.asked;
  if (code === "NOBODY_TO_REMIND") return copy.errors.nobody;
  if (code === "OWN_CHOICE") return copy.errors.own;
  if (code === "NOT_LOWEST_REASON") return copy.errors.notLowest;
  if (code === "FEW_SUPPLIERS_REASON") return copy.errors.few;
  if (status === 409) return copy.errors.conflict;
  if (status === 403) return copy.errors.forbidden;
  if (status === 404) return copy.errors.gone;
  if (status === 422) return copy.errors.invalid;
  return copy.errors.failed;
}
