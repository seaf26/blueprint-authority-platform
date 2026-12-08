import type { DashboardLocale } from "./dashboard-locale";

/**
 * Public "Works with your tools" page wording (EN/AR). Arabic must keep the same shape as English.
 * `soon` marks a tool that is built but not switched on yet. Panels marked "Sample" are drawn,
 * not captured from the app; the P6 programme is a real screen from the practice project.
 */
type Tool = {
  id: "autodesk" | "p6" | "downloads" | "ai";
  letter: string;
  name: string;
  soon: boolean;
  titleLead: string;
  titleRest: string;
  body: string;
  points: string[];
};

const en = {
  metaTitle: "Works with your tools",
  metaDescription:
    "Blueprint Authority opens your team's files: Autodesk DWG and DXF drawings, Primavera P6 programmes, Excel downloads and printing, plus an AI site assistant that drafts while people decide.",
  hero: {
    label: "Fig. 01 / Works with your tools",
    sub: "Autodesk · Primavera P6 · Excel · AI",
    titleLead: "Keep your tools.",
    titleRest: "Share one record.",
    body: "Your consultant draws in CAD. Your contractor plans in Primavera P6. Your finance team lives in Excel. Blueprint Authority opens their files, so nobody has to change how they work, and everyone sees the same thing.",
  },
  jumpLabel: "Tools",
  jump: [
    { id: "autodesk", name: "Autodesk", what: "Drawings · DWG / DXF" },
    { id: "p6", name: "Primavera P6", what: "Programme · .xer / XML" },
    { id: "downloads", name: "Excel", what: "Downloads · CSV" },
    { id: "ai", name: "AI assistant", what: "Site requests" },
  ],
  soon: "Soon",
  sample: "Sample",
  tools: [
    {
      id: "autodesk",
      letter: "A",
      name: "Autodesk viewer",
      soon: true,
      titleLead: "Open a DWG,",
      titleRest: "no CAD needed.",
      body: "The owner's CEO, the reviewer and the site engineer can open the consultant's DWG or DXF in the browser. The design engineer pins notes on the exact spot that matters on site.",
      points: [
        "DWG and DXF, in the browser",
        "Notes pinned on the drawing",
        "Only people allowed to read the drawing can open it",
        "Every revision opens the same way",
      ],
    },
    {
      id: "p6",
      letter: "B",
      name: "Primavera P6",
      soon: false,
      titleLead: "Your P6 programme,",
      titleRest: "on the contract.",
      body: "The contractor uploads the .xer or P6 XML export from Primavera P6. The consultant reviews the activities, dates and links before it becomes the baseline, then progress is tracked every week against the plan. The screen shows Sanabel Residence B's approved baseline.",
      points: [".xer and P6 XML import", "CSV import too", "Review before saving", "Weekly progress against plan"],
    },
    {
      id: "downloads",
      letter: "C",
      name: "Excel and print",
      soon: false,
      titleLead: "Take it out,",
      titleRest: "with a trail.",
      body: "Download any list you can see as a spreadsheet, or print it as a PDF. Each download is written to the activity log: who, which list and when.",
      points: ["Same rows as on screen", "Logged in the activity log", "English or Arabic"],
    },
    {
      id: "ai",
      letter: "D",
      name: "AI site assistant",
      soon: true,
      titleLead: "AI drafts.",
      titleRest: "People decide.",
      body: "On site, the engineer holds one button to take a photo and describe the work. The AI fills in the inspection request. The engineer checks it and presses Send.",
      points: ["One button: photo and voice", "Fills every field", "The engineer always sends"],
    },
  ] as Tool[],
  drawing: {
    title: "S-101 · Rev P01 · Level 3 slab",
    alt: "Sample structural plan of a level 3 slab on grid lines A to D and 1 to 3, with three numbered site notes pinned on it.",
    notes: [
      { tag: "1 · Rebar", text: "Extra bars around the opening, see detail 7." },
      { tag: "2 · Embed", text: "Sleeve for the MEP riser before casting." },
      { tag: "3 · Check", text: "Confirm slab level against the survey." },
    ],
  },
  programme: {
    viewer: "Contractor site manager",
    caption: "Programme: the approved baseline, activity by activity",
    figure: "Fig. B",
  },
  downloads: {
    title: "Downloads you can make",
    sub: "Each one logged",
    rows: [
      { name: "Drawing register", kind: "CSV" },
      { name: "Comment register", kind: "CSV · Print" },
      { name: "Transmittals", kind: "CSV" },
      { name: "CEO approval log", kind: "CSV" },
      { name: "Review times", kind: "CSV · Print" },
      { name: "Activity log", kind: "CSV" },
      { name: "Payment ledger", kind: "CSV" },
      { name: "Award report", kind: "Print" },
    ],
    note: "You only ever download the rows you can see",
  },
  assistant: {
    title: "Inspection request · drafted by AI",
    name: "Snap and speak",
    hint: "Hold · photo + voice",
    fields: [
      { label: "Trade", value: "Structural" },
      { label: "Location", value: "Level 3 · Grid B–C / 1–2" },
      { label: "Work", value: "Slab rebar before casting" },
      { label: "Drawing", value: "S-101 · Rev P01" },
      { label: "Evidence", value: "1 photo · 1 voice note" },
    ],
    send: "Send",
    byHand: "Fill in by hand",
  },
  rules: [
    {
      name: "AI never approves",
      body: "It never signs, grades, certifies, awards or pays. A person always presses Send.",
    },
    { name: "AI never sees sealed bids", body: "Bid prices are not sent to the AI, ever." },
    { name: "Each company chooses", body: "It is off until a company turns it on." },
    { name: "Arabic and English", body: "Speak in either language; the request is filled in the same way." },
  ],
  everyday: {
    label: "Fig. 06 / And the everyday tools",
    sub: "Phone · Email · Print · Excel",
    titleLead: "The small things",
    titleRest: "that save the day.",
    body: "The tools your team already has in their pocket and on their desk.",
    items: [
      {
        kind: "Phone",
        name: "Add to home screen",
        soon: false,
        body: "Open the site on your phone and add it to the home screen. It opens like an app, no store download.",
      },
      {
        kind: "Email",
        name: "Invitations and digest",
        soon: true,
        body: "Colleagues join by an email invitation. Opt in to one short daily email with what is waiting for you.",
      },
      {
        kind: "Print",
        name: "Print to PDF",
        soon: false,
        body: "Any printable page, such as the award report or comment register, saves as a PDF from the browser.",
      },
      {
        kind: "Spreadsheet",
        name: "CSV for Excel",
        soon: false,
        body: "Downloads open in Excel, in English or Arabic.",
      },
    ],
  },
  footer: {
    contact: "Fig. 08 / Contact",
    note: 'Panels marked "Sample" are drawn to show how a tool works; the P6 programme is a real screen from a practice project. Items marked "Soon" are built but not switched on yet.',
  },
  closing: {
    label: "Fig. 07 / Start",
    sub: "We set up your company and first project with you",
    titleLead: "Bring your files.",
    titleRest: "We bring the record.",
    action: "See all features",
    secondary: "Read the use cases",
  },
};

