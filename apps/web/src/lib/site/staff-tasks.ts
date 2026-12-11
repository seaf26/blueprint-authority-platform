import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

/** Staff tasks on a contract's site (owner decision 11 Dec 2026): shapes and words, English and Arabic. */

export type StaffTaskFile = {
  fileVersionId: string;
  kind: "brief" | "result";
  filename: string;
  by: string;
  addedAt: string;
};

export type StaffTask = {
  id: string;
  number: number;
  title: string;
  notes: string | null;
  dueDate: string | null;
  dueAt: string | null;
  late: boolean;
  link: { label: string; href: string } | null;
  status: "open" | "done" | "cancelled";
  assignee: { id: string; name: string };
  givenBy: { id: string; name: string };
  givenAt: string;
  doneAt: string | null;
  doneNote: string | null;
  recordVersion: number;
  isMine: boolean;
  canComplete: boolean;
  canReopen: boolean;
  canCancel: boolean;
  canChangeDue: boolean;
  canAddFile: boolean;
  files: StaffTaskFile[];
  history: { action: string; by: string; at: string }[];
};

export type StaffTaskList = {
  side: "contractor" | "consultant";
  canGive: boolean;
  today: string;
  timeZone: string;
  staff: { id: string; name: string }[];
  tasks: StaffTask[];
};

export function isStaffTaskList(value: unknown): value is StaffTaskList {
  if (value === null || typeof value !== "object") return false;
  const list = value as Partial<StaffTaskList>;
  return typeof list.canGive === "boolean" && Array.isArray(list.tasks) && Array.isArray(list.staff);
}

const en = {
  pageTitle: "Staff tasks",
  introManager:
    "Give tasks to your own site staff and see who did what. A request from the other side can be linked to a task.",
  introStaff: "Tasks your site manager gave you. Mark each one done when it is finished.",
  pickContract: "Open a contract's Site first, then come back to its staff tasks.",
  notStaff: "Staff tasks are for the site team of the contractor or the consultant on this contract.",
  loadFailed: "The tasks could not be loaded. Reload the page in a moment.",
  openSite: "Open Site",
  give: "Give a task",
  close: "Close",
  person: "Give to",
  pickPerson: "Choose a person",
  title: "Task",
  titleHint: "For example: prepare the method statement for ground floor columns.",
  notes: "Notes (optional)",
  due: "Due date (optional)",
  link: "Linked request (optional)",
  noLink: "No linked request",
  linkInspection: "Inspection request",
  linkNcr: "NCR",
  linkRfi: "RFI",
  file: "File to go with the task (optional)",
  send: "Give task",
  sending: "Saving…",
  given: "Task given.",
  filter: { open: "Open", done: "Done", cancelled: "Cancelled", all: "All" },
  empty: {
    open: "No open tasks.",
    done: "No finished tasks yet.",
    cancelled: "No cancelled tasks.",
    all: "No tasks yet.",
  },
  number: "Task {number}",
  to: "For {name}",
  from: "From {name}",
  dueOn: "Due {date}",
  late: "Late",
  status: { open: "Open", done: "Done", cancelled: "Cancelled" },
  doneOn: "Done {date}",
  doneNote: "Result",
  openLink: "Open {label}",
  filesBrief: "Files with the task",
  filesResult: "Files with the result",
  addFile: "Add file",
  uploading: "Uploading…",
  markDone: "Mark done",
  doneNoteLabel: "Short note on the result (optional)",
  confirmDone: "Save as done",
  reopen: "Reopen",
  cancelTask: "Cancel task",
  changeDue: "Change due date",
  saveDue: "Save date",
  history: "History",
  actions: {
    given: "Given",
    done: "Done",
    reopen: "Reopened",
    cancel: "Cancelled",
    due: "Due date changed",
    file: "File added",
  },
  conflict: "Someone changed this task. The list is now up to date; try again.",
  invalid: "Some values are not allowed. Check the task and try again.",
  forbidden: "You are not allowed to do this on the task.",
  failed: "That did not work. Try again in a moment.",
  fileInvalid: "Use a PDF, picture, Word, Excel or text file up to 20 MB.",
  fileLimit: "A task keeps up to 5 files on each side.",
};

