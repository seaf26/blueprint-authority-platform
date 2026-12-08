import type { DashboardLocale } from "./dashboard-locale";
import type { ScreenShot } from "./landing-copy";

/**
 * Public Features page wording (EN/AR). Arabic must keep the same shape as English.
 * Screens come from the practice project in the app; companies and people on them are made up.
 * `soon` marks a feature that is built but not switched on yet.
 */
type Feature = { name: string; body: string; soon?: boolean };

const en = {
  metaTitle: "Features",
  metaDescription:
    "Every feature of Blueprint Authority, from drawings and sealed tenders to contracts, site inspections and payments, with real screens from a practice project.",
  hero: {
    label: "Fig. 01 / Features / Everything on one record",
    sub: "{features} / Six groups",
    titleLead: "Every step of a project,",
    titleRest: "in one place.",
    body: "Design, tender, contract, site and payment, plus the tools every company uses every day. Each group shows a real screen from a practice project in the app, and the page says plainly what is still on the way.",
  },
  jumpLabel: "Feature groups",
  groupLabel: "Fig. {number} / {name}",
  // Arabic shows only the item number: Arabic zero is a dot, so "٠١.٠٣" reads badly.
  itemNumber: "{group}.{item}",
  // Plural forms by Intl.PluralRules category; English only needs "one" and "other".
  featureCount: {
    one: "{count} feature",
    two: "{count} features",
    few: "{count} features",
    many: "{count} features",
    other: "{count} features",
  },
  soon: "Soon",
  planned: "Planned",
  groups: [
    {
      id: "design",
      name: "Design",
      titleLead: "Approved,",
      titleRest: "not assumed.",
      body: "The consultant's drawings are registered, reviewed and approved in one place. Site only ever builds from the approved revision.",
      who: "Owner · Consultant",
      shot: "drawings" as ScreenShot,
      viewer: "Owner CEO",
      caption: "Drawings: all five disciplines approved and frozen",
      features: [
        {
          name: "Drawing register",
          body: "Every drawing with its number, discipline and current revision. Download it as a spreadsheet.",
        },
        {
          name: "Revisions kept forever",
          body: "P01, P02, C01… each revision stays on the record with who issued it and when.",
        },
        {
          name: "Open DWG and DXF in the browser",
          body: "View CAD drawings with the Autodesk viewer. No CAD software needed to read them.",
          soon: true,
        },
        {
          name: "Pinned site notes",
          body: "The design engineer pins a note on the exact spot of a drawing for the site team.",
        },
        {
          name: "Comments and replies",
          body: "Comments stay with the drawing until they are closed. Print the comment register.",
        },
        {
          name: "Transmittals",
          body: "Formal issue of drawings, with receipt recorded by the owner's document controller.",
        },
        {
          name: "Review and approval chain",
          body: "Reviewer signs off, then the owner approves. Each decision is logged with its reason.",
        },
        { name: "Review times", body: "See how long each review took, per discipline. Print it or download it." },
        { name: "Team workload", body: "Managers see who has comments to answer and drawings to review." },
      ] as Feature[],
    },
    {
      id: "tender",
      name: "Tender",
      titleLead: "Sealed",
      titleRest: "until opened.",
      body: "From the tender pack to the Letter of Award. Prices stay encrypted until the committee opens them together.",
      who: "Owner · Contractor",
      shot: "award" as ScreenShot,
      viewer: "Owner CEO",
      caption: "Award report: three sealed bids, opened and ranked",
      features: [
        {
          name: "Tender setup",
          body: "Scope, documents, deadlines and the scoring rules, issued from the approved design.",
        },
        {
          name: "Open tendering",
          body: "Any registered contractor can find a published tender and register interest.",
        },
        { name: "Prequalification", body: "Check bidders before they can submit." },
        { name: "Questions and addenda", body: "Clarifications reach every bidder at the same time, on the record." },
        {
          name: "Encrypted bids",
          body: "A bid's prices are locked on submit. Nobody can read them before opening, not even the owner.",
        },
        {
          name: "Opening committee",
          body: "Opens only after the deadline and when enough members attend. Every attendee confirms the minutes.",
        },
        {
          name: "Technical scoring and pass mark",
          body: "Assessors score each bid. A bid below the pass mark cannot be awarded.",
        },
        { name: "Award report", body: "One printable page: scores, prices, ranks, attendees and the award reason." },
        { name: "Letter of Award", body: "The CEO awards with a written reason. The contractor accepts in the app." },
      ] as Feature[],
    },
    {
      id: "contract",
      name: "Contract",
      titleLead: "Signed",
      titleRest: "on the exact version.",
      body: "The award becomes a contract without retyping. Everyone signs the same version, then the site is handed over.",
      who: "Owner · Consultant · Contractor",
      shot: "contract" as ScreenShot,
      viewer: "Owner CEO",
      caption: "Contract: signed by both sides, site handed over",
      features: [
        {
          name: "Contract draft from the award",
          body: "Parties, value and terms are carried over from the accepted award.",
        },
        {
          name: "Priced bill of quantities",
          body: "The BOQ the contractor priced becomes the contract's list of work.",
        },
        {
          name: "In-app signing",
          body: "Each party confirms the exact version. The record shows who signed which version, and when.",
        },
        {
          name: "Team and appointments",
          body: "Appoint the supervising consultant and give each person their role on the contract.",
        },
        {
          name: "Programme from Primavera P6",
          body: "Import the contractor's .xer or P6 XML file, review it, then track weekly progress.",
        },
        {
          name: "Inspection response times",
          body: "Agree how fast the consultant must answer an inspection request. Late answers are flagged.",
        },
        {
          name: "Three-party site handover",
          body: "Owner, consultant and contractor sign off the handover. Then site work opens.",
        },
      ] as Feature[],
    },
    {
      id: "site",
      name: "Site",
      titleLead: "Built,",
      titleRest: "and recorded.",
      body: "Made for the person standing on the slab: a phone, a photo and their voice. Everything lands on the same record.",
      who: "Consultant · Contractor",
      shot: "inspections" as ScreenShot,
      viewer: "Owner CEO",
      caption: "Inspections: response times and grades",
      features: [
        {
          name: "Shop drawings",
          body: "The contractor's shop drawing is checked against the approved design drawing before use.",
        },
        {
          name: "Inspection requests",
          body: "Request, inspect and grade. Each request keeps its photos, notes and answer.",
        },
        {
          name: "Snap and speak",
          body: "Hold one button to take a photo and describe the work. AI fills in the request; the engineer checks and sends.",
          soon: true,
        },
        {
          name: "Voice notes",
          body: "Speak instead of typing, in English or Arabic. Up to three voice notes stay with the record.",
        },
        {
          name: "Non-conformance reports",
          body: "Raise an NCR from a failed inspection and follow it until it is closed.",
        },
        { name: "Daily site report", body: "Weather, labour, equipment and progress, with photos, once a day." },
        { name: "Site quality view", body: "Inspection results and open NCRs across the whole project." },
        {
          name: "Works on the phone",
          body: "Add Blueprint Authority to the home screen like an app. No store download.",
        },
      ] as Feature[],
    },
    {
      id: "payment",
      name: "Payment",
      titleLead: "Paid",
      titleRest: "against approved work.",
      body: "A claim can only include work that was inspected and approved. Each step is certified by the right person.",
      who: "Owner · Consultant · Contractor",
      shot: "payments" as ScreenShot,
      viewer: "Owner CEO",
      caption: "Payments: from claim to verified payment",
      features: [
        {
          name: "Payment claims (IPC)",
          body: "The contractor claims quantities against BOQ lines and approved inspections.",
        },
        {
          name: "QS and Resident Engineer certification",
          body: "The consultant checks each line and certifies, or reduces with a reason.",
        },
        {
          name: "Owner approval",
          body: "The CEO sees gross, retention and net, then approves with the payment due date.",
        },
        {
          name: "Quantity disputes",
          body: "Disagree on a quantity on the record. The owner decides; the history keeps every step.",
        },
        { name: "Payment recorded", body: "Finance records the payment and the contractor confirms receipt." },
        { name: "Variation orders", body: "Propose and track changes to the contract's work." },
        { name: "Completion and defects", body: "Record completion and follow defects to the end." },
        {
          name: "Payment ledger",
          body: "Every claim, certificate and payment in one list. Download it as a spreadsheet.",
        },
      ] as Feature[],
    },
    {
      id: "everywhere",
      name: "Across the project",
      titleLead: "One record,",
      titleRest: "for everyone.",
      body: "The tools every company uses every day, whatever stage the project is in.",
      who: "Everyone, by role",
      shot: "activity" as ScreenShot,
      viewer: "Owner CEO",
      caption: "Activity log: who did what, and when",
      features: [
        {
          name: "Each company sees only its part",
          body: "Roles decide what each person can see and do. The owner's budget never leaves the owner's company.",
        },
        { name: "Activity log", body: "Every action, who did it and when. Nobody can edit or delete a line." },
        {
          name: "Team chat per contract",
          body: "Only the people appointed on the contract can read it. Messages link records but never approve them.",
        },
        {
          name: "Search and documents",
          body: "Find any drawing, request or claim on the project from one search box.",
        },
        {
          name: "Downloads and printing",
          body: "Download any list you can see, or print it as a PDF. Each download is logged.",
        },
        {
          name: "Daily digest email",
          body: "Opt in to one short email a day with what is waiting for you.",
          soon: true,
        },
        {
          name: "Roles from a list",
          body: "Pick a person, a role and a project. Ready-made permission sets do the rest.",
        },
        { name: "Invitations", body: "Each company's administrator invites colleagues by email." },
        {
          name: "Arabic and English, equal",
          body: "Every screen in both languages, right-to-left included. Each person picks theirs.",
        },
        { name: "Your own look", body: "Thirteen colour themes. Your choice follows you to any device." },
      ] as Feature[],
    },
  ],
  tools: {
    label: "Fig. 07 / Works with your tools",
    sub: "Autodesk · Primavera P6 · Excel",
    more: "How it works",
    titleLead: "Keep the tools",
    titleRest: "your team already uses.",
    body: "Drawings stay in CAD, programmes stay in P6. Blueprint Authority opens them, so everyone works from the same files.",
    cards: [
      {
        label: "A / Drawings",
        name: "Autodesk viewer",
        soon: true,
        titleLead: "Open a DWG",
        titleRest: "without CAD.",
        body: "Anyone who may read a drawing can open it in the browser, zoom in and see the site notes pinned on it.",
        points: ["DWG and DXF", "Pinned site notes", "Only for people allowed to read it"],
      },
      {
        label: "B / Programme",
        name: "Primavera P6",
        soon: false,
        titleLead: "Your P6 programme,",
        titleRest: "on the contract.",
        body: "The contractor uploads the .xer or P6 XML export. You review the activities, then track progress every week.",
        points: [".xer and P6 XML", "Review before it is saved", "Weekly progress against plan"],
      },
    ],
    programme: {
      viewer: "Contractor site manager",
      caption: "Programme: the approved baseline, activity by activity",
    },
  },
  roadmap: {
    label: "Fig. 08 / On the way",
    sub: "Planned / Not built yet",
    titleLead: "What comes",
    titleRest: "next.",
    body: "We say plainly what is not ready. These are planned and will be added to the same record.",
    items: [
      { name: "Penalties", body: "Delay and quality penalties on the contractor." },
      {
        name: "Retention release and final account",
        body: "Paying back retention and closing the contract financially.",
      },
      { name: "Online subscription payment", body: "Pay for your subscription online instead of by invoice." },
      { name: "Export back to Primavera P6", body: "Send the updated programme back as a P6 file." },
    ],
  },
  footer: {
    contact: "Fig. 10 / Contact",
    note: 'Screens, names and numbers come from a practice project in the app, with made-up companies and people. Items marked "Soon" are built but not switched on yet.',
  },
  closing: {
    label: "Fig. 09 / Start / Your first project",
    sub: "We set up your company and first project with you",
    titleLead: "Run it all",
    titleRest: "on one record.",
  },
};

