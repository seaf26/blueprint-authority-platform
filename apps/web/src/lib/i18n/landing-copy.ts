import type { DashboardLocale, DashboardLocaleCopy } from "./dashboard-locale";

/** Public intro page wording (EN/AR). Arabic must keep the same shape as English. */
const en = {
  homeLabel: "Blueprint Authority home",
  skipToContent: "Skip to content",
  signIn: "Sign in",
  theme: {
    light: "Light theme. Switch to dark theme",
    dark: "Dark theme. Switch to system theme",
    system: "System theme. Switch to light theme",
  },
  hero: {
    eyebrow: "Construction project delivery",
    title: "One project. One record. From first drawing to final payment.",
    body: "Blueprint Authority brings project owners, design consultants and contractors into one shared project record. Each person sees only what their role allows, and every step is kept.",
    primary: "Sign in",
    secondary: "See how a project runs",
    invitationNote: "Accounts are created by invitation from your company administrator.",
  },
  stages: {
    eyebrow: "How a project runs",
    title: "Six stages, one continuous record",
    body: "Each stage starts from what the last one finished, so nothing is retyped and nothing is lost between teams.",
    listLabel: "Project stages",
    keptLabel: "What the record keeps",
    items: [
      { name: "Setup", body: "Create the project, invite the companies involved and give each person their role.", kept: "The project, the companies and each person's role." },
      { name: "Design", body: "Consultants submit drawings by discipline; the owner reviews each exact revision.", kept: "Every drawing revision and the decision on it." },
      { name: "Tender", body: "Issue the tender package, answer questions and receive sealed bids.", kept: "The issued documents, the questions and answers, and each sealed bid." },
      { name: "Contract", body: "Award the contract, agree the programme and hand over the site.", kept: "The award, the agreed programme and the site handover." },
      { name: "Site", body: "Request inspections, raise RFIs and record daily progress against the drawings.", kept: "Inspections, RFIs and daily progress." },
      { name: "Payment", body: "Claim work done, certify quantities and record verified payments.", kept: "Each claim, the certified quantities and the verified payment." },
    ],
  },
  roles: {
    eyebrow: "Who it is for",
    title: "Built for each side of the project",
    worksInLabel: "Works in",
    items: [
      {
        name: "Project owners",
        body: "Follow every project from design approval to final payment, and decide with the full history in front of you.",
        works: ["Design review", "Tenders", "Contracts", "Payments"],
      },
      {
        name: "Design consultants",
        body: "Submit drawings and transmittals, respond to comments and supervise the site from the same record.",
        works: ["Drawings", "Transmittals", "Comments", "Site inspections"],
      },
      {
        name: "Contractors",
        body: "Bid, receive the contract drawings, request inspections and claim payment for accepted work.",
        works: ["Tender bids", "Contract drawings", "Inspections", "Payment claims"],
      },
    ],
  },
  principles: {
    eyebrow: "Why one record",
    items: [
      {
        name: "Right people, right view",
        body: "Access is given per project, tender and contract. People see what their role needs and nothing more.",
      },
      {
        name: "Exact versions",
        body: "Reviews, bids and claims point to the exact drawing or document version they were based on.",
      },
      {
        name: "Arabic and English",
        body: "Every screen works in Arabic and English, so each team can work in its own language.",
      },
    ],
  },
  closing: {
    title: "Already invited to a project?",
    body: "Sign in with your company account to continue where your team left off.",
    action: "Sign in",
  },
  footer: {
    rights: "All rights reserved.",
  },
};

