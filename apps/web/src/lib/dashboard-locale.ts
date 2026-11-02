import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

const en = {
  invalidScopeTitle: "Select a contract",
  invalidScopeDetail: "Open this page with a permitted contractId from a project contract.",
  loadingTitle: "Loading site inspections",
  loadingDetail: "Checking your current contract access.",
  unavailableTitle: "Site inspections unavailable",
  unavailableDetail: "Your queue could not be loaded with your current access.",
  emptyTitle: "No open inspections",
  emptyDetail: "There are no current Site inspection requests you can claim.",
  title: "Site inspections",
  description: "Claim only inspections available to your current appointment and grant.",
  submitted: "Submitted",
  due: "Due",
  deadlineNotConfigured: "Deadline not configured",
  claiming: "Claiming…",
  claimInspection: "Claim inspection",
  viewDetails: "View details",
  claimSucceeded: "Inspection claimed. The queue has been refreshed.",
  claimForbidden: "Your current access does not allow this claim. The queue has been refreshed.",
  claimUnavailable: "This inspection is no longer available to claim. The queue has been refreshed.",
  claimFailed: "The claim was not confirmed. The queue has been refreshed; retry if it remains available.",
  claimInterrupted:
    "The claim result could not be confirmed. The queue has been refreshed; retry if it remains available.",
} as const;

type QueueMessages = { [Key in keyof typeof en]: string };

export const siteInspectionQueueMessages = {
  en,
  ar: {
    invalidScopeTitle: "اختر عقدًا",
    invalidScopeDetail: "افتح هذه الصفحة باستخدام contractId مسموح به من عقد المشروع.",
    loadingTitle: "جارٍ تحميل فحوصات الموقع",
    loadingDetail: "جارٍ التحقق من صلاحية الوصول الحالية إلى العقد.",
    unavailableTitle: "فحوصات الموقع غير متاحة",
    unavailableDetail: "تعذر تحميل قائمة الفحوصات بصلاحية الوصول الحالية.",
    emptyTitle: "لا توجد فحوصات مفتوحة",
    emptyDetail: "لا توجد حاليًا طلبات فحص موقع متاحة لك للمطالبة بها.",
    title: "فحوصات الموقع",
    description: "طالب فقط بالفحوصات المتاحة ضمن تكليفك وصلاحيتك الحالية.",
    submitted: "تاريخ الإرسال",
    due: "الموعد النهائي",
    deadlineNotConfigured: "لم يُحدد موعد نهائي",
    claiming: "جارٍ المطالبة…",
    claimInspection: "المطالبة بالفحص",
    viewDetails: "عرض التفاصيل",
    claimSucceeded: "تمت المطالبة بالفحص وتحديث القائمة.",
    claimForbidden: "صلاحيتك الحالية لا تسمح بهذه المطالبة. تم تحديث القائمة.",
    claimUnavailable: "لم يعد هذا الفحص متاحًا للمطالبة. تم تحديث القائمة.",
    claimFailed: "لم يتأكد إتمام المطالبة. تم تحديث القائمة؛ أعد المحاولة إذا ظل الفحص متاحًا.",
    claimInterrupted: "تعذر تأكيد نتيجة المطالبة. تم تحديث القائمة؛ أعد المحاولة إذا ظل الفحص متاحًا.",
  } satisfies QueueMessages,
} satisfies Record<DashboardLocale, QueueMessages>;
