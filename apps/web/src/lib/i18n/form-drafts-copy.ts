import type { DashboardLocale, DashboardLocaleCopy } from "./dashboard-locale";

/** Wording for kept form drafts and for "Where you left off" on Home (EN/AR, same shape). */
const en = {
  backTitle: "You have an unfinished draft",
  backNote: "Saved {when} on this device · {filled} of {total} fields filled",
  carryOn: "Carry on",
  startAgain: "Start again",
  savedAt: "Draft saved on this device · {time}",
  restored: "Your draft is back in the form. Check it before you send.",
  leftOff: {
    title: "Where you left off",
    empty: "Nothing unfinished. When you leave a form half filled, it waits for you here.",
    filled: "{filled} of {total} fields",
    saved: "saved {when}",
    discard: "Discard",
    discardLabel: "Discard the draft of {title}",
    note: "Drafts stay on this device only, for 7 days. Signing out clears them.",
    untitled: "Unfinished form",
  },
  brief: { draft: "You were writing {title} {when}. ", carryOn: "Carry on" },
};

const ar: DashboardLocaleCopy<typeof en> = {
  backTitle: "لديك مسودة غير مكتملة",
  backNote: "حُفظت {when} على هذا الجهاز · {filled} من {total} حقول مكتملة",
  carryOn: "أكمل",
  startAgain: "ابدأ من جديد",
  savedAt: "حُفظت المسودة على هذا الجهاز · {time}",
  restored: "عادت مسودتك إلى النموذج. راجعها قبل الإرسال.",
  leftOff: {
    title: "من حيث توقفت",
    empty: "لا يوجد عمل غير مكتمل. عندما تترك نموذجًا لم يكتمل، ينتظرك هنا.",
    filled: "{filled} من {total} حقول",
    saved: "حُفظت {when}",
    discard: "تجاهل",
    discardLabel: "تجاهل مسودة {title}",
    note: "تبقى المسودات على هذا الجهاز فقط لمدة ٧ أيام، ويحذفها تسجيل الخروج.",
    untitled: "نموذج غير مكتمل",
  },
  brief: { draft: "كنت تكتب {title} {when}. ", carryOn: "أكمل" },
};

export const formDraftsCopy: Record<DashboardLocale, typeof en> = { en, ar };

/** "5 minutes ago" / "منذ ٥ دقائق", from a saved time. */
export function relativeTime(savedAt: number, now: number, locale: DashboardLocale) {
  const format = new Intl.RelativeTimeFormat(locale === "ar" ? "ar-EG" : "en", { numeric: "auto" });
  const seconds = Math.round((savedAt - now) / 1000);
  if (Math.abs(seconds) < 60) return format.format(0, "minute");
  const minutes = Math.round(seconds / 60);
  if (Math.abs(minutes) < 60) return format.format(minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return format.format(hours, "hour");
  return format.format(Math.round(hours / 24), "day");
}
