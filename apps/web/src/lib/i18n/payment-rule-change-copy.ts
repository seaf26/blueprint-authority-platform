import type { AnswerRole, FiguresReason, ProposalStatus } from "@/lib/payment-rule-changes.mjs";

import type { DashboardLocale } from "./dashboard-locale";

type Message =
  | "prepared"
  | "confirmed"
  | "started"
  | "refused"
  | "withdrawn"
  | "changed"
  | "outdated"
  | "conflict"
  | "denied"
  | "invalid"
  | "recovery"
  | "exceed"
  | "advanceFixed"
  | "reason"
  | "subscription"
  | "unconfirmed";

type Copy = {
  title: string;
  description: string;
  link: string;
  contract: string;
  payments: string;
  unavailable: string;
  unavailableHint: string;
  notSeen: string;
  notSeenHint: string;
  notSigned: string;
  notSignedHint: string;
  openDraft: string;
  noRules: string;
  noRulesHint: string;
  cardWaiting: string;
  cardYourTurn: string;
  cardPrepare: string;
  inForce: string;
  inForceSigned: string;
  inForceAgreed: string;
  retentionRate: string;
  statuses: Record<ProposalStatus, string>;
  proposalTitle: string;
  preparedOn: string;
  fromNext: string;
  outdatedHint: string;
  refusedHint: string;
  steps: Record<AnswerRole, string>;
  stepStates: Record<"done" | "now" | "next" | "stopped", string>;
  answeredOn: string;
  reasonGiven: string;
  figuresTitle: string;
  figuresHint: string;
  figuresNow: string;
  figuresNowHint: string;
  work: string;
  advancePaid: string;
  recovered: string;
  held: string;
  prepareTitle: string;
  changeTitle: string;
  prepareHint: string;
  changeHint: string;
  startOpen: string;
  counted: string;
  workHint: string;
  advanceQuestion: string;
  advanceNone: string;
  advancePaidBefore: string;
  advanceApp: string;
  heldHint: string;
  rulesTitle: string;
  retentionNote: string;
  fixedAdvance: string;
  exampleTitle: string;
  exampleHelp: string;
  send: string;
  confirm: string;
  confirmTitle: string;
  confirmBody: Record<AnswerRole, string>;
  refuse: string;
  refuseReason: string;
  refuseHint: string;
  refuseSend: string;
  withdraw: string;
  withdrawTitle: string;
  withdrawBody: string;
  cancel: string;
  sending: string;
  errors: Record<FiguresReason, string>;
  messages: Record<Message, string>;
};

