import type { DashboardLocale } from "./dashboard-locale";

const en = {
  button: "Create",
  title: "Create something new",
  projectGroup: "Projects",
  siteGroup: "Site",
  contractGroup: "Contract and payments",
  tenderGroup: "Tender",
  pickContract: "Choose a contract in the place bar to create site records.",
  items: {
    project: "New project",
    tender: "New tender",
    tenderQuestion: "Tender question",
    inspection: "Inspection request",
    rfi: "Question (RFI)",
    shopDrawing: "Shop drawing",
    dailyReport: "Daily report",
    meeting: "Meeting minutes",
    materialRequest: "Material request",
    siteForm: "Site form (NCR, permit…)",
    task: "Task for the team",
    risk: "Risk",
    change: "Change request",
    concrete: "Concrete pour",
    itp: "Inspection and test plan",
    payment: "Payment claim",
    programme: "Programme",
    handover: "Site handover file",
  },
};

export type QuickCreateCopy = typeof en;
export type QuickCreateItemId = keyof QuickCreateCopy["items"];

export const quickCreateCopy: Record<DashboardLocale, QuickCreateCopy> = {
  en,
  ar: {
    button: "إنشاء",
    title: "إنشاء جديد",
    projectGroup: "المشاريع",
    siteGroup: "الموقع",
    contractGroup: "العقد والمستخلصات",
    tenderGroup: "المناقصة",
    pickContract: "اختر عقدًا من شريط المكان لإنشاء سجلات الموقع.",
    items: {
      project: "مشروع جديد",
      tender: "مناقصة جديدة",
      tenderQuestion: "سؤال عن المناقصة",
      inspection: "طلب فحص",
      rfi: "طلب معلومات (RFI)",
      shopDrawing: "رسم تنفيذي",
      dailyReport: "التقرير اليومي",
      meeting: "محضر اجتماع",
      materialRequest: "طلب مواد",
      siteForm: "نموذج موقع (عدم مطابقة، تصريح…)",
      task: "مهمة للفريق",
      risk: "خطر",
      change: "طلب تغيير",
      concrete: "صبة خرسانة",
      itp: "خطة فحص واختبار",
      payment: "مستخلص",
      programme: "البرنامج الزمني",
      handover: "ملف استلام الموقع",
    },
  },
};
