import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

/** Owner request 16 Dec 2026: green confirmation after the owner's document controller records receipt. */
export const receiptSuccessCopy: Record<
  DashboardLocale,
  { title: string; body: string; bodyNoNames: string; close: string }
> = {
  en: {
    title: "{number} received",
    body: "Receipt is recorded and the package is now under review. Sent for technical review to {names}, who will find it in their review queue.",
    bodyNoNames: "Receipt is recorded and the package is now under review.",
    close: "Close",
  },
  ar: {
    title: "تم استلام {number}",
    body: "تم تسجيل الاستلام والحزمة الآن قيد المراجعة. أُرسلت للمراجعة الفنية إلى {names}، وتظهر الآن في قائمة المراجعة.",
    bodyNoNames: "تم تسجيل الاستلام والحزمة الآن قيد المراجعة.",
    close: "إغلاق",
  },
};
