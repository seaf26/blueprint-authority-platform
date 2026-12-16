import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

/**
 * Owner request 16 Dec 2026: the architectural concept box moves near the top of the Design page, says plainly
 * whose turn it is, and shows a clear result after Approve or Return. Arabic is typed from the English shape.
 */
const en = {
  statusWaiting: "Waiting for a decision",
  statusApproved: "Approved",
  statusReturned: "Returned for revision",
  statusNone: "No concept yet",
  yourTurn: "Your decision is needed",
  yourTurnHint:
    "Open the file, then approve it so architectural drawings can be sent to the owner, or return it if it needs changes.",
  waitingOther: "Waiting for the Consultant Project Director to approve or return it.",
  approvedNote: "Approved {date}. Architectural drawings can now go out to the owner in a transmittal.",
  returnedNote: "Returned for revision {date}. The architect uploads a new concept file below.",
  doneApproved: "Concept approved. Architectural drawings can now be sent to the owner in a transmittal.",
  doneReturned: "Concept returned for revision. The architect can now upload a new concept file.",
  confirmTitle: "Confirm your decision",
  confirmApprove: "Approve this exact concept file? The decision is recorded with your name and cannot be undone.",
  confirmReturn: "Return this concept for revision? The architect will need to upload a new file.",
  cancel: "Cancel",
  latest: "Latest submission",
  earlier: "Earlier submissions",
  submissionMeta: "Submission {number} · {date}",
  newSubmission: "Upload a new concept",
  closePreview: "Close preview",
};

export type ConceptReviewCopy = typeof en;

const ar: ConceptReviewCopy = {
  statusWaiting: "بانتظار القرار",
  statusApproved: "معتمدة",
  statusReturned: "معادة للتعديل",
  statusNone: "لا توجد فكرة بعد",
  yourTurn: "مطلوب قرارك",
  yourTurnHint: "افتح الملف، ثم اعتمده حتى يمكن إرسال اللوحات المعمارية إلى المالك، أو أعده إذا كان يحتاج تعديلًا.",
  waitingOther: "بانتظار مدير المشروع لدى الاستشاري لاعتمادها أو إعادتها.",
  approvedNote: "اعتُمدت في {date}. يمكن الآن إرسال اللوحات المعمارية إلى المالك في إرسال مستندي.",
  returnedNote: "أُعيدت للتعديل في {date}. يرفع المعماري ملف فكرة جديدًا بالأسفل.",
  doneApproved: "تم اعتماد الفكرة. يمكن الآن إرسال اللوحات المعمارية إلى المالك في إرسال مستندي.",
  doneReturned: "أُعيدت الفكرة للتعديل. يستطيع المعماري الآن رفع ملف فكرة جديد.",
  confirmTitle: "أكّد قرارك",
  confirmApprove: "اعتماد ملف الفكرة هذا بالتحديد؟ يُسجَّل القرار باسمك ولا يمكن التراجع عنه.",
  confirmReturn: "إعادة هذه الفكرة للتعديل؟ سيحتاج المعماري إلى رفع ملف جديد.",
  cancel: "إلغاء",
  latest: "آخر تقديم",
  earlier: "تقديمات سابقة",
  submissionMeta: "التقديم {number} · {date}",
  newSubmission: "رفع فكرة جديدة",
  closePreview: "إغلاق المعاينة",
};

export const conceptReviewCopy: Record<DashboardLocale, ConceptReviewCopy> = { en, ar };
