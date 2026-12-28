import type { CertificateRowCopy, CertificateStage } from "@/lib/payment-certificate-rows.mjs";

import type { DashboardLocale } from "./dashboard-locale";

type Copy = CertificateRowCopy & {
  title: string;
  numbered: string;
  nextNumber: string;
  claim: string;
  contract: string;
  payments: string;
  description: string;
  stages: Record<CertificateStage, string>;
  listTitle: string;
  listDescription: string;
  listEmpty: string;
  listFailed: string;
  open: string;
  review: string;
  queueHint: string;
  submitted: string;
  approvedAmount: string;
  paidAmount: string;
  due: string;
  unsettled: string;
  unsettledOver: string;
  unsettledHint: string;
  noAmounts: string;
  calcTitle: string;
  calcDescription: string;
  columns: { before: string; current: string; toDate: string };
  linesTitle: string;
  linesDescription: string;
  item: string;
  rate: string;
  quantity: string;
  amount: string;
  notCertified: string;
  notCertifiedHint: string;
  oldContract: string;
  oldContractHint: string;
  beforeRules: string;
  beforeRulesHint: string;
  beforeRulesAmount: string;
  pathTitle: string;
  path: readonly [string, string, string, string, string];
  pathDone: string;
  pathNow: string;
  payTitle: string;
  dueOn: string;
  approve: string;
  approveOther: string;
  confirmTitle: string;
  confirmBody: string;
  confirmAction: string;
  cancel: string;
  otherTitle: string;
  otherAmount: string;
  otherReason: string;
  otherReasonHint: string;
  otherSubmit: string;
  otherLower: string;
  otherHigher: string;
  file: string;
  fileHint: string;
  sending: string;
  waiting: string;
  disputeLink: string;
  blocked: Record<"advance-unpaid" | "prices-missing", string>;
  calculated: string;
  approved: string;
  difference: string;
  reason: string;
  approvedOn: string;
  nothingToPay: string;
  recordPayment: string;
  print: string;
  messages: Record<
    | "approved"
    | "changed"
    | "amount"
    | "same"
    | "reason"
    | "file"
    | "denied"
    | "disputed"
    | "conflict"
    | "subscription"
    | "unconfirmed",
    string
  >;
  unavailable: string;
  unavailableHint: string;
  paper: {
    draft: string;
    project: string;
    contractor: string;
    owner: string;
    contract: string;
    certifiedOn: string;
    approvedOn: string;
    dueOn: string;
    contractValue: string;
    currencyNote: string;
    signatures: readonly [string, string, string, string];
  };
};

