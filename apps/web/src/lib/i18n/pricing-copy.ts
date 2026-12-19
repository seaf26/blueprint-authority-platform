import type { DashboardLocale } from "./dashboard-locale";

/**
 * Public pricing page wording (EN/AR), at /plan. Owner decisions 19 Dec 2026: price per person, each company pays for
 * its own people, bidders are free, three plans in Egyptian pounds, prices approved as designed. The prices themselves
 * live in app/(external)/plan/prices.ts. `soon` marks a feature that is built but not switched on yet.
 * Arabic must keep the same shape as English: same plans, items, rows and questions in the same order.
 */

/** A cell of the comparison table: included, not included, coming soon, or a short text. */
export type PlanCell = "yes" | "no" | "soon" | { text: string };

type PlanItem = { name: string; soon?: boolean };

/** One plan card. `id` matches the plan in app/(external)/plan/prices.ts; `everything` heads the list on bigger plans. */
type PlanCard = {
  id: string;
  name: string;
  lead: string;
  limits: string;
  everything: string | null;
  items: PlanItem[];
};

const en = {
  metaTitle: "Pricing",
  metaDescription:
    "Blueprint Authority pricing: pay per person, and each company pays only for its own people. Bidding on a tender is free. Three plans in Egyptian pounds: Starter, Professional and Enterprise.",
  hero: {
    label: "Fig. 01 / Pricing",
    sub: "Per person · Egyptian pounds · Prices exclude VAT",
    titleLead: "Pay per person.",
    titleRest: "Each company pays its own.",
    body: "Every plan holds the whole record, from the first drawing to the final payment. You pay only for the people in your own company. Your consultant and your contractor pay for theirs. Bidding on a tender is free.",
  },
  soon: "Soon",
  plans: {
    label: "Fig. 02 / Plans",
    sub: "Price per person in your company",
    period: { label: "Billing period", month: "Monthly", year: "Yearly · 2 months free" },
    unit: { month: "EGP per person a month", year: "EGP per person a year" },
    note: { month: "Or {price} a year: 2 months free.", year: "Pay 10 months, use 12." },
    suggested: "Suggested",
    start: "Sign in to start",
    included: "Included",
    list: [
      {
        id: "starter",
        name: "Starter",
        lead: "For a small team running its first projects.",
        limits: "Up to 10 people · up to 3 live projects",
        everything: null,
        items: [
          { name: "The whole record: design, tender, contract, site and payment" },
          { name: "Each company sees only its part" },
          { name: "Inspections, NCRs and daily reports from the phone" },
          { name: "Voice notes and photos on site records" },
          { name: "Team chat for each contract" },
          { name: "Activity log, downloads and printing" },
          { name: "Arabic and English, equal" },
        ],
      },
      {
        id: "professional",
        name: "Professional",
        lead: "For companies running several projects at once.",
        limits: "Any number of people and projects",
        everything: "Everything in Starter, plus",
        items: [
          { name: "Programme from Primavera P6" },
          { name: "Drawing markup and compare" },
          { name: "Bill of quantities sheet and rate library" },
          { name: "Review times, team workload and response reports" },
          { name: "Your company logo on printed forms" },
          { name: "Daily digest email", soon: true },
        ],
      },
      {
        id: "enterprise",
        name: "Enterprise",
        lead: "For large owners, consultants and contractors.",
        limits: "Any number of people and projects",
        everything: "Everything in Professional, plus",
        items: [
          { name: "AI helpers: ask your project, the agent and bid price review", soon: true },
          { name: "Snap and speak: photo and voice fill the site form", soon: true },
          { name: "Help setting up your company, roles and first project" },
          { name: "Priority help on working days" },
        ],
      },
    ] as PlanCard[],
    footnote: "Prices exclude VAT. Paid by invoice for now; paying online is coming.",
  },
  who: {
    head: {
      label: "Fig. 03 / Who pays",
      sub: "Owner · Consultant · Contractor",
      lead: "Each company pays",
      rest: "for its own people.",
      body: "One project brings several companies together. Each one has its own bill, for its own people, and never pays for another company's staff.",
    },
    items: [
      {
        role: "Owner",
        title: "Its managers and approvers",
        body: "The CEO, project managers, finance and everyone who reviews and approves for the owner.",
      },
      {
        role: "Consultant",
        title: "Its design and site staff",
        body: "Designers, reviewers, the resident engineer and the site inspectors.",
      },
      {
        role: "Contractor",
        title: "Its office and site team",
        body: "Managers, site engineers, quantity surveyors and document control.",
      },
      {
        role: "Bidders",
        title: "Free while bidding",
        body: "A company bidding on a tender pays nothing. If it wins, it pays for the people who work on the contract.",
      },
    ],
  },
  bill: {
    label: "Fig. 04 / Work out your bill",
    sub: { month: "Paid monthly · prices exclude VAT", year: "Paid yearly · prices exclude VAT" },
    lead: "How many people",
    rest: "in your company?",
    body: "Count only the people in your own company who will sign in. Add or remove people any month.",
    input: "People in your company",
    fewer: "One person fewer",
    more: "One person more",
    results: "Your bill on each plan",
    people: {
      one: "{count} person",
      two: "{count} people",
      few: "{count} people",
      many: "{count} people",
      other: "{count} people",
    },
    total: { month: "EGP a month", year: "EGP a year" },
    starterTooSmall: "Starter is for up to 10 people.",
  },
  compare: {
    head: {
      label: "Fig. 05 / Compare plans",
      sub: "What each plan includes",
      lead: "Same record.",
      rest: "More tools as you grow.",
      body: "Every plan keeps the full path from design to payment. Bigger plans add planning, reporting and AI tools.",
    },
    tableLabel: "The three plans compared",
    swipe: "Swipe sideways to see all three plans.",
    feature: "Feature",
    yes: "Included",
    no: "Not included",
    rows: [
      { name: "People in your company", cells: [{ text: "Up to 10" }, { text: "Any number" }, { text: "Any number" }] },
      { name: "Live projects", cells: [{ text: "Up to 3" }, { text: "Any number" }, { text: "Any number" }] },
      { name: "Design, tender, contract, site and payment", cells: ["yes", "yes", "yes"] },
      { name: "Each company sees only its part", cells: ["yes", "yes", "yes"] },
      { name: "Inspections, NCRs and daily reports", cells: ["yes", "yes", "yes"] },
      { name: "Voice notes and photos from the phone", cells: ["yes", "yes", "yes"] },
      { name: "Team chat for each contract", cells: ["yes", "yes", "yes"] },
      { name: "Activity log, downloads and printing", cells: ["yes", "yes", "yes"] },
      { name: "Programme from Primavera P6", cells: ["no", "yes", "yes"] },
      { name: "Drawing markup and compare", cells: ["no", "yes", "yes"] },
      { name: "Bill of quantities sheet and rate library", cells: ["no", "yes", "yes"] },
      { name: "Review times, workload and response reports", cells: ["no", "yes", "yes"] },
      { name: "Your company logo on printed forms", cells: ["no", "yes", "yes"] },
      { name: "Daily digest email", cells: ["no", "soon", "soon"] },
      { name: "AI helpers", cells: ["no", "no", "soon"] },
      { name: "Snap and speak on site", cells: ["no", "no", "soon"] },
      { name: "Help setting up your company", cells: ["no", "no", "yes"] },
      { name: "Priority help on working days", cells: ["no", "no", "yes"] },
    ] as { name: string; cells: PlanCell[] }[],
  },
  questions: {
    head: {
      label: "Fig. 06 / Questions",
      sub: "Before you start",
      lead: "Plain prices.",
      rest: "Short answers.",
      body: "The short version of how paying per person works.",
    },
    items: [
      {
        question: "Who counts as a person?",
        answer:
          "Anyone in your company with their own sign-in. People from other companies on the same project are on their own company's bill, not yours.",
      },
      {
        question: "Do bidders pay?",
        answer:
          "No. A company that is only bidding on a tender pays nothing. It starts paying when its people work on a contract.",
      },
      {
        question: "Can we add or remove people?",
        answer: "Yes, any month. Your bill follows the number of people in your company that month.",
      },
      {
        question: "What does yearly cost?",
        answer: "You pay for 10 months and use 12. The yearly price is per person, paid once a year.",
      },
      {
        question: "How do we pay?",
        answer: "By invoice, in Egyptian pounds, for now. Paying online by card is coming.",
      },
      { question: "Do prices include VAT?", answer: "No. VAT is added to the invoice." },
    ],
  },
  closing: {
    label: "Fig. 07 / Start",
    sub: "One plan for each company",
    titleLead: "Pay for your people.",
    titleRest: "Share one record.",
    secondary: "See all features",
  },
  footer: {
    contact: "Fig. 08 / Contact",
    note: 'Prices are per person, in Egyptian pounds, before VAT. Items marked "Soon" are built but not switched on yet.',
  },
};

