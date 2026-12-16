// Owner decision 16 Dec 2026: edit a drawing; deleting one needs the consultant project director's approval.
import type { DashboardLocale } from "./dashboard-locale";

const en = {
  edit: "Edit drawing",
  editTitle: "Edit drawing details",
  editHint: "The discipline cannot change. Each change is recorded.",
  number: "Drawing number",
  title: "Drawing title",
  type: "Drawing type",
  scale: "Scale (optional)",
  sheetSize: "Sheet size (optional)",
  save: "Save changes",
  saving: "Saving…",
  saved: "Drawing details saved.",
  cancel: "Cancel",
  delete: "Delete drawing",
  deleteTitle: "Delete this drawing?",
  deleteAskHint:
    "Your Consultant Project Director must approve the delete. Until then the drawing stays in the register. A deleted drawing is hidden but kept in the history.",
  deleteDirectHint:
    "You are the Consultant Project Director, so the drawing is deleted at once. It stays in the history.",
  reason: "Reason",
  reasonPlaceholder: "For example: registered twice by mistake",
  sendRequest: "Ask to delete",
  deleteNow: "Delete now",
  sending: "Sending…",
  requested: "Delete request sent to the Consultant Project Director.",
  waiting: "Delete requested by {name} — waiting for the Consultant Project Director.",
  deletedGoBack: "Drawing deleted. Returning to the register…",
  locked: {
    approved:
      "This drawing has an approved revision, so it can no longer be edited or deleted. Upload a new revision instead.",
    frozen: "This discipline is frozen, so its drawings cannot change.",
    transmitted:
      "This drawing was sent in a transmittal, so it cannot be deleted. It can still be edited until approved.",
    removed: "This drawing was deleted.",
  },
  panelTitle: "Delete requests",
  panelDirector:
    "Designers asked to delete these drawings. Approve to hide the drawing (kept in history) or reject to keep it.",
  panelOwn: "Your delete requests waiting for the Consultant Project Director.",
  requestedBy: "Asked by {name} · {reason}",
  approve: "Approve delete",
  reject: "Keep drawing",
  approved: "{number} deleted.",
  rejected: "Request rejected. {number} stays.",
  errors: {
    DRAWING_NUMBER_ALREADY_EXISTS: "Another drawing in this project already uses this number.",
    STALE_RECORD_VERSION: "Someone changed this drawing just now. Refresh the page and try again.",
    DRAWING_APPROVED: "This drawing has an approved revision, so it can no longer be changed or deleted.",
    DRAWING_TRANSMITTED: "This drawing was sent in a transmittal, so it cannot be deleted.",
    DISCIPLINE_FROZEN: "This discipline is frozen, so its drawings cannot change.",
    NO_REMOVAL_REQUEST: "This request was already handled. Refresh the page.",
    FORBIDDEN: "Your project role does not allow this.",
    generic: "That did not work. Check your connection and try again.",
  },
} as const;

type Shape<T> = { readonly [K in keyof T]: T[K] extends string ? string : Shape<T[K]> };
export type DrawingManageCopy = Shape<typeof en>;

const ar: DrawingManageCopy = {
  edit: "تعديل الرسم",
  editTitle: "تعديل بيانات الرسم",
  editHint: "لا يمكن تغيير التخصص. يُسجَّل كل تعديل.",
  number: "رقم الرسم",
  title: "عنوان الرسم",
  type: "نوع الرسم",
  scale: "المقياس (اختياري)",
  sheetSize: "مقاس اللوحة (اختياري)",
  save: "حفظ التعديلات",
  saving: "جارٍ الحفظ…",
  saved: "تم حفظ بيانات الرسم.",
  cancel: "إلغاء",
  delete: "حذف الرسم",
  deleteTitle: "حذف هذا الرسم؟",
  deleteAskHint:
    "يجب أن يوافق مدير المشروع الاستشاري على الحذف. حتى ذلك الحين يبقى الرسم في السجل. الرسم المحذوف يُخفى لكنه يبقى في السجل التاريخي.",
  deleteDirectHint: "أنت مدير المشروع الاستشاري، لذلك يُحذف الرسم فورًا. ويبقى في السجل التاريخي.",
  reason: "السبب",
  reasonPlaceholder: "مثال: سُجّل مرتين بالخطأ",
  sendRequest: "طلب الحذف",
  deleteNow: "احذف الآن",
  sending: "جارٍ الإرسال…",
  requested: "أُرسل طلب الحذف إلى مدير المشروع الاستشاري.",
  waiting: "طلب {name} حذف الرسم — بانتظار مدير المشروع الاستشاري.",
  deletedGoBack: "تم حذف الرسم. جارٍ العودة إلى السجل…",
  locked: {
    approved: "لهذا الرسم مراجعة معتمدة، فلا يمكن تعديله أو حذفه. ارفع مراجعة جديدة بدلًا من ذلك.",
    frozen: "هذا التخصص مجمّد، فلا يمكن تغيير رسوماته.",
    transmitted: "أُرسل هذا الرسم في خطاب إرسال، فلا يمكن حذفه. ويمكن تعديله حتى يُعتمد.",
    removed: "تم حذف هذا الرسم.",
  },
  panelTitle: "طلبات الحذف",
  panelDirector: "طلب المصممون حذف هذه الرسومات. وافق لإخفاء الرسم (يبقى في السجل التاريخي) أو ارفض للإبقاء عليه.",
  panelOwn: "طلبات الحذف الخاصة بك بانتظار مدير المشروع الاستشاري.",
  requestedBy: "طلبه {name} · {reason}",
  approve: "الموافقة على الحذف",
  reject: "الإبقاء على الرسم",
  approved: "تم حذف {number}.",
  rejected: "رُفض الطلب. يبقى {number}.",
  errors: {
    DRAWING_NUMBER_ALREADY_EXISTS: "رقم الرسم مستخدم لرسم آخر في هذا المشروع.",
    STALE_RECORD_VERSION: "عدّل شخص آخر هذا الرسم للتو. حدّث الصفحة وحاول مرة أخرى.",
    DRAWING_APPROVED: "لهذا الرسم مراجعة معتمدة، فلا يمكن تغييره أو حذفه.",
    DRAWING_TRANSMITTED: "أُرسل هذا الرسم في خطاب إرسال، فلا يمكن حذفه.",
    DISCIPLINE_FROZEN: "هذا التخصص مجمّد، فلا يمكن تغيير رسوماته.",
    NO_REMOVAL_REQUEST: "تمت معالجة هذا الطلب بالفعل. حدّث الصفحة.",
    FORBIDDEN: "دورك في المشروع لا يسمح بذلك.",
    generic: "لم تنجح العملية. تحقق من الاتصال وحاول مرة أخرى.",
  },
};

export const drawingManageCopy: Record<DashboardLocale, DrawingManageCopy> = { en, ar };

export function drawingManageError(copy: DrawingManageCopy, code: unknown): string {
  return typeof code === "string" && code in copy.errors
    ? copy.errors[code as keyof DrawingManageCopy["errors"]]
    : copy.errors.generic;
}
