import type { DashboardLocale, DashboardLocaleCopy } from "./dashboard-locale";

/** Wording for the home screen each company type sees after sign-in (EN/AR). Arabic must keep the same shape as English. */
const en = {
  title: "Home",
  roleLabel: { owner: "Project owner", consultant: "Design consultant", contractor: "Contractor" },
  description: {
    owner: "Decisions and approvals waiting on you, and the projects you follow.",
    consultant: "Reviews and evaluations waiting on you, and the projects you work on.",
    contractor: "Tender deadlines and other items waiting on you, and your projects.",
  },
  tiles: {
    label: "Summary",
    waiting: { label: "Waiting for you", note: "Items that need your action." },
    late: { label: "Late or due soon", note: "Overdue, or due within three days." },
    projects: { label: "Projects", note: "Projects you can open." },
  },
  needs: {
    title: "Needs me now",
    emptyTitle: "Nothing is waiting for you",
    emptyDescription: "New items appear here as soon as someone needs your action.",
    emptyAction: "Open my projects",
    filterLabel: "Filter waiting items by kind",
    filterAll: "All",
    unavailable: "These items could not be loaded. Reload the page in a moment.",
    more: "and {count} more",
    open: "Open",
  },
  projects: {
    title: "My projects",
    all: "All projects",
    open: "Open project",
    facts: { site: "Site", floorArea: "Floor area", budget: "Budget", squareMetres: "{value} m²" },
    stage: "Stage",
    stageOf: "{step} of 5",
    stages: {
      design: "Design",
      tenderReady: "Ready for tender",
      contractDraft: "Contract being drafted",
      contractActive: "Contract signed",
      siteActive: "Site works",
    },
    empty: "No projects yet. A project appears here when your company is added to it.",
    more: "and {count} more projects",
  },
  groups: {
    tenderDeadlines: { title: "Tender deadlines", context: "Qualification due {date}" },
    openTenders: { title: "Tenders open to you", context: "Registration closes {date}" },
    evaluations: { title: "Tender evaluations", context: "Qualification due {date}" },
    technicalReviews: { title: "Technical reviews", context: "Qualification due {date}" },
    openings: { title: "Tender openings", context: "Opening {date}" },
    reviews: { title: "Transmittals to review", item: "Issue {number}", context: "{project} · received {date}", due: "{project} · review due {date}" },
    receipts: { title: "Transmittals to receive", item: "Issue {number}", context: "{project} · sent {date}" },
    ceo: { title: "Drawings awaiting your decision", item: "{number} · {title}", context: "{project} · revision {revision}" },
  },
};

const ar: DashboardLocaleCopy<typeof en> = {
  title: "الرئيسية",
  roleLabel: { owner: "مالك المشروع", consultant: "استشاري التصميم", contractor: "مقاول" },
  description: {
    owner: "القرارات والاعتمادات التي تنتظرك، والمشروعات التي تتابعها.",
    consultant: "المراجعات والتقييمات التي تنتظرك، والمشروعات التي تعمل عليها.",
    contractor: "مواعيد المناقصات وما ينتظرك، ومشروعاتك.",
  },
  tiles: {
    label: "ملخص",
    waiting: { label: "ينتظرك", note: "بنود تحتاج إلى إجراء منك." },
    late: { label: "متأخر أو يقترب موعده", note: "تجاوز موعده، أو يحل خلال ثلاثة أيام." },
    projects: { label: "المشروعات", note: "المشروعات التي تستطيع فتحها." },
  },
  needs: {
    title: "ما يحتاجني الآن",
    emptyTitle: "لا شيء ينتظرك",
    emptyDescription: "تظهر البنود الجديدة هنا فور أن يحتاج أحد إلى إجراء منك.",
    emptyAction: "افتح مشروعاتي",
    filterLabel: "تصفية البنود المنتظرة حسب النوع",
    filterAll: "الكل",
    unavailable: "تعذّر تحميل هذه البنود. أعد تحميل الصفحة بعد قليل.",
    more: "و{count} أخرى",
    open: "فتح",
  },
  projects: {
    title: "مشروعاتي",
    all: "كل المشروعات",
    open: "افتح المشروع",
    facts: { site: "الموقع", floorArea: "مساحة الطوابق", budget: "الميزانية", squareMetres: "{value} م²" },
    stage: "المرحلة",
    stageOf: "{step} من 5",
    stages: {
      design: "التصميم",
      tenderReady: "جاهز للمناقصة",
      contractDraft: "العقد قيد الإعداد",
      contractActive: "العقد موقّع",
      siteActive: "أعمال الموقع",
    },
    empty: "لا توجد مشروعات بعد. يظهر المشروع هنا عندما تُضاف شركتك إليه.",
    more: "و{count} مشروعات أخرى",
  },
  groups: {
    tenderDeadlines: { title: "مواعيد المناقصات", context: "موعد التأهيل {date}" },
    openTenders: { title: "مناقصات متاحة لك", context: "يغلق التسجيل {date}" },
    evaluations: { title: "تقييم المناقصات", context: "موعد التأهيل {date}" },
    technicalReviews: { title: "المراجعات الفنية", context: "موعد التأهيل {date}" },
    openings: { title: "فتح المناقصات", context: "الفتح {date}" },
    reviews: { title: "إرساليات تنتظر المراجعة", item: "الإصدار {number}", context: "{project} · وردت {date}", due: "{project} · موعد المراجعة {date}" },
    receipts: { title: "إرساليات تنتظر الاستلام", item: "الإصدار {number}", context: "{project} · أُرسلت {date}" },
    ceo: { title: "رسومات تنتظر قرارك", item: "{number} · {title}", context: "{project} · المراجعة {revision}" },
  },
};

export const roleHomeCopy: Record<DashboardLocale, typeof en> = { en, ar };
