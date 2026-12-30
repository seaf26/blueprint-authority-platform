/**
 * The 13 job guides (owner request 11 Dec 2026, UX plan step 6). One short guide per job, in English and Arabic:
 * what you do, where things are, and your main tasks step by step. Shown on the Help page and printable as a PDF.
 * Menu words below match the app's own labels; keep them in step when a label changes.
 */

export type GuideText = { readonly en: string; readonly ar: string };

export type GuideTask = {
  readonly title: GuideText;
  readonly steps: readonly GuideText[];
};

export type Guide = {
  readonly id: string;
  /** Company type the job belongs to, for grouping on the Help page. */
  readonly company: "Any" | "Owner" | "Consultant" | "Contractor" | "Platform";
  /** Role ids that make this the person's own guide. */
  readonly roles: readonly string[];
  readonly title: GuideText;
  readonly who: GuideText;
  readonly where: readonly GuideText[];
  readonly tasks: readonly GuideTask[];
  readonly tips: readonly GuideText[];
};

const t = (en: string, ar: string): GuideText => ({ en, ar });

/** Shared opening lines that every guide starts from. */
export const GUIDE_BASICS: readonly GuideText[] = [
  t(
    'Home shows today\'s date, a one-line summary and "Your tasks today": everything waiting on you, most urgent first. Click a task to go straight to it.',
    "تعرض الرئيسية تاريخ اليوم وملخصًا في سطر و«مهامك اليوم»: كل ما ينتظرك، الأكثر إلحاحًا أولًا. اضغط على المهمة لتنتقل إليها مباشرة.",
  ),
  t(
    "The side menu has your projects. Inside a project it shows the stages: Overview, Design, Tender, Contract, Site, Payments and Records. The arrow next to a stage shows its pages.",
    "تضم القائمة الجانبية مشروعاتك. داخل المشروع تعرض المراحل: نظرة عامة، التصميم، المناقصة، العقد، الموقع، المستخلصات والسجلات. السهم بجانب المرحلة يعرض صفحاتها.",
  ),
  t(
    'Press Ctrl+K (or the search button at the top) and type what you want to do, in English or Arabic, for example "payment" or "شهادة دفع".',
    "اضغط Ctrl+K (أو زر البحث في الأعلى) واكتب ما تريد فعله بالعربية أو الإنجليزية، مثل «شهادة دفع» أو «payment».",
  ),
  t(
    "The language button at the top switches between English and Arabic. The settings button changes colours and layout; your choice follows you on every device.",
    "زر اللغة في الأعلى يبدّل بين العربية والإنجليزية. زر الإعدادات يغيّر الألوان والتخطيط، ويتبعك اختيارك على كل جهاز.",
  ),
];

