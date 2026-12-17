import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

/** Owner decision 17 Dec 2026: every blocked action says why, links to the fix, or tells who can fix it. */
export const blockerHelpCopy: Record<
  DashboardLocale,
  {
    title: string;
    fixIt: string;
    onlyThey: string;
    told: string;
    willTell: string;
    noFixer: string;
    checking: string;
    and: string;
    scheduled: string;
    urgentButton: string;
    urgentSending: string;
    urgentSent: string;
  }
> = {
  en: {
    title: "Why you can't do this yet",
    fixIt: "Fix it",
    onlyThey: "Only {names} can fix this.",
    told: "{names} told at {time}. They get one reminder a day.",
    willTell: "They are told when you press the action.",
    noFixer: "Nobody on this project has the role that can fix this yet. Ask your company admin to give someone that role.",
    checking: "Checking who can fix this…",
    and: " and ",
    scheduled: "It is outside working hours (Sun–Thu, 08:00–17:00), so {names} will be told on {time}.",
    urgentButton: "Urgent — alert now",
    urgentSending: "Sending…",
    urgentSent: "Urgent alert sent to {names} at {time}, and posted in the team chat where there is one.",
  },
  ar: {
    title: "لماذا لا يمكنك تنفيذ هذا بعد",
    fixIt: "عالِجه الآن",
    onlyThey: "لا يستطيع معالجة هذا إلا {names}.",
    told: "تم تنبيه {names} الساعة {time}. يصلهم تذكير واحد في اليوم.",
    willTell: "يتم تنبيههم عند ضغطك على الإجراء.",
    noFixer: "لا يوجد في هذا المشروع من يملك الدور الذي يعالج هذا بعد. اطلب من مسؤول شركتك منح هذا الدور لأحد الأشخاص.",
    checking: "جارٍ التحقق ممن يستطيع المعالجة…",
    and: " و",
    scheduled: "نحن خارج ساعات العمل (الأحد–الخميس، 08:00–17:00)، لذلك سيتم تنبيه {names} يوم {time}.",
    urgentButton: "عاجل — نبّه الآن",
    urgentSending: "جارٍ الإرسال…",
    urgentSent: "أُرسل تنبيه عاجل إلى {names} الساعة {time}، ونُشر في دردشة الفريق إن وُجدت.",
  },
};
