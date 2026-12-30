import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { formatProjectDateTime } from "@/lib/i18n/project-date";

/** Wording for offline saving on the Site page (spec 347), English and Arabic. */
export const siteOutboxCopy = {
  en: {
    keptOnPhone: "No signal. Saved on this phone; it will be sent by itself when there is signal.",
    couldNotKeep: "No signal, and this phone could not keep the request. Try again when you have signal.",
    optionsFromPhone: "No signal: these choices are the copy kept on this phone at {when}.",
    listFromPhone: "No signal: showing the copy kept on this phone at {when}. It may be out of date.",
    savedOnSiteRecord: "Saved on site at {saved} with no signal; arrived {arrived} (the official time).",
    drawings: {
      title: "Drawings on this phone",
      description:
        "Current field drawings kept on this phone so they open without signal. Older revisions are removed automatically.",
      keep: "Keep current drawings on this phone",
      update: "Update drawings on this phone",
      keeping: "Saving drawings on this phone ({done} of {total})…",
      kept: "{count} current drawing(s) kept on this phone.",
      failed: "Could not keep the drawings on this phone (no signal or not enough space). Try again.",
      open: "Download",
      savedAt: "Kept {when} · {size}",
      none: "No drawings kept on this phone yet. Keep them from the contract handover page while you have signal.",
    },
    title: "Waiting to send",
    description:
      "Site work saved on this phone. It is sent by itself when there is signal; the server's arrival time is the official time.",
    savedOnSite: "Saved on site at {when}",
    kinds: {
      "inspection-request": "Inspection request",
      "ncr-raise": "New NCR",
      "ncr-response": "NCR response",
      "daily-report": "Daily report",
      "material-request": "Request to buy",
      "purchase-delivery": "Delivery on an order",
      "stock-receive": "Delivery to the store",
      "stock-give": "Material given out",
      "stock-ask": "Request for material",
      "stock-confirm": "Material received on site",
      "stock-return": "Leftovers back in the store",
      "stock-send": "Material sent to another store",
      "stock-arrive": "Material that arrived",
      "stock-count": "Store count",
      "stock-waste": "Waste",
      "machine-breakdown": "Stopped machine",
      attendance: "Attendance",
      workers: "Daily workers",
      "petty-receipt": "Petty cash receipt",
      "petty-request": "Request for petty cash",
    } as Record<string, string>,
    status: {
      waiting: "Waiting for signal",
      server: "Server busy, will try again",
      "needs-sign-in": "Sign in again to send",
      refused: "Not accepted, kept as a draft",
    },
    reasons: {
      access: "You no longer have access to send this on this contract.",
      changed:
        "Something changed since it was saved (for example a newer drawing). Fill in the form again with the current details.",
      rejected: "The server did not accept it.",
      unexpected: "The server's answer was not as expected. Fill in the form again.",
    },
    sendNow: "Send now",
    tryAgain: "Try again",
    remove: "Remove",
    confirmRemove: "Remove for good",
    cancel: "Keep",
    removeWarning: "This deletes it from the phone. It was never sent.",
    wipeWarning: "This phone has not reached the server for a while. Unsent work is deleted after {days} more day(s).",
  },
  ar: {
    keptOnPhone: "لا توجد إشارة. حُفظ على هذا الهاتف وسيُرسل تلقائياً عند عودة الإشارة.",
    couldNotKeep: "لا توجد إشارة، وتعذّر حفظ الطلب على هذا الهاتف. حاول مرة أخرى عند توفر الإشارة.",
    optionsFromPhone: "لا توجد إشارة: هذه الخيارات من النسخة المحفوظة على الهاتف بتاريخ {when}.",
    listFromPhone: "لا توجد إشارة: تُعرض النسخة المحفوظة على الهاتف بتاريخ {when}، وقد لا تكون محدّثة.",
    savedOnSiteRecord: "حُفظ في الموقع {saved} دون إشارة؛ ووصل {arrived} (الوقت الرسمي).",
    drawings: {
      title: "الرسومات على هذا الهاتف",
      description: "رسومات الموقع الحالية محفوظة على هذا الهاتف لتُفتح دون إشارة. تُحذف الإصدارات الأقدم تلقائياً.",
      keep: "احفظ الرسومات الحالية على هذا الهاتف",
      update: "حدّث الرسومات على هذا الهاتف",
      keeping: "جارٍ حفظ الرسومات على الهاتف ({done} من {total})…",
      kept: "حُفظ {count} رسم حالي على هذا الهاتف.",
      failed: "تعذّر حفظ الرسومات على الهاتف (لا توجد إشارة أو المساحة غير كافية). حاول مرة أخرى.",
      open: "تنزيل",
      savedAt: "حُفظ {when} · {size}",
      none: "لا توجد رسومات محفوظة على هذا الهاتف بعد. احفظها من صفحة تسليم العقد عند توفر الإشارة.",
    },
    title: "بانتظار الإرسال",
    description:
      "أعمال موقع محفوظة على هذا الهاتف، تُرسل تلقائياً عند توفر الإشارة؛ ووقت وصولها إلى الخادم هو الوقت الرسمي.",
    savedOnSite: "حُفظ في الموقع بتاريخ {when}",
    kinds: {
      "inspection-request": "طلب فحص",
      "ncr-raise": "تقرير عدم مطابقة جديد",
      "ncr-response": "رد على تقرير عدم مطابقة",
      "daily-report": "تقرير يومي",
      "material-request": "طلب شراء",
      "purchase-delivery": "توريد على أمر شراء",
      "stock-receive": "توريد إلى المخزن",
      "stock-give": "مادة مصروفة",
      "stock-ask": "طلب مادة",
      "stock-confirm": "تأكيد استلام مادة",
      "stock-return": "مادة راجعة إلى المخزن",
      "stock-send": "مادة مرسلة إلى مخزن آخر",
      "stock-arrive": "مادة وصلت إلى المخزن",
      "stock-count": "جرد المخزن",
      "stock-waste": "هالك",
      "machine-breakdown": "معدة متوقفة",
      attendance: "الحضور",
      workers: "عمال اليومية",
      "petty-receipt": "إيصال عهدة",
      "petty-request": "طلب نقدية للعهدة",
    } as Record<string, string>,
    status: {
      waiting: "بانتظار الإشارة",
      server: "الخادم مشغول، ستُعاد المحاولة",
      "needs-sign-in": "سجّل الدخول مجدداً للإرسال",
      refused: "لم يُقبل، محفوظ كمسودة",
    },
    reasons: {
      access: "لم تعد لديك صلاحية إرسال هذا على هذا العقد.",
      changed: "تغيّر شيء منذ الحفظ (مثل إصدار أحدث للرسم). املأ النموذج مجدداً بالبيانات الحالية.",
      rejected: "لم يقبله الخادم.",
      unexpected: "جاء رد الخادم على غير المتوقع. املأ النموذج مجدداً.",
    },
    sendNow: "أرسل الآن",
    tryAgain: "أعد المحاولة",
    remove: "حذف",
    confirmRemove: "احذف نهائياً",
    cancel: "إبقاء",
    removeWarning: "سيُحذف من الهاتف، ولم يُرسل أبداً.",
    wipeWarning: "لم يتصل هذا الهاتف بالخادم منذ مدة. تُحذف الأعمال غير المرسلة بعد {days} يوم.",
  },
} as const;

export type SavedOnSite = { savedOnSiteAt: string; arrivedAt: string };

/** Spec 347 phase 5: "saved on site at" beside the server's official arrival time. Usable on server and client pages. */
export function savedOnSiteText(time: SavedOnSite, locale: DashboardLocale, timeZone: string) {
  return siteOutboxCopy[locale].savedOnSiteRecord
    .replace("{saved}", formatProjectDateTime(time.savedOnSiteAt, locale, timeZone))
    .replace("{arrived}", formatProjectDateTime(time.arrivedAt, locale, timeZone));
}
