import type { DashboardLocale } from "./dashboard-locale";

/**
 * Public security page wording (EN/AR). Owner decision 9 Dec 2026 (spec 349): plain facts about what is really built,
 * no badges, and no certificate claimed until one exists. Every line in `built` must be true of the product today;
 * anything not yet true goes in `notYet`. Arabic must keep the same shape as English.
 */
const en = {
  metaTitle: "Security",
  metaDescription:
    "What Blueprint Authority really does to protect your project record: access by contract role, files that are never overwritten, an audit trail and two-step sign-in. No certificates are claimed.",
  hero: {
    label: "Fig. 01 / Security",
    sub: "Plain facts · Last updated 9 December 2026",
    titleLead: "What we do.",
    titleRest: "What we don't claim.",
    body: "This page lists only protections that are built and working today. We do not show security badges or certificates, because we do not hold any yet. When that changes, this page will say so.",
  },
  builtHead: {
    label: "Fig. 02 / Built",
    sub: "Working today",
    lead: "Built and",
    rest: "working today.",
    body: "Each line below is true of the product as it runs now.",
  },
  built: [
    {
      name: "Access follows the contract",
      body: "Each person sees a project only through the role and scope they were given on that contract, such as Owner, Consultant or Contractor. Every action rechecks current permissions, appointments and the state of the record. Handing someone a link does not give them access.",
    },
    {
      name: "Files are never overwritten",
      body: "An uploaded file is stored as a version. A new upload is a new version; the earlier one stays exactly as it was, so you can always show what was sent and when.",
    },
    {
      name: "Files are served only to people who may open them",
      body: "Drawings and other documents are not on public addresses. Each download is checked against the person's current access first, and stops working if that access is withdrawn.",
    },
    {
      name: "An audit trail",
      body: "Sign-in steps, approvals, changes to access and other important actions are recorded with who did them and when. Each company can see its own people's actions, and the project owner sees all actions on the project.",
    },
    {
      name: "Two-step sign-in",
      body: "After the password, we can email a 6-digit code that works once and expires after 10 minutes. Anyone can turn it on for themselves. A company's billing administrator can require it for the whole company. It is always required for the platform's own administrators. Wrong codes lock after 5 tries, and new codes are limited.",
    },
    {
      name: "Passwords and sessions",
      body: "Passwords are stored only as one-way hashes and must be at least 12 characters. Your sign-in session is kept on our servers, not in the browser, and expires. Repeated sign-in and reset attempts are rate-limited.",
    },
    {
      name: "Drafts stay private",
      body: "Markups on drawings stay visible to the drawer's company until the drawer shares them. Once shared they are frozen and cannot be edited or deleted.",
    },
  ],
  notYetHead: {
    label: "Fig. 03 / Not yet",
    sub: "Said plainly",
    lead: "Not yet,",
    rest: "and said plainly.",
    body: "What you might expect to see here that we cannot honestly claim today.",
  },
  notYet: [
    {
      name: "No security certificates",
      body: "We do not hold ISO 27001, SOC 2 or similar certificates, and we do not show their badges.",
    },
    {
      name: "Independent penetration test",
      body: "An outside penetration test is planned but has not been done. We will publish that it took place, and what we fixed, once we have the report.",
    },
    {
      name: "Where your data is stored",
      body: "The hosting location is not final yet. We will state the country and provider here before real customer data is held.",
    },
    {
      name: "Sign-in methods",
      body: "An emailed code is the only second step today. There is no authenticator-app, text-message or single sign-on option yet.",
    },
  ],
  note: "If you find something that looks wrong, tell your company administrator, who can reach us.",
  footer: {
    contact: "Fig. 04 / Contact",
    note: "This page describes the product as it is on the date shown. It is not a certificate or a guarantee.",
  },
};