export type WorksWithCopy = typeof en;

const ar: WorksWithCopy = {
  metaTitle: "يعمل مع أدواتك",
  metaDescription:
    "Blueprint Authority يفتح ملفات فريقك: رسومات Autodesk بصيغة DWG وDXF، وبرامج Primavera P6 الزمنية، والتنزيل إلى Excel والطباعة، ومعها مساعد موقع بالذكاء الاصطناعي يصيغ والإنسان يقرّر.",
  hero: {
    label: "شكل ٠١ / يعمل مع أدواتك",
    sub: "Autodesk · Primavera P6 · Excel · الذكاء الاصطناعي",
    titleLead: "احتفظ بأدواتك.",
    titleRest: "وشارك سجلًا واحدًا.",
    body: "الاستشاري يرسم على CAD، والمقاول يخطّط على Primavera P6، والإدارة المالية تعمل على Excel. وBlueprint Authority يفتح ملفاتهم، فلا يغيّر أحد طريقة عمله، ويرى الجميع الشيء نفسه.",
  },
  jumpLabel: "الأدوات",
  jump: [
    { id: "autodesk", name: "Autodesk", what: "الرسومات · DWG / DXF" },
    { id: "p6", name: "Primavera P6", what: "البرنامج الزمني · XER / XML" },
    { id: "downloads", name: "Excel", what: "التنزيلات · CSV" },
    { id: "ai", name: "المساعد الذكي", what: "طلبات الموقع" },
  ],
  soon: "قريبًا",
  sample: "مثال",
  tools: [
    {
      id: "autodesk",
      letter: "أ",
      name: "عارض Autodesk",
      soon: true,
      titleLead: "افتح ملف DWG،",
      titleRest: "بدون برنامج CAD.",
      body: "الرئيس التنفيذي للمالك والمراجع ومهندس الموقع يفتحون ملف DWG أو DXF من الاستشاري في المتصفح. ومهندس التصميم يثبّت ملاحظاته على النقطة التي تهم الموقع بالضبط.",
      points: [
        "DWG وDXF في المتصفح",
        "ملاحظات مثبّتة على الرسمة",
        "لا يفتحها إلا من يحق له قراءة الرسمة",
        "كل إصدار يُفتح بالطريقة نفسها",
      ],
    },
    {
      id: "p6",
      letter: "ب",
      name: "Primavera P6",
      soon: false,
      titleLead: "برنامجك من P6،",
      titleRest: "على العقد.",
      body: "المقاول يرفع ملف XER أو P6 XML المصدَّر من Primavera P6. والاستشاري يراجع الأنشطة والتواريخ والعلاقات قبل أن يصبح خط الأساس، ثم يُتابع التقدم كل أسبوع مقابل الخطة. والشاشة تعرض خط الأساس المعتمد لمشروع Sanabel Residence B.",
      points: ["استيراد XER وP6 XML", "واستيراد CSV أيضًا", "مراجعة قبل الحفظ", "التقدم الأسبوعي مقابل الخطة"],
    },
    {
      id: "downloads",
      letter: "ج",
      name: "Excel والطباعة",
      soon: false,
      titleLead: "خُذه معك،",
      titleRest: "مع أثر مسجَّل.",
      body: "نزّل أي قائمة تراها كجدول بيانات، أو اطبعها كملف PDF. وكل تنزيل يُكتب في سجل النشاط: من نزّل، وأي قائمة، ومتى.",
      points: ["الصفوف نفسها التي على الشاشة", "يُسجَّل في سجل النشاط", "بالعربية أو بالإنجليزية"],
    },
    {
      id: "ai",
      letter: "د",
      name: "مساعد الموقع الذكي",
      soon: true,
      titleLead: "الذكاء الاصطناعي يصيغ.",
      titleRest: "والإنسان يقرّر.",
      body: "في الموقع، يضغط المهندس زرًا واحدًا ليلتقط صورة ويصف العمل بصوته. والذكاء الاصطناعي يملأ طلب الاستلام. ثم يراجعه المهندس ويضغط إرسال.",
      points: ["زر واحد: صورة وصوت", "يملأ كل الحقول", "المهندس هو من يرسل دائمًا"],
    },
  ],
  drawing: {
    title: "S-101 · Rev P01 · بلاطة الدور الثالث",
    alt: "مثال لمسقط إنشائي لبلاطة الدور الثالث على محاور من A إلى D ومن 1 إلى 3، وعليه ثلاث ملاحظات موقع مرقّمة ومثبّتة.",
    notes: [
      { tag: "١ · تسليح", text: "أسياخ إضافية حول الفتحة، انظر التفصيلة ٧." },
      { tag: "٢ · تجهيز", text: "جلبة لصاعد الكهروميكانيك قبل الصب." },
      { tag: "٣ · مراجعة", text: "تأكد من منسوب البلاطة مقابل الرفع المساحي." },
    ],
  },
  programme: {
    viewer: "مدير موقع المقاول",
    caption: "البرنامج الزمني: خط الأساس المعتمد، نشاطًا بنشاط",
    figure: "شكل ب",
  },
  downloads: {
    title: "التنزيلات المتاحة لك",
    sub: "كل تنزيل يُسجَّل",
    rows: [
      { name: "سجل الرسومات", kind: "CSV" },
      { name: "سجل التعليقات", kind: "CSV · طباعة" },
      { name: "خطابات الإرسال", kind: "CSV" },
      { name: "سجل اعتمادات الرئيس التنفيذي", kind: "CSV" },
      { name: "مدد المراجعة", kind: "CSV · طباعة" },
      { name: "سجل النشاط", kind: "CSV" },
      { name: "دفتر المدفوعات", kind: "CSV" },
      { name: "تقرير الترسية", kind: "طباعة" },
    ],
    note: "لا تنزّل إلا الصفوف التي تراها",
  },
  assistant: {
    title: "طلب استلام · صاغه الذكاء الاصطناعي",
    name: "صوّر واتكلّم",
    hint: "اضغط مطوّلًا · صورة + صوت",
    fields: [
      { label: "التخصص", value: "إنشائي" },
      { label: "المكان", value: "الدور ٣ · المحاور ⁦B–C / 1–2⁩" },
      { label: "العمل", value: "تسليح البلاطة قبل الصب" },
      { label: "الرسمة", value: "S-101 · Rev P01" },
      { label: "الدليل", value: "صورة واحدة · ملاحظة صوتية واحدة" },
    ],
    send: "إرسال",
    byHand: "املأ يدويًا",
  },
  rules: [
    {
      name: "الذكاء الاصطناعي لا يعتمد أبدًا",
      body: "لا يوقّع ولا يقيّم ولا يعتمد ولا يُرسي ولا يدفع. والإنسان هو من يضغط إرسال دائمًا.",
    },
    { name: "لا يرى العطاءات المغلقة", body: "أسعار العطاءات لا تُرسل إلى الذكاء الاصطناعي أبدًا." },
    { name: "كل شركة تختار", body: "يبقى مطفأً حتى تشغّله الشركة." },
    { name: "بالعربية والإنجليزية", body: "تكلّم بأي لغة منهما، ويُملأ الطلب بالطريقة نفسها." },
  ],
  everyday: {
    label: "شكل ٠٦ / والأدوات اليومية",
    sub: "الموبايل · البريد · الطباعة · Excel",
    titleLead: "الأشياء الصغيرة",
    titleRest: "التي تنقذ اليوم.",
    body: "الأدوات التي يحملها فريقك في جيبه وعلى مكتبه بالفعل.",
    items: [
      {
        kind: "الموبايل",
        name: "أضِفه إلى الشاشة الرئيسية",
        soon: false,
        body: "افتح الموقع على موبايلك وأضِفه إلى الشاشة الرئيسية. يفتح كأنه تطبيق، بدون متجر تطبيقات.",
      },
      {
        kind: "البريد",
        name: "الدعوات والملخص اليومي",
        soon: true,
        body: "ينضم الزملاء بدعوة على البريد. واشترك في رسالة قصيرة واحدة كل يوم بما ينتظرك.",
      },
      {
        kind: "الطباعة",
        name: "اطبع كملف PDF",
        soon: false,
        body: "أي صفحة قابلة للطباعة، مثل تقرير الترسية أو سجل التعليقات، تُحفظ كملف PDF من المتصفح.",
      },
      {
        kind: "جداول البيانات",
        name: "CSV لبرنامج Excel",
        soon: false,
        body: "التنزيلات تفتح في Excel، بالعربية أو بالإنجليزية.",
      },
    ],
  },
  footer: {
    contact: "شكل ٠٨ / تواصل",
    note: "اللوحات المعلَّمة «مثال» مرسومة لتوضيح طريقة عمل الأداة، أما البرنامج الزمني من P6 فشاشة حقيقية من مشروع تجريبي. والمزايا المعلَّمة «قريبًا» مبنية لكنها لم تُفعَّل بعد.",
  },
  closing: {
    label: "شكل ٠٧ / ابدأ",
    sub: "نجهّز معك شركتك وأول مشروع",
    titleLead: "أحضِر ملفاتك.",
    titleRest: "ونحن نحضر السجل.",
    action: "شاهد كل المزايا",
    secondary: "اقرأ حالات الاستخدام",
  },
};

export const worksWithCopy: Record<DashboardLocale, WorksWithCopy> = { en, ar };

export type WorksWithTool = WorksWithCopy["tools"][number];
