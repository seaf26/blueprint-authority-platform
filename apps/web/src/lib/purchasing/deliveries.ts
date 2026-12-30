import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

/** Deliveries on purchase orders (spec 383, part 7): shapes and words, English and Arabic. Never a price. */

export type DeliveryLineState = "accepted" | "refused" | "inspection-not-sent" | "inspection-waiting" | "taken-back";

export type DeliveryLine = {
  id: string;
  lineId: string;
  noteQuantity: string;
  countedQuantity: string;
  refusedQuantity: string;
  refusedReason: string | null;
  state: DeliveryLineState;
  storeId: string | null;
  toPutInStore: boolean;
  formId: string | null;
  takenBackReason: string | null;
  takenBackBy: string | null;
  canAskInspection: boolean;
  canTakeBack: boolean;
};

export type Delivery = {
  id: string;
  number: number;
  noteNumber: string | null;
  receivedBy: string;
  receivedAt: string;
  savedOnSiteAt: string | null;
  hasPhoto: boolean;
  canAddPhoto: boolean;
  lines: DeliveryLine[];
};

export type DeliveryOrderLine = {
  id: string;
  material: string;
  detail: string | null;
  unit: string;
  ordered: string;
  arrived: string;
  accepted: string;
  open: string;
  /** The store material picked last time for the same thing. */
  storeMaterialId: string | null;
};

export type DeliveryOrder = {
  id: string;
  number: number;
  status: "sent" | "closed";
  supplierName: string;
  deliverBy: string;
  deliverTo: string;
  note: string | null;
  itemCode: string;
  itemDescription: string | null;
  place: string;
  materialRequestNumber: number;
  changeComing: boolean;
  complete: boolean;
  youOrdered: boolean;
  canReceive: boolean;
  lines: DeliveryOrderLine[];
  deliveries: Delivery[];
};

export type StoreDelivery = {
  id: string;
  number: number;
  noteNumber: string | null;
  supplier: string | null;
  nameEn: string | null;
  nameAr: string | null;
  unit: string;
  quantity: string;
  receivedAt: string;
};

export type DeliveryBoard = {
  formId?: string;
  today: string;
  timeZone: string;
  store: { id: string; name: string; youKeepIt: boolean } | null;
  storeMaterials: { id: string; nameEn: string | null; nameAr: string | null; unit: string }[];
  storeDeliveries: StoreDelivery[];
  orders: DeliveryOrder[];
};

export function isDeliveryBoard(value: unknown): value is DeliveryBoard {
  if (value === null || typeof value !== "object") return false;
  const board = value as Partial<DeliveryBoard>;
  return typeof board.today === "string" && Array.isArray(board.orders) && Array.isArray(board.storeDeliveries);
}

export type ReceiveLine = {
  lineId: string;
  noteQuantity: string;
  countedQuantity: string;
  refusedQuantity: string;
  refusedReason: string | null;
  needsInspection: boolean;
  storeMaterialId: string | null;
  sameUnit: boolean;
};
export type ReceiveCommand = {
  deliveryId: string;
  orderId: string;
  noteNumber: string | null;
  lines: ReceiveLine[];
};