export type PricingCopy = typeof en;

const ar: PricingCopy = {
  metaTitle: "الأسعار",
  metaDescription:
    "أسعار Blueprint Authority: تدفع لكل شخص، وكل شركة تدفع فقط عن فريقها. والتقديم على المناقصات مجاني. ثلاث باقات بالجنيه المصري: الأساسية والاحترافية والمؤسسات.",
  hero: {
    label: "شكل ٠١ / الأسعار",
    sub: "للشخص · بالجنيه المصري · الأسعار لا تشمل ضريبة القيمة المضافة",
    titleLead: "ادفع لكل شخص.",
    titleRest: "وكل شركة تدفع عن فريقها.",
    body: "كل باقة تضم السجل كاملًا، من أول رسمة إلى آخر دفعة. تدفع فقط عن الأشخاص في شركتك، والاستشاري والمقاول يدفع كلٌّ منهما عن فريقه. والتقديم على المناقصات مجاني.",
  },
  soon: "قريبًا",
  plans: {
    label: "شكل ٠٢ / الباقات",
    sub: "السعر لكل شخص في شركتك",
    period: { label: "مدة الدفع", month: "شهريًا", year: "سنويًا · شهران مجانًا" },
    unit: { month: "جنيه للشخص شهريًا", year: "جنيه للشخص سنويًا" },
    note: { month: "أو {price} في السنة: شهران مجانًا.", year: "تدفع ١٠ أشهر وتستخدم ١٢." },
    suggested: "مقترحة",
    start: "سجّل الدخول للبدء",
    included: "تشمل",
    list: [
      {
        id: "starter",
        name: "الأساسية",
        lead: "لفريق صغير يدير مشروعاته الأولى.",
        limits: "حتى ١٠ أشخاص · حتى ٣ مشروعات جارية",
        everything: null,
        items: [
          { name: "السجل كاملًا: التصميم والمناقصة والعقد والموقع والدفع" },
          { name: "كل شركة ترى ما يخصّها فقط" },
          { name: "طلبات الاستلام وتقارير عدم المطابقة والتقارير اليومية من الموبايل" },
          { name: "ملاحظات صوتية وصور على سجلات الموقع" },
          { name: "محادثة الفريق لكل عقد" },
          { name: "سجل النشاط والتنزيل والطباعة" },
          { name: "العربية والإنجليزية على قدم المساواة" },
        ],
      },
      {
        id: "professional",
        name: "الاحترافية",
        lead: "للشركات التي تدير عدة مشروعات في وقت واحد.",
        limits: "أي عدد من الأشخاص والمشروعات",
        everything: "كل ما في الأساسية، وأيضًا",
        items: [
          { name: "البرنامج الزمني من Primavera P6" },
          { name: "التعليق على الرسومات ومقارنتها" },
          { name: "جدول الكميات ومكتبة بنود الأعمال" },
          { name: "تقارير مدد المراجعة وعبء العمل وسرعة الرد" },
          { name: "شعار شركتك على النماذج المطبوعة" },
          { name: "ملخص يومي بالبريد", soon: true },
        ],
      },
      {
        id: "enterprise",
        name: "المؤسسات",
        lead: "للملاك والاستشاريين والمقاولين الكبار.",
        limits: "أي عدد من الأشخاص والمشروعات",
        everything: "كل ما في الاحترافية، وأيضًا",
        items: [
          { name: "مساعدات الذكاء الاصطناعي: اسأل مشروعك، والوكيل، ومراجعة أسعار العطاءات", soon: true },
          { name: "صوّر واتكلّم: الصورة والصوت يملآن نموذج الموقع", soon: true },
          { name: "مساعدة في إعداد شركتك وأدوارها وأول مشروع" },
          { name: "دعم بأولوية في أيام العمل" },
        ],
      },
    ],
    footnote: "الأسعار لا تشمل ضريبة القيمة المضافة. الدفع بفاتورة حاليًا، والدفع أونلاين قريبًا.",
  },
  who: {
    head: {
      label: "شكل ٠٣ / من يدفع",
      sub: "المالك · الاستشاري · المقاول",
      lead: "كل شركة تدفع",
      rest: "عن فريقها.",
      body: "المشروع الواحد يجمع عدة شركات. ولكل شركة فاتورتها عن فريقها، ولا تدفع أبدًا عن موظفي شركة أخرى.",
    },
    items: [
      {
        role: "المالك",
        title: "مديروه والمعتمدون",
        body: "الرئيس التنفيذي ومديرو المشروعات والإدارة المالية، وكل من يراجع ويعتمد لدى المالك.",
      },
      {
        role: "الاستشاري",
        title: "فريق التصميم والإشراف",
        body: "المصممون والمراجعون والمهندس المقيم ومهندسو الإشراف في الموقع.",
      },
      {
        role: "المقاول",
        title: "فريق المكتب والموقع",
        body: "المديرون ومهندسو الموقع ومهندسو الكميات ومراقبو الوثائق.",
      },
      {
        role: "المتقدّمون",
        title: "مجانًا أثناء التقديم",
        body: "الشركة التي تتقدّم لمناقصة لا تدفع شيئًا. وإن فازت، تدفع عن الأشخاص الذين يعملون على العقد.",
      },
    ],
  },
  bill: {
    label: "شكل ٠٤ / احسب فاتورتك",
    sub: { month: "دفع شهري · الأسعار لا تشمل الضريبة", year: "دفع سنوي · الأسعار لا تشمل الضريبة" },
    lead: "كم شخصًا",
    rest: "في شركتك؟",
    body: "احسب فقط الأشخاص في شركتك الذين سيسجّلون الدخول. وأضف أشخاصًا أو احذفهم في أي شهر.",
    input: "عدد الأشخاص في شركتك",
    fewer: "شخص أقل",
    more: "شخص أكثر",
    results: "فاتورتك في كل باقة",
    people: { one: "شخص واحد", two: "شخصان", few: "{count} أشخاص", many: "{count} شخصًا", other: "{count} شخص" },
    total: { month: "جنيه شهريًا", year: "جنيه سنويًا" },
    starterTooSmall: "الأساسية لعشرة أشخاص على الأكثر.",
  },
  compare: {
    head: {
      label: "شكل ٠٥ / مقارنة الباقات",
      sub: "ما تشمله كل باقة",
      lead: "السجل نفسه.",
      rest: "وأدوات أكثر كلما كبرت.",
      body: "كل باقة تحفظ المسار كاملًا من التصميم إلى الدفع. والباقات الأكبر تضيف التخطيط والتقارير وأدوات الذكاء الاصطناعي.",
    },
    tableLabel: "مقارنة الباقات الثلاث",
    swipe: "اسحب جانبًا لترى الباقات الثلاث.",
    feature: "الميزة",
    yes: "مشمولة",
    no: "غير مشمولة",
    rows: [
      { name: "الأشخاص في شركتك", cells: [{ text: "حتى ١٠" }, { text: "أي عدد" }, { text: "أي عدد" }] },
      { name: "المشروعات الجارية", cells: [{ text: "حتى ٣" }, { text: "أي عدد" }, { text: "أي عدد" }] },
      { name: "التصميم والمناقصة والعقد والموقع والدفع", cells: ["yes", "yes", "yes"] },
      { name: "كل شركة ترى ما يخصّها فقط", cells: ["yes", "yes", "yes"] },
      { name: "طلبات الاستلام وعدم المطابقة والتقارير اليومية", cells: ["yes", "yes", "yes"] },
      { name: "ملاحظات صوتية وصور من الموبايل", cells: ["yes", "yes", "yes"] },
      { name: "محادثة الفريق لكل عقد", cells: ["yes", "yes", "yes"] },
      { name: "سجل النشاط والتنزيل والطباعة", cells: ["yes", "yes", "yes"] },
      { name: "البرنامج الزمني من Primavera P6", cells: ["no", "yes", "yes"] },
      { name: "التعليق على الرسومات ومقارنتها", cells: ["no", "yes", "yes"] },
      { name: "جدول الكميات ومكتبة بنود الأعمال", cells: ["no", "yes", "yes"] },
      { name: "تقارير مدد المراجعة وعبء العمل وسرعة الرد", cells: ["no", "yes", "yes"] },
      { name: "شعار شركتك على النماذج المطبوعة", cells: ["no", "yes", "yes"] },
      { name: "ملخص يومي بالبريد", cells: ["no", "soon", "soon"] },
      { name: "مساعدات الذكاء الاصطناعي", cells: ["no", "no", "soon"] },
      { name: "صوّر واتكلّم في الموقع", cells: ["no", "no", "soon"] },
      { name: "مساعدة في إعداد شركتك", cells: ["no", "no", "yes"] },
      { name: "دعم بأولوية في أيام العمل", cells: ["no", "no", "yes"] },
    ],
  },
  questions: {
    head: {
      label: "شكل ٠٦ / أسئلة",
      sub: "قبل أن تبدأ",
      lead: "أسعار واضحة.",
      rest: "وإجابات قصيرة.",
      body: "باختصار، هكذا يعمل الدفع لكل شخص.",
    },
    items: [
      {
        question: "من يُحسب شخصًا؟",
        answer:
          "كل من في شركتك وله حساب دخول خاص به. والأشخاص من الشركات الأخرى في المشروع نفسه على فاتورة شركاتهم، لا على فاتورتك.",
      },
      {
        question: "هل يدفع المتقدّمون للمناقصات؟",
        answer: "لا. الشركة التي تتقدّم لمناقصة فقط لا تدفع شيئًا. وتبدأ الدفع عندما يعمل أشخاصها على عقد.",
      },
      {
        question: "هل يمكننا إضافة أشخاص أو حذفهم؟",
        answer: "نعم، في أي شهر. فاتورتك تتبع عدد الأشخاص في شركتك في ذلك الشهر.",
      },
      {
        question: "كم يكلّف الدفع السنوي؟",
        answer: "تدفع ١٠ أشهر وتستخدم ١٢. والسعر السنوي لكل شخص، ويُدفع مرة واحدة في السنة.",
      },
      { question: "كيف ندفع؟", answer: "بفاتورة وبالجنيه المصري حاليًا. والدفع أونلاين بالبطاقة قريبًا." },
      { question: "هل تشمل الأسعار ضريبة القيمة المضافة؟", answer: "لا. تُضاف الضريبة إلى الفاتورة." },
    ],
  },
  closing: {
    label: "شكل ٠٧ / ابدأ",
    sub: "باقة واحدة لكل شركة",
    titleLead: "ادفع عن فريقك.",
    titleRest: "وشارك سجلًا واحدًا.",
    secondary: "شاهد كل المزايا",
  },
  footer: {
    contact: "شكل ٠٨ / تواصل",
    note: "الأسعار لكل شخص، بالجنيه المصري، ولا تشمل ضريبة القيمة المضافة. والمزايا المعلَّمة «قريبًا» مبنية لكنها لم تُفعَّل بعد.",
  },
};

export const pricingCopy: Record<DashboardLocale, PricingCopy> = { en, ar };
