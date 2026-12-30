import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

/** A contractor company's private suppliers and buying rules (spec 364, part 1): shapes and words, EN and AR. */

export type SupplierInput = {
  name: string;
  sells: string | null;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  paymentDays: number | null;
  taxRegistrationNumber: string | null;
  notes: string | null;
  active: boolean;
};
export type Supplier = SupplierInput & { id: string; recordVersion: number };

export type PurchasingBook = {
  canSetRules: boolean;
  rules: {
    buyerLimitMinor: number | null;
    currency: string;
    suppliersToAsk: number;
    /** Typed by the company itself; null until then. The app never supplies or suggests a rate. */
    vatMaterialsPercent: string | null;
    vatDeliveryPercent: string | null;
    recordVersion: number;
    updatedAt: string | null;
  };
  suppliers: Supplier[];
  contracts: {
    contractId: string;
    projectId: string;
    project: string;
    requests: number;
    waiting: number;
    approved: number;
  }[];
};

export function isPurchasingBook(value: unknown): value is PurchasingBook {
  if (value === null || typeof value !== "object") return false;
  const book = value as Partial<PurchasingBook>;
  return typeof book.canSetRules === "boolean" && Array.isArray(book.suppliers) && Array.isArray(book.contracts);
}

const en = {
  pageTitle: "Purchasing",
  intro: "Your company's suppliers and buying rules. No other company can see this page.",
  notAllowed: "Purchasing is for your company's Director and Buyer on a contract your company was awarded.",
  loadFailed: "Purchasing could not be loaded. Reload the page in a moment.",
  goHome: "Go to Home",
  rules: {
    title: "Buying rules",
    noLimit: "The Director approves every order. No limit is set for the Buyer.",
    limit: "The Buyer may order up to {amount} without the Director.",
    ask: "Suppliers to ask for a price above that: {n}, or fewer with a written reason.",
    askNoLimit: "Suppliers to ask for a price: {n}, or fewer with a written reason.",
    later:
      "These rules work when an offer is chosen on a contract's Prices from suppliers page. Requests to buy do not use them.",
    change: "Change the rules",
    onlyDirector: "Only the Director can change these rules.",
    limitLabel: "Buyer's own limit ({currency})",
    limitHint: "Leave empty if the Director should approve every order.",
    askLabel: "Suppliers to ask for a price",
    save: "Save rules",
    invalid: "Write the limit as an amount above zero, or leave it empty. Ask 1 to 10 suppliers.",
    vatNotSet: "VAT on orders: rate not set yet. Orders show the total before tax.",
    vat: "VAT on orders: {materials} on materials, {delivery} on delivery.",
    vatPart: "not set",
    vatMaterials: "VAT on materials (%)",
    vatDelivery: "VAT on delivery (%)",
    vatHint:
      "Ask your accountant for both rates and write them here. The app does not know them. Leave empty until you have them. Orders already sent do not change.",
    vatInvalid: "Write each VAT rate as a number from 0 to 100, or leave it empty.",
  },
  suppliers: {
    title: "Suppliers",
    empty: "No suppliers yet. Add the first one your company buys from.",
    none: "No supplier matches.",
    find: "Find a supplier by name or what they sell",
    add: "Add supplier",
    addTitle: "New supplier",
    changeTitle: "Change supplier",
    edit: "Change",
    name: "Name",
    sells: "What they sell",
    sellsHint: "For example: steel bars, cement",
    contactName: "Contact person",
    phone: "Phone",
    email: "Email",
    paymentDays: "Days to pay after the bill",
    tax: "Tax registration number",
    notes: "Notes",
    active: "We buy from this supplier",
    inactive: "Not used now",
    payIn: "Days to pay: {n}",
    save: "Save supplier",
    invalid: "Write the supplier's name, a correct email, and days to pay from 0 to 365.",
  },
  contracts: {
    title: "Requests to buy",
    empty: "You hold no Director or Buyer job on a contract with an open site.",
    waiting: "Waiting: {n}",
    approved: "Approved: {n}",
    none: "No requests yet",
    open: "Open requests to buy",
    openPrices: "Open prices",
  },
  saving: "Saving…",
  cancel: "Go back",
  saved: "Saved.",
  errors: {
    conflict: "Someone else changed this. The page is now up to date; try again.",
    duplicate: "A supplier with this name is already on the list.",
    invalid: "Some values are not allowed. Check them and try again.",
    forbidden: "Your job does not allow this step.",
    failed: "That did not work. Try again in a moment.",
  },
};