const en = {
  pageTitle: "Deliveries",
  intro: "What was ordered for this site, what arrived and what is still open.",
  privateNote: "Only your company sees this page. It shows quantities, never prices.",
  pickContract: "Open a contract's Site first, then come back to its deliveries.",
  notAllowed: "Deliveries are for the contractor's site team, Storekeeper, Director and Buyer on this contract.",
  loadFailed: "The deliveries could not be loaded. Reload the page in a moment.",
  openSite: "Open Site",
  orders: "Purchase orders",
  close: "Go back",
  saving: "Saving…",
  filter: { open: "On the way", done: "Finished", all: "All" },
  empty: { open: "Nothing is on its way.", done: "No order has arrived in full yet.", all: "No order was sent yet." },
  stage: { sent: "On its way", part: "Partly arrived", late: "Late", complete: "All arrived", closed: "Closed" },
  deliverBy: "Arrives by {date}",
  deliverTo: "Deliver to {place}",
  forPlace: "For {place}, request to buy {number}",
  note: "Note on the order",
  changeComing: "This order is being changed. Until the new version is sent, count against these quantities.",
  youOrdered: "You ordered this, so someone else counts it when it arrives.",
  columns: { material: "Material", ordered: "Ordered", arrived: "Arrived", accepted: "Accepted", open: "Still open" },
  receive: "Write down a delivery",
  form: {
    title: "Delivery for {number}",
    intro: "Count or weigh what came. Leave a material empty if it is not on this truck.",
    noteNumber: "Number on the delivery note",
    photo: "Photo of the delivery note",
    photoHint: "A photo or a PDF, up to 10 MB.",
    noPhoto: "There is no photo yet. You can add it later.",
    stillOpen: "Still open: {quantity} {unit}",
    onNote: "On the note ({unit})",
    counted: "Counted or weighed ({unit})",
    refused: "Refused at the gate ({unit})",
    refusedHint: "Leave empty if nothing is refused.",
    reason: "Why it is refused",
    missing: "{quantity} {unit} on the note is missing. It stays open on the order, and the Buyer is told.",
    goesBack: "{quantity} {unit} goes back to the supplier and stays open on the order.",
    extra:
      "This is {quantity} {unit} more than the order. Accept only what was ordered, or ask the Buyer to change the order first.",
    tooMuchRefused: "More is refused than was counted.",
    inspection: "The consultant must inspect it before it is used",
    storeMaterial: "Where it goes",
    chooseStore: "Choose",
    straight: "Straight to the work, not into the store",
    intoStore: "Into the store as {name} ({unit})",
    addMaterial: "Add a new material to the store's list",
    sameUnit: "1 {unit} on the order is 1 {storeUnit} in the store",
    storeKeeper:
      "Material for {store} is written down by its Storekeeper. Write here only what goes straight to the work.",
    save: "Save the delivery",
    empty: "Fill in at least one material.",
    fill: "Fill in the quantity on the note and the quantity you counted for {material}.",
    reasonNeeded: "Write why {material} is refused.",
    chooseWhere: "Choose where {material} goes.",
    unitNeeded:
      "The units of {material} are different. Confirm that they mean the same, or choose another store material.",
    photoBad: "The photo must be an image or a PDF, up to 10 MB.",
  },
  saved: "The delivery is saved.",
  savedShort: "The delivery is saved. What is missing stays open, and the Buyer is told.",
  savedNoPhoto: "The delivery is saved, but the photo was not. Add it again below.",
  kept: "No signal. The delivery is saved on this phone; it will be sent by itself when there is signal.",
  couldNotKeep: "No signal, and this phone could not keep the delivery. Try again when you have signal.",
  delivery: "Delivery {n}",
  receivedBy: "Counted by {name} on {date}",
  savedOnSite: "Written on site at {date} with no signal",
  noteNumber: "Note {number}",
  openPhoto: "Open the delivery note",
  addPhoto: "Add a photo of the note",
  noPhoto: "No photo of the note yet",
  came: "{counted} of {note} {unit} on the note",
  missing: "{quantity} {unit} missing",
  refusedAtGate: "{quantity} {unit} refused at the gate",
  state: {
    accepted: "Accepted",
    refused: "Refused by the consultant",
    "inspection-not-sent": "Inspection not asked for yet",
    "inspection-waiting": "Waiting for the consultant",
    "taken-back": "Undone",
  },
  refusedNote: "It goes back to the supplier and does not count as accepted. The quantity is open again on the order.",
  askInspection: "Ask for inspection",
  openForm: "Open the inspection form",
  putInStore: "Put it in the store",
  undo: "Undo",
  undoTitle: "Undo delivery {n}: {material}",
  undoText: "Use this when it was written down wrongly. The quantity is open again on the order.",
  undoTextStore: "Use this when it was written down wrongly. It also comes off the store's balance.",
  undoReason: "What was wrong",
  undoConfirm: "Undo it",
  undone: "Undone by {name}",
  attach: {
    title: "Already written down on the Stock page",
    intro: "Link a delivery that is already in {store} to its order. Nothing is counted twice.",
    choose: "Delivery in the store",
    option: "No. {n}: {material}, {quantity} {unit}, {date}",
    line: "Material on the order",
    lineOption: "{number}: {material}, {open} {unit} open",
    pick: "Choose",
    save: "Link it",
    done: "The delivery is linked to its order.",
  },
  store: "Open the store",
  onOrders: "Deliveries on purchase orders",
  errors: {
    conflict: "Someone changed this delivery. The page is now up to date; try again.",
    invalid: "Some values are not allowed. Check them and try again.",
    forbidden: "Your job does not allow this step.",
    ownOrder: "Nobody receives what they ordered themself.",
    stopped: "This order was closed or cancelled. Ask the Buyer.",
    sameNote: "This delivery note number is already written down on this order.",
    store: "The store did not accept this step. Open the Stock page to see why.",
    extra: "This is more than the order. Ask the Buyer to change the order first.",
    units: "The store counts this material in another unit. Confirm that they mean the same.",
    gone: "You no longer have access to these deliveries.",
    failed: "That did not work. Try again in a moment.",
  },
};

