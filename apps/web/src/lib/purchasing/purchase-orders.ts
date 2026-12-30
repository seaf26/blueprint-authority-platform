import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

/** Purchase orders (spec 382, part 6): shapes and words, English and Arabic. */

export type OrderLine = {
  id: string;
  material: string;
  detail: string | null;
  unit: string;
  quantity: string;
  unitPriceMinor: number;
  amountMinor: number;
};

export type OrderVersion = {
  version: number;
  state: "ready" | "waiting-director" | "sent-back" | "sent" | "replaced";
  reason: string | null;
  deliverTo: string;
  deliverBy: string;
  paymentDays: number | null;
  note: string | null;
  lines: OrderLine[];
  materialsMinor: number;
  deliveryMinor: number;
  /** With delivery, before tax. */
  totalMinor: number;
  /** The rates the company typed itself; null until it does. The app never supplies one. */
  vat: {
    materialsPercent: string | null;
    deliveryPercent: string | null;
    amountMinor: number | null;
    totalMinor: number | null;
  };
  madeBy: string;
  madeAt: string;
  decision: { result: "approved" | "sent-back"; by: string; at: string; note: string | null } | null;
  sentHow: "email" | "paper" | null;
  sentBy: string | null;
  sentAt: string | null;
  answersTo: string | null;
  email: string | null;
  lastEmailedAt: string | null;
  emailFailed: boolean;
};

export type OrderAction =
  | "made"
  | "changed"
  | "changed-for-approval"
  | "change-dropped"
  | "approved"
  | "sent-back"
  | "sent-by-email"
  | "given-on-paper"
  | "emailed-again"
  | "cancelled"
  | "closed"
  | "delivered"
  | "delivery-undone";

export type PurchaseOrder = {
  id: string;
  number: number;
  status: "draft" | "sent" | "closed" | "cancelled";
  currency: string;
  supplierName: string;
  supplierEmail: string | null;
  priceRequestNumber: number;
  materialRequestNumber: number;
  itemCode: string;
  itemDescription: string | null;
  neededBy: string;
  priceValidUntil: string | null;
  approvedTotalMinor: number;
  choice: { by: string; at: string; approvedBy: string | null; approvedAt: string | null };
  /** What the supplier has, and the version that is not sent yet. */
  sent: OrderVersion | null;
  open: OrderVersion | null;
  approvers: string[];
  canChange: boolean;
  canDecide: boolean;
  canSend: boolean;
  canDrop: boolean;
  canEmailAgain: boolean;
  canCancel: boolean;
  canClose: boolean;
  deliveries: number;
  complete: boolean;
  arrived: { lineId: string; arrived: string; accepted: string; open: string }[];
  recordVersion: number;
  history: {
    action: OrderAction;
    by: string;
    at: string;
    note: string | null;
    version: number | null;
    totalMinor: number | null;
    email: string | null;
  }[];
};

export type OfferToOrder = {
  priceRequestId: string;
  priceRequestNumber: number;
  itemCode: string;
  itemDescription: string | null;
  supplierName: string;
  totalMinor: number;
  currency: string;
  arrivesBy: string;
  priceValidUntil: string | null;
};

export type PurchaseOrderBoard = {
  orderId?: string;
  today: string;
  timeZone: string;
  answersTo: string;
  vatRates: { materialsPercent: string | null; deliveryPercent: string | null };
  canSetVatRates: boolean;
  toOrder: OfferToOrder[];
  orders: PurchaseOrder[];
};

export function isPurchaseOrderBoard(value: unknown): value is PurchaseOrderBoard {
  if (value === null || typeof value !== "object") return false;
  const board = value as Partial<PurchaseOrderBoard>;
  return typeof board.today === "string" && Array.isArray(board.toOrder) && Array.isArray(board.orders);
}

export const orderLabel = (number: number) => `PO-${String(number).padStart(3, "0")}`;