const ar: typeof en = {
  pageTitle: "مهام الفريق",
  introManager: "أعطِ المهام لفريق الموقع في شركتك وتابع من أنجز ماذا. يمكن ربط طلب من الطرف الآخر بالمهمة.",
  introStaff: "المهام التي أعطاها لك مدير الموقع. علِّم كل مهمة منجزة عند الانتهاء منها.",
  pickContract: "افتح صفحة الموقع لأحد العقود أولًا، ثم عد إلى مهام فريقه.",
  notStaff: "مهام الفريق لفريق موقع المقاول أو الاستشاري في هذا العقد.",
  loadFailed: "تعذّر تحميل المهام. أعد تحميل الصفحة بعد قليل.",
  openSite: "افتح الموقع",
  give: "أعطِ مهمة",
  close: "إغلاق",
  person: "إلى",
  pickPerson: "اختر شخصًا",
  title: "المهمة",
  titleHint: "مثال: إعداد طريقة التنفيذ لأعمدة الدور الأرضي.",
  notes: "ملاحظات (اختياري)",
  due: "تاريخ الاستحقاق (اختياري)",
  link: "طلب مرتبط (اختياري)",
  noLink: "بدون طلب مرتبط",
  linkInspection: "طلب فحص",
  linkNcr: "تقرير عدم مطابقة",
  linkRfi: "استفسار فني",
  file: "ملف مع المهمة (اختياري)",
  send: "أعطِ المهمة",
  sending: "جارٍ الحفظ…",
  given: "تم إعطاء المهمة.",
  filter: { open: "مفتوحة", done: "منجزة", cancelled: "ملغاة", all: "الكل" },
  empty: {
    open: "لا توجد مهام مفتوحة.",
    done: "لا توجد مهام منجزة بعد.",
    cancelled: "لا توجد مهام ملغاة.",
    all: "لا توجد مهام بعد.",
  },
  number: "المهمة {number}",
  to: "إلى {name}",
  from: "من {name}",
  dueOn: "الاستحقاق {date}",
  late: "متأخرة",
  status: { open: "مفتوحة", done: "منجزة", cancelled: "ملغاة" },
  doneOn: "أُنجزت {date}",
  doneNote: "النتيجة",
  openLink: "افتح {label}",
  filesBrief: "ملفات مع المهمة",
  filesResult: "ملفات مع النتيجة",
  addFile: "أضف ملفًا",
  uploading: "جارٍ الرفع…",
  markDone: "علِّم كمنجزة",
  doneNoteLabel: "ملاحظة قصيرة عن النتيجة (اختياري)",
  confirmDone: "احفظ كمنجزة",
  reopen: "أعد الفتح",
  cancelTask: "ألغِ المهمة",
  changeDue: "غيّر تاريخ الاستحقاق",
  saveDue: "احفظ التاريخ",
  history: "السجل",
  actions: {
    given: "أُعطيت",
    done: "أُنجزت",
    reopen: "أُعيد فتحها",
    cancel: "أُلغيت",
    due: "تغيّر تاريخ الاستحقاق",
    file: "أُضيف ملف",
  },
  conflict: "غيّر أحدهم هذه المهمة. القائمة محدّثة الآن؛ حاول مرة أخرى.",
  invalid: "بعض القيم غير مسموح بها. راجع المهمة وحاول مرة أخرى.",
  forbidden: "غير مسموح لك بهذا الإجراء على المهمة.",
  failed: "لم ينجح ذلك. حاول مرة أخرى بعد قليل.",
  fileInvalid: "استخدم ملف PDF أو صورة أو Word أو Excel أو نصًا حتى 20 ميغابايت.",
  fileLimit: "تحتفظ المهمة بخمسة ملفات كحد أقصى لكل طرف.",
};

export const staffTasksCopy: Record<DashboardLocale, typeof en> = { en, ar };
export type StaffTasksCopy = typeof en;