const ar: typeof en = {
  pageTitle: "المشتريات",
  intro: "موردو شركتك وقواعد الشراء. لا تستطيع أي شركة أخرى رؤية هذه الصفحة.",
  notAllowed: "صفحة المشتريات لمدير المقاول ومسؤول المشتريات في عقد أُرسي على شركتك.",
  loadFailed: "تعذّر تحميل المشتريات. أعد تحميل الصفحة بعد قليل.",
  goHome: "اذهب إلى الرئيسية",
  rules: {
    title: "قواعد الشراء",
    noLimit: "يعتمد مدير المقاول كل أمر شراء. لم يُحدد سقف لمسؤول المشتريات.",
    limit: "يستطيع مسؤول المشتريات الشراء حتى {amount} دون الرجوع إلى مدير المقاول.",
    ask: "عدد الموردين الذين يُطلب منهم السعر فوق هذا السقف: {n}، أو أقل مع كتابة السبب.",
    askNoLimit: "عدد الموردين الذين يُطلب منهم السعر: {n}، أو أقل مع كتابة السبب.",
    later: "تُطبَّق هذه القواعد عند اختيار عرض في صفحة أسعار الموردين الخاصة بالعقد. ولا تؤثر على طلبات الشراء.",
    change: "غيّر القواعد",
    onlyDirector: "مدير المقاول فقط يستطيع تغيير هذه القواعد.",
    limitLabel: "سقف مسؤول المشتريات ({currency})",
    limitHint: "اتركه فارغًا إذا كان مدير المقاول يعتمد كل أمر شراء.",
    askLabel: "عدد الموردين الذين يُطلب منهم السعر",
    save: "احفظ القواعد",
    invalid: "اكتب السقف كمبلغ أكبر من صفر أو اتركه فارغًا. وعدد الموردين من 1 إلى 10.",
    vatNotSet: "ضريبة القيمة المضافة على أوامر الشراء: النسبة لم تُحدد بعد. تعرض الأوامر الإجمالي قبل الضريبة.",
    vat: "ضريبة القيمة المضافة على أوامر الشراء: {materials} على المواد، و{delivery} على النقل.",
    vatPart: "لم تُحدد",
    vatMaterials: "ضريبة القيمة المضافة على المواد (%)",
    vatDelivery: "ضريبة القيمة المضافة على النقل (%)",
    vatHint:
      "اسأل محاسبك عن النسبتين واكتبهما هنا، فالتطبيق لا يعرفهما. اتركهما فارغتين حتى تحصل عليهما. ولا تتغير الأوامر التي أُرسلت من قبل.",
    vatInvalid: "اكتب كل نسبة كرقم من 0 إلى 100، أو اتركها فارغة.",
  },
  suppliers: {
    title: "الموردون",
    empty: "لا يوجد موردون بعد. أضف أول مورد تشتري منه شركتك.",
    none: "لا يوجد مورد مطابق.",
    find: "ابحث عن مورد بالاسم أو بما يبيعه",
    add: "أضف موردًا",
    addTitle: "مورد جديد",
    changeTitle: "تعديل المورد",
    edit: "تعديل",
    name: "الاسم",
    sells: "ماذا يبيع",
    sellsHint: "مثال: حديد تسليح، أسمنت",
    contactName: "الشخص المسؤول",
    phone: "الهاتف",
    email: "البريد الإلكتروني",
    paymentDays: "عدد أيام السداد بعد الفاتورة",
    tax: "رقم التسجيل الضريبي",
    notes: "ملاحظات",
    active: "نشتري من هذا المورد",
    inactive: "غير مستخدم حاليًا",
    payIn: "أيام السداد: {n}",
    save: "احفظ المورد",
    invalid: "اكتب اسم المورد وبريدًا إلكترونيًا صحيحًا، وأيام السداد من 0 إلى 365.",
  },
  contracts: {
    title: "طلبات الشراء",
    empty: "ليست لديك وظيفة مدير المقاول أو مسؤول المشتريات في عقد مفتوح موقعه.",
    waiting: "بالانتظار: {n}",
    approved: "معتمدة: {n}",
    none: "لا توجد طلبات بعد",
    open: "افتح طلبات الشراء",
    openPrices: "افتح الأسعار",
  },
  saving: "جارٍ الحفظ…",
  cancel: "رجوع",
  saved: "تم الحفظ.",
  errors: {
    conflict: "غيّر شخص آخر هذه البيانات. الصفحة محدّثة الآن؛ حاول مرة أخرى.",
    duplicate: "يوجد مورد بهذا الاسم في القائمة.",
    invalid: "بعض القيم غير مسموح بها. راجعها وحاول مرة أخرى.",
    forbidden: "وظيفتك لا تسمح بهذه الخطوة.",
    failed: "لم ينجح ذلك. حاول مرة أخرى بعد قليل.",
  },
};

export const purchasingCopy: Record<DashboardLocale, typeof en> = { en, ar };
export type PurchasingCopy = typeof en;

export function purchasingError(status: number, code: string | undefined, copy: PurchasingCopy) {
  if (code === "DUPLICATE_NAME") return copy.errors.duplicate;
  if (status === 409) return copy.errors.conflict;
  if (status === 403 || status === 404) return copy.errors.forbidden;
  if (status === 422) return copy.errors.invalid;
  return copy.errors.failed;
}