export const GUIDES: readonly Guide[] = [
  {
    id: "company-admin",
    company: "Any",
    roles: ["owner-administrator"],
    title: t("Company administrator", "مسؤول الشركة"),
    who: t(
      "You set up your company: who works in it, what each person may do, the company profile and logo, and the subscription.",
      "تجهّز شركتك: من يعمل بها، وما يحق لكل شخص فعله، وملف الشركة وشعارها، والاشتراك.",
    ),
    where: [
      t("Company members: invite people and see who is active.", "أعضاء الشركة: دعوة الأشخاص ومعرفة النشطين منهم."),
      t(
        "Role access: give a person a role on the company, a project, a tender or a contract.",
        "صلاحيات الأدوار: منح شخص دورًا على الشركة أو مشروع أو مناقصة أو عقد.",
      ),
      t(
        "Company profile: name, address and the logo printed on your forms.",
        "ملف الشركة: الاسم والعنوان والشعار الذي يُطبع على نماذجك.",
      ),
      t("Subscription: your plan and its limits.", "الاشتراك: باقتك وحدودها."),
    ],
    tasks: [
      {
        title: t("Invite a colleague", "دعوة زميل"),
        steps: [
          t("In the menu, open Company members.", "من القائمة افتح أعضاء الشركة."),
          t(
            'Under "Invite a colleague", type the email and a name or job title.',
            "في «دعوة زميل» اكتب البريد الإلكتروني والاسم أو المسمى الوظيفي.",
          ),
          t(
            "Tick Company administrator only if they should manage the company too, then press Send invitation.",
            "اختر «مسؤول الشركة» فقط إن كان سيدير الشركة أيضًا، ثم اضغط إرسال الدعوة.",
          ),
        ],
      },
      {
        title: t("Give someone a role", "منح شخص دورًا"),
        steps: [
          t("In the menu, open Role access.", "من القائمة افتح صلاحيات الأدوار."),
          t(
            "Choose the person, the role, and where it applies: the whole company, one project, one tender or one contract.",
            "اختر الشخص والدور ومكان تطبيقه: الشركة كلها أو مشروع أو مناقصة أو عقد.",
          ),
          t(
            "Set the dates and save. The person sees the new pages the next time they open the app.",
            "حدّد التواريخ واحفظ. يرى الشخص الصفحات الجديدة عند فتح التطبيق مرة أخرى.",
          ),
        ],
      },
      {
        title: t("Add your logo to printed forms", "إضافة شعارك إلى النماذج المطبوعة"),
        steps: [
          t("In the menu, open Company profile.", "من القائمة افتح ملف الشركة."),
          t(
            "Upload the logo and save. Site forms and reports print with it from then on.",
            "ارفع الشعار واحفظ. تُطبع النماذج والتقارير الميدانية به بعد ذلك.",
          ),
        ],
      },
      {
        title: t("Turn on two-step sign-in for everyone", "تفعيل الدخول بخطوتين للجميع"),
        steps: [
          t(
            "Open Account settings from your name at the bottom of the menu.",
            "افتح إعدادات الحساب من اسمك أسفل القائمة.",
          ),
          t(
            'Turn on "Require two-step for everyone in your company". Only the billing administrator can change this.',
            "فعّل «اشتراط الخطوتين لكل أفراد شركتك». يملك مسؤول الفواتير وحده تغيير ذلك.",
          ),
        ],
      },
    ],
    tips: [
      t(
        "Give each person only the roles they need. The app shows them only the pages those roles allow.",
        "امنح كل شخص الأدوار التي يحتاجها فقط. يعرض له التطبيق الصفحات التي تسمح بها تلك الأدوار فقط.",
      ),
      t(
        "When someone leaves, end their roles in Role access; their past records stay.",
        "عند مغادرة شخص أنهِ أدواره من صلاحيات الأدوار؛ تبقى سجلاته السابقة.",
      ),
    ],
  },
  {
    id: "owner-ceo",
    company: "Owner",
    roles: ["owner-ceo"],
    title: t("Owner CEO", "الرئيس التنفيذي للمالك"),
    who: t(
      "You give the final word: you approve design revisions, award tenders, sign contracts and approve payment certificates.",
      "لك الكلمة الأخيرة: تعتمد مراجعات التصميم، وترسي المناقصات، وتوقّع العقود، وتوافق على شهادات الدفع.",
    ),
    where: [
      t(
        "Home: every project's stage and figures, and what waits on you.",
        "الرئيسية: مرحلة كل مشروع وأرقامه، وما ينتظرك.",
      ),
      t("Design: drawings waiting for your approval.", "التصميم: اللوحات التي تنتظر اعتمادك."),
      t("Tender: opening session, award report and award.", "المناقصة: جلسة الفتح وتقرير الترسية والترسية."),
      t("Contract and Payments: signing and payment certificates.", "العقد والمستخلصات: التوقيع وشهادات الدفع."),
      t(
        "Records: the activity log shows who did what on your projects.",
        "السجلات: يعرض سجل النشاط من فعل ماذا في مشروعاتك.",
      ),
    ],
    tasks: [
      {
        title: t("Approve or reject a drawing revision", "اعتماد مراجعة لوحة أو رفضها"),
        steps: [
          t('On Home, click the drawing under "Your tasks today".', "من الرئيسية اضغط على اللوحة في «مهامك اليوم»."),
          t(
            "Look at the drawing and the consultant's sign-off, then press Approve or Reject and confirm.",
            "راجع اللوحة وتوقيع الاستشاري، ثم اضغط اعتماد أو رفض وأكّد.",
          ),
        ],
      },
      {
        title: t("Award a tender", "ترسية مناقصة"),
        steps: [
          t(
            "Open the project, then Tender in the menu, then Bid opening and award.",
            "افتح المشروع ثم المناقصة من القائمة ثم «فتح العطاءات والترسية».",
          ),
          t(
            "Read the award report (you can print it), then approve the award.",
            "اقرأ تقرير الترسية (يمكنك طباعته)، ثم اعتمد الترسية.",
          ),
        ],
      },
      {
        title: t("Sign the contract", "توقيع العقد"),
        steps: [
          t('On Home, click "Contracts to sign".', "من الرئيسية اضغط «عقود للتوقيع»."),
          t("Check the final version and sign.", "راجع النسخة النهائية ووقّع."),
        ],
      },
      {
        title: t("Approve a payment certificate", "الموافقة على شهادة دفع"),
        steps: [
          t(
            'On Home, click the claim under "Payment claims to approve".',
            "من الرئيسية اضغط على المستخلص في «مستخلصات للموافقة».",
          ),
          t(
            "Check the certified amount, enter the payable amount and approve.",
            "راجع المبلغ المعتمد، وأدخل المبلغ المستحق ووافق.",
          ),
        ],
      },
    ],
    tips: [
      t(
        "Ask your project (on the project Overview) answers questions about site work and progress.",
        "«اسأل عن مشروعك» في نظرة عامة على المشروع يجيب عن أسئلة أعمال الموقع والتقدم.",
      ),
      t(
        "Every list can be exported or printed; the export is logged.",
        "يمكن تصدير أي قائمة أو طباعتها؛ ويُسجَّل التصدير.",
      ),
    ],
  },
  {
    id: "owner-pm",
    company: "Owner",
    roles: ["owner-project-manager"],
    title: t("Owner project manager", "مدير المشروع لدى المالك"),
    who: t(
      "You run the owner's projects: you create them, appoint the design consultant and the site supervision, and sign the site handover.",
      "تدير مشروعات المالك: تنشئها، وتعيّن استشاري التصميم والإشراف على الموقع، وتوقّع تسليم الموقع.",
    ),
    where: [
      t("Projects: all your projects and New project.", "المشروعات: كل مشروعاتك ومشروع جديد."),
      t(
        "Overview: where the project stands, its parts and each contract's pages.",
        "نظرة عامة: موقف المشروع وأجزاؤه وصفحات كل عقد.",
      ),
      t("Contract > Appointments and Site handover.", "العقد > التعيينات وتسليم الموقع."),
    ],
    tasks: [
      {
        title: t("Start a new project", "بدء مشروع جديد"),
        steps: [
          t("In the menu, open Projects, then New project.", "من القائمة افتح المشروعات ثم مشروع جديد."),
          t("Fill in the name, type, location and dates, and save.", "أدخل الاسم والنوع والموقع والتواريخ واحفظ."),
        ],
      },
      {
        title: t("Appoint the design consultant", "تعيين استشاري التصميم"),
        steps: [
          t(
            "Open the project. On its Overview, find the Design Consultant box.",
            "افتح المشروع. في نظرة عامة ابحث عن مربع «الاستشاري التصميمي».",
          ),
          t("Choose the consultant company and press Appoint.", "اختر شركة الاستشارات واضغط «تعيين»."),
        ],
      },
      {
        title: t("Appoint site supervision", "تعيين الإشراف على الموقع"),
        steps: [
          t("Open the project, then Contract, then Appointments.", "افتح المشروع ثم العقد ثم التعيينات."),
          t(
            "In the Execution Consultant box, choose the consultant company and press Appoint.",
            "في مربع «الاستشاري المشرف على التنفيذ» اختر شركة الاستشارات واضغط «تعيين».",
          ),
        ],
      },
      {
        title: t("Sign the site handover", "توقيع تسليم الموقع"),
        steps: [
          t("Open the project, then Contract, then Site handover.", "افتح المشروع ثم العقد ثم تسليم الموقع."),
          t(
            "Check the handover files and sign. The site opens once all three parties have signed.",
            "راجع ملفات التسليم ووقّع. يُفتح الموقع بعد توقيع الأطراف الثلاثة.",
          ),
        ],
      },
    ],
    tips: [
      t(
        "The project Overview shows each contract's pages at once: handover, programme, inspection deadlines and more.",
        "تعرض نظرة عامة على المشروع صفحات كل عقد مباشرة: التسليم والبرنامج ومهل الفحص وغيرها.",
      ),
    ],
  },
  {
    id: "owner-procurement",
    company: "Owner",
    roles: ["owner-procurement-manager", "owner-document-controller", "owner-technical-reviewer"],
    title: t("Owner procurement and document control", "المشتريات وضبط المستندات لدى المالك"),
    who: t(
      "You prepare and run the tender, keep the project's documents in order, and draft the contract and its bill of quantities.",
      "تجهّز المناقصة وتديرها، وتنظّم مستندات المشروع، وتعدّ مسودة العقد وجدول الكميات.",
    ),
    where: [
      t("Tender: the tender's pages, from documents to opening.", "المناقصة: صفحات المناقصة من المستندات حتى الفتح."),
      t("Contract > Draft & BOQ: the contract draft and bill of quantities.", "العقد > المسودة وجدول الكميات."),
      t(
        "Records > Documents: every project document in one place.",
        "السجلات > المستندات: كل مستندات المشروع في مكان واحد.",
      ),
    ],
    tasks: [
      {
        title: t("Set the prequalification questions", "إعداد أسئلة التأهيل المسبق"),
        steps: [
          t(
            "Open the project, then Tender, then Open tender, then Pre-qualification questions.",
            "افتح المشروع ثم المناقصة ثم «فتح المناقصة» ثم «أسئلة التأهيل المسبق».",
          ),
          t("Add or edit the questions and save.", "أضف الأسئلة أو عدّلها واحفظ."),
        ],
      },
      {
        title: t("Set up the evaluation and committee", "إعداد التقييم واللجنة"),
        steps: [
          t(
            "In the menu, open Tenders, then Tender openings, then Open readiness workspace, then Configure technical evaluation.",
            "من القائمة افتح المناقصات ثم «جلسات فتح المظاريف» ثم «فتح مساحة الاستعداد» ثم «إعداد التقييم الفني».",
          ),
          t(
            "Enter the criteria and weights, choose the committee, and save.",
            "أدخل المعايير والأوزان، واختر اللجنة، واحفظ.",
          ),
        ],
      },
      {
        title: t("Answer a bidder question or publish an addendum", "الرد على سؤال مقاول أو نشر ملحق"),
        steps: [
          t(
            'On Home, click "Bidder questions to answer"; it opens the tender\'s documents page with the questions.',
            "من الرئيسية اضغط «أسئلة المتقدمين بانتظار الرد»؛ تفتح صفحة مستندات المناقصة وفيها الأسئلة.",
          ),
          t("Write the answer, or add an addendum, and publish.", "اكتب الرد أو أضف ملحقًا، ثم انشر."),
        ],
      },
      {
        title: t("Import the bill of quantities", "استيراد جدول الكميات"),
        steps: [
          t("Open Contract, then Draft & BOQ.", "افتح العقد ثم المسودة وجدول الكميات."),
          t(
            'Under "Import from CSV", choose the file, press Import, check the rows and save.',
            "في «استيراد من ملف CSV» اختر الملف واضغط استيراد، وراجع الصفوف واحفظ.",
          ),
        ],
      },
    ],
    tips: [t("Search (Ctrl+K) finds any document by name or number.", "البحث (Ctrl+K) يجد أي مستند بالاسم أو الرقم.")],
  },
  {
    id: "owner-tender-committee",
    company: "Owner",
    roles: ["owner-technical-evaluator", "owner-tender-committee-chair", "owner-tender-committee-member"],
    title: t("Tender committee and evaluators", "لجنة المناقصة والمقيّمون"),
    who: t(
      "You review the bidders' prequalification, score the technical bids, and open the bids in the opening session.",
      "تراجع تأهيل المتقدمين، وتقيّم العروض الفنية، وتفتح العطاءات في جلسة الفتح.",
    ),
    where: [
      t("Home: reviews and scoring waiting on you.", "الرئيسية: المراجعات والتقييمات التي تنتظرك."),
      t(
        "Tenders in the menu: Prequalification review, Technical bid review and Tender openings.",
        "المناقصات في القائمة: مراجعة التأهيل، مراجعة العروض الفنية وجلسات فتح المظاريف.",
      ),
    ],
    tasks: [
      {
        title: t("Review a bidder's prequalification", "مراجعة تأهيل متقدم"),
        steps: [
          t('On Home, click the bidder under "Evaluations".', "من الرئيسية اضغط على المتقدم في «التقييمات»."),
          t(
            "Read the answers and documents, record your decision and save.",
            "اقرأ الإجابات والمستندات، وسجّل قرارك واحفظ.",
          ),
        ],
      },
      {
        title: t("Score a technical bid", "تقييم عرض فني"),
        steps: [
          t('On Home, click the bid under "Technical reviews".', "من الرئيسية اضغط على العرض في «المراجعات الفنية»."),
          t(
            "For each criterion, enter the score and your reasons, then record.",
            "لكل معيار أدخل الدرجة وأسبابك، ثم سجّل.",
          ),
          t(
            "If something is unclear, write a clarification request to the bidder on the same page.",
            "إن كان هناك غموض اكتب طلب استيضاح للمتقدم في الصفحة نفسها.",
          ),
        ],
      },
      {
        title: t("Join the opening session", "حضور جلسة الفتح"),
        steps: [
          t(
            "In the menu, open Tenders, then Tender openings, then Open readiness workspace, then Opening session and award.",
            "من القائمة افتح المناقصات ثم «جلسات فتح المظاريف» ثم «فتح مساحة الاستعداد» ثم «جلسة الفتح والترسية».",
          ),
          t(
            "Check in, then follow the session as the bids are opened.",
            "سجّل حضورك ثم تابع الجلسة أثناء فتح العطاءات.",
          ),
        ],
      },
    ],
    tips: [
      t(
        "Your scores stay private until the committee chair closes the review.",
        "تبقى درجاتك خاصة حتى يغلق رئيس اللجنة المراجعة.",
      ),
    ],
  },
  {
    id: "owner-finance",
    company: "Owner",
    roles: ["owner-finance", "owner-auditor"],
    title: t("Owner finance and treasury", "المالية والخزينة لدى المالك"),
    who: t(
      "You approve the payment certificates sent by the consultant and record the payments made to the contractor.",
      "توافق على شهادات الدفع المرسلة من الاستشاري وتسجّل المدفوعات للمقاول.",
    ),
    where: [
      t("Home: payment claims to approve and payments to record.", "الرئيسية: مستخلصات للموافقة ومدفوعات للتسجيل."),
      t(
        "Payments: every certificate on the contract, with its status and history.",
        "المستخلصات: كل شهادة على العقد بحالتها وسجلها.",
      ),
    ],
    tasks: [
      {
        title: t("Approve a payment certificate", "الموافقة على شهادة دفع"),
        steps: [
          t(
            'On Home, click the claim under "Payment claims to approve".',
            "من الرئيسية اضغط على المستخلص في «مستخلصات للموافقة».",
          ),
          t(
            "Check the certified lines, enter the payable amount and approve.",
            "راجع البنود المعتمدة، وأدخل المبلغ المستحق ووافق.",
          ),
        ],
      },
      {
        title: t("Record a payment", "تسجيل دفعة"),
        steps: [
          t(
            'On Home, click the certificate under "Payments to record".',
            "من الرئيسية اضغط على الشهادة في «مدفوعات للتسجيل».",
          ),
          t(
            "Enter the transfer reference and date, attach the bank advice and save.",
            "أدخل مرجع التحويل وتاريخه، وأرفق إشعار البنك واحفظ.",
          ),
          t(
            "The contractor then confirms receipt; the certificate shows as Paid.",
            "يؤكد المقاول الاستلام بعد ذلك؛ وتظهر الشهادة «مدفوعة».",
          ),
        ],
      },
    ],
    tips: [
      t(
        "Search (Ctrl+K) only offers you payment actions; other contract changes are for other roles.",
        "البحث (Ctrl+K) يعرض لك إجراءات الدفع فقط؛ تغييرات العقد الأخرى لأدوار أخرى.",
      ),
    ],
  },
  {
    id: "consultant-director",
    company: "Consultant",
    roles: ["consultant-project-director", "design-project-director"],
    title: t("Consultant project director", "مدير المشروع لدى الاستشاري"),
    who: t(
      "You lead your company's work on the project: you follow the design team, answer bidder questions and take part in the technical evaluation.",
      "تقود عمل شركتك في المشروع: تتابع فريق التصميم، وتجيب أسئلة المتقدمين، وتشارك في التقييم الفني.",
    ),
    where: [
      t("Home: your team's work and what waits on you.", "الرئيسية: عمل فريقك وما ينتظرك."),
      t("Design: the drawing register, reviews and transmittals.", "التصميم: سجل اللوحات والمراجعات وكشوف الإرسال."),
      t("Home: bidder questions waiting for your answer.", "الرئيسية: أسئلة المتقدمين التي تنتظر ردك."),
    ],
    tasks: [
      {
        title: t("Follow the design progress", "متابعة تقدم التصميم"),
        steps: [
          t("Open the project, then Design.", "افتح المشروع ثم التصميم."),
          t(
            "The register shows each drawing's status; click one to see its history.",
            "يعرض السجل حالة كل لوحة؛ اضغط على أي لوحة لرؤية سجلها.",
          ),
        ],
      },
      {
        title: t("Answer a bidder question", "الرد على سؤال متقدم"),
        steps: [
          t(
            'On Home, click "Bidder questions to answer"; it opens the tender\'s documents page with the questions.',
            "من الرئيسية اضغط «أسئلة المتقدمين بانتظار الرد»؛ تفتح صفحة مستندات المناقصة وفيها الأسئلة.",
          ),
          t("Write the answer and send it.", "اكتب الرد وأرسله."),
        ],
      },
      {
        title: t("Score a technical bid", "تقييم عرض فني"),
        steps: [
          t('On Home, click the bid under "Technical reviews".', "من الرئيسية اضغط على العرض في «المراجعات الفنية»."),
          t("Enter the score and reasons for each criterion, then record.", "أدخل الدرجة والأسباب لكل معيار ثم سجّل."),
        ],
      },
    ],
    tips: [
      t("Design > Workload shows how busy each of your people is.", "التصميم > عبء العمل يعرض انشغال كل شخص من فريقك."),
    ],
  },
  {
    id: "consultant-design",
    company: "Consultant",
    roles: [
      "design-lead-architect",
      "design-discipline-engineer",
      "design-document-controller",
      "consultant-discipline-engineer",
      "consultant-document-controller",
    ],
    title: t("Design engineer and document controller", "مهندس التصميم ومسؤول المستندات"),
    who: t(
      "You produce and issue the drawings: you upload revisions, answer review comments and send transmittals.",
      "تُعِدّ اللوحات وتصدرها: ترفع المراجعات، وترد على ملاحظات المراجعة، وترسل كشوف الإرسال.",
    ),
    where: [
      t(
        "Design: the drawing register; click a drawing to open its page.",
        "التصميم: سجل اللوحات؛ اضغط على لوحة لفتح صفحتها.",
      ),
      t(
        "Design tabs: Drawings, Review, Comments and Transmittals.",
        "تبويبات التصميم: اللوحات، المراجعة، الملاحظات وكشوف الإرسال.",
      ),
    ],
    tasks: [
      {
        title: t("Submit a new revision", "تقديم مراجعة جديدة"),
        steps: [
          t("Open the project, then Design, then the drawing.", "افتح المشروع ثم التصميم ثم اللوحة."),
          t(
            'In "Reserve a revision", enter the revision code and reserve it.',
            "في «حجز مراجعة» أدخل رمز المراجعة واحجزه.",
          ),
          t("Upload the file and submit.", "ارفع الملف وقدّمه."),
        ],
      },
      {
        title: t("Answer a review comment", "الرد على ملاحظة مراجعة"),
        steps: [
          t(
            "On Home, click the comment, or open Design then the Comments tab.",
            "من الرئيسية اضغط على الملاحظة، أو افتح التصميم ثم تبويب الملاحظات.",
          ),
          t("Write your answer and submit.", "اكتب ردك وقدّمه."),
        ],
      },
      {
        title: t("Issue a transmittal", "إصدار كشف إرسال"),
        steps: [
          t(
            "Open Design, then Transmittals, and press Create draft.",
            "افتح التصميم ثم كشوف الإرسال واضغط إنشاء مسودة.",
          ),
          t(
            "Add the drawings and the cover letter, then Issue and confirm.",
            "أضف اللوحات وخطاب الغلاف، ثم إصدار وأكّد.",
          ),
        ],
      },
      {
        title: t("Pin a comment on a drawing", "تثبيت ملاحظة على لوحة"),
        steps: [
          t("Open the drawing; the viewer opens as you scroll to it.", "افتح اللوحة؛ يفتح العارض عند الوصول إليه."),
          t(
            "Press Comment on drawing, click the spot, write the comment and submit.",
            "اضغط «ملاحظة على اللوحة»، ثم اضغط على الموضع، واكتب الملاحظة وقدّمها.",
          ),
        ],
      },
    ],
    tips: [
      t("Compare a revision with an earlier one from the drawing page.", "قارن مراجعة بمراجعة سابقة من صفحة اللوحة."),
    ],
  },
  {
    id: "consultant-site",
    company: "Consultant",
    roles: [
      "execution-resident-engineer",
      "execution-site-engineer",
      "execution-scheduler",
      "execution-document-controller",
      "execution-quantity-surveyor",
    ],
    title: t(
      "Site supervision: resident engineer, site engineer, QS",
      "الإشراف على الموقع: المهندس المقيم ومهندس الموقع ومهندس الكميات",
    ),
    who: t(
      "You supervise the works: you answer inspection requests, RFIs and NCRs, review the programme, and measure and certify payment claims.",
      "تشرف على الأعمال: ترد على طلبات الفحص وطلبات الاستيضاح وتقارير عدم المطابقة، وتراجع البرنامج الزمني، وتقيس المستخلصات وتعتمدها.",
    ),
    where: [
      t(
        "Home: inspections, RFIs, NCRs and claims waiting on you.",
        "الرئيسية: الفحوصات وطلبات الاستيضاح وتقارير عدم المطابقة والمستخلصات التي تنتظرك.",
      ),
      t(
        "Site: the waiting queues first, then the records and history.",
        "الموقع: قوائم الانتظار أولًا ثم السجلات والتاريخ.",
      ),
      t("Site forms: one button per form type.", "النماذج الميدانية: زر لكل نوع نموذج."),
      t("Payments: certificates to measure and certify.", "المستخلصات: الشهادات للقياس والاعتماد."),
    ],
    tasks: [
      {
        title: t(
          "Send a new inspection request to an engineer (resident engineer)",
          "إرسال طلب فحص جديد إلى مهندس (المهندس المقيم)",
        ),
        steps: [
          t(
            'On Home, click the request under "Inspection requests to send to an engineer".',
            "من الرئيسية اضغط على الطلب في «طلبات فحص لإرسالها إلى مهندس».",
          ),
          t("Choose the site engineer and press Send to engineer.", "اختر مهندس الموقع واضغط «أرسل إلى المهندس»."),
        ],
      },
      {
        title: t("Grade an inspection", "تقييم فحص"),
        steps: [
          t(
            "On Home or the Site page, press Claim on the request.",
            "من الرئيسية أو صفحة الموقع اضغط «استلام» على الطلب.",
          ),
          t(
            "The inspection opens at the grade form: choose the grade, add notes or photos, and submit.",
            "يفتح الفحص عند نموذج التقييم: اختر التقييم، وأضف ملاحظات أو صورًا، وقدّمه.",
          ),
        ],
      },
      {
        title: t("Answer an RFI or close an NCR", "الرد على طلب استيضاح أو إغلاق تقرير عدم مطابقة"),
        steps: [
          t("On Home, click the RFI or NCR.", "من الرئيسية اضغط على طلب الاستيضاح أو تقرير عدم المطابقة."),
          t("Write the answer or decision and submit.", "اكتب الرد أو القرار وقدّمه."),
        ],
      },
      {
        title: t("Certify a payment claim", "اعتماد مستخلص"),
        steps: [
          t(
            'On Home, click the claim under "Payment claims to measure and certify" or "to certify".',
            "من الرئيسية اضغط على المستخلص في «مستخلصات للقياس والاعتماد» أو «للاعتماد».",
          ),
          t(
            "Check or adjust each quantity, add a note where you change one, and certify.",
            "راجع كل كمية أو عدّلها، وأضف ملاحظة عند التعديل، ثم اعتمد.",
          ),
        ],
      },
      {
        title: t("Review the programme", "مراجعة البرنامج الزمني"),
        steps: [
          t('On Home, click "Programmes to review".', "من الرئيسية اضغط «برامج زمنية للمراجعة»."),
          t("Choose Approve or Reject, add your reason and submit.", "اختر اعتماد أو رفض، وأضف السبب وقدّم."),
        ],
      },
    ],
    tips: [
      t(
        "On site, use your phone: the app works offline and sends when you are back online.",
        "في الموقع استخدم هاتفك: يعمل التطبيق دون اتصال ويرسل عند عودة الاتصال.",
      ),
    ],
  },
  {
    id: "contractor-director",
    company: "Contractor",
    roles: ["contractor-director", "contractor-contracts-manager"],
    title: t("Contractor director and contracts manager", "مدير المقاول ومدير العقود"),
    who: t(
      "You win and sign the work: you register for tenders, submit bids, answer the letter of award, sign the contract and confirm payments received.",
      "تفوز بالعمل وتوقّعه: تسجّل في المناقصات، وتقدّم العطاءات، وترد على خطاب الترسية، وتوقّع العقد، وتؤكد استلام المدفوعات.",
    ),
    where: [
      t("Tenders > My Tenders: the tenders you take part in.", "المناقصات > مناقصاتي: المناقصات التي تشارك فيها."),
      t(
        "Tender: the tender's documents, your prequalification and the letter of award.",
        "المناقصة: مستندات المناقصة وتأهيلك وخطاب الترسية.",
      ),
      t("Contract and Payments.", "العقد والمستخلصات."),
    ],
    tasks: [
      {
        title: t("Submit a sealed bid", "تقديم عطاء مختوم"),
        steps: [
          t(
            "In the menu, open Tenders, then My Tenders, and press Issued documents on the tender.",
            "من القائمة افتح المناقصات ثم مناقصاتي، واضغط «المستندات الصادرة» على المناقصة.",
          ),
          t("Upload the technical file and the financial file.", "ارفع الملف الفني والملف المالي."),
          t(
            "Press Submit. Nobody can open your bid before the opening session.",
            "اضغط تقديم. لا يمكن لأحد فتح عطائك قبل جلسة الفتح.",
          ),
        ],
      },
      {
        title: t("Accept or decline the letter of award", "قبول خطاب الترسية أو رفضه"),
        steps: [
          t('On Home, click "Letters of award to answer".', "من الرئيسية اضغط «خطابات ترسية بانتظار ردك»."),
          t(
            "Read the letter, add a note if needed, and accept or decline.",
            "اقرأ الخطاب، وأضف ملاحظة إن لزم، ثم اقبل أو ارفض.",
          ),
        ],
      },
      {
        title: t("Sign the contract", "توقيع العقد"),
        steps: [
          t('On Home, click "Contracts to sign".', "من الرئيسية اضغط «عقود للتوقيع»."),
          t("Check the final version and sign.", "راجع النسخة النهائية ووقّع."),
        ],
      },
      {
        title: t("Approve in Accounting", "الاعتماد في المحاسبة"),
        steps: [
          t(
            "Open Accounting, then To do. It lists the bills, the accounts list and the bank statements that wait for you.",
            "افتح «المحاسبة» ثم «المطلوب». ستجد الفواتير وقائمة الحسابات وكشوف البنك التي تنتظرك.",
          ),
          t(
            "Bank statement: check that the difference is zero, then confirm it or send it back with a reason. After confirming, nothing in it changes.",
            "كشف البنك: تأكد من أن الفرق صفر، ثم أكّده أو أعده مع ذكر السبب. وبعد التأكيد لا يتغير فيه شيء.",
          ),
        ],
      },
      {
        title: t("Confirm a payment received", "تأكيد استلام دفعة"),
        steps: [
          t("Open the project, then Payments.", "افتح المشروع ثم المستخلصات."),
          t("Open the paid certificate and confirm receipt.", "افتح الشهادة المدفوعة وأكّد الاستلام."),
        ],
      },
    ],
    tips: [
      t(
        "Ask tender questions from the tender's Issued documents page before the deadline.",
        "اطرح أسئلة المناقصة من صفحة «المستندات الصادرة» قبل الموعد النهائي.",
      ),
    ],
  },
  {
    id: "contractor-estimator",
    company: "Contractor",
    roles: ["contractor-estimator"],
    title: t("Contractor estimator", "مهندس التسعير لدى المقاول"),
    who: t(
      "You price the work: you keep your company's rate library and price build-ups, and prepare the prices for bids.",
      "تسعّر الأعمال: تحتفظ بمكتبة أسعار شركتك وتحليل الأسعار، وتجهّز الأسعار للعطاءات.",
    ),
    where: [
      t("Company > Rate library: your company's private rates.", "الشركة > مكتبة الأسعار: أسعار شركتك الخاصة."),
      t("Company > Price build-ups: how each price is made up.", "الشركة > تحليل الأسعار: مكوّنات كل سعر."),
      t("Tenders > My Tenders: the tenders you are pricing.", "المناقصات > مناقصاتي: المناقصات التي تسعّرها."),
    ],
    tasks: [
      {
        title: t("Add or update a rate", "إضافة سعر أو تحديثه"),
        steps: [
          t("In the menu, open Rate library.", "من القائمة افتح مكتبة الأسعار."),
          t("Add the item, unit and rate, and save.", "أضف البند والوحدة والسعر واحفظ."),
        ],
      },
      {
        title: t("Build up a price", "تحليل سعر"),
        steps: [
          t("In the menu, open Price build-ups, then New build-up.", "من القائمة افتح تحليل الأسعار ثم تحليل جديد."),
          t(
            "Add labour, material, plant and overheads; the total updates as you type. Save.",
            "أضف العمالة والمواد والمعدات والمصاريف؛ يتحدّث الإجمالي أثناء الكتابة. احفظ.",
          ),
        ],
      },
      {
        title: t("Prepare a bid's prices", "تجهيز أسعار عطاء"),
        steps: [
          t(
            "In My Tenders, press Issued documents on the tender.",
            "في مناقصاتي اضغط «المستندات الصادرة» على المناقصة.",
          ),
          t(
            "Download the bill of quantities, price it from your rate library and hand it to your director to submit.",
            "نزّل جدول الكميات، وسعّره من مكتبة أسعارك، وسلّمه لمديرك ليقدّمه.",
          ),
        ],
      },
    ],
    tips: [
      t(
        "Your rate library is private to your company; the owner never sees it.",
        "مكتبة أسعارك خاصة بشركتك؛ لا يراها المالك أبدًا.",
      ),
    ],
  },
  {
    id: "contractor-accountant",
    company: "Contractor",
    roles: ["contractor-accountant"],
    title: t("Contractor accountant", "محاسب المقاول"),
    who: t(
      "You keep your company's bills, payments and petty cash, and make one Excel file a month for your accounting system.",
      "تسجّل فواتير شركتك ومدفوعاتها والعهدة، وتُعد ملف Excel واحدًا كل شهر لنظام المحاسبة لديكم.",
    ),
    where: [
      t(
        "Accounting in the menu: what waits for you, then each part of the books.",
        "الحسابات في القائمة: ما ينتظرك، ثم كل جزء من الحسابات.",
      ),
      t(
        "The bell: bills sent back to you and petty cash to check.",
        "الجرس: الفواتير المعادة إليك وحركات العهدة للمراجعة.",
      ),
    ],
    tasks: [
      {
        title: t("Start the books", "بدء الحسابات"),
        steps: [
          t("Open Accounting, choose the first day and press Start.", "افتح الحسابات، واختر أول يوم، واضغط «ابدأ»."),
          t(
            "Open Accounts list and write the code your own system uses beside each account.",
            "افتح «قائمة الحسابات» واكتب أمام كل حساب الكود المستخدم في نظامكم.",
          ),
          t("The Director then approves the list.", "ثم يعتمد المدير القائمة."),
        ],
      },
      {
        title: t("Enter a supplier bill", "إدخال فاتورة مورد"),
        steps: [
          t("Open Bills and press Enter a bill.", "افتح «الفواتير» واضغط «إدخال فاتورة»."),
          t(
            "Write what the paper says, add its photo, and press Save and send for approval.",
            "اكتب ما هو مدوّن في الفاتورة، وأضف صورتها، واضغط «حفظ وإرسال للاعتماد».",
          ),
          t(
            "After it is approved and you have paid it, open the bill and press Record a payment.",
            "بعد اعتمادها ودفعها، افتح الفاتورة واضغط «تسجيل دفعة».",
          ),
        ],
      },
      {
        title: t("Check petty cash", "مراجعة العهدة"),
        steps: [
          t("Open Petty cash. What waits for you is first.", "افتح «العهدة». يظهر ما ينتظرك أولًا."),
          t(
            "Open the photo of the receipt, choose the cost account and press Approve or Refuse.",
            "افتح صورة الإيصال، واختر حساب التكلفة، واضغط «اعتماد» أو «رفض».",
          ),
        ],
      },
      {
        title: t("Match the bank statement", "مطابقة كشف حساب البنك"),
        steps: [
          t(
            "Open Bank. The first time, write the bank balance of your old books.",
            "افتح «البنك». في المرة الأولى اكتب رصيد البنك في دفاتركم القديمة.",
          ),
          t(
            "Choose the Excel or CSV file from your bank, look at the rows that were read, correct the doubtful ones and save.",
            "اختر ملف Excel أو CSV من البنك، وراجع الحركات التي قُرئت، وصحّح غير الواضح منها، ثم احفظ.",
          ),
          t(
            "Accept each pair, or choose what a line is. Bank charges go on their own account.",
            "اقبل كل مطابقة، أو حدّد ما هو السطر. وتُسجّل المصروفات البنكية على حسابها.",
          ),
          t(
            "When the difference is zero, press Send for confirmation. The Director or another Accountant confirms.",
            "عندما يصبح الفرق صفرًا، اضغط «إرسال للتأكيد». ويؤكده المدير أو محاسب آخر.",
          ),
        ],
      },
      {
        title: t("Make the monthly file", "إعداد الملف الشهري"),
        steps: [
          t("Open Monthly file and choose the month.", "افتح «الملف الشهري» واختر الشهر."),
          t(
            "If something is missing, the page says what and links to it.",
            "إذا نقص شيء فستذكره الصفحة وتضع رابطًا إليه.",
          ),
          t(
            "Press Make the file, add it to your accounting system, then press We added it to our system.",
            "اضغط «إعداد الملف»، وأضفه إلى نظام المحاسبة، ثم اضغط «أضفناه إلى نظامنا».",
          ),
        ],
      },
    ],
    tips: [
      t(
        "Only your own company sees the books. The owner and the consultant do not.",
        "لا يرى الحسابات إلا شركتك. لا يراها المالك ولا الاستشاري.",
      ),
      t(
        "The app does not know the tax rates and never moves money. Type what the paper says.",
        "لا يعرف التطبيق نسب الضرائب ولا يحوّل أي أموال. اكتب ما هو مدوّن في الورقة.",
      ),
    ],
  },
  {
    id: "contractor-site",
    company: "Contractor",
    roles: ["contractor-site-manager", "contractor-site-engineer", "contractor-document-controller"],
    title: t("Contractor site manager and site engineer", "مدير الموقع ومهندس الموقع لدى المقاول"),
    who: t(
      "You run the work on site: you raise inspection requests and other site forms, write the daily report, submit the programme and claim payment.",
      "تدير العمل في الموقع: تقدّم طلبات الفحص والنماذج الميدانية الأخرى، وتكتب التقرير اليومي، وتقدّم البرنامج الزمني، وتطالب بالمستخلصات.",
    ),
    where: [
      t(
        "Home: tasks from your site manager and anything returned to you.",
        "الرئيسية: المهام من مدير الموقع وكل ما أُعيد إليك.",
      ),
      t(
        'Site: waiting work first, then "Issued records and history".',
        "الموقع: العمل المنتظر أولًا ثم «السجلات الصادرة وسجل التغييرات».",
      ),
      t(
        "Site forms, Site report, Staff tasks and Change log in the Site menu.",
        "النماذج الميدانية وتقرير الموقع ومهام الفريق وسجل التغييرات في قائمة الموقع.",
      ),
      t("Contract > Programme, and Payments.", "العقد > البرنامج الزمني، والمستخلصات."),
    ],
    tasks: [
      {
        title: t("Raise an inspection request or another site form", "تقديم طلب فحص أو نموذج ميداني آخر"),
        steps: [
          t(
            'Open Site forms (or press Ctrl+K and type "site form").',
            "افتح النماذج الميدانية (أو اضغط Ctrl+K واكتب «نموذج ميداني»).",
          ),
          t("Press the button for the form you need, fill it in and submit.", "اضغط زر النموذج المطلوب، واملأه وقدّمه."),
        ],
      },
      {
        title: t("Write the daily report", "كتابة التقرير اليومي"),
        steps: [
          t("Open Site report.", "افتح تقرير الموقع."),
          t(
            "Fill in labour, plant, weather and work done; you can speak instead of typing. Submit.",
            "املأ العمالة والمعدات والطقس والأعمال المنفذة؛ يمكنك التحدث بدل الكتابة. قدّم.",
          ),
        ],
      },
      {
        title: t("Get a machine for your site", "طلب معدة لموقعك"),
        steps: [
          t(
            "Site manager: open Machines in the Site menu, press Ask for a machine, and give the days you need it.",
            "مدير الموقع: افتح المعدات من قائمة الموقع، واضغط «اطلب معدة»، وحدد الأيام التي تحتاجها فيها.",
          ),
          t(
            "When it comes, press It arrived, take a photo and write the hour meter. Do the same with It left.",
            "عندما تصل اضغط «وصلت»، والتقط صورة، واكتب قراءة العداد. وافعل مثل ذلك عند «غادرت».",
          ),
        ],
      },
      {
        title: t("Say that a machine has stopped", "الإبلاغ عن معدة توقفت"),
        steps: [
          t(
            "Open Site and press A machine has stopped. Choose the machine and add a photo, a voice note or a few words.",
            "افتح الموقع واضغط «توقفت معدة». اختر المعدة وأضف صورة أو ملاحظة صوتية أو بضع كلمات.",
          ),
          t(
            "It also works with no signal: the report stays on the phone and is sent later. The Equipment Manager decides what to do.",
            "يعمل ذلك بدون شبكة أيضًا: يبقى البلاغ على الهاتف ويُرسل لاحقًا. ويقرر مدير المعدات ما يجب فعله.",
          ),
        ],
      },
      {
        title: t("Record machine hours (site engineer)", "تسجيل ساعات المعدات (مهندس الموقع)"),
        steps: [
          t(
            'In the daily report, go to "Machines on this day". Machines on your site are already listed.',
            "في التقرير اليومي انتقل إلى «المعدات في هذا اليوم». معدات موقعك مدرجة بالفعل.",
          ),
          t(
            "Write hours worked, hours idle, fuel and the operator. Only your company sees them.",
            "اكتب ساعات العمل وساعات التوقف والوقود والمشغّل. لا يراها إلا شركتك.",
          ),
        ],
      },
      {
        title: t("Answer a returned inspection or an NCR", "الرد على فحص مُعاد أو تقرير عدم مطابقة"),
        steps: [
          t(
            'On Home, click the item, or open Site and go to "Issued records and history".',
            "من الرئيسية اضغط على البند، أو افتح الموقع وانتقل إلى «السجلات الصادرة وسجل التغييرات».",
          ),
          t(
            "Open the record, then resubmit, dispute the grade or answer the NCR.",
            "افتح السجل ثم أعد التقديم أو اعترض على التقييم أو رد على التقرير.",
          ),
        ],
      },
      {
        title: t("Hand out a task to your team (site manager)", "توزيع مهمة على فريقك (مدير الموقع)"),
        steps: [
          t("Open Staff tasks.", "افتح مهام الفريق."),
          t(
            "Write the task, choose the person and the due date, and save. It shows on their Home.",
            "اكتب المهمة واختر الشخص وتاريخ الاستحقاق واحفظ. تظهر في صفحتهم الرئيسية.",
          ),
        ],
      },
      {
        title: t("Submit the programme", "تقديم البرنامج الزمني"),
        steps: [
          t("Open Contract, then Programme.", "افتح العقد ثم البرنامج الزمني."),
          t(
            "Upload the CSV or Primavera P6 file, check the activities, save, then Submit.",
            "ارفع ملف CSV أو Primavera P6، وراجع الأنشطة، واحفظ، ثم قدّم.",
          ),
        ],
      },
      {
        title: t("Claim payment", "المطالبة بمستخلص"),
        steps: [
          t("Open Payments.", "افتح المستخلصات."),
          t(
            "Enter the quantities done this period, save the draft and submit.",
            "أدخل الكميات المنفذة في هذه الفترة، واحفظ المسودة وقدّمها.",
          ),
        ],
      },
    ],
    tips: [
      t(
        "Add the app to your phone's home screen; it keeps working without signal and sends later.",
        "أضف التطبيق إلى الشاشة الرئيسية لهاتفك؛ يعمل دون إشارة ويرسل لاحقًا.",
      ),
      t(
        "Records to print gives the paper forms with your company logo.",
        "«سجلات للطباعة» تعطيك النماذج الورقية بشعار شركتك.",
      ),
    ],
  },
  {
    id: "contractor-storekeeper",
    company: "Contractor",
    roles: ["contractor-storekeeper"],
    title: t("Storekeeper", "أمين المخزن"),
    who: t(
      "You keep one store: you receive deliveries, give material out, take leftovers back and count what is there.",
      "تتولى مخزنًا واحدًا: تستلم التوريدات، وتصرف المواد للأعمال، وتستعيد المتبقي، وتجرد الموجود.",
    ),
    where: [
      t("Site stores in the menu: your store and what it holds.", "مخازن المواقع في القائمة: مخزنك وما يوجد فيه."),
      t("The bell: requests from the site and answers from the consultant.", "الجرس: طلبات الموقع وردود الاستشاري."),
    ],
    tasks: [
      {
        title: t("Start your store on the first day", "بدء العمل في مخزنك أول يوم"),
        steps: [
          t("Open Site stores, then your store.", "افتح مخازن المواقع ثم مخزنك."),
          t(
            "Press First count of a material, choose it and write what you counted. Do this for each material.",
            "اضغط «جرد أول لمادة»، واختر المادة، واكتب الكمية التي عددتها. كرّر ذلك لكل مادة.",
          ),
        ],
      },
      {
        title: t("Receive a delivery", "استلام توريد"),
        steps: [
          t("Press Receive a delivery and choose the material.", "اضغط «استلام توريد» واختر المادة."),
          t(
            "Write the quantity on the delivery note, what you counted, and what you refused and why.",
            "اكتب الكمية في إذن التوريد، والكمية التي عددتها، وما رفضته وسبب رفضه.",
          ),
          t(
            "Photograph the delivery note and save. Only the good quantity enters the store.",
            "صوّر إذن التوريد واحفظ. لا يدخل المخزن إلا الكمية السليمة.",
          ),
        ],
      },
      {
        title: t("Receive material from a purchase order", "استلام مواد من أمر شراء"),
        steps: [
          t(
            "Open your store and press Deliveries on purchase orders. Press Write down a delivery on the order.",
            "افتح مخزنك واضغط «توريدات أوامر الشراء»، ثم اضغط «سجّل توريدًا» على أمر الشراء.",
          ),
          t(
            "Write what the note says and what you counted, choose the store material, and photograph the note.",
            "اكتب ما في إذن التوريد وما عددته، واختر المادة في المخزن، وصوّر الإذن.",
          ),
          t(
            "It enters your store by itself; do not write it again there. Missing material stays open and the Buyer is told.",
            "تدخل المواد مخزنك تلقائيًا، فلا تكتبها هناك مرة أخرى. يبقى الناقص مفتوحًا ويُبلَّغ مسؤول المشتريات.",
          ),
        ],
      },
      {
        title: t("Give out material", "صرف مادة"),
        steps: [
          t(
            "Open the request from the site and press Hand over, or press Give out material if nobody asked in the app.",
            "افتح طلب الموقع واضغط «تسليم»، أو اضغط «صرف مادة» إذا لم يُرسل طلب في التطبيق.",
          ),
          t(
            "If it is more than planned, write why. The Site Manager will see it.",
            "إذا كانت الكمية أكثر من المخطط، فاكتب السبب. سيراه مدير الموقع.",
          ),
          t("The site engineer confirms on their own phone.", "يؤكد مهندس الموقع الاستلام من هاتفه."),
        ],
      },
      {
        title: t("Take leftovers back from the work", "إرجاع المتبقي من موقع العمل"),
        steps: [
          t(
            "Press Return leftovers, choose the material and its BOQ item, and write how much came back.",
            "اضغط «إرجاع المتبقي»، واختر المادة وبندها، واكتب الكمية الراجعة.",
          ),
          t(
            "Only material that can be used again. It comes off the BOQ item it was given to.",
            "للمواد الصالحة للاستخدام مرة أخرى فقط. تُخصم من البند الذي صُرفت له.",
          ),
        ],
      },
      {
        title: t("Send material to another store", "نقل مادة إلى مخزن آخر"),
        steps: [
          t(
            "Press Send to another store, choose the store and write the quantity. It leaves your balance at once.",
            "اضغط «نقل إلى مخزن آخر»، واختر المخزن، واكتب الكمية. تُخصم من رصيدك فورًا.",
          ),
          t(
            "When material comes to you, press Count what arrived and write what you counted.",
            "عند وصول مادة إليك، اضغط «جرد ما وصل» واكتب الكمية التي عددتها.",
          ),
          t("If the quantity is different, the Site Manager settles it.", "إذا اختلفت الكمية، يحسم مدير الموقع الفرق."),
        ],
      },
      {
        title: t("Count the store", "جرد المخزن"),
        steps: [
          t(
            "Press Count the store. The app hides its own quantities until you send your count.",
            "اضغط «جرد المخزن». يخفي التطبيق كمياته حتى ترسل جردك.",
          ),
          t(
            "Write what you see beside each material and press Send the count.",
            "اكتب ما تراه أمام كل مادة، ثم اضغط «إرسال الجرد».",
          ),
          t(
            "If something is different, write why. Someone else approves before the balance changes.",
            "إذا وُجد فرق، فاكتب السبب. لا يتغير الرصيد إلا بعد اعتماد شخص آخر.",
          ),
        ],
      },
      {
        title: t("Record waste", "تسجيل هالك"),
        steps: [
          t(
            "Press Record waste and say whether it broke in the store or at the work.",
            "اضغط «تسجيل هالك»، وحدد هل تلفت المادة في المخزن أم في موقع العمل.",
          ),
          t(
            "Write what happened and add a photo. It is approved only with a photo.",
            "اكتب ما حدث وأضف صورة. لا يُعتمد الهالك بدون صورة.",
          ),
        ],
      },
      {
        title: t("Undo a wrong entry", "التراجع عن حركة خاطئة"),
        steps: [
          t(
            "Find the entry, press Undo this entry and write why. Both entries stay in the history.",
            "ابحث عن الحركة، واضغط «التراجع عن هذه الحركة»، واكتب السبب. تبقى الحركتان في السجل.",
          ),
        ],
      },
    ],
    tips: [
      t(
        "If the signal drops while your store is open, keep working. What you save stays on the phone and is sent later.",
        "إذا انقطعت الشبكة ومخزنك مفتوح، فأكمل عملك. ما تحفظه يبقى على الهاتف ويُرسل لاحقًا.",
      ),
      t(
        "Only your own company sees the stores. The owner and the consultant do not.",
        "لا يرى المخازن إلا موظفو شركتك. لا يراها المالك ولا الاستشاري.",
      ),
    ],
  },
  {
    id: "contractor-buyer",
    company: "Contractor",
    roles: ["contractor-buyer"],
    title: t("Buyer", "مسؤول المشتريات"),
    who: t(
      "You buy for your company: you keep the supplier list, ask for prices, choose an offer and send the order.",
      "تشتري لشركتك: تحفظ قائمة الموردين، وتطلب الأسعار، وتختار العرض، وترسل أمر الشراء.",
    ),
    where: [
      t("Company > Purchasing: your suppliers and the buying rules.", "الشركة > المشتريات: الموردون وقواعد الشراء."),
      t(
        "Site > Prices from suppliers: what is ready to buy, and every offer.",
        "الموقع > أسعار الموردين: المواد الجاهزة للشراء وكل العروض.",
      ),
      t(
        "Site > Purchase orders: what to send, what is on its way and what has arrived.",
        "الموقع > أوامر الشراء: ما يجب إرساله، وما في الطريق، وما وصل.",
      ),
      t(
        "The bell: requests to buy that were approved, choices sent back to you, and deliveries.",
        "الجرس: طلبات الشراء المعتمدة، وما أُعيد إليك من اختيارات، والتوريدات.",
      ),
    ],
    tasks: [
      {
        title: t("Add a supplier", "إضافة مورد"),
        steps: [
          t("Open Purchasing and press Add supplier.", "افتح المشتريات واضغط «أضف موردًا»."),
          t(
            "Write the name, what they sell and their email, then press Save supplier.",
            "اكتب الاسم وماذا يبيع وبريده الإلكتروني، ثم اضغط «احفظ المورد».",
          ),
        ],
      },
      {
        title: t("Ask suppliers for prices", "طلب الأسعار من الموردين"),
        steps: [
          t(
            "Open Prices from suppliers and press Ask for prices next to the material.",
            "افتح أسعار الموردين واضغط «اطلب الأسعار» بجانب المادة.",
          ),
          t(
            "Choose the suppliers, the last day to answer and where to deliver.",
            "اختر الموردين وآخر يوم للرد ومكان التسليم.",
          ),
          t(
            "Press Send to suppliers. Each one gets its own email. Print the price request for a supplier with no email.",
            "اضغط «أرسل إلى الموردين». يصل إلى كل مورد بريد خاص به. واطبع طلب الأسعار للمورد الذي ليس له بريد.",
          ),
        ],
      },
      {
        title: t("Type in a supplier's answer", "كتابة رد المورد"),
        steps: [
          t("Press Type their price next to the supplier.", "اضغط «اكتب السعر» بجانب المورد."),
          t(
            "Write each price before tax, the delivery cost and the day it arrives, then press Save price.",
            "اكتب كل سعر قبل الضريبة، وتكلفة النقل، وتاريخ الوصول، ثم اضغط «احفظ السعر».",
          ),
          t("Attach their offer as a PDF or a photo.", "أرفق عرض المورد كملف PDF أو صورة."),
        ],
      },
      {
        title: t("Choose an offer", "اختيار عرض"),
        steps: [
          t(
            "Compare the total and the arrival day, then press Choose on one offer.",
            "قارن الإجمالي وتاريخ الوصول، ثم اضغط «اختر» على أحد العروض.",
          ),
          t(
            "If it is not the lowest, or you asked too few suppliers, write why.",
            "إذا لم يكن الأقل سعرًا، أو سألت عددًا أقل من الموردين، فاكتب السبب.",
          ),
          t("Above your limit, the Director approves it first.", "إذا زاد المبلغ عن سقفك، يعتمده مدير المقاول أولًا."),
        ],
      },
      {
        title: t("Order the material", "إصدار أمر الشراء"),
        steps: [
          t(
            "Open Purchase orders and press Make the order. The offer fills it in for you.",
            "افتح أوامر الشراء واضغط «أنشئ أمر الشراء». تُملأ بياناته من العرض.",
          ),
          t(
            "Check it, then press Send to the supplier: by email, or printed on your letterhead.",
            "راجعه ثم اضغط «أرسل إلى المورد»: بالبريد الإلكتروني، أو مطبوعًا على ورق الشركة.",
          ),
          t(
            "To change an order you sent, press Change the order. A higher total goes to the Director first.",
            "لتعديل أمر أرسلته، اضغط «عدّل الأمر». وإذا زاد الإجمالي يعتمده مدير المقاول أولًا.",
          ),
        ],
      },
    ],
    tips: [
      t(
        "People on site see the arrival day but never a price or a supplier.",
        "يرى فريق الموقع تاريخ الوصول فقط، ولا يرى سعرًا ولا موردًا.",
      ),
      t(
        "Only your own company sees purchasing. The owner and the consultant do not.",
        "لا يرى المشتريات إلا موظفو شركتك. لا يراها المالك ولا الاستشاري.",
      ),
    ],
  },
  {
    id: "contractor-equipment",
    company: "Contractor",
    roles: ["contractor-equipment-manager"],
    title: t("Contractor equipment manager", "مدير المعدات لدى المقاول"),
    who: t(
      "You keep your company's list of machines and the papers each one needs, and renew them before they end.",
      "تحتفظ بقائمة معدات شركتك والأوراق التي تحتاجها كل معدة، وتجددها قبل انتهائها.",
    ),
    where: [
      t(
        "Company > Equipment: every machine, where it is, and its papers.",
        "الشركة > المعدات: كل معدة ومكانها وأوراقها.",
      ),
      t(
        "The bell warns you 30 days before a paper ends, 7 days before, and on its last day.",
        "ينبهك الجرس قبل انتهاء الورقة بـ ٣٠ يومًا، وقبلها بـ ٧ أيام، وفي آخر يوم لها.",
      ),
    ],
    tasks: [
      {
        title: t("Answer a site that asks for a machine", "الرد على موقع يطلب معدة"),
        steps: [
          t(
            "Open Equipment, then Bookings. Requests are at the top.",
            "افتح المعدات ثم الحجوزات. الطلبات في أعلى الصفحة.",
          ),
          t(
            "Press Choose a machine. Free machines come first. If none is free, press Refuse and write why.",
            "اضغط «اختر معدة». تظهر المعدات المتاحة أولًا. إذا لم توجد معدة متاحة فاضغط «رفض» واكتب السبب.",
          ),
          t(
            "When it leaves the yard, press Send it. The site confirms when it arrives and when it leaves.",
            "عندما تخرج من المخزن اضغط «إرسالها». يؤكد الموقع وصولها ثم مغادرتها.",
          ),
        ],
      },
      {
        title: t("Deal with a stopped machine", "التعامل مع معدة متوقفة"),
        steps: [
          t(
            "Open Equipment, then Breakdowns. Each stopped machine shows the photo or voice note, the time lost and the work at risk.",
            "افتح المعدات ثم الأعطال. تعرض كل معدة متوقفة الصورة أو الملاحظة الصوتية والوقت الضائع والأعمال المهددة.",
          ),
          t(
            "Choose repair, swap or call the rental company. For work at risk, press Give to another machine.",
            "اختر الإصلاح أو التبديل أو الاتصال بشركة التأجير. وللأعمال المهددة اضغط «انقله إلى معدة أخرى».",
          ),
          t(
            "When it is fixed, press It works again. Until then it cannot be booked or sent.",
            "بعد إصلاحها اضغط «عادت للعمل». وحتى ذلك الحين لا يمكن حجزها أو إرسالها.",
          ),
        ],
      },
      {
        title: t("Plan the service of a machine", "التخطيط لصيانة معدة"),
        steps: [
          t(
            "Open Equipment, then Service. Set how often the machine is serviced: by hours, by months, or both.",
            "افتح المعدات ثم الصيانة. حدد كل كم تُصان المعدة: بالساعات أو بالشهور أو بالاثنتين.",
          ),
          t(
            "Enter the hour meter now and then. The bell warns you before a service is due.",
            "أدخل عداد الساعات من وقت لآخر. ينبهك الجرس قبل أن يحين موعد الصيانة.",
          ),
          t(
            "Press Plan a day, so nobody books the machine then. Afterwards press Record the work.",
            "اضغط «حدد يومًا» حتى لا يحجز أحد المعدة فيه. وبعد الصيانة اضغط «سجّل العمل».",
          ),
        ],
      },
      {
        title: t("See hours, fuel and operators", "متابعة الساعات والوقود والمشغّلين"),
        steps: [
          t(
            "Open Equipment, then Hours, and choose the month. The figures come from the daily reports.",
            "افتح المعدات ثم الساعات، واختر الشهر. تأتي الأرقام من التقارير اليومية.",
          ),
        ],
      },
      {
        title: t("Add a machine", "إضافة معدة"),
        steps: [
          t("In the menu, open Equipment, then Add machine.", "من القائمة افتح المعدات ثم «إضافة معدة»."),
          t(
            "Enter its name and code, whether it is owned or rented, and where it is now. Save.",
            "أدخل اسمها وكودها، وهل هي مملوكة أم مستأجرة، ومكانها الآن. احفظ.",
          ),
        ],
      },
      {
        title: t("Add or renew a paper", "إضافة ورقة أو تجديدها"),
        steps: [
          t(
            "On the machine, press Add paper, or Renew on a paper that is ending.",
            "على المعدة اضغط «إضافة ورقة»، أو «تجديد» على ورقة قاربت على الانتهاء.",
          ),
          t(
            "Choose a photo or PDF of the paper, enter the date it is valid until, and save.",
            "اختر صورة الورقة أو ملف PDF، وأدخل تاريخ انتهاء صلاحيتها، ثم احفظ.",
          ),
          t(
            "Tick the box if the machine must have this paper. If such a paper ends, the machine cannot be sent to a project until you renew it.",
            "علّم المربع إذا كانت الورقة إلزامية للمعدة. إذا انتهت ورقة إلزامية، لا يمكن إرسال المعدة إلى مشروع حتى تجددها.",
          ),
        ],
      },
      {
        title: t("Show a safety paper to the Resident Engineer", "عرض ورقة سلامة على المهندس المقيم"),
        steps: [
          t(
            "On a machine that is at a site, press Share next to the paper. Stop sharing hides it again.",
            "على معدة موجودة في موقع اضغط «مشاركة» بجانب الورقة. «إيقاف المشاركة» يخفيها من جديد.",
          ),
        ],
      },
    ],
    tips: [
      t(
        "Only your company sees the list. The Resident Engineer sees only the papers you share.",
        "لا يرى القائمة إلا شركتك. ويرى المهندس المقيم الأوراق التي تشاركها فقط.",
      ),
    ],
  },
  {
    id: "platform-admin",
    company: "Platform",
    roles: ["platform-tender-operations"],
    title: t("Platform administrator", "مسؤول المنصة"),
    who: t(
      "You run the platform: you add customer companies and set up tenders for them.",
      "تدير المنصة: تضيف الشركات العميلة وتجهّز المناقصات لها.",
    ),
    where: [
      t("Company > Customer companies.", "الشركة > الشركات العميلة."),
      t("Tenders > Tender setup.", "المناقصات > إعداد المناقصة."),
    ],
    tasks: [
      {
        title: t("Add a customer company", "إضافة شركة عميلة"),
        steps: [
          t("In the menu, open Customer companies.", "من القائمة افتح الشركات العميلة."),
          t(
            "In the form, enter the company name, its type and its first administrator's email, and create it. The administrator gets an invitation.",
            "في النموذج أدخل اسم الشركة ونوعها وبريد مسؤولها الأول، ثم أنشئها. تصل المسؤول دعوة.",
          ),
        ],
      },
      {
        title: t("Set up a tender", "تجهيز مناقصة"),
        steps: [
          t("In the menu, open Tender setup and load the tender.", "من القائمة افتح إعداد المناقصة وحمّل المناقصة."),
          t("Create the qualification criteria and save.", "أنشئ معايير التأهيل واحفظ."),
        ],
      },
    ],
    tips: [
      t(
        "Customer data stays with each company; you see only what the platform needs.",
        "تبقى بيانات العملاء لدى كل شركة؛ ترى ما تحتاجه المنصة فقط.",
      ),
    ],
  },
];

