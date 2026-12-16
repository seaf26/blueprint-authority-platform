// Owner request 16 Dec 2026: one "Upload a drawing" form on the Design page. The file is chosen first, then the
// drawing details; one press registers the drawing, reserves its revision and uploads the file.
import type { DashboardLocale } from "./dashboard-locale";

const en = {
  headerButton: "Upload a drawing",
  title: "Upload a drawing",
  intro:
    "Choose the drawing file, check the details, then press Upload. The drawing is added to the register with its first revision.",
  open: "Start",
  close: "Close",
  fileTitle: "Drawing file",
  fileDrop: "Drop the file here or click to choose",
  fileTypes: "DWG or DXF preferred (opens in the drawing viewer). PDF also accepted.",
  fileChange: "Choose another file",
  fileMissing: "Choose the drawing file first.",
  detailsTitle: "Drawing details",
  filledFromName: "Filled in from the file name. Check before uploading.",
  revisionCode: "Revision",
  revisionHint: "First issue is usually P01.",
  drawingTypes: {
    Plan: "Plan",
    Section: "Section",
    Elevation: "Elevation",
    Detail: "Detail",
    Schedule: "Schedule",
    Layout: "Layout",
    Diagram: "Diagram",
  },
  chooseType: "Choose a type",
  moreDetails: "More sheet details (optional)",
  submit: "Upload drawing",
  stepRegister: "Adding {number} to the register…",
  stepReserve: "Reserving revision {code}…",
  stepUpload: "Uploading {file}…",
  doneTitle: "{number} {code} uploaded",
  doneBody: 'Next: open the drawing and press "Submit revision for review".',
  openDrawing: "Open drawing",
  another: "Upload another drawing",
  retry: "Try again",
  stoppedAfterRegister: "{number} is in the register, but the upload did not finish.",
  openToFinish: "Open the drawing to finish",
  revisionDuplicate: "This revision code is already used for the drawing. Change it and try again.",
  uploadFailed: "The file could not be uploaded. Check your connection and try again.",
  uploadInvalid: "The file was refused. Check that it is a drawing file and try again.",
} as const;

type Copy = {
  readonly [K in keyof typeof en]: (typeof en)[K] extends string
    ? string
    : { readonly [T in keyof (typeof en)[K]]: string };
};

const ar: Copy = {
  headerButton: "رفع رسم",
  title: "رفع رسم",
  intro: "اختر ملف الرسم، وراجع البيانات، ثم اضغط رفع. يُضاف الرسم إلى السجل مع أول مراجعة له.",
  open: "ابدأ",
  close: "إغلاق",
  fileTitle: "ملف الرسم",
  fileDrop: "أسقط الملف هنا أو اضغط للاختيار",
  fileTypes: "يُفضّل DWG أو DXF (يُفتح في عارض الرسومات). ويُقبل PDF أيضًا.",
  fileChange: "اختر ملفًا آخر",
  fileMissing: "اختر ملف الرسم أولًا.",
  detailsTitle: "بيانات الرسم",
  filledFromName: "تمت التعبئة من اسم الملف. راجعها قبل الرفع.",
  revisionCode: "المراجعة",
  revisionHint: "الإصدار الأول عادةً P01.",
  drawingTypes: {
    Plan: "مسقط",
    Section: "قطاع",
    Elevation: "واجهة",
    Detail: "تفصيلة",
    Schedule: "جدول",
    Layout: "مخطط عام",
    Diagram: "رسم تخطيطي",
  },
  chooseType: "اختر النوع",
  moreDetails: "بيانات اللوحة الإضافية (اختياري)",
  submit: "رفع الرسم",
  stepRegister: "جارٍ إضافة {number} إلى السجل…",
  stepReserve: "جارٍ حجز المراجعة {code}…",
  stepUpload: "جارٍ رفع {file}…",
  doneTitle: "تم رفع {number} {code}",
  doneBody: "التالي: افتح الرسم واضغط «إرسال المراجعة للمراجعة الفنية».",
  openDrawing: "فتح الرسم",
  another: "رفع رسم آخر",
  retry: "حاول مرة أخرى",
  stoppedAfterRegister: "أُضيف {number} إلى السجل، لكن الرفع لم يكتمل.",
  openToFinish: "افتح الرسم لإكماله",
  revisionDuplicate: "رمز المراجعة مستخدم بالفعل لهذا الرسم. غيّره وحاول مرة أخرى.",
  uploadFailed: "تعذّر رفع الملف. تحقق من الاتصال وحاول مرة أخرى.",
  uploadInvalid: "رُفض الملف. تأكد أنه ملف رسم وحاول مرة أخرى.",
};

export const drawingUploadCopy: Record<DashboardLocale, Copy> = { en, ar };
export type DrawingUploadCopy = Copy;
export const DRAWING_TYPE_KEYS = Object.keys(en.drawingTypes) as (keyof typeof en.drawingTypes)[];