export type FeaturesCopy = typeof en;

const ar: FeaturesCopy = {
  metaTitle: "المزايا",
  metaDescription:
    "كل مزايا Blueprint Authority، من الرسومات والمناقصات المغلقة إلى العقود وطلبات الاستلام في الموقع والمستخلصات، مع شاشات حقيقية من مشروع تجريبي.",
  hero: {
    label: "شكل ٠١ / المزايا / كل شيء على سجل واحد",
    sub: "{features} / ست مجموعات",
    titleLead: "كل خطوة في المشروع،",
    titleRest: "في مكان واحد.",
    body: "التصميم والمناقصة والعقد والموقع والدفع، ومعها الأدوات التي تستخدمها كل شركة كل يوم. كل مجموعة تعرض شاشة حقيقية من مشروع تجريبي داخل التطبيق، والصفحة تقول بوضوح ما لم يصل بعد.",
  },
  jumpLabel: "مجموعات المزايا",
  groupLabel: "شكل {number} / {name}",
  itemNumber: "{item}",
  featureCount: {
    one: "ميزة واحدة",
    two: "ميزتان",
    few: "{count} مزايا",
    many: "{count} ميزة",
    other: "{count} ميزة",
  },
  soon: "قريبًا",
  planned: "مخطَّط",
  groups: [
    {
      id: "design",
      name: "التصميم",
      titleLead: "معتمد،",
      titleRest: "لا مفترض.",
      body: "رسومات الاستشاري تُسجَّل وتُراجَع وتُعتمد في مكان واحد. والموقع لا يبني إلا من الإصدار المعتمد.",
      who: "المالك · الاستشاري",
      shot: "drawings",
      viewer: "الرئيس التنفيذي للمالك",
      caption: "الرسومات: التخصصات الخمسة معتمدة ومجمّدة",
      features: [
        { name: "سجل الرسومات", body: "كل رسمة برقمها وتخصصها وإصدارها الحالي. نزّله كجدول بيانات." },
        { name: "الإصدارات محفوظة دائمًا", body: "P01 وP02 وC01… كل إصدار يبقى في السجل مع من أصدره ومتى." },
        {
          name: "افتح DWG وDXF في المتصفح",
          body: "اعرض رسومات CAD بعارض Autodesk. لا تحتاج برنامج CAD لقراءتها.",
          soon: true,
        },
        { name: "ملاحظات مثبّتة للموقع", body: "مهندس التصميم يثبّت ملاحظة على النقطة نفسها في الرسمة لفريق الموقع." },
        { name: "التعليقات والردود", body: "التعليق يبقى مع الرسمة حتى يُغلق. واطبع سجل التعليقات." },
        { name: "خطابات الإرسال", body: "إصدار رسمي للرسومات، ومراقب الوثائق لدى المالك يسجّل الاستلام." },
        { name: "سلسلة المراجعة والاعتماد", body: "المراجع يوقّع، ثم يعتمد المالك. كل قرار يُسجَّل مع سببه." },
        { name: "مدد المراجعة", body: "اعرف كم استغرقت كل مراجعة في كل تخصص. اطبعها أو نزّلها." },
        { name: "عبء العمل على الفريق", body: "المديرون يرون من عليه تعليقات للرد ورسومات للمراجعة." },
      ],
    },
    {
      id: "tender",
      name: "المناقصة",
      titleLead: "مغلقة",
      titleRest: "حتى تُفتح.",
      body: "من كراسة الشروط إلى خطاب الترسية. الأسعار تبقى مشفّرة حتى تفتحها اللجنة معًا.",
      who: "المالك · المقاول",
      shot: "award",
      viewer: "الرئيس التنفيذي للمالك",
      caption: "تقرير الترسية: ثلاثة عطاءات مغلقة، فُتحت ورُتّبت",
      features: [
        { name: "إعداد المناقصة", body: "النطاق والمستندات والمواعيد وقواعد التقييم، تُصدر من التصميم المعتمد." },
        { name: "مناقصة عامة", body: "أي مقاول مسجّل يجد المناقصة المنشورة ويسجّل اهتمامه." },
        { name: "التأهيل المسبق", body: "افحص المتقدّمين قبل أن يتمكنوا من التقديم." },
        { name: "الاستفسارات والملاحق", body: "التوضيحات تصل لكل المتقدّمين في الوقت نفسه، وتبقى في السجل." },
        { name: "عطاءات مشفّرة", body: "أسعار العطاء تُقفل عند التقديم. لا أحد يقرؤها قبل الفتح، ولا حتى المالك." },
        { name: "لجنة الفتح", body: "لا تُفتح إلا بعد الموعد وبحضور العدد الكافي. وكل حاضر يؤكد المحضر." },
        {
          name: "التقييم الفني ودرجة النجاح",
          body: "المقيّمون يعطون درجة لكل عطاء. والعطاء تحت درجة النجاح لا يُرسى عليه.",
        },
        { name: "تقرير الترسية", body: "صفحة واحدة للطباعة: الدرجات والأسعار والترتيب والحضور وسبب الترسية." },
        { name: "خطاب الترسية", body: "الرئيس التنفيذي يُرسي مع ذكر السبب كتابةً. والمقاول يقبل من التطبيق." },
      ],
    },
    {
      id: "contract",
      name: "العقد",
      titleLead: "موقَّع",
      titleRest: "على النسخة نفسها.",
      body: "الترسية تصبح عقدًا بدون إعادة كتابة. الجميع يوقّع النسخة نفسها، ثم يُسلَّم الموقع.",
      who: "المالك · الاستشاري · المقاول",
      shot: "contract",
      viewer: "الرئيس التنفيذي للمالك",
      caption: "العقد: موقَّع من الطرفين، والموقع مسلَّم",
      features: [
        { name: "مسودة العقد من الترسية", body: "الأطراف والقيمة والشروط تُنقل من الترسية المقبولة." },
        { name: "جدول كميات مسعّر", body: "جدول الكميات الذي سعّره المقاول يصبح قائمة أعمال العقد." },
        { name: "التوقيع داخل التطبيق", body: "كل طرف يؤكد النسخة نفسها. والسجل يُظهر من وقّع أي نسخة ومتى." },
        { name: "الفريق والتعيينات", body: "عيّن الاستشاري المشرف وأعطِ كل شخص دوره في العقد." },
        {
          name: "البرنامج الزمني من Primavera P6",
          body: "استورد ملف XER أو P6 XML من المقاول، وراجعه، ثم تابع التقدم كل أسبوع.",
        },
        {
          name: "مدد الرد على طلبات الاستلام",
          body: "اتفقوا على سرعة رد الاستشاري على طلب الاستلام. والرد المتأخر يظهر بوضوح.",
        },
        {
          name: "تسليم الموقع من ثلاثة أطراف",
          body: "المالك والاستشاري والمقاول يوقّعون التسليم. ثم يبدأ العمل في الموقع.",
        },
      ],
    },
    {
      id: "site",
      name: "الموقع",
      titleLead: "يُبنى،",
      titleRest: "ويُسجَّل.",
      body: "مصمَّم لمن يقف على البلاطة: موبايل وصورة وصوته. وكل شيء يصل إلى السجل نفسه.",
      who: "الاستشاري · المقاول",
      shot: "inspections",
      viewer: "الرئيس التنفيذي للمالك",
      caption: "طلبات الاستلام: مدد الرد والدرجات",
      features: [
        { name: "رسومات التنفيذ", body: "رسمة التنفيذ من المقاول تُراجع مقابل رسمة التصميم المعتمدة قبل استخدامها." },
        { name: "طلبات الاستلام", body: "اطلب وافحص وقيّم. كل طلب يحتفظ بصوره وملاحظاته والرد عليه." },
        {
          name: "صوّر واتكلّم",
          body: "اضغط زرًا واحدًا لتصوّر العمل وتصفه. الذكاء الاصطناعي يملأ الطلب، والمهندس يراجعه ويرسله.",
          soon: true,
        },
        {
          name: "الملاحظات الصوتية",
          body: "تكلّم بدل الكتابة، بالعربي أو بالإنجليزي. وحتى ثلاث ملاحظات صوتية تبقى مع السجل.",
        },
        { name: "تقارير عدم المطابقة", body: "افتح تقرير عدم مطابقة من فحص لم ينجح وتابعه حتى يُغلق." },
        { name: "التقرير اليومي للموقع", body: "الطقس والعمالة والمعدات والتقدم، مع الصور، مرة كل يوم." },
        { name: "متابعة جودة الموقع", body: "نتائج طلبات الاستلام وتقارير عدم المطابقة المفتوحة في المشروع كله." },
        {
          name: "يعمل على الموبايل",
          body: "أضِف Blueprint Authority إلى الشاشة الرئيسية كأنه تطبيق. بدون متجر تطبيقات.",
        },
      ],
    },
    {
      id: "payment",
      name: "الدفع",
      titleLead: "يُصرف",
      titleRest: "مقابل أعمال معتمدة.",
      body: "المستخلص لا يضم إلا أعمالًا فُحصت واعتُمدت. وكل خطوة يعتمدها الشخص المسؤول عنها.",
      who: "المالك · الاستشاري · المقاول",
      shot: "payments",
      viewer: "الرئيس التنفيذي للمالك",
      caption: "المدفوعات: من المستخلص إلى الدفع الموثَّق",
      features: [
        { name: "المستخلصات", body: "المقاول يطالب بكميات مقابل بنود جدول الكميات وطلبات الاستلام المعتمدة." },
        {
          name: "اعتماد مهندس الكميات والمهندس المقيم",
          body: "الاستشاري يراجع كل بند ويعتمده، أو يخفّضه مع ذكر السبب.",
        },
        {
          name: "اعتماد المالك",
          body: "الرئيس التنفيذي يرى الإجمالي والمحتجز والصافي، ثم يعتمد مع تاريخ استحقاق الدفع.",
        },
        { name: "الخلاف على الكميات", body: "اعترض على كمية داخل السجل. المالك يقرّر، والسجل يحفظ كل خطوة." },
        { name: "تسجيل الدفع", body: "الإدارة المالية تسجّل الدفع، والمقاول يؤكد الاستلام." },
        { name: "أوامر التغيير", body: "اقترح تغييرات على أعمال العقد وتابعها." },
        { name: "الإنجاز والعيوب", body: "سجّل الإنجاز وتابع العيوب حتى النهاية." },
        { name: "دفتر المدفوعات", body: "كل مستخلص وشهادة ودفعة في قائمة واحدة. نزّلها كجدول بيانات." },
      ],
    },
    {
      id: "everywhere",
      name: "في كل المشروع",
      titleLead: "سجل واحد،",
      titleRest: "للجميع.",
      body: "الأدوات التي تستخدمها كل شركة كل يوم، في أي مرحلة كان المشروع.",
      who: "الجميع، حسب الدور",
      shot: "activity",
      viewer: "الرئيس التنفيذي للمالك",
      caption: "سجل النشاط: من فعل ماذا، ومتى",
      features: [
        {
          name: "كل شركة ترى ما يخصّها فقط",
          body: "الأدوار تحدد ما يراه كل شخص وما يفعله. وميزانية المالك لا تخرج من شركة المالك.",
        },
        { name: "سجل النشاط", body: "كل إجراء، ومن قام به ومتى. لا أحد يستطيع تعديل أو حذف أي سطر." },
        {
          name: "محادثة الفريق لكل عقد",
          body: "لا يقرؤها إلا المعيّنون على العقد. الرسائل تربط السجلات لكنها لا تعتمدها أبدًا.",
        },
        { name: "البحث والمستندات", body: "اعثر على أي رسمة أو طلب أو مستخلص في المشروع من خانة بحث واحدة." },
        { name: "التنزيل والطباعة", body: "نزّل أي قائمة تراها، أو اطبعها كملف PDF. وكل تنزيل يُسجَّل." },
        { name: "ملخص يومي بالبريد", body: "اشترك في رسالة قصيرة واحدة كل يوم بما ينتظرك.", soon: true },
        { name: "الأدوار من قائمة", body: "اختر شخصًا ودورًا ومشروعًا. ومجموعات الصلاحيات الجاهزة تتولى الباقي." },
        { name: "الدعوات", body: "مسؤول كل شركة يدعو زملاءه بالبريد الإلكتروني." },
        {
          name: "العربية والإنجليزية على قدم المساواة",
          body: "كل شاشة باللغتين، والاتجاه من اليمين لليسار أيضًا. وكل شخص يختار لغته.",
        },
        { name: "شكلك الخاص", body: "ثلاثة عشر نمطًا للألوان. واختيارك يتبعك على أي جهاز." },
      ],
    },
  ],
  tools: {
    label: "شكل ٠٧ / يعمل مع أدواتك",
    sub: "Autodesk · Primavera P6 · Excel",
    more: "كيف يعمل",
    titleLead: "احتفظ بالأدوات",
    titleRest: "التي يستخدمها فريقك.",
    body: "الرسومات تبقى في CAD، والبرامج الزمنية تبقى في P6. وBlueprint Authority يفتحها، فيعمل الجميع من الملفات نفسها.",
    cards: [
      {
        label: "أ / الرسومات",
        name: "عارض Autodesk",
        soon: true,
        titleLead: "افتح ملف DWG",
        titleRest: "بدون CAD.",
        body: "كل من يحق له قراءة الرسمة يفتحها في المتصفح، ويكبّرها، ويرى ملاحظات الموقع المثبّتة عليها.",
        points: ["DWG وDXF", "ملاحظات الموقع المثبّتة", "فقط لمن يحق له قراءتها"],
      },
      {
        label: "ب / البرنامج الزمني",
        name: "Primavera P6",
        soon: false,
        titleLead: "برنامجك من P6،",
        titleRest: "على العقد.",
        body: "المقاول يرفع ملف XER أو P6 XML. أنت تراجع الأنشطة، ثم تتابع التقدم كل أسبوع.",
        points: ["XER وP6 XML", "مراجعة قبل الحفظ", "التقدم الأسبوعي مقابل الخطة"],
      },
    ],
    programme: {
      viewer: "مدير موقع المقاول",
      caption: "البرنامج الزمني: خط الأساس المعتمد، نشاطًا بنشاط",
    },
  },
  roadmap: {
    label: "شكل ٠٨ / في الطريق",
    sub: "مخطَّط / لم يُبنَ بعد",
    titleLead: "ما القادم",
    titleRest: "بعد ذلك.",
    body: "نقول بوضوح ما ليس جاهزًا. هذه مخطَّطة وستُضاف إلى السجل نفسه.",
    items: [
      { name: "الغرامات", body: "غرامات التأخير والجودة على المقاول." },
      { name: "رد المحتجز والحساب الختامي", body: "صرف المبالغ المحتجزة وإغلاق العقد ماليًا." },
      { name: "دفع الاشتراك أونلاين", body: "ادفع اشتراكك أونلاين بدل الفاتورة." },
      { name: "التصدير إلى Primavera P6", body: "أرسل البرنامج المحدَّث كملف P6." },
    ],
  },
  footer: {
    contact: "شكل ١٠ / تواصل",
    note: "الشاشات والأسماء والأرقام من مشروع تجريبي داخل التطبيق، بشركات وأشخاص غير حقيقيين. والمزايا المعلَّمة «قريبًا» مبنية لكنها لم تُفعَّل بعد.",
  },
  closing: {
    label: "شكل ٠٩ / ابدأ / مشروعك الأول",
    sub: "نجهّز معك شركتك وأول مشروع",
    titleLead: "أدِر كل شيء",
    titleRest: "على سجل واحد.",
  },
};

export const featuresCopy: Record<DashboardLocale, FeaturesCopy> = { en, ar };

export type FeatureGroup = FeaturesCopy["groups"][number];