const en = {
  pageTitle: "Purchase orders",
  intro: "The offer you chose becomes the order. Send it to the supplier by email or on paper.",
  privateNote: "Only your company's Directors and Buyers see this page.",
  pickContract: "Open a contract's Site first, then come back to its purchase orders.",
  notAllowed: "Purchase orders are for the contractor's Director and Buyer on this contract.",
  loadFailed: "The purchase orders could not be loaded. Reload the page in a moment.",
  openSite: "Open Site",
  prices: "Prices from suppliers",
  deliveries: "Deliveries",
  close: "Go back",
  saving: "Saving…",
  toOrder: {
    title: "Ready to order",
    none: "Every chosen offer has its order.",
    make: "Make the order",
    line: "{amount} before tax, arrives by {date}",
    held: "The price ran out on {date}. Ask the supplier before you order.",
  },
  made: "{number} is ready. Check it, then send it to the supplier.",
  filter: { act: "To finish", coming: "On the way", done: "Finished", cancelled: "Cancelled", all: "All" },
  empty: {
    act: "No order is waiting to be sent.",
    coming: "No order is on the way.",
    done: "No finished orders yet.",
    cancelled: "No cancelled orders.",
    all: "No purchase orders yet.",
  },
  stage: {
    "to-send": "Not sent yet",
    "waiting-director": "Waiting for the Director",
    "sent-back": "Sent back",
    sent: "With the supplier",
    part: "Partly arrived",
    late: "Late",
    complete: "All arrived",
    closed: "Closed",
    cancelled: "Cancelled",
  },
  forRequest: "For request to buy {material}, prices in {prices}",
  to: "To",
  deliverBy: "Deliver to site by",
  deliverTo: "Deliver to",
  paymentDays: "Days to pay",
  noDays: "Not agreed",
  neededBy: "The site needs it by {date}",
  note: "Note to the supplier",
  columns: {
    material: "Material",
    quantity: "Quantity",
    unitPrice: "Price of one",
    amount: "Amount",
    arrived: "Arrived",
  },
  arrivedOf: "{arrived} arrived, {open} still open",
  arrivedAll: "All arrived",
  before: "was {value}",
  leftOut: "Left out",
  delivery: "Delivery",
  included: "Included",
  total: "Total before tax",
  vat: "VAT",
  vatNotSet: "Rate not set yet",
  vatOne: "VAT ({rate})",
  vatTwo: "VAT (materials {materials}, delivery {delivery})",
  totalWithVat: "Total with VAT",
  vatHelp: "Ask your accountant for the rate. The Director then types it in the buying rules.",
  vatSet: "Open the buying rules",
  steps: {
    chosen: "Chosen by {name} on {date}",
    approved: "Approved by {name} on {date}",
    within: "Within the Buyer's limit, so no approval was needed",
    changeApproved: "Change approved by {name} on {date}",
    emailed: "Emailed to {email} on {date}",
    paper: "Given on paper by {name} on {date}",
    emailFailed: "The email could not be sent. Check the supplier's address, or give the order on paper.",
  },
  versionNow: "Version {n}: what the supplier has",
  versionOpen: "Version {n}: not sent yet",
  versionOne: "The order",
  seeSent: "See what the supplier has now (version {n})",
  why: "Why it changed",
  waitingFor: "Waiting for: {names}",
  forYou: "Waiting for you",
  nobody:
    "Nobody else on this contract holds the Director job, so this change cannot be approved. Your company admin can give the job in Role access.",
  aboveApproved: "{amount} above the last approved total of {approved}.",
  sentBackBy: "{name} sent this change back on {date}",
  buttons: {
    approve: "Approve",
    sendBack: "Send back",
    send: "Send to the supplier",
    print: "Print on letterhead",
    change: "Change the order",
    drop: "Drop this change",
    emailAgain: "Email it again",
    cancel: "Cancel the order",
    close: "Close the order",
    seeDeliveries: "See deliveries",
  },
  send: {
    title: "Send {number} to {name}",
    how: "How it goes to the supplier",
    email: "By email to {email}",
    noEmail: "By email: this supplier has no email address yet",
    emailHint: "On your company's letterhead, in English and Arabic. Answers go to {email}.",
    paper: "On paper",
    paperHint: "Print it on your letterhead and give it to the supplier. Then confirm here.",
    locked: "After this, nobody can edit this version. A change makes a new one.",
    vat: 'VAT is not set yet, so the supplier sees the total before tax and the words "VAT: rate not set yet".',
    held: "The supplier's price ran out on {date}. Ask them before you send this.",
    confirmEmail: "Send the email",
    confirmPaper: "I gave it on paper",
  },
  sent: "{number} is with the supplier.",
  change: {
    title: "Change {number}",
    intro: "Change only what is different. Prices are before tax.",
    quantity: "{material}: quantity ({unit})",
    quantityHint: "Write 0 to leave it out.",
    arrivedHint: "{quantity} {unit} already arrived. It cannot go below that.",
    price: "Price of one {unit} ({currency})",
    delivery: "Delivery cost ({currency})",
    deliveryHint: "Leave empty if it is included.",
    reason: "Why it changes",
    reasonOptional: "Why it changes (needed when the total goes up)",
    total: "New total before tax: {amount}",
    totalLater: "The total shows when every quantity and price is filled.",
    above: "This is {amount} above the last approved total, so a Director approves it before it is sent.",
    within: "This is not above the last approved total, so it needs no new approval.",
    save: "Save the change",
    saveDirector: "Send to the Director",
    invalid: "Check the quantities, prices, date and address. Days to pay are 0 to 365.",
  },
  approve: { note: "Note (optional)", confirm: "Approve {amount}" },
  back: { note: "What must change", confirm: "Send back" },
  drop: { text: "The change is removed. The version the supplier has stays as it is.", confirm: "Drop this change" },
  again: { text: "The same version goes to {email} once more. One email a day at most.", confirm: "Send it again" },
  cancel: {
    text: "The supplier gets an email that the order is cancelled. The offer can then be ordered again.",
    textPaper: "Tell the supplier yourself: this order was not sent by email. The offer can then be ordered again.",
    textDraft: "Nothing was sent, so the supplier is not told. The offer can then be ordered again.",
    note: "Why it is cancelled",
    noteSent: "Why it is cancelled (the supplier reads this)",
    confirm: "Cancel the order",
  },
  closing: {
    text: "The rest will not come. The supplier gets an email to deliver nothing more on this order.",
    textPaper: "The rest will not come. Tell the supplier yourself: this order was not sent by email.",
    note: "Why the rest is not needed (the supplier reads this)",
    notePaper: "Why the rest is not needed",
    confirm: "Close the order",
  },
  history: "History",
  actions: {
    made: "Made the order",
    changed: "Changed the order",
    "changed-for-approval": "Changed the order and sent it to the Director",
    "change-dropped": "Dropped a change",
    approved: "Approved the change",
    "sent-back": "Sent the change back",
    "sent-by-email": "Emailed it to the supplier",
    "given-on-paper": "Gave it to the supplier on paper",
    "emailed-again": "Emailed it again",
    cancelled: "Cancelled the order",
    closed: "Closed the order",
    delivered: "Wrote down a delivery",
    "delivery-undone": "Undid a delivery",
  },
  version: "version {n}",
  paper: {
    title: "Purchase order",
    changed: "Changed purchase order",
    number: "Number",
    version: "Version",
    date: "Date",
    supplier: "Supplier",
    index: "No.",
    signature: "Signature and stamp",
    notFinal: "Not approved yet. Do not give this page to the supplier.",
    replaces: "This version replaces the one before it.",
    answersTo: "Contact",
    notFound: "This purchase order could not be opened.",
  },
  errors: {
    conflict: "Someone changed this order. The page is now up to date; try again.",
    invalid: "Some values are not allowed. Check them and try again.",
    forbidden: "This step is not possible now, or your job does not allow it.",
    ownChange: "Nobody approves their own change.",
    hasOrder: "This offer already has an order. The page is now up to date.",
    emailedToday: "This order was already emailed today. Try again tomorrow.",
    noEmail: "This supplier has no email address. Add one in Suppliers and rules, or give the order on paper.",
    noChange: "Nothing is different from what the supplier has.",
    reason: "Write why the order changes.",
    below: "More than this has already arrived. Write a quantity that is not below it.",
    deliveries: "Something already arrived, so the order cannot be cancelled. Close it instead.",
    gone: "You no longer have access to these orders.",
    failed: "That did not work. Try again in a moment.",
  },
};

