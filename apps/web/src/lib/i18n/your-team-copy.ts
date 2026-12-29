/**
 * Your team page copy (spec 369). Jobs are plain names for existing roles; each line says what the job does at one
 * stage of the project: 0 Design, 1 Tender, 2 Contract, 3 Site, 4 Payments, 5 Handover.
 */
export type TeamCompanyType = "Owner" | "Consultant" | "Contractor";
type JobLines = Record<string, { name: string; lines: [stage: number, text: string][] }>;

export const yourTeamCopy = {
  en: {
    title: "Your team",
    description: "Tell the app once who does each job in your company.",
    unavailableTitle: "Your team is not available",
    unavailableDescription: "Your account is not linked to a company that takes part in projects.",
    notYetNote:
      "The people you pick get access by themselves on every project, tender and contract your company is part of, now and later. To change one project only, use the Role access page. The Storekeeper, Equipment Manager and HR Officer are chosen there too.",
    engineerNote:
      "Inspection requests reach a site engineer only after you choose their disciplines on the Role access page.",
    sizeTitle: "How big is your team on a project?",
    sizeHint: "You can change this any time.",
    sizes: {
      s: { name: "Small", hint: "A few people do it all" },
      m: { name: "Medium", hint: "The main jobs are split" },
      l: { name: "Large", hint: "Every job has its own people" },
    },
    jobsTitle: "Who does each job?",
    jobsHint: "Pick the people for each job. One person can do more than one job, and a job can have several people.",
    chooseSizeFirst: "Choose a team size first.",
    doneBy: "Done by",
    choosePeople: "Choose people",
    nobody: "Nobody yet",
    viewTitle: "What each person takes part in",
    viewHint: "Pick someone to see their part of a project.",
    notTheirs: "Not part of their work:",
    noOneYet: "Pick people for the jobs above to see their part.",
    save: "Save team",
    saving: "Saving…",
    saved: "Your team is saved.",
    savedAccess: "Your team is saved. Access given: {given}. Access removed: {removed}.",
    readOnly: "Only your company administrator can change the team.",
    emptyJobs: "{count} job(s) have nobody yet.",
    twoPeople:
      "{a} and {b} need two different people. The app does not let one person do both on the same item, so add a second person to one of them.",
    conflict: "Someone else changed the team. It has been reloaded; please check and save again.",
    denied: "Only your company administrator can change the team.",
    sessionExpired: "Your session ended. Sign in again.",
    failed: "The team could not be saved. Try again.",
    picker: {
      search: "Search people",
      noMatch: "No one matches",
      selectAll: "Select all",
      clearAll: "Clear",
      selectedCount: "{count} people",
      remove: "Remove",
    },
    types: { Owner: "As owner", Consultant: "As consultant", Contractor: "As contractor" },
    stages: ["Design", "Tender", "Contract", "Site", "Payments", "Handover"],
    jobs: {
      Owner: {
        ceo: {
          name: "Chief Executive",
          lines: [
            [0, "Gives final approval on drawings"],
            [1, "Approves the award"],
            [2, "Signs the contract"],
            [4, "Approves changes in price"],
            [5, "Signs completion"],
          ],
        },
        pm: {
          name: "Project Manager",
          lines: [
            [0, "Picks the design consultant"],
            [2, "Picks the site supervision team"],
            [3, "Follows site reports"],
            [5, "Signs the handover"],
          ],
        },
        tech: { name: "Technical Reviewer", lines: [[0, "Checks drawings and comments on them"]] },
        proc: {
          name: "Procurement",
          lines: [
            [1, "Publishes the tender"],
            [2, "Prepares the contract"],
          ],
        },
        fin: { name: "Finance", lines: [[4, "Checks and approves payment certificates"]] },
        comm: { name: "Tender Committee", lines: [[1, "Opens and scores the bids"]] },
      },
      Consultant: {
        pd: {
          name: "Project Director",
          lines: [
            [0, "Leads the design and approves the concept"],
            [1, "Answers bidders' technical questions"],
          ],
        },
        de: {
          name: "Design Engineer",
          lines: [
            [0, "Prepares drawings and answers comments"],
            [3, "Answers questions from site"],
          ],
        },
        dc: {
          name: "Document Controller",
          lines: [
            [0, "Sends drawings to the owner"],
            [3, "Passes site questions to the right engineer"],
          ],
        },
        re: {
          name: "Resident Engineer",
          lines: [
            [3, "Reports problems and runs site meetings"],
            [4, "Confirms the payment claim"],
            [5, "Issues the handover and completion"],
          ],
        },
        se: { name: "Site Engineer", lines: [[3, "Inspects work and grades it"]] },
        qs: {
          name: "Quantity Surveyor",
          lines: [
            [3, "Reviews the time programme"],
            [4, "Measures the quantities"],
          ],
        },
      },
      Contractor: {
        dir: {
          name: "Director",
          lines: [
            [1, "Accepts the award"],
            [2, "Signs the contract"],
            [4, "Confirms payment received"],
          ],
        },
        cm: { name: "Contracts Manager", lines: [[1, "Registers for tenders and prices the bid"]] },
        sm: {
          name: "Site Manager",
          lines: [
            [3, "Sends the programme and answers reported problems"],
            [4, "Proposes changes"],
            [5, "Signs the handover and fixes defects"],
          ],
        },
        se: {
          name: "Site Engineer",
          lines: [
            [3, "Sends inspection requests and daily reports"],
            [4, "Sends the monthly payment claim"],
          ],
        },
      },
    } as Record<TeamCompanyType, JobLines>,
  },
  ar: {
    title: "فريقك",
    description: "أخبر التطبيق مرة واحدة من يقوم بكل وظيفة في شركتك.",
    unavailableTitle: "صفحة فريقك غير متاحة",
    unavailableDescription: "حسابك غير مرتبط بشركة تشارك في المشاريع.",
    notYetNote:
      "الأشخاص الذين تختارهم يحصلون على الصلاحيات تلقائياً في كل مشروع ومناقصة وعقد تشارك فيه شركتك، الآن ولاحقاً. لتغيير مشروع واحد فقط استخدم صفحة صلاحيات الأدوار. ومنها أيضاً تختار أمين المخزن ومدير المعدات ومسؤول الموارد البشرية.",
    engineerNote: "لا تصل طلبات الفحص إلى مهندس الموقع إلا بعد أن تختار تخصصاته من صفحة صلاحيات الأدوار.",
    sizeTitle: "ما حجم فريقك في المشروع؟",
    sizeHint: "يمكنك تغيير ذلك في أي وقت.",
    sizes: {
      s: { name: "صغير", hint: "أشخاص قليلون يقومون بكل شيء" },
      m: { name: "متوسط", hint: "الوظائف الرئيسية موزّعة" },
      l: { name: "كبير", hint: "لكل وظيفة أشخاصها" },
    },
    jobsTitle: "من يقوم بكل وظيفة؟",
    jobsHint: "اختر الأشخاص لكل وظيفة. يمكن لشخص واحد القيام بأكثر من وظيفة، ويمكن أن يكون للوظيفة عدة أشخاص.",
    chooseSizeFirst: "اختر حجم الفريق أولاً.",
    doneBy: "يقوم بها",
    choosePeople: "اختر الأشخاص",
    nobody: "لا أحد بعد",
    viewTitle: "ما يشارك فيه كل شخص",
    viewHint: "اختر شخصاً لترى دوره في المشروع.",
    notTheirs: "ليس من عمله:",
    noOneYet: "اختر أشخاصاً للوظائف أعلاه لترى دور كل منهم.",
    save: "حفظ الفريق",
    saving: "جارٍ الحفظ…",
    saved: "تم حفظ فريقك.",
    savedAccess: "تم حفظ فريقك. صلاحيات مُنحت: {given}. صلاحيات أُزيلت: {removed}.",
    readOnly: "مدير حساب شركتك فقط يستطيع تغيير الفريق.",
    emptyJobs: "{count} وظيفة بلا شخص حتى الآن.",
    twoPeople:
      "«{a}» و«{b}» تحتاجان شخصين مختلفين. التطبيق لا يسمح لشخص واحد بالقيام بالاثنين على نفس البند، فأضف شخصاً ثانياً لإحداهما.",
    conflict: "غيّر شخص آخر الفريق. أُعيد تحميله؛ راجعه واحفظ مرة أخرى.",
    denied: "مدير حساب شركتك فقط يستطيع تغيير الفريق.",
    sessionExpired: "انتهت جلستك. سجّل الدخول مرة أخرى.",
    failed: "تعذّر حفظ الفريق. حاول مرة أخرى.",
    picker: {
      search: "ابحث عن شخص",
      noMatch: "لا يوجد تطابق",
      selectAll: "اختيار الكل",
      clearAll: "مسح",
      selectedCount: "{count} أشخاص",
      remove: "إزالة",
    },
    types: { Owner: "بصفة المالك", Consultant: "بصفة الاستشاري", Contractor: "بصفة المقاول" },
    stages: ["التصميم", "المناقصة", "العقد", "الموقع", "المدفوعات", "التسليم"],
    jobs: {
      Owner: {
        ceo: {
          name: "الرئيس التنفيذي",
          lines: [
            [0, "يعطي الاعتماد النهائي للمخططات"],
            [1, "يعتمد الترسية"],
            [2, "يوقّع العقد"],
            [4, "يعتمد تغييرات السعر"],
            [5, "يوقّع الإنجاز"],
          ],
        },
        pm: {
          name: "مدير المشروع",
          lines: [
            [0, "يختار استشاري التصميم"],
            [2, "يختار فريق الإشراف على الموقع"],
            [3, "يتابع تقارير الموقع"],
            [5, "يوقّع التسليم"],
          ],
        },
        tech: { name: "المراجع الفني", lines: [[0, "يراجع المخططات ويعلّق عليها"]] },
        proc: {
          name: "المشتريات",
          lines: [
            [1, "ينشر المناقصة"],
            [2, "يعدّ العقد"],
          ],
        },
        fin: { name: "المالية", lines: [[4, "تراجع شهادات الدفع وتعتمدها"]] },
        comm: { name: "لجنة المناقصات", lines: [[1, "تفتح العطاءات وتقيّمها"]] },
      },
      Consultant: {
        pd: {
          name: "مدير المشروع",
          lines: [
            [0, "يقود التصميم ويعتمد الفكرة المبدئية"],
            [1, "يجيب على الأسئلة الفنية للمتقدمين"],
          ],
        },
        de: {
          name: "مهندس التصميم",
          lines: [
            [0, "يعدّ المخططات ويرد على الملاحظات"],
            [3, "يجيب على استفسارات الموقع"],
          ],
        },
        dc: {
          name: "مراقب المستندات",
          lines: [
            [0, "يرسل المخططات إلى المالك"],
            [3, "يوجّه استفسارات الموقع إلى المهندس المختص"],
          ],
        },
        re: {
          name: "المهندس المقيم",
          lines: [
            [3, "يسجّل المشكلات ويدير اجتماعات الموقع"],
            [4, "يؤكد مطالبة الدفع"],
            [5, "يصدر التسليم وشهادة الإنجاز"],
          ],
        },
        se: { name: "مهندس الموقع", lines: [[3, "يفحص الأعمال ويقيّمها"]] },
        qs: {
          name: "مهندس الكميات",
          lines: [
            [3, "يراجع البرنامج الزمني"],
            [4, "يقيس الكميات"],
          ],
        },
      },
      Contractor: {
        dir: {
          name: "المدير",
          lines: [
            [1, "يقبل الترسية"],
            [2, "يوقّع العقد"],
            [4, "يؤكد استلام الدفعة"],
          ],
        },
        cm: { name: "مدير العقود", lines: [[1, "يسجّل في المناقصات ويسعّر العطاء"]] },
        sm: {
          name: "مدير الموقع",
          lines: [
            [3, "يرسل البرنامج الزمني ويرد على المشكلات المسجّلة"],
            [4, "يقترح التغييرات"],
            [5, "يوقّع التسليم ويصلح العيوب"],
          ],
        },
        se: {
          name: "مهندس الموقع",
          lines: [
            [3, "يرسل طلبات الفحص والتقارير اليومية"],
            [4, "يرسل مطالبة الدفع الشهرية"],
          ],
        },
      },
    } as Record<TeamCompanyType, JobLines>,
  },
};

export type YourTeamCopy = (typeof yourTeamCopy)["en"];