/** Payment certificates (spec 363, part 2). */
export const paymentCertificateCopy: Record<DashboardLocale, Copy> = {
  en: {
    title: "Payment certificate",
    numbered: "Payment certificate No. {number}",
    nextNumber: "Payment certificate No. {number} (not approved yet)",
    claim: "Claim",
    contract: "Contract",
    payments: "Payments",
    description: "The work certified on site, priced with the contract rates and the payment rules both sides signed.",
    stages: {
      "with-quantity-surveyor": "With the Quantity Surveyor",
      "with-resident-engineer": "With the Resident Engineer",
      returned: "Returned for changes",
      "with-owner": "Waiting for the owner",
      disputed: "Disputed by the owner",
      "amount-missing": "Approved, amount not set",
      approved: "Approved, not paid yet",
      "part-paid": "Partly paid",
      paid: "Paid",
      "nothing-to-pay": "Approved, nothing to pay",
    },
    listTitle: "Payment certificates",
    listDescription: "Every certificate on this contract and where it is now, newest first.",
    listEmpty: "The contractor has not claimed a payment yet.",
    listFailed: "The certificates could not be loaded. Refresh the page to try again.",
    open: "Open certificate",
    review: "Review and approve the amount",
    queueHint:
      "Certified by the Quantity Surveyor and the Resident Engineer. Open the certificate to approve its amount, or dispute the claim here.",
    submitted: "Claimed on {date}",
    approvedAmount: "Approved",
    paidAmount: "Paid",
    due: "Payment due {date}",
    unsettled: "Not settled: {amount}",
    unsettledOver: "Approved above the calculated amounts: {amount}",
    unsettledHint:
      "This is the difference between the calculated and the approved amounts so far. It is not added to the next certificate. The owner settles it on the Advance and retention page, or by approving a different amount on a later certificate, with a reason.",
    noAmounts: "Your role sees where each certificate is, without the amounts.",
    calcTitle: "How the amount is worked out",
    calcDescription:
      "Worked out by the app from the certified quantities and the signed payment rules. Nobody types the total.",
    columns: { before: "Before", current: "This certificate", toDate: "To date" },
    linesTitle: "Work on this certificate",
    linesDescription: "Certified quantity × contract rate, for each item of the bill of quantities.",
    item: "Item",
    rate: "Rate",
    quantity: "Quantity",
    amount: "Amount",
    notCertified: "The amount is not worked out yet",
    notCertifiedHint: "It appears once the Quantity Surveyor and the Resident Engineer have certified the quantities.",
    oldContract: "This contract has no payment rules",
    oldContractHint: "Its amounts are approved on the Payments page until both parties agree payment rules.",
    beforeRules: "Approved before the payment rules",
    beforeRulesHint: "Its amount was typed, not worked out here, and does not change.",
    beforeRulesAmount: "Approved amount: {amount}",
    pathTitle: "Where it is now",
    path: [
      "Contractor claimed",
      "Quantity Surveyor checked",
      "Resident Engineer certified",
      "Owner approves the amount",
      "Paid",
    ],
    pathDone: "Done",
    pathNow: "Now",
    payTitle: "To pay the contractor",
    dueOn: "Due {date}",
    approve: "Approve this amount",
    approveOther: "Approve a different amount",
    confirmTitle: "Approve {amount}?",
    confirmBody:
      "This approves payment certificate No. {number}. It cannot be undone. Finance can then record the payment.",
    confirmAction: "Approve",
    cancel: "Go back",
    otherTitle: "A different amount",
    otherAmount: "Amount to pay ({currency})",
    otherReason: "Reason",
    otherReasonHint: "The contractor sees this reason.",
    otherSubmit: "Approve this different amount",
    otherLower: "{amount} less than calculated. It stays listed as not settled.",
    otherHigher: "{amount} more than calculated. Please check it before you approve.",
    file: "Attach a file (optional)",
    fileHint: "PDF or photo, up to 20 MB.",
    sending: "Approving…",
    waiting:
      "The Owner CEO or Owner Finance approves this. Someone who claimed, checked or certified it cannot approve it.",
    disputeLink: "Disagree with the quantities? Dispute the claim on the Payments page",
    blocked: {
      "advance-unpaid":
        "This cannot be approved yet. The advance payment ({due}) must be paid in full first. Paid so far: {paid}. The amount above will then change, because each certificate takes back part of the advance.",
      "prices-missing":
        "This cannot be approved. An item on it has no rate, or no currency is set, in the signed contract.",
    },
    calculated: "Calculated",
    approved: "Approved",
    difference: "Difference",
    reason: "Reason",
    approvedOn: "Approved on {date}",
    nothingToPay: "Nothing is to be paid on this certificate.",
    recordPayment: "Payments and receipts",
    print: "Print",
    messages: {
      approved: "Approved. Finance can now record the payment.",
      changed:
        "The calculation changed since you opened this page. Nothing was approved. Check the new amount and approve again.",
      amount: "Type the amount as a number, for example 2,900,000.50.",
      same: "This is the calculated amount. Use “Approve this amount” instead.",
      reason: "Write the reason first. The contractor will see it.",
      file: "The file could not be added. Choose a PDF, JPG or PNG up to 20 MB, or approve without a file.",
      denied:
        "Nothing was approved. Only the Owner CEO or Owner Finance can approve, and not someone who claimed, checked or certified this.",
      disputed: "Nothing was approved. The Resident Engineer must answer the owner's dispute first.",
      conflict: "Nothing was approved. This claim changed or was already approved. The page now shows the latest.",
      subscription: "Nothing was approved. Your company's subscription must be active to do this.",
      unconfirmed:
        "We could not confirm the approval. Check your connection and press the button again; it will not be approved twice.",
    },
    unavailable: "This payment certificate is not available",
    unavailableHint: "It may not exist, or your role may not have access to this contract.",
    rateOf: "{rate} of {base}",
    bases: {
      work: "the value of work",
      net: "the amount after recovery and retention",
      afterRecovery: "the amount after advance recovery",
      afterRetention: "the amount after retention",
    },
    rows: {
      boq: "Work done from the bill of quantities",
      boqHint: "Certified quantity × contract rate",
      variations: "Approved variations",
      work: "Value of work",
      recovery: "Advance recovery",
      recoveryDone: "Advance fully recovered",
      retention: "Retention",
      retentionDone: "Retention limit reached",
      retentionClosed: "Retention already returned, none held",
      net: "After recovery and retention",
      vat: "VAT",
      toPay: "To pay the contractor",
    },
    paper: {
      draft: "Draft: not approved yet",
      project: "Project",
      contractor: "Contractor",
      owner: "Owner",
      contract: "Contract",
      certifiedOn: "Certified on",
      approvedOn: "Approved on",
      dueOn: "Payment due",
      contractValue: "Contract value",
      currencyNote: "All amounts in {currency}",
      signatures: ["Contractor", "Quantity Surveyor", "Resident Engineer", "Owner"],
    },
  },
  ar: {
    title: "شهادة الدفع",
    numbered: "شهادة الدفع رقم {number}",
    nextNumber: "شهادة الدفع رقم {number} (لم تُعتمد بعد)",
    claim: "المطالبة",
    contract: "العقد",
    payments: "المدفوعات",
    description: "الأعمال المعتمدة في الموقع، محسوبة بأسعار العقد وقواعد الدفع التي وقّعها الطرفان.",
    stages: {
      "with-quantity-surveyor": "لدى مهندس الكميات",
      "with-resident-engineer": "لدى المهندس المقيم",
      returned: "أُعيدت للتعديل",
      "with-owner": "بانتظار المالك",
      disputed: "اعترض عليها المالك",
      "amount-missing": "معتمدة ولم يُحدد المبلغ",
      approved: "معتمدة ولم تُدفع بعد",
      "part-paid": "مدفوعة جزئيًا",
      paid: "مدفوعة",
      "nothing-to-pay": "معتمدة ولا مبلغ مستحق",
    },
    listTitle: "شهادات الدفع",
    listDescription: "كل شهادات هذا العقد وأين وصلت كل منها، الأحدث أولًا.",
    listEmpty: "لم يقدّم المقاول أي مطالبة بعد.",
    listFailed: "تعذر تحميل الشهادات. حدّث الصفحة للمحاولة مرة أخرى.",
    open: "فتح الشهادة",
    review: "مراجعة المبلغ واعتماده",
    queueHint: "صدّق عليها مهندس الكميات والمهندس المقيم. افتح الشهادة لاعتماد مبلغها، أو اعترض على المطالبة هنا.",
    submitted: "قُدّمت في {date}",
    approvedAmount: "المعتمد",
    paidAmount: "المدفوع",
    due: "يستحق الدفع في {date}",
    unsettled: "غير مسوّى: {amount}",
    unsettledOver: "معتمد بأكثر من المحسوب: {amount}",
    unsettledHint:
      "هذا هو الفرق بين المبالغ المحسوبة والمعتمدة حتى الآن، ولا يُضاف إلى الشهادة التالية. يسويه المالك من صفحة «الدفعة المقدمة والمحتجز»، أو باعتماد مبلغ مختلف في شهادة لاحقة مع ذكر السبب.",
    noAmounts: "يعرض لك دورك مرحلة كل شهادة دون المبالغ.",
    calcTitle: "كيف حُسب المبلغ",
    calcDescription: "يحسبه التطبيق من الكميات المعتمدة وقواعد الدفع الموقعة، فلا يكتب أحد الإجمالي بيده.",
    columns: { before: "السابق", current: "هذه الشهادة", toDate: "الإجمالي حتى الآن" },
    linesTitle: "أعمال هذه الشهادة",
    linesDescription: "الكمية المعتمدة × سعر العقد، لكل بند في جدول الكميات.",
    item: "البند",
    rate: "السعر",
    quantity: "الكمية",
    amount: "القيمة",
    notCertified: "لم يُحسب المبلغ بعد",
    notCertifiedHint: "يظهر بعد أن يعتمد مهندس الكميات والمهندس المقيم الكميات.",
    oldContract: "لا توجد قواعد دفع لهذا العقد",
    oldContractHint: "تُعتمد مبالغه من صفحة المدفوعات حتى يتفق الطرفان على قواعد الدفع.",
    beforeRules: "اعتُمدت قبل قواعد الدفع",
    beforeRulesHint: "كُتب مبلغها ولم يُحسب هنا، ولا يتغير.",
    beforeRulesAmount: "المبلغ المعتمد: {amount}",
    pathTitle: "أين وصلت الآن",
    path: ["قدّمها المقاول", "راجعها مهندس الكميات", "اعتمدها المهندس المقيم", "المالك يعتمد المبلغ", "الدفع"],
    pathDone: "تم",
    pathNow: "الآن",
    payTitle: "المستحق للمقاول",
    dueOn: "يستحق في {date}",
    approve: "اعتماد هذا المبلغ",
    approveOther: "اعتماد مبلغ مختلف",
    confirmTitle: "اعتماد {amount}؟",
    confirmBody:
      "بهذا تعتمد شهادة الدفع رقم {number}. لا يمكن التراجع عن الاعتماد. يمكن للإدارة المالية بعدها تسجيل الدفع.",
    confirmAction: "اعتماد",
    cancel: "رجوع",
    otherTitle: "مبلغ مختلف",
    otherAmount: "المبلغ المستحق ({currency})",
    otherReason: "السبب",
    otherReasonHint: "يرى المقاول هذا السبب.",
    otherSubmit: "اعتماد هذا المبلغ المختلف",
    otherLower: "أقل من المحسوب بمقدار {amount}. يبقى الفرق مسجلًا كغير مسوّى.",
    otherHigher: "أكثر من المحسوب بمقدار {amount}. يُرجى مراجعته قبل الاعتماد.",
    file: "إرفاق ملف (اختياري)",
    fileHint: "ملف PDF أو صورة حتى ٢٠ ميجابايت.",
    sending: "جارٍ الاعتماد…",
    waiting: "يعتمدها الرئيس التنفيذي للمالك أو ماليته. ولا يعتمدها من قدّمها أو راجعها أو صدّق عليها.",
    disputeLink: "لا توافق على الكميات؟ اعترض على المطالبة من صفحة المدفوعات",
    blocked: {
      "advance-unpaid":
        "لا يمكن اعتمادها بعد. يجب دفع الدفعة المقدمة ({due}) بالكامل أولًا. المدفوع حتى الآن: {paid}. سيتغير المبلغ أعلاه بعدها، لأن كل شهادة تسترد جزءًا من الدفعة.",
      "prices-missing": "لا يمكن اعتمادها. في العقد الموقع بند بلا سعر أو لم تُحدد العملة.",
    },
    calculated: "المحسوب",
    approved: "المعتمد",
    difference: "الفرق",
    reason: "السبب",
    approvedOn: "اعتُمدت في {date}",
    nothingToPay: "لا يوجد مبلغ مستحق في هذه الشهادة.",
    recordPayment: "المدفوعات والإيصالات",
    print: "طباعة",
    messages: {
      approved: "تم الاعتماد. يمكن للإدارة المالية الآن تسجيل الدفع.",
      changed: "تغيّر الحساب بعد أن فتحت الصفحة، ولم يُعتمد شيء. راجع المبلغ الجديد ثم اعتمد مرة أخرى.",
      amount: "اكتب المبلغ رقمًا، مثل 2,900,000.50.",
      same: "هذا هو المبلغ المحسوب نفسه. استخدم «اعتماد هذا المبلغ».",
      reason: "اكتب السبب أولًا، وسيراه المقاول.",
      file: "تعذرت إضافة الملف. اختر PDF أو JPG أو PNG حتى ٢٠ ميجابايت، أو اعتمد دون ملف.",
      denied:
        "لم يُعتمد شيء. يعتمدها فقط الرئيس التنفيذي للمالك أو ماليته، ولا يعتمدها من قدّمها أو راجعها أو صدّق عليها.",
      disputed: "لم يُعتمد شيء. يجب أن يرد المهندس المقيم على اعتراض المالك أولًا.",
      conflict: "لم يُعتمد شيء. تغيّرت المطالبة أو اعتُمدت بالفعل. تعرض الصفحة الآن أحدث حالة.",
      subscription: "لم يُعتمد شيء. يجب أن يكون اشتراك شركتك ساريًا.",
      unconfirmed: "لم نتمكن من تأكيد الاعتماد. تحقق من الاتصال واضغط الزر مرة أخرى، ولن يتكرر الاعتماد.",
    },
    unavailable: "شهادة الدفع هذه غير متاحة",
    unavailableHint: "قد لا تكون موجودة، أو لا يتيح دورك الوصول إلى هذا العقد.",
    rateOf: "{rate} من {base}",
    bases: {
      work: "قيمة الأعمال",
      net: "المبلغ بعد الاسترداد والمحتجز",
      afterRecovery: "المبلغ بعد استرداد الدفعة المقدمة",
      afterRetention: "المبلغ بعد المحتجز",
    },
    rows: {
      boq: "الأعمال المنفذة من جدول الكميات",
      boqHint: "الكمية المعتمدة × سعر العقد",
      variations: "أوامر التغيير المعتمدة",
      work: "قيمة الأعمال",
      recovery: "استرداد الدفعة المقدمة",
      recoveryDone: "تم استرداد الدفعة بالكامل",
      retention: "المحتجز",
      retentionDone: "وصل المحتجز إلى حده",
      retentionClosed: "رُد المحتجز، ولا يُحتجز شيء",
      net: "بعد الاسترداد والمحتجز",
      vat: "ضريبة القيمة المضافة",
      toPay: "المستحق للمقاول",
    },
    paper: {
      draft: "مسودة: لم تُعتمد بعد",
      project: "المشروع",
      contractor: "المقاول",
      owner: "المالك",
      contract: "العقد",
      certifiedOn: "تاريخ التصديق",
      approvedOn: "تاريخ الاعتماد",
      dueOn: "تاريخ استحقاق الدفع",
      contractValue: "قيمة العقد",
      currencyNote: "كل المبالغ بعملة {currency}",
      signatures: ["المقاول", "مهندس الكميات", "المهندس المقيم", "المالك"],
    },
  },
};