const ar: typeof en = {
  pageTitle: "أوامر الشراء",
  intro: "العرض الذي اخترته يصبح أمر الشراء. أرسله إلى المورد بالبريد الإلكتروني أو على الورق.",
  privateNote: "لا يرى هذه الصفحة إلا مدير المقاول ومسؤول المشتريات في شركتك.",
  pickContract: "افتح صفحة الموقع لأحد العقود أولًا، ثم عد إلى أوامر الشراء الخاصة به.",
  notAllowed: "أوامر الشراء لمدير المقاول ومسؤول المشتريات في هذا العقد.",
  loadFailed: "تعذّر تحميل أوامر الشراء. أعد تحميل الصفحة بعد قليل.",
  openSite: "افتح الموقع",
  prices: "أسعار الموردين",
  deliveries: "التوريدات",
  close: "رجوع",
  saving: "جارٍ الحفظ…",
  toOrder: {
    title: "جاهزة للشراء",
    none: "كل عرض مختار له أمر شراء.",
    make: "أنشئ أمر الشراء",
    line: "{amount} قبل الضريبة، تصل قبل {date}",
    held: "انتهى سريان السعر في {date}. اسأل المورد قبل الشراء.",
  },
  made: "أصبح {number} جاهزًا. راجعه ثم أرسله إلى المورد.",
  filter: { act: "تحتاج إلى إجراء", coming: "في الطريق", done: "منتهية", cancelled: "ملغاة", all: "الكل" },
  empty: {
    act: "لا يوجد أمر شراء بانتظار الإرسال.",
    coming: "لا يوجد أمر شراء في الطريق.",
    done: "لا توجد أوامر شراء منتهية بعد.",
    cancelled: "لا توجد أوامر شراء ملغاة.",
    all: "لا توجد أوامر شراء بعد.",
  },
  stage: {
    "to-send": "لم يُرسل بعد",
    "waiting-director": "بانتظار مدير المقاول",
    "sent-back": "أُعيد للتعديل",
    sent: "لدى المورد",
    part: "وصل جزء منه",
    late: "متأخر",
    complete: "وصل كله",
    closed: "مغلق",
    cancelled: "ملغى",
  },
  forRequest: "لطلب الشراء {material}، والأسعار في {prices}",
  to: "المورد",
  deliverBy: "التوريد للموقع بحلول",
  deliverTo: "مكان التسليم",
  paymentDays: "أيام السداد",
  noDays: "لم يُتفق عليها",
  neededBy: "يحتاجها الموقع قبل {date}",
  note: "ملاحظة للمورد",
  columns: { material: "المادة", quantity: "الكمية", unitPrice: "سعر الوحدة", amount: "القيمة", arrived: "ما وصل" },
  arrivedOf: "وصل {arrived}، والباقي {open}",
  arrivedAll: "وصلت كلها",
  before: "كان {value}",
  leftOut: "حُذفت من الأمر",
  delivery: "النقل",
  included: "ضمن السعر",
  total: "الإجمالي قبل الضريبة",
  vat: "ضريبة القيمة المضافة",
  vatNotSet: "النسبة لم تُحدد بعد",
  vatOne: "ضريبة القيمة المضافة ({rate})",
  vatTwo: "ضريبة القيمة المضافة (المواد {materials}، النقل {delivery})",
  totalWithVat: "الإجمالي شامل الضريبة",
  vatHelp: "اسأل محاسبك عن النسبة، ثم يكتبها مدير المقاول في قواعد الشراء.",
  vatSet: "افتح قواعد الشراء",
  steps: {
    chosen: "اختاره {name} بتاريخ {date}",
    approved: "اعتمده {name} بتاريخ {date}",
    within: "ضمن سقف مسؤول المشتريات، لذلك لم يحتج إلى اعتماد",
    changeApproved: "اعتمد {name} التعديل بتاريخ {date}",
    emailed: "أُرسل بالبريد إلى {email} بتاريخ {date}",
    paper: "سلّمه {name} على الورق بتاريخ {date}",
    emailFailed: "تعذّر إرسال البريد. راجع عنوان المورد، أو سلّم الأمر على الورق.",
  },
  versionNow: "النسخة {n}: ما لدى المورد",
  versionOpen: "النسخة {n}: لم تُرسل بعد",
  versionOne: "أمر الشراء",
  seeSent: "اعرض ما لدى المورد الآن (النسخة {n})",
  why: "سبب التعديل",
  waitingFor: "بانتظار: {names}",
  forYou: "بانتظارك",
  nobody:
    "لا يوجد شخص آخر بوظيفة مدير المقاول في هذا العقد، لذلك لا يمكن اعتماد هذا التعديل. يستطيع مسؤول الشركة منح الوظيفة من صفحة صلاحيات الأدوار.",
  aboveApproved: "أعلى بمبلغ {amount} من آخر إجمالي معتمد، وهو {approved}.",
  sentBackBy: "أعاد {name} هذا التعديل بتاريخ {date}",
  buttons: {
    approve: "اعتمد",
    sendBack: "أعد التعديل",
    send: "أرسل إلى المورد",
    print: "اطبع على ورق الشركة",
    change: "عدّل الأمر",
    drop: "احذف هذا التعديل",
    emailAgain: "أعد إرسال البريد",
    cancel: "ألغِ الأمر",
    close: "أغلق الأمر",
    seeDeliveries: "اعرض التوريدات",
  },
  send: {
    title: "إرسال {number} إلى {name}",
    how: "طريقة وصوله إلى المورد",
    email: "بالبريد الإلكتروني إلى {email}",
    noEmail: "بالبريد الإلكتروني: لا يوجد عنوان بريد لهذا المورد بعد",
    emailHint: "على ورق شركتك، بالعربية والإنجليزية. تصل الردود إلى {email}.",
    paper: "على الورق",
    paperHint: "اطبعه على ورق الشركة وسلّمه إلى المورد، ثم أكّد ذلك هنا.",
    locked: "بعد ذلك لا يستطيع أحد تعديل هذه النسخة، وأي تعديل ينشئ نسخة جديدة.",
    vat: "لم تُحدد نسبة ضريبة القيمة المضافة بعد، لذلك يرى المورد الإجمالي قبل الضريبة وعبارة «ضريبة القيمة المضافة: النسبة لم تُحدد بعد».",
    held: "انتهى سريان سعر المورد في {date}. اسأله قبل الإرسال.",
    confirmEmail: "أرسل البريد",
    confirmPaper: "سلّمته على الورق",
  },
  sent: "أصبح {number} لدى المورد.",
  change: {
    title: "تعديل {number}",
    intro: "غيّر المختلف فقط. الأسعار قبل الضريبة.",
    quantity: "{material}: الكمية ({unit})",
    quantityHint: "اكتب 0 لحذف المادة من الأمر.",
    arrivedHint: "وصل بالفعل {quantity} {unit}، ولا يمكن أن تقل الكمية عن ذلك.",
    price: "سعر الوحدة ({unit}) بعملة {currency}",
    delivery: "تكلفة النقل ({currency})",
    deliveryHint: "اتركها فارغة إذا كانت ضمن السعر.",
    reason: "سبب التعديل",
    reasonOptional: "سبب التعديل (مطلوب إذا زاد الإجمالي)",
    total: "الإجمالي الجديد قبل الضريبة: {amount}",
    totalLater: "يظهر الإجمالي بعد كتابة كل الكميات والأسعار.",
    above: "الإجمالي أعلى بمبلغ {amount} من آخر إجمالي معتمد، لذلك يعتمده مدير المقاول قبل إرساله.",
    within: "الإجمالي لا يزيد على آخر إجمالي معتمد، لذلك لا يحتاج إلى اعتماد جديد.",
    save: "احفظ التعديل",
    saveDirector: "أرسل إلى مدير المقاول",
    invalid: "راجع الكميات والأسعار والتاريخ والعنوان. وأيام السداد من 0 إلى 365.",
  },
  approve: { note: "ملاحظة (اختياري)", confirm: "اعتمد {amount}" },
  back: { note: "ما الذي يجب تعديله", confirm: "أعد التعديل" },
  drop: { text: "يُحذف التعديل، وتبقى النسخة التي لدى المورد كما هي.", confirm: "احذف هذا التعديل" },
  again: { text: "تصل النسخة نفسها إلى {email} مرة أخرى، بحد أقصى رسالة واحدة يوميًا.", confirm: "أعد الإرسال" },
  cancel: {
    text: "يصل إلى المورد بريد بأن الأمر أُلغي. ويمكن بعدها إنشاء أمر جديد من العرض نفسه.",
    textPaper: "أبلغ المورد بنفسك: لم يُرسل هذا الأمر بالبريد. ويمكن بعدها إنشاء أمر جديد من العرض نفسه.",
    textDraft: "لم يُرسل شيء، لذلك لا يُبلَّغ المورد. ويمكن بعدها إنشاء أمر جديد من العرض نفسه.",
    note: "سبب الإلغاء",
    noteSent: "سبب الإلغاء (يقرؤه المورد)",
    confirm: "ألغِ الأمر",
  },
  closing: {
    text: "لن تصل بقية المواد. ويصل إلى المورد بريد بعدم توريد أي كميات أخرى في هذا الأمر.",
    textPaper: "لن تصل بقية المواد. أبلغ المورد بنفسك: لم يُرسل هذا الأمر بالبريد.",
    note: "سبب عدم الحاجة إلى الباقي (يقرؤه المورد)",
    notePaper: "سبب عدم الحاجة إلى الباقي",
    confirm: "أغلق الأمر",
  },
  history: "السجل",
  actions: {
    made: "أنشأ الأمر",
    changed: "عدّل الأمر",
    "changed-for-approval": "عدّل الأمر وأرسله إلى مدير المقاول",
    "change-dropped": "حذف تعديلًا",
    approved: "اعتمد التعديل",
    "sent-back": "أعاد التعديل",
    "sent-by-email": "أرسله بالبريد إلى المورد",
    "given-on-paper": "سلّمه إلى المورد على الورق",
    "emailed-again": "أعاد إرسال البريد",
    cancelled: "ألغى الأمر",
    closed: "أغلق الأمر",
    delivered: "سجّل توريدًا",
    "delivery-undone": "ألغى تسجيل توريد",
  },
  version: "النسخة {n}",
  paper: {
    title: "أمر شراء",
    changed: "أمر شراء معدّل",
    number: "الرقم",
    version: "النسخة",
    date: "التاريخ",
    supplier: "المورد",
    index: "م",
    signature: "التوقيع والختم",
    notFinal: "لم يُعتمد بعد. لا تسلّم هذه الصفحة إلى المورد.",
    replaces: "تحل هذه النسخة محل النسخة السابقة.",
    answersTo: "للتواصل",
    notFound: "تعذّر فتح أمر الشراء هذا.",
  },
  errors: {
    conflict: "غيّر أحدهم هذا الأمر. الصفحة محدّثة الآن؛ حاول مرة أخرى.",
    invalid: "بعض القيم غير مسموح بها. راجعها وحاول مرة أخرى.",
    forbidden: "هذه الخطوة غير ممكنة الآن، أو أن وظيفتك لا تسمح بها.",
    ownChange: "لا يعتمد أحد تعديله بنفسه.",
    hasOrder: "هذا العرض له أمر شراء بالفعل. الصفحة محدّثة الآن.",
    emailedToday: "أُرسل هذا الأمر بالبريد اليوم. حاول غدًا.",
    noEmail: "لا يوجد عنوان بريد لهذا المورد. أضفه في الموردين والقواعد، أو سلّم الأمر على الورق.",
    noChange: "لا يوجد اختلاف عمّا لدى المورد.",
    reason: "اكتب سبب تعديل الأمر.",
    below: "وصل بالفعل أكثر من ذلك. اكتب كمية لا تقل عمّا وصل.",
    deliveries: "وصل جزء من المواد، لذلك لا يمكن إلغاء الأمر. أغلقه بدلًا من ذلك.",
    gone: "لم يعد لديك وصول إلى أوامر الشراء هذه.",
    failed: "لم ينجح ذلك. حاول مرة أخرى بعد قليل.",
  },
};

export const purchaseOrdersCopy: Record<DashboardLocale, typeof en> = { en, ar };
export type PurchaseOrdersCopy = typeof en;

export function purchaseOrderError(status: number, code: string | undefined, copy: PurchaseOrdersCopy) {
  if (code === "OWN_CHANGE") return copy.errors.ownChange;
  if (code === "HAS_ORDER") return copy.errors.hasOrder;
  if (code === "EMAILED_TODAY") return copy.errors.emailedToday;
  if (code === "NO_EMAIL") return copy.errors.noEmail;
  if (code === "NO_CHANGE") return copy.errors.noChange;
  if (code === "CHANGE_REASON") return copy.errors.reason;
  if (code === "BELOW_ARRIVED") return copy.errors.below;
  if (code === "HAS_DELIVERIES") return copy.errors.deliveries;
  if (status === 409) return copy.errors.conflict;
  if (status === 403) return copy.errors.forbidden;
  if (status === 404) return copy.errors.gone;
  if (status === 422) return copy.errors.invalid;
  return copy.errors.failed;
}