const ar: typeof en = {
  metaTitle: "الأمان",
  metaDescription:
    "ما تفعله Blueprint Authority فعلًا لحماية سجل مشروعك: صلاحيات بحسب دور العقد، وملفات لا يُستبدل محتواها، وسجل مراجعة، وتسجيل دخول بخطوتين. لا ندّعي أي شهادات.",
  hero: {
    label: "شكل ٠١ / الأمان",
    sub: "حقائق واضحة · آخر تحديث ٩ ديسمبر ٢٠٢٦",
    titleLead: "ما نفعله.",
    titleRest: "وما لا ندّعيه.",
    body: "تعرض هذه الصفحة فقط الحمايات المبنية والعاملة اليوم. لا نعرض شارات أو شهادات أمان لأننا لا نحمل أيًّا منها بعد. وعندما يتغير ذلك ستذكره هذه الصفحة.",
  },
  builtHead: {
    label: "شكل ٠٢ / المبنيّ",
    sub: "يعمل اليوم",
    lead: "مبنيّ",
    rest: "ويعمل اليوم.",
    body: "كل سطر أدناه صحيح بالنسبة للمنتج كما يعمل الآن.",
  },
  built: [
    {
      name: "الصلاحيات تتبع العقد",
      body: "يرى كل شخص المشروع فقط عبر الدور والنطاق الممنوحين له في ذلك العقد، مثل المالك أو الاستشاري أو المقاول. وكل إجراء يعيد فحص الصلاحيات الحالية والتعيينات وحالة السجل. وإرسال رابط لشخص لا يمنحه صلاحية.",
    },
    {
      name: "الملفات لا يُستبدل محتواها",
      body: "يُحفظ الملف المرفوع كإصدار. والرفع الجديد إصدار جديد، ويبقى الإصدار السابق كما هو تمامًا، فيمكنك دائمًا إثبات ما أُرسل ومتى.",
    },
    {
      name: "الملفات تُقدَّم فقط لمن يحق له فتحها",
      body: "الرسومات والمستندات الأخرى ليست على عناوين عامة. يُفحص كل تنزيل أولًا مقابل صلاحية الشخص الحالية، ويتوقف إذا سُحبت هذه الصلاحية.",
    },
    {
      name: "سجل مراجعة",
      body: "تُسجَّل خطوات تسجيل الدخول والاعتمادات وتغييرات الصلاحيات وغيرها من الإجراءات المهمة، مع من قام بها ومتى. تطّلع كل شركة على إجراءات أفرادها، ويرى مالك المشروع كل الإجراءات على المشروع.",
    },
    {
      name: "تسجيل الدخول بخطوتين",
      body: "بعد كلمة المرور يمكننا إرسال رمز من 6 أرقام بالبريد الإلكتروني، يعمل مرة واحدة وينتهي بعد 10 دقائق. يمكن لأي شخص تفعيله لنفسه، ويمكن لمسؤول الفوترة في الشركة اشتراطه على الشركة كلها، وهو مطلوب دائمًا لمسؤولي المنصة. تُقفل الرموز الخاطئة بعد 5 محاولات، وطلبات الرموز الجديدة محدودة.",
    },
    {
      name: "كلمات المرور والجلسات",
      body: "تُحفظ كلمات المرور فقط كبصمات أحادية الاتجاه ويجب ألا تقل عن 12 حرفًا. وتُحفظ جلسة تسجيل دخولك على خوادمنا لا في المتصفح، وتنتهي صلاحيتها. ومحاولات تسجيل الدخول وإعادة التعيين المتكررة محدودة المعدل.",
    },
    {
      name: "المسودات تبقى خاصة",
      body: "تظل علامات الرسومات مرئية لشركة صاحبها حتى يشاركها. وبعد المشاركة تُجمَّد ولا يمكن تعديلها أو حذفها.",
    },
  ],
  notYetHead: {
    label: "شكل ٠٣ / ليس بعد",
    sub: "بوضوح",
    lead: "ليس بعد،",
    rest: "ونقولها بوضوح.",
    body: "ما قد تتوقع رؤيته هنا مما لا يمكننا ادّعاؤه بصدق اليوم.",
  },
  notYet: [
    {
      name: "لا شهادات أمان",
      body: "لا نحمل شهادة ISO 27001 أو SOC 2 أو ما يماثلها، ولا نعرض شاراتها.",
    },
    {
      name: "اختبار اختراق مستقل",
      body: "اختبار الاختراق من جهة خارجية مخطَّط له لكنه لم يُجرَ بعد. وسننشر أنه تم، وما أصلحناه، عندما نتسلم التقرير.",
    },
    {
      name: "مكان تخزين بياناتك",
      body: "موقع الاستضافة لم يُحسم بعد. وسنذكر هنا الدولة والمزوّد قبل حفظ أي بيانات حقيقية للعملاء.",
    },
    {
      name: "طرق تسجيل الدخول",
      body: "الرمز المرسل بالبريد هو الخطوة الثانية الوحيدة اليوم. لا يوجد بعد تطبيق مصادقة أو رسائل نصية أو تسجيل دخول موحّد.",
    },
  ],
  note: "إذا وجدت ما يبدو خاطئًا فأخبر مسؤول شركتك ليتواصل معنا.",
  footer: {
    contact: "شكل ٠٤ / تواصل",
    note: "تصف هذه الصفحة المنتج كما هو في التاريخ المذكور. وليست شهادة ولا ضمانًا.",
  },
};

export const securityCopy: Record<DashboardLocale, typeof en> = { en, ar };