export const paymentRuleChangeCopy: Record<DashboardLocale, Copy> = {
  en: {
    title: "Payment rules",
    description: "The advance, retention, VAT and deductions every payment certificate of this contract uses.",
    link: "Payment rules",
    contract: "Contract",
    payments: "Payments",
    unavailable: "This page is not available",
    unavailableHint: "Your role may not give access to this contract, or it could not be loaded. Refresh to try again.",
    notSeen: "Your role does not show the payment rules",
    notSeenHint: "They are shown to the people who agree them and to those who see certificate amounts.",
    notSigned: "This contract is not signed yet",
    notSignedHint: "Its payment rules are set in the contract draft and signed with it.",
    openDraft: "Open the contract draft",
    noRules: "This contract has no payment rules",
    noRulesHint:
      "Its certificates are approved with a typed amount. The owner's Procurement Manager can prepare rules for both parties to confirm.",
    cardWaiting: "New payment rules are waiting for an answer.",
    cardYourTurn: "New payment rules are waiting for you to confirm or refuse them.",
    cardPrepare: "This contract has no payment rules. Prepare them so the app works out every certificate.",
    inForce: "Rules in force",
    inForceSigned: "Both parties signed these with the contract.",
    inForceAgreed: "Both parties agreed these after the contract was signed.",
    retentionRate: "Retention from each certificate",
    statuses: {
      "waiting-owner": "Waiting for the owner's CEO",
      "waiting-contractor": "Waiting for the contractor",
      outdated: "Out of date",
      "in-force": "In force",
      refused: "Refused",
      withdrawn: "Withdrawn",
    },
    proposalTitle: "New payment rules",
    preparedOn: "Prepared on {date}",
    fromNext: "They start with the next certificate approved after both confirm. Earlier certificates do not change.",
    outdatedHint:
      "Another certificate was approved after these were prepared, so the starting figures are no longer right. The Procurement Manager withdraws them and prepares them again.",
    refusedHint: "Nothing changed. The Procurement Manager can prepare them again.",
    steps: { "owner-ceo": "Owner CEO", "contractor-director": "Contractor Director" },
    stepStates: { done: "Confirmed", now: "Waiting now", next: "Not yet", stopped: "Refused" },
    answeredOn: "on {date}",
    reasonGiven: "Reason",
    figuresTitle: "Starting figures",
    figuresHint: "Where the contract stood before these rules. They count towards the advance and the retention limit.",
    figuresNow: "Where the contract stands now",
    figuresNowHint: "The app works these out itself. New rules go on from here.",
    work: "Value of work so far",
    advancePaid: "Advance paid",
    recovered: "Advance taken back so far",
    held: "Retention held now",
    prepareTitle: "Prepare payment rules",
    changeTitle: "Change the payment rules",
    prepareHint:
      "The owner's CEO confirms them first, then the Contractor Director. Take the starting figures from your own accounts.",
    changeHint: "The owner's CEO confirms the change first, then the Contractor Director.",
    startOpen: "Prepare a change",
    counted:
      "The app counts {number} certificates approved so far, worth {amount} at the contract rates. Check this against your accounts.",
    workHint:
      "All work paid or approved up to today, before retention and tax. The contractor must not claim it again.",
    advanceQuestion: "Is there an advance payment?",
    advanceNone: "No advance",
    advancePaidBefore: "Yes, already paid",
    advanceApp: "Yes, still to be paid through the app",
    heldHint: "What was held from the contractor and not returned. Type 0 if nothing.",
    rulesTitle: "Rules",
    retentionNote: "The retention percentage itself was signed with the contract ({rate}) and does not change here.",
    fixedAdvance: "The advance was already approved, so its percentage cannot change.",
    exampleTitle: "Example: what the next certificate would pay",
    exampleHelp: "For work worth 10% of the contract.",
    send: "Send to the owner's CEO",
    confirm: "Confirm the new rules",
    confirmTitle: "Confirm these payment rules?",
    confirmBody: {
      "owner-ceo": "They then go to the Contractor Director. Nothing changes until they confirm too.",
      "contractor-director":
        "The rules start now and apply to the next certificate approved. This cannot be undone, only changed by a new agreement.",
    },
    refuse: "Refuse with a reason",
    refuseReason: "Why do you refuse?",
    refuseHint: "The other party sees this reason.",
    refuseSend: "Refuse the new rules",
    withdraw: "Withdraw",
    withdrawTitle: "Withdraw these rules?",
    withdrawBody: "Nobody can confirm them after that. You can then prepare them again; your answers stay filled in.",
    cancel: "Back",
    sending: "Sending…",
    errors: {
      work: "Type the value of work so far as an amount, for example 12,500,000. Type 0 if there is none.",
      advanceAnswer: "Answer whether there is an advance payment.",
      paid: "Type the advance that was paid, above 0.",
      recovered: "Type how much of the advance was taken back so far. Type 0 if none.",
      recoveredMore: "The advance taken back cannot be more than the advance paid.",
      held: "Type the retention held now. Type 0 if there is none.",
      moreThanWork: "The advance taken back and the retention together are more than the value of work.",
    },
    messages: {
      prepared: "Sent to the owner's CEO.",
      confirmed: "Confirmed. It now waits for the Contractor Director.",
      started: "Confirmed. The new rules are in force.",
      refused: "Refused. Nothing changed.",
      withdrawn: "Withdrawn.",
      changed: "The rules changed after you opened the page, so nothing was saved. The page now shows the latest.",
      outdated: "Nothing was saved. Another certificate was approved since, so the starting figures are out of date.",
      conflict: "Nothing was saved. This was already answered or has changed. The page now shows the latest.",
      denied: "Nothing was saved. Your role cannot do this step.",
      invalid: "Nothing was saved. Check every answer and try again.",
      recovery: "Nothing was saved. Check how much of each certificate pays back the advance.",
      exceed: "Recovery, retention and deductions together are more than 100% of the work. Lower one of them.",
      advanceFixed: "Nothing was saved. The advance was already approved, so its percentage cannot change.",
      reason: "Write the reason first.",
      subscription: "Nothing was saved. Your company subscription must be active.",
      unconfirmed: "We could not confirm it. Check your connection and press again; it will not be saved twice.",
    },
  },
  ar: {
    title: "قواعد الدفع",
    description: "الدفعة المقدمة والمحتجز والضريبة والاستقطاعات التي تستخدمها كل شهادة دفع في هذا العقد.",
    link: "قواعد الدفع",
    contract: "العقد",
    payments: "المدفوعات",
    unavailable: "هذه الصفحة غير متاحة",
    unavailableHint: "قد لا يتيح دورك الوصول إلى هذا العقد، أو تعذر التحميل. حدّث الصفحة للمحاولة مرة أخرى.",
    notSeen: "لا يعرض دورك قواعد الدفع",
    notSeenHint: "تظهر لمن يتفقون عليها ولمن يرون مبالغ الشهادات.",
    notSigned: "لم يُوقّع هذا العقد بعد",
    notSignedHint: "تُحدد قواعد الدفع في مسودة العقد وتُوقّع معه.",
    openDraft: "فتح مسودة العقد",
    noRules: "لا توجد قواعد دفع لهذا العقد",
    noRulesHint: "تُعتمد شهاداته بمبلغ مكتوب. يمكن لمدير المشتريات لدى المالك إعداد قواعد ليؤكدها الطرفان.",
    cardWaiting: "قواعد دفع جديدة بانتظار الرد.",
    cardYourTurn: "قواعد دفع جديدة بانتظار تأكيدك أو رفضك.",
    cardPrepare: "لا توجد قواعد دفع لهذا العقد. أعدّها ليحسب التطبيق كل شهادة.",
    inForce: "القواعد السارية",
    inForceSigned: "وقّع عليها الطرفان مع العقد.",
    inForceAgreed: "اتفق عليها الطرفان بعد توقيع العقد.",
    retentionRate: "المحتجز من كل شهادة",
    statuses: {
      "waiting-owner": "بانتظار الرئيس التنفيذي للمالك",
      "waiting-contractor": "بانتظار المقاول",
      outdated: "لم تعد صالحة",
      "in-force": "سارية",
      refused: "مرفوضة",
      withdrawn: "مسحوبة",
    },
    proposalTitle: "قواعد دفع جديدة",
    preparedOn: "أُعدّت في {date}",
    fromNext: "تبدأ مع أول شهادة تُعتمد بعد تأكيد الطرفين. الشهادات السابقة لا تتغير.",
    outdatedHint:
      "اعتُمدت شهادة أخرى بعد إعداد هذه القواعد، فلم تعد الأرصدة الافتتاحية صحيحة. يسحبها مدير المشتريات ويعدّها من جديد.",
    refusedHint: "لم يتغير شيء. يمكن لمدير المشتريات إعدادها من جديد.",
    steps: { "owner-ceo": "الرئيس التنفيذي للمالك", "contractor-director": "مدير المقاول" },
    stepStates: { done: "تم التأكيد", now: "بانتظاره الآن", next: "لم يحن دوره", stopped: "رفض" },
    answeredOn: "في {date}",
    reasonGiven: "السبب",
    figuresTitle: "الأرصدة الافتتاحية",
    figuresHint: "وضع العقد قبل هذه القواعد. تُحسب ضمن الدفعة المقدمة وحد المحتجز.",
    figuresNow: "وضع العقد الآن",
    figuresNowHint: "يحسبها التطبيق بنفسه، وتكمل القواعد الجديدة من هنا.",
    work: "قيمة الأعمال حتى الآن",
    advancePaid: "الدفعة المقدمة المدفوعة",
    recovered: "المسترد منها حتى الآن",
    held: "المحتجز الآن",
    prepareTitle: "إعداد قواعد الدفع",
    changeTitle: "تغيير قواعد الدفع",
    prepareHint: "يؤكدها الرئيس التنفيذي للمالك أولًا ثم مدير المقاول. خذ الأرصدة الافتتاحية من حساباتك.",
    changeHint: "يؤكد التغيير الرئيس التنفيذي للمالك أولًا ثم مدير المقاول.",
    startOpen: "إعداد تغيير",
    counted: "عدد الشهادات المعتمدة حتى الآن في التطبيق: {number}، وقيمتها {amount} بأسعار العقد. راجعها على حساباتك.",
    workHint: "كل الأعمال المدفوعة أو المعتمدة حتى اليوم، قبل المحتجز والضريبة. لا يطالب المقاول بها مرة أخرى.",
    advanceQuestion: "هل توجد دفعة مقدمة؟",
    advanceNone: "لا توجد دفعة مقدمة",
    advancePaidBefore: "نعم، دُفعت بالفعل",
    advanceApp: "نعم، وستُدفع من خلال التطبيق",
    heldHint: "ما احتُجز من المقاول ولم يُرد. اكتب 0 إذا لم يوجد.",
    rulesTitle: "القواعد",
    retentionNote: "نسبة المحتجز نفسها موقّعة مع العقد ({rate}) ولا تتغير هنا.",
    fixedAdvance: "اعتُمدت الدفعة المقدمة بالفعل، فلا يمكن تغيير نسبتها.",
    exampleTitle: "مثال: ما تدفعه الشهادة التالية",
    exampleHelp: "لأعمال قيمتها ١٠٪ من العقد.",
    send: "إرسال إلى الرئيس التنفيذي للمالك",
    confirm: "تأكيد القواعد الجديدة",
    confirmTitle: "تأكيد قواعد الدفع هذه؟",
    confirmBody: {
      "owner-ceo": "تنتقل بعدها إلى مدير المقاول. لا يتغير شيء حتى يؤكد هو أيضًا.",
      "contractor-director":
        "تبدأ القواعد الآن وتنطبق على أول شهادة تُعتمد. لا يمكن التراجع، ولا تتغير إلا باتفاق جديد.",
    },
    refuse: "رفض مع ذكر السبب",
    refuseReason: "لماذا ترفض؟",
    refuseHint: "يرى الطرف الآخر هذا السبب.",
    refuseSend: "رفض القواعد الجديدة",
    withdraw: "سحب",
    withdrawTitle: "سحب هذه القواعد؟",
    withdrawBody: "لا يمكن لأحد تأكيدها بعد ذلك. يمكنك إعدادها من جديد وتبقى إجاباتك مملوءة.",
    cancel: "رجوع",
    sending: "جارٍ الإرسال…",
    errors: {
      work: "اكتب قيمة الأعمال حتى الآن كمبلغ، مثل 12,500,000. اكتب 0 إذا لم توجد.",
      advanceAnswer: "أجب: هل توجد دفعة مقدمة؟",
      paid: "اكتب الدفعة المقدمة المدفوعة، أكبر من 0.",
      recovered: "اكتب المسترد من الدفعة المقدمة حتى الآن. اكتب 0 إذا لم يوجد.",
      recoveredMore: "لا يمكن أن يزيد المسترد على الدفعة المقدمة المدفوعة.",
      held: "اكتب المحتجز الآن. اكتب 0 إذا لم يوجد.",
      moreThanWork: "مجموع المسترد والمحتجز أكبر من قيمة الأعمال.",
    },
    messages: {
      prepared: "أُرسلت إلى الرئيس التنفيذي للمالك.",
      confirmed: "تم التأكيد، وهي الآن بانتظار مدير المقاول.",
      started: "تم التأكيد، والقواعد الجديدة سارية الآن.",
      refused: "تم الرفض ولم يتغير شيء.",
      withdrawn: "تم السحب.",
      changed: "تغيّرت القواعد بعد أن فتحت الصفحة، ولم يُحفظ شيء. تعرض الصفحة الآن أحدث حالة.",
      outdated: "لم يُحفظ شيء. اعتُمدت شهادة أخرى منذ ذلك الحين، فلم تعد الأرصدة الافتتاحية صحيحة.",
      conflict: "لم يُحفظ شيء. تم الرد من قبل أو تغيّرت الحالة. تعرض الصفحة الآن أحدث حالة.",
      denied: "لم يُحفظ شيء. دورك لا يسمح بهذه الخطوة.",
      invalid: "لم يُحفظ شيء. راجع كل إجابة وحاول مرة أخرى.",
      recovery: "لم يُحفظ شيء. راجع نسبة استرداد الدفعة المقدمة من كل شهادة.",
      exceed: "مجموع الاسترداد والمحتجز والاستقطاعات أكبر من ١٠٠٪ من الأعمال. خفّض أحدها.",
      advanceFixed: "لم يُحفظ شيء. اعتُمدت الدفعة المقدمة بالفعل، فلا يمكن تغيير نسبتها.",
      reason: "اكتب السبب أولًا.",
      subscription: "لم يُحفظ شيء. يجب أن يكون اشتراك شركتك ساريًا.",
      unconfirmed: "لم نتمكن من التأكيد. تحقق من الاتصال واضغط مرة أخرى، ولن يتكرر الحفظ.",
    },
  },
};
