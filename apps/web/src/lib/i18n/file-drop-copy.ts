import type { DashboardLocale } from "./dashboard-locale";

/** Words for the shared upload box (owner request 17 Dec 2026). */
export const fileDropCopy = {
  en: {
    dropOne: "Drop a file here or browse",
    dropMany: "Drop files here or browse",
    dropping: "Drop to add",
    allowed: "Allowed: {types}",
    anyType: "Any file type",
    chosenOne: "1 file chosen",
    chosenMany: "{count} files chosen",
    remove: "Remove {name}",
    removeAll: "Remove all",
    wrongType: "{name} is not an allowed file type.",
  },
  ar: {
    dropOne: "أفلت ملفًا هنا أو تصفّح",
    dropMany: "أفلت الملفات هنا أو تصفّح",
    dropping: "أفلت للإضافة",
    allowed: "المسموح: {types}",
    anyType: "أي نوع ملف",
    chosenOne: "تم اختيار ملف واحد",
    chosenMany: "تم اختيار {count} ملفات",
    remove: "إزالة {name}",
    removeAll: "إزالة الكل",
    wrongType: "{name} ليس من أنواع الملفات المسموحة.",
  },
} satisfies Record<DashboardLocale, Record<string, string>>;

export type FileDropCopy = (typeof fileDropCopy)["en"];
