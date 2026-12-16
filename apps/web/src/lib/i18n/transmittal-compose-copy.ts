import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

/** Owner requests 16 Dec 2026: the New transmittal button, a plainer three-step compose card and clear issue errors. */
export const transmittalComposeCopy: Record<
  DashboardLocale,
  {
    newTransmittal: string;
    stepDrawings: string;
    stepCoverLetter: string;
    stepIssue: string;
    coverLetterHint: string;
    coverLetterDone: string;
    issueReady: string;
    issueWaiting: string;
    gateUnconfigured: string;
    conceptRequired: string;
    issueDraftChanged: string;
    openConceptGate: string;
    openConceptApproval: string;
    openFullViewer: string;
  }
> = {
  en: {
    newTransmittal: "New transmittal",
    stepDrawings: "Drawings in this package",
    stepCoverLetter: "Cover letter",
    stepIssue: "Issue to the owner",
    coverLetterHint: "Upload the signed letter that goes with the package (PDF).",
    coverLetterDone: "Cover letter attached",
    issueReady:
      "Everything is ready. Issuing gives the package its number and sends it to the owner's document controller.",
    issueWaiting: "Attach the cover letter first.",
    gateUnconfigured:
      "Can't issue yet: the project's Architectural concept gate has not been chosen. The Consultant Project Director sets it on the Design page (Architectural concept gate card). Then press Issue again.",
    conceptRequired:
      "Can't issue yet: the latest architectural concept must be approved first. The Consultant Project Director approves it in the Concept approval box on the Design page.",
    issueDraftChanged: "This draft changed in another window. Refresh the page, then issue again.",
    openConceptGate: "Go to the concept gate setting",
    openConceptApproval: "Go to the concept approval",
    openFullViewer: "Open in full viewer",
  },
  ar: {
    newTransmittal: "إرسال مستندي جديد",
    stepDrawings: "الرسومات في هذه الحزمة",
    stepCoverLetter: "خطاب الإرسال",
    stepIssue: "الإصدار إلى المالك",
    coverLetterHint: "ارفع الخطاب الموقّع المرافق للحزمة (PDF).",
    coverLetterDone: "تم إرفاق خطاب الإرسال",
    issueReady: "كل شيء جاهز. الإصدار يمنح الحزمة رقمها ويرسلها إلى مراقب مستندات المالك.",
    issueWaiting: "أرفق خطاب الإرسال أولًا.",
    gateUnconfigured:
      "لا يمكن الإصدار بعد: لم يتم اختيار بوابة اعتماد الفكرة المعمارية للمشروع. يحددها مدير المشروع لدى الاستشاري في صفحة التصميم (بطاقة بوابة اعتماد الفكرة المعمارية)، ثم اضغط إصدار مرة أخرى.",
    conceptRequired:
      "لا يمكن الإصدار بعد: يجب اعتماد أحدث فكرة معمارية أولًا. يعتمدها مدير المشروع لدى الاستشاري من مربع اعتماد الفكرة في صفحة التصميم.",
    issueDraftChanged: "تغيّرت هذه المسودة في نافذة أخرى. حدّث الصفحة ثم أصدر مرة أخرى.",
    openConceptGate: "الانتقال إلى إعداد بوابة الفكرة",
    openConceptApproval: "الانتقال إلى اعتماد الفكرة",
    openFullViewer: "فتح في العارض الكامل",
  },
};
