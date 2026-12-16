import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

/** Owner request 17 Dec 2026: each freeze blocker says why it holds the package, who acts, and links to it. */
export const freezeBlockerCopy: Record<
  DashboardLocale,
  {
    title: string;
    intro: string;
    waitingCeo: string;
    notSubmitted: string;
    rejected: string;
    inReview: string;
    majorComment: string;
    openDrawing: string;
    openComment: string;
  }
> = {
  en: {
    title: "Why {discipline} won't freeze",
    intro: "Every drawing in the package must be approved and every Major comment closed. Fix these, then press Freeze package again:",
    waitingCeo: "Waiting for the CEO's decision. The owner's CEO approves it on the drawing page.",
    notSubmitted: "Its latest revision is not submitted yet. The designer submits it for review.",
    rejected: "Its latest revision was rejected. The designer uploads a corrected revision.",
    inReview: "Its latest revision is still in the owner's technical review.",
    majorComment: "A Major comment on it is still {status}. It must be closed first.",
    openDrawing: "Open the drawing",
    openComment: "Open the comment",
  },
  ar: {
    title: "لماذا لا يمكن تجميد {discipline}",
    intro: "يجب اعتماد كل لوحة في الحزمة وإغلاق كل ملاحظة رئيسية. عالج ما يلي ثم اضغط تجميد الحزمة مرة أخرى:",
    waitingCeo: "بانتظار قرار الرئيس التنفيذي. يعتمدها الرئيس التنفيذي لدى المالك من صفحة اللوحة.",
    notSubmitted: "أحدث مراجعة لها لم تُقدَّم بعد. يقدّمها المصمم للمراجعة.",
    rejected: "رُفضت أحدث مراجعة لها. يرفع المصمم مراجعة مصححة.",
    inReview: "أحدث مراجعة لها ما زالت في المراجعة الفنية لدى المالك.",
    majorComment: "هناك ملاحظة رئيسية عليها ما زالت {status}. يجب إغلاقها أولاً.",
    openDrawing: "فتح اللوحة",
    openComment: "فتح الملاحظة",
  },
};
