import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

/** Section titles and guidance for the technical bid review page (owner request 19 Dec 2026). */
export const technicalReviewLayoutCopy: Record<
  DashboardLocale,
  {
    stepsLabel: string;
    steps: readonly string[];
    summaryLabel: string;
    progressLabel: string;
    progress: string;
    readTitle: string;
    readHint: string;
    scoreTitle: string;
    scoreHint: string;
    askTitle: string;
    askCount: string;
    askNone: string;
    signedOut: string;
  }
> = {
  en: {
    stepsLabel: "How to review a bid",
    steps: ["Choose a bid", "Read its files", "Score each criterion", "Save your assessment"],
    summaryLabel: "Your assessment of this bid",
    progressLabel: "Criteria scored",
    progress: "{complete} of {total} criteria scored",
    readTitle: "1. Read the bid",
    readHint: "The technical proposal and the CV of each proposed team member.",
    scoreTitle: "2. Score each criterion",
    scoreHint: "Choose a criterion, give a score within its range and a short reason. Your scores are private to you.",
    askTitle: "Ask the bidder a question",
    askCount: "{count} asked",
    askNone: "No questions asked about this bid yet.",
    signedOut:
      "You are no longer signed in, so this was not saved. This happens when another account signs in on this browser. Sign in again and save.",
  },
  ar: {
    stepsLabel: "طريقة مراجعة العطاء",
    steps: ["اختر العطاء", "اقرأ ملفاته", "قيّم كل معيار", "احفظ تقييمك"],
    summaryLabel: "تقييمك لهذا العطاء",
    progressLabel: "المعايير التي قُيّمت",
    progress: "قُيّم {complete} من {total} معايير",
    readTitle: "١. اقرأ العطاء",
    readHint: "العرض الفني والسيرة الذاتية لكل عضو في الفريق المقترح.",
    scoreTitle: "٢. قيّم كل معيار",
    scoreHint: "اختر معيارًا، وأعطه درجة ضمن مداه مع سبب قصير. درجاتك خاصة بك.",
    askTitle: "اسأل مقدّم العطاء",
    askCount: "أسئلة: {count}",
    askNone: "لم تُطرح أسئلة عن هذا العطاء بعد.",
    signedOut:
      "لم تعد مسجّل الدخول، لذلك لم يُحفظ. يحدث هذا عند دخول حساب آخر على هذا المتصفح. سجّل الدخول مرة أخرى ثم احفظ.",
  },
};