const ar: DashboardLocaleCopy<typeof en> = {
  homeLabel: "الصفحة الرئيسية لـ Blueprint Authority",
  skipToContent: "انتقل إلى المحتوى",
  signIn: "تسجيل الدخول",
  theme: {
    light: "المظهر الفاتح. التبديل إلى المظهر الداكن",
    dark: "المظهر الداكن. التبديل إلى مظهر النظام",
    system: "مظهر النظام. التبديل إلى المظهر الفاتح",
  },
  hero: {
    eyebrow: "إدارة تنفيذ مشروعات البناء",
    title: "مشروع واحد. سجل واحد. من أول رسم حتى آخر دفعة.",
    body: "تجمع Blueprint Authority المالك والاستشاري والمقاول في سجل مشروع واحد مشترك. يرى كل شخص ما يسمح به دوره فقط، وتُحفظ كل خطوة.",
    primary: "تسجيل الدخول",
    secondary: "تعرّف على مراحل المشروع",
    invitationNote: "تُنشأ الحسابات بدعوة من مسؤول شركتك.",
  },
  stages: {
    eyebrow: "كيف يسير المشروع",
    title: "ست مراحل في سجل واحد متصل",
    body: "تبدأ كل مرحلة مما انتهت إليه سابقتها، فلا يُعاد إدخال شيء ولا يضيع شيء بين الفرق.",
    listLabel: "مراحل المشروع",
    keptLabel: "ما يحفظه السجل",
    items: [
      { name: "الإعداد", body: "أنشئ المشروع وادعُ الشركات المشاركة وحدد دور كل شخص.", kept: "المشروع والشركات ودور كل شخص." },
      { name: "التصميم", body: "يقدّم الاستشاري الرسومات حسب التخصص، ويراجع المالك كل إصدار بعينه.", kept: "كل إصدار من الرسومات والقرار المتخذ بشأنه." },
      { name: "المناقصة", body: "أصدر مستندات المناقصة، وأجب عن الاستفسارات، واستلم العروض المختومة.", kept: "المستندات الصادرة والاستفسارات وردودها وكل عرض مختوم." },
      { name: "العقد", body: "رسِّ العقد، واعتمد البرنامج الزمني، وسلّم الموقع.", kept: "الإرساء والبرنامج الزمني المعتمد وتسليم الموقع." },
      { name: "الموقع", body: "اطلب الفحوصات، وأرسل طلبات الاستيضاح، وسجّل التقدم اليومي وفق الرسومات.", kept: "الفحوصات وطلبات الاستيضاح والتقدم اليومي." },
      { name: "الدفع", body: "قدّم مستخلص الأعمال المنفذة، واعتمد الكميات، وسجّل الدفعات بعد التحقق منها.", kept: "كل مستخلص والكميات المعتمدة والدفعة بعد التحقق منها." },
    ],
  },
  roles: {
    eyebrow: "لمن صُممت",
    title: "مصممة لكل طرف في المشروع",
    worksInLabel: "يعمل في",
    items: [
      {
        name: "ملاك المشروعات",
        body: "تابع كل مشروع من اعتماد التصميم حتى الدفعة الأخيرة، واتخذ قرارك والسجل الكامل أمامك.",
        works: ["مراجعة التصميم", "المناقصات", "العقود", "المدفوعات"],
      },
      {
        name: "الاستشاريون",
        body: "قدّم الرسومات وخطابات الإرسال، ورد على الملاحظات، وأشرف على الموقع من السجل نفسه.",
        works: ["الرسومات", "خطابات الإرسال", "الملاحظات", "فحوصات الموقع"],
      },
      {
        name: "المقاولون",
        body: "قدّم عرضك، واستلم رسومات العقد، واطلب الفحوصات، وطالب بقيمة الأعمال المقبولة.",
        works: ["عروض المناقصة", "رسومات العقد", "الفحوصات", "مستخلصات الدفع"],
      },
    ],
  },
  principles: {
    eyebrow: "لماذا سجل واحد",
    items: [
      {
        name: "الشخص المناسب والعرض المناسب",
        body: "تُمنح الصلاحيات لكل مشروع ومناقصة وعقد. يرى كل شخص ما يحتاجه دوره فقط.",
      },
      {
        name: "إصدارات محددة",
        body: "ترتبط المراجعات والعروض والمستخلصات بالإصدار المحدد من الرسم أو المستند الذي بُنيت عليه.",
      },
      {
        name: "العربية والإنجليزية",
        body: "تعمل كل الشاشات بالعربية والإنجليزية، ليعمل كل فريق بلغته.",
      },
    ],
  },
  closing: {
    title: "هل تلقيت دعوة إلى مشروع؟",
    body: "سجّل الدخول بحساب شركتك لتتابع من حيث توقف فريقك.",
    action: "تسجيل الدخول",
  },
  footer: {
    rights: "جميع الحقوق محفوظة.",
  },
};

export const landingCopy: Record<DashboardLocale, typeof en> = { en, ar };
