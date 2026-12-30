import type { DashboardLocale } from "./dashboard-locale";

const en = {
  title: "Create a site record",
  hint: "Pick what you want to create. Only the forms your role can use are shown.",
  none: "Your role has no site records to create on this contract.",
  close: "Close form",
  forms: {
    "site-contractor-drawing-form": "Shop drawing",
    "site-inspection-request": "Inspection request",
    "site-rfi-form": "Question (RFI)",
    "site-daily-progress-report": "Daily report",
    "site-machine-breakdown": "A machine has stopped",
    "site-meeting-minutes": "Meeting minutes",
    "site-material-request": "Material request",
  },
};

export type SiteCreateCopy = typeof en;
export type SiteCreateFormId = keyof SiteCreateCopy["forms"];

export const siteCreateCopy: Record<DashboardLocale, SiteCreateCopy> = {
  en,
  ar: {
    title: "إنشاء سجل موقع",
    hint: "اختر ما تريد إنشاءه. تظهر فقط النماذج التي يتيحها دورك.",
    none: "لا توجد سجلات موقع يمكن لدورك إنشاؤها في هذا العقد.",
    close: "إغلاق النموذج",
    forms: {
      "site-contractor-drawing-form": "رسم تنفيذي",
      "site-inspection-request": "طلب فحص",
      "site-rfi-form": "طلب معلومات (RFI)",
      "site-daily-progress-report": "التقرير اليومي",
      "site-machine-breakdown": "توقفت معدة",
      "site-meeting-minutes": "محضر اجتماع",
      "site-material-request": "طلب مواد",
    },
  },
};