const ar: typeof en = {
  pageTitle: "التوريدات",
  intro: "المواد التي صدرت لها أوامر شراء لهذا الموقع، وما وصل منها، وما لم يصل بعد.",
  privateNote: "لا يرى هذه الصفحة إلا شركتك. وهي تعرض الكميات فقط دون أي أسعار.",
  pickContract: "افتح صفحة الموقع لأحد العقود أولًا، ثم عد إلى التوريدات الخاصة به.",
  notAllowed: "التوريدات لفريق الموقع وأمين المخزن ومدير المقاول ومسؤول المشتريات في هذا العقد.",
  loadFailed: "تعذّر تحميل التوريدات. أعد تحميل الصفحة بعد قليل.",
  openSite: "افتح الموقع",
  orders: "أوامر الشراء",
  close: "رجوع",
  saving: "جارٍ الحفظ…",
  filter: { open: "في الطريق", done: "منتهية", all: "الكل" },
  empty: { open: "لا توجد مواد في الطريق.", done: "لم يصل أي أمر شراء كاملًا بعد.", all: "لم يُرسل أي أمر شراء بعد." },
  stage: { sent: "في الطريق", part: "وصل جزء منه", late: "متأخر", complete: "وصل كله", closed: "مغلق" },
  deliverBy: "يصل قبل {date}",
  deliverTo: "مكان التسليم: {place}",
  forPlace: "لموضع العمل {place}، طلب الشراء {number}",
  note: "ملاحظة على أمر الشراء",
  changeComing: "يجري تعديل هذا الأمر. راجع على هذه الكميات حتى تُرسل النسخة الجديدة.",
  youOrdered: "أنت من أصدر أمر شراء هذه المواد، لذلك يراجعها شخص آخر عند وصولها.",
  columns: { material: "المادة", ordered: "في أمر الشراء", arrived: "ما وصل", accepted: "المقبول", open: "المتبقي" },
  receive: "سجّل توريدًا",
  form: {
    title: "توريد على {number}",
    intro: "عُدّ أو زِن ما وصل. اترك المادة فارغة إذا لم تكن على هذه الشاحنة.",
    noteNumber: "رقم إذن التوريد",
    photo: "صورة إذن التوريد",
    photoHint: "صورة أو ملف PDF حتى 10 ميجابايت.",
    noPhoto: "لا توجد صورة بعد. يمكنك إضافتها لاحقًا.",
    stillOpen: "المتبقي: {quantity} {unit}",
    onNote: "في إذن التوريد ({unit})",
    counted: "ما عددته أو وزنته ({unit})",
    refused: "مرفوض عند البوابة ({unit})",
    refusedHint: "اتركه فارغًا إذا لم تُرفض أي كمية.",
    reason: "سبب الرفض",
    missing: "كمية {quantity} {unit} من إذن التوريد ناقصة. تبقى مفتوحة على أمر الشراء، ويُبلَّغ مسؤول المشتريات.",
    goesBack: "كمية {quantity} {unit} تعود إلى المورد وتبقى مفتوحة على أمر الشراء.",
    extra:
      "الكمية أكثر من أمر الشراء بمقدار {quantity} {unit}. اقبل ما في الأمر فقط، أو اطلب من مسؤول المشتريات تعديل الأمر أولًا.",
    tooMuchRefused: "الكمية المرفوضة أكبر من الكمية التي عددتها.",
    inspection: "يجب أن يفحصها الاستشاري قبل استخدامها",
    storeMaterial: "أين تذهب",
    chooseStore: "اختر",
    straight: "إلى موقع العمل مباشرة، دون دخول المخزن",
    intoStore: "إلى المخزن باسم {name} ({unit})",
    addMaterial: "أضف مادة جديدة إلى قائمة المخزن",
    sameUnit: "كل 1 {unit} في أمر الشراء يساوي 1 {storeUnit} في المخزن",
    storeKeeper: "مواد {store} يسجلها أمين المخزن. اكتب هنا ما يذهب إلى موقع العمل مباشرة فقط.",
    save: "احفظ التوريد",
    empty: "اكتب كميات مادة واحدة على الأقل.",
    fill: "اكتب الكمية في إذن التوريد والكمية التي عددتها لمادة {material}.",
    reasonNeeded: "اكتب سبب رفض {material}.",
    chooseWhere: "اختر أين تذهب {material}.",
    unitNeeded: "وحدتا {material} مختلفتان. أكّد أنهما متساويتان، أو اختر مادة أخرى من المخزن.",
    photoBad: "يجب أن تكون الصورة ملف صورة أو PDF حتى 10 ميجابايت.",
  },
  saved: "تم حفظ التوريد.",
  savedShort: "تم حفظ التوريد. يبقى الناقص مفتوحًا، ويُبلَّغ مسؤول المشتريات.",
  savedNoPhoto: "تم حفظ التوريد، لكن الصورة لم تُحفظ. أضفها مرة أخرى بالأسفل.",
  kept: "لا توجد إشارة. حُفظ التوريد على هذا الهاتف وسيُرسل تلقائيًا عند عودة الإشارة.",
  couldNotKeep: "لا توجد إشارة، وتعذّر حفظ التوريد على هذا الهاتف. حاول مرة أخرى عند توفر الإشارة.",
  delivery: "التوريد {n}",
  receivedBy: "راجعه {name} بتاريخ {date}",
  savedOnSite: "كُتب في الموقع {date} دون إشارة",
  noteNumber: "إذن رقم {number}",
  openPhoto: "افتح إذن التوريد",
  addPhoto: "أضف صورة الإذن",
  noPhoto: "لا توجد صورة للإذن بعد",
  came: "{counted} من {note} {unit} في الإذن",
  missing: "ناقص {quantity} {unit}",
  refusedAtGate: "رُفض عند البوابة {quantity} {unit}",
  state: {
    accepted: "مقبول",
    refused: "رفضه الاستشاري",
    "inspection-not-sent": "لم يُطلب الفحص بعد",
    "inspection-waiting": "بانتظار الاستشاري",
    "taken-back": "أُلغي تسجيله",
  },
  refusedNote: "يعود إلى المورد ولا يُحسب ضمن المقبول. وأصبحت الكمية مفتوحة من جديد على أمر الشراء.",
  askInspection: "اطلب فحص الخامات",
  openForm: "افتح نموذج الفحص",
  putInStore: "أدخله إلى المخزن",
  undo: "إلغاء التسجيل",
  undoTitle: "إلغاء تسجيل التوريد {n}: {material}",
  undoText: "استخدم هذا إذا سُجّل بالخطأ. تعود الكمية مفتوحة على أمر الشراء.",
  undoTextStore: "استخدم هذا إذا سُجّل بالخطأ. وتُخصم الكمية من رصيد المخزن أيضًا.",
  undoReason: "ما الخطأ",
  undoConfirm: "ألغِ التسجيل",
  undone: "ألغاه {name}",
  attach: {
    title: "مسجّل من قبل في صفحة المخازن",
    intro: "اربط توريدًا موجودًا في {store} بأمر الشراء الخاص به. لا تُحسب أي كمية مرتين.",
    choose: "التوريد في المخزن",
    option: "رقم {n}: {material}، {quantity} {unit}، {date}",
    line: "المادة في أمر الشراء",
    lineOption: "{number}: {material}، المتبقي {open} {unit}",
    pick: "اختر",
    save: "اربطه",
    done: "تم ربط التوريد بأمر الشراء.",
  },
  store: "افتح المخزن",
  onOrders: "توريدات أوامر الشراء",
  errors: {
    conflict: "غيّر أحدهم هذا التوريد. الصفحة محدّثة الآن؛ حاول مرة أخرى.",
    invalid: "بعض القيم غير مسموح بها. راجعها وحاول مرة أخرى.",
    forbidden: "وظيفتك لا تسمح بهذه الخطوة.",
    ownOrder: "لا يستلم أحد مواد أصدر أمر شرائها بنفسه.",
    stopped: "أُغلق هذا الأمر أو أُلغي. اسأل مسؤول المشتريات.",
    sameNote: "رقم إذن التوريد هذا مسجّل من قبل على هذا الأمر.",
    store: "لم يقبل المخزن هذه الخطوة. افتح صفحة المخزن لمعرفة السبب.",
    extra: "الكمية أكثر من أمر الشراء. اطلب من مسؤول المشتريات تعديل الأمر أولًا.",
    units: "يحسب المخزن هذه المادة بوحدة أخرى. أكّد أنهما متساويتان.",
    gone: "لم يعد لديك وصول إلى هذه التوريدات.",
    failed: "لم ينجح ذلك. حاول مرة أخرى بعد قليل.",
  },
};

export const deliveriesCopy: Record<DashboardLocale, typeof en> = { en, ar };
export type DeliveriesCopy = typeof en;

export function deliveryError(status: number, code: string | undefined, copy: DeliveriesCopy) {
  if (code === "OWN_ORDER") return copy.errors.ownOrder;
  if (code === "ORDER_STOPPED") return copy.errors.stopped;
  if (code === "SAME_NOTE") return copy.errors.sameNote;
  if (code === "STORE_REFUSED") return copy.errors.store;
  if (code === "MORE_THAN_ORDERED") return copy.errors.extra;
  if (code === "STORE_UNITS_DIFFER") return copy.errors.units;
  if (status === 409) return copy.errors.conflict;
  if (status === 403) return copy.errors.forbidden;
  if (status === 404) return copy.errors.gone;
  if (status === 422) return copy.errors.invalid;
  return copy.errors.failed;
}

/** The store's own name for a material, in the reader's language when it has one. */
export const storeMaterialName = (
  material: { nameEn: string | null; nameAr: string | null },
  locale: DashboardLocale,
) => (locale === "ar" ? (material.nameAr ?? material.nameEn) : (material.nameEn ?? material.nameAr)) ?? "";
