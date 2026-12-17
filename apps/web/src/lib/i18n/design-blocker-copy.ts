import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

/**
 * Owner rule 17 Dec 2026: wherever a Design action is blocked, say why, give a button to fix it, or name who can.
 * Titles of the blocker boxes on the transmittal composer, drawing submit and revision sign-off. The reasons
 * themselves stay in their own copy files.
 */
export const designBlockerCopy: Record<
  DashboardLocale,
  {
    issueTitle: string;
    submitTitle: string;
    notSentTitle: string;
  }
> = {
  en: {
    issueTitle: "Why this package can't be issued yet",
    submitTitle: "Why this drawing can't be submitted yet",
    notSentTitle: "Not sent to the owner yet",
  },
  ar: {
    issueTitle: "لماذا لا يمكن إصدار هذه الحزمة بعد",
    submitTitle: "لماذا لا يمكن تقديم هذه اللوحة بعد",
    notSentTitle: "لم تُرسل إلى المالك بعد",
  },
};