/** The guides that fit this person: by their role ids, or by company type for the platform. */
export function guidesFor(roleIds: readonly string[], companyTypes: readonly string[]): Guide[] {
  return GUIDES.filter(
    (guide) =>
      guide.roles.some((role) => roleIds.includes(role)) ||
      (guide.company === "Platform" && companyTypes.includes("Platform")),
  );
}

export function guideById(id: string): Guide | undefined {
  return GUIDES.find((guide) => guide.id === id);
}

/** Words on the Help pages themselves. */
export const HELP_COPY = {
  en: {
    title: "Help and guides",
    description: "A short guide for each job: what you do, where things are, and your main tasks step by step.",
    basics: "Getting around",
    yours: "Your guide",
    yoursNone: "We could not tell your job from your roles. Pick the guide that fits you below.",
    all: "All guides",
    companies: {
      Any: "Every company",
      Owner: "Owner",
      Consultant: "Consultant",
      Contractor: "Contractor",
      Platform: "Platform",
    },
    open: "Open guide",
    back: "All guides",
    who: "What you do",
    where: "Where things are",
    tasks: "Your main tasks",
    tips: "Good to know",
    print: "Print or save as PDF",
    printHint: 'In the print window, choose "Save as PDF" to keep a copy.',
    screen: "What it looks like",
    notFound: "This guide does not exist.",
  },
  ar: {
    title: "المساعدة والأدلة",
    description: "دليل قصير لكل وظيفة: ما تقوم به، وأين تجد الأشياء، ومهامك الرئيسية خطوة بخطوة.",
    basics: "التنقل في التطبيق",
    yours: "دليلك",
    yoursNone: "لم نستطع معرفة وظيفتك من أدوارك. اختر الدليل المناسب لك أدناه.",
    all: "كل الأدلة",
    companies: {
      Any: "كل الشركات",
      Owner: "المالك",
      Consultant: "الاستشاري",
      Contractor: "المقاول",
      Platform: "المنصة",
    },
    open: "فتح الدليل",
    back: "كل الأدلة",
    who: "ما تقوم به",
    where: "أين تجد الأشياء",
    tasks: "مهامك الرئيسية",
    tips: "معلومات مفيدة",
    print: "طباعة أو حفظ PDF",
    printHint: "في نافذة الطباعة اختر «حفظ بصيغة PDF» للاحتفاظ بنسخة.",
    screen: "كيف تبدو الصفحة",
    notFound: "هذا الدليل غير موجود.",
  },
} as const;

/**
 * One screenshot per guide, taken from the practice project by status/guide-screens.mjs (owner said "Yes, add
 * screenshots", 11 Dec 2026). Files: public/help/<guide id>-<en|ar>.jpg. Retake them when these pages change.
 */
export const GUIDE_SCREENS: Readonly<Record<string, GuideText>> = {
  "company-admin": t(
    "Company members: invite people and see who is active.",
    "أعضاء الشركة: دعوة الأشخاص ومعرفة النشطين منهم.",
  ),
  "owner-ceo": t(
    "Home: what waits on you, then each project's stage and figures.",
    "الرئيسية: ما ينتظرك، ثم مرحلة كل مشروع وأرقامه.",
  ),
  "owner-pm": t(
    "The project Overview: where the project stands and each part.",
    "نظرة عامة على المشروع: موقف المشروع وكل جزء منه.",
  ),
  "owner-procurement": t(
    "Evaluation criteria and committee: criteria, weights and the committee.",
    "معايير التقييم واللجنة: المعايير والأوزان واللجنة.",
  ),
  "owner-tender-committee": t(
    "Technical bid review: the tenders assigned to you.",
    "مراجعة العروض الفنية: المناقصات المسندة إليك.",
  ),
  "owner-finance": t(
    "Payments: every certificate on the contract and its status.",
    "المستخلصات: كل شهادة على العقد وحالتها.",
  ),
  "consultant-director": t(
    "Design: the drawing register with each drawing's status.",
    "التصميم: سجل اللوحات وحالة كل لوحة.",
  ),
  "consultant-design": t("Transmittals: drafts and issued transmittals.", "كشوف الإرسال: المسودات والكشوف الصادرة."),
  "consultant-site": t(
    "Site: the work waiting for follow-up on this contract.",
    "الموقع: الأعمال التي تنتظر المتابعة في هذا العقد.",
  ),
  "contractor-director": t(
    "My Tenders: the tenders your company takes part in.",
    "مناقصاتي: المناقصات التي تشارك فيها شركتك.",
  ),
  "contractor-estimator": t("Rate library: your company's private rates.", "مكتبة الأسعار: أسعار شركتك الخاصة."),
  "contractor-accountant": t(
    "Accounting: what waits for you, then each part of the books.",
    "الحسابات: ما ينتظرك، ثم كل جزء من الحسابات.",
  ),
  "contractor-site": t("Site forms: one button for each paper form.", "النماذج الميدانية: زر لكل نموذج ورقي."),
  "contractor-storekeeper": t(
    "Your store: what waits for you, then what the store holds.",
    "مخزنك: ما ينتظرك، ثم ما يوجد في المخزن.",
  ),
  "contractor-buyer": t(
    "Prices from suppliers: each offer side by side, before tax.",
    "أسعار الموردين: العروض جنبًا إلى جنب، قبل الضريبة.",
  ),
  "contractor-equipment": t(
    "Equipment: your machines, where they are, and their papers.",
    "المعدات: معداتك ومكانها وأوراقها.",
  ),
  "platform-admin": t(
    "Customer companies: add a company and its first administrator.",
    "الشركات العميلة: إضافة شركة ومسؤولها الأول.",
  ),
};
