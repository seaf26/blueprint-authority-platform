import type { AdvanceStatus } from "@/lib/contract-payments.mjs";

import type { DashboardLocale } from "./dashboard-locale";

type Message =
  | "saved"
  | "changed"
  | "conflict"
  | "denied"
  | "invalid"
  | "amount"
  | "reason"
  | "more"
  | "exceeds"
  | "duplicate"
  | "reference"
  | "date"
  | "file"
  | "proof"
  | "subscription"
  | "unconfirmed";

type Copy = {
  title: string;
  description: string;
  link: string;
  linkHint: string;
  contract: string;
  payments: string;
  noRules: string;
  noRulesHint: string;
  unavailable: string;
  unavailableHint: string;
  noAmounts: string;
  advanceTitle: string;
  statuses: Record<AdvanceStatus, string>;
  blocksCertificates: string;
  waitingApproval: string;
  notSigned: string;
  dueAdvance: string;
  dueAdvanceOf: string;
  vat: string;
  toPay: string;
  paid: string;
  left: string;
  approve: string;
  confirmApprove: string;
  confirmApproveBody: string;
  confirm: string;
  cancel: string;
  guarantee: string;
  guaranteeHint: string;
  openGuarantee: string;
  approvedOn: string;
  transfersTitle: string;
  noTransfers: string;
  transferOn: string;
  reference: string;
  openProof: string;
  receivedOn: string;
  notReceived: string;
  confirmReceipt: string;
  confirmReceiptTitle: string;
  confirmReceiptBody: string;
  confirmReceiptAction: string;
  recordTitle: string;
  recordHint: string;
  amount: string;
  referenceHint: string;
  when: string;
  whenHint: string;
  proof: string;
  proofHint: string;
  record: string;
  recovery: string;
  recoveryHint: string;
  advancePaid: string;
  recovered: string;
  leftToRecover: string;
  retention: string;
  retentionHint: string;
  held: string;
  limit: string;
  noLimit: string;
  unsettledTitle: string;
  unsettledHint: string;
  unsettled: string;
  settleAmount: string;
  settleReason: string;
  settleReasonHint: string;
  settle: string;
  confirmSettle: string;
  confirmSettleBody: string;
  settlement: string;
  reason: string;
  sending: string;
  messages: Record<Message, string>;
};

export const contractPaymentCopy: Record<DashboardLocale, Copy> = {
  en: {
    title: "Advance and retention",
    description: "The advance payment, how the certificates take it back, and what is held until the work is complete.",
    link: "Advance and retention",
    linkHint: "Pay the advance and see what has been taken back and held.",
    contract: "Contract",
    payments: "Payments",
    noRules: "This contract has no payment rules",
    noRulesHint: "It was signed before payment rules were added, so there is no advance to pay here.",
    unavailable: "This page is not available",
    unavailableHint: "Your role may not give access to this contract, or it could not be loaded. Refresh to try again.",
    noAmounts: "Your role shows where each payment stands, without the amounts.",
    advanceTitle: "Advance payment",
    statuses: {
      "not-needed": "No advance",
      "waiting-approval": "Waiting for the owner",
      approved: "Approved, not paid yet",
      "part-paid": "Partly paid",
      paid: "Paid",
    },
    blocksCertificates: "No certificate can be approved until the advance is paid in full.",
    waitingApproval: "The owner's CEO or Finance approves it.",
    notSigned: "It can be approved once the contract is signed.",
    dueAdvance: "Advance",
    dueAdvanceOf: "{rate} of the contract value of {value}",
    vat: "Value added tax",
    toPay: "To pay the contractor",
    paid: "Paid",
    left: "Left to pay",
    approve: "Approve the advance",
    confirmApprove: "Approve {amount}?",
    confirmApproveBody:
      "This approves the advance payment. It cannot be undone. A different person in finance then records the bank transfer.",
    confirm: "Approve",
    cancel: "Back",
    guarantee: "Guarantee letter (optional)",
    guaranteeHint: "One PDF or photo, up to 20 MB.",
    openGuarantee: "Guarantee letter",
    approvedOn: "Approved on {date}",
    transfersTitle: "Bank transfers",
    noTransfers: "No transfer has been recorded yet.",
    transferOn: "Sent on {date}",
    reference: "Bank reference",
    openProof: "Bank proof {number}",
    receivedOn: "Receipt confirmed on {date}",
    notReceived: "Waiting for the contractor to confirm it arrived.",
    confirmReceipt: "Confirm it arrived",
    confirmReceiptTitle: "Confirm this transfer arrived?",
    confirmReceiptBody: "Check your bank account first. This cannot be undone.",
    confirmReceiptAction: "Yes, it arrived",
    recordTitle: "Record a bank transfer",
    recordHint: "Record it after the bank has sent the money. It cannot be changed afterwards.",
    amount: "Amount ({currency})",
    referenceHint: "Letters, numbers, dot, dash or slash, at least three.",
    when: "Date and time of the transfer",
    whenHint: "Your own local time.",
    proof: "Bank proof",
    proofHint: "PDF or photo, up to 10 files of 20 MB each.",
    record: "Record the transfer",
    recovery: "Advance recovery",
    recoveryHint: "Each certificate takes back {rate} of its value of work until the advance is recovered.",
    advancePaid: "Advance paid",
    recovered: "Taken back so far",
    leftToRecover: "Still to be taken back",
    retention: "Retention",
    retentionHint:
      "Each certificate holds {rate} of its value of work. At completion {release} of what is held is returned, and the rest after the defects period.",
    held: "Held so far",
    limit: "Limit",
    noLimit: "No limit",
    unsettledTitle: "Not settled from certificates",
    unsettledHint:
      "Certificates approved below the calculated amount leave the difference here. It is paid only when the owner settles it.",
    unsettled: "Not settled",
    settleAmount: "Amount to settle ({currency})",
    settleReason: "Reason",
    settleReasonHint: "The contractor sees this reason.",
    settle: "Approve this settlement",
    confirmSettle: "Settle {amount}?",
    confirmSettleBody:
      "This approves paying it to the contractor. It cannot be undone. A different person in finance then records the bank transfer.",
    settlement: "Settlement",
    reason: "Reason",
    sending: "Sending…",
    messages: {
      saved: "Saved.",
      changed:
        "The amount changed after you opened the page, so nothing was saved. Check the new amount and try again.",
      conflict: "Nothing was saved. This was already done or has changed. The page now shows the latest.",
      denied: "Nothing was saved. Your role cannot do this, or you already did the step before it.",
      invalid: "Nothing was saved. Check the fields and try again.",
      amount: "Type the amount as a number, for example 2,900,000.50.",
      reason: "Write the reason first. The contractor will see it.",
      more: "That is more than what is not settled.",
      exceeds: "That is more than what is left to pay.",
      duplicate: "This bank reference is already recorded on this payment.",
      reference: "Type the bank reference: at least three letters or numbers.",
      date: "Choose the date and time of the transfer.",
      file: "The file could not be added. Choose a PDF, JPG or PNG up to 20 MB.",
      proof: "Attach the bank proof, from one to ten files.",
      subscription: "Nothing was saved. Your company subscription must be active.",
      unconfirmed: "We could not confirm it. Check your connection and press again; it will not be saved twice.",
    },
  },
  ar: {
    title: "الدفعة المقدمة والمحتجز",
    description: "الدفعة المقدمة، وكيف تستردها الشهادات، وما يُحتجز حتى اكتمال الأعمال.",
    link: "الدفعة المقدمة والمحتجز",
    linkHint: "ادفع الدفعة المقدمة واطّلع على ما استُرد وما احتُجز.",
    contract: "العقد",
    payments: "المدفوعات",
    noRules: "لا توجد قواعد دفع لهذا العقد",
    noRulesHint: "وُقّع قبل إضافة قواعد الدفع، لذلك لا توجد دفعة مقدمة تُدفع هنا.",
    unavailable: "هذه الصفحة غير متاحة",
    unavailableHint: "قد لا يتيح دورك الوصول إلى هذا العقد، أو تعذر التحميل. حدّث الصفحة للمحاولة مرة أخرى.",
    noAmounts: "يعرض لك دورك مرحلة كل دفعة دون المبالغ.",
    advanceTitle: "الدفعة المقدمة",
    statuses: {
      "not-needed": "لا دفعة مقدمة",
      "waiting-approval": "بانتظار المالك",
      approved: "معتمدة ولم تُدفع بعد",
      "part-paid": "مدفوعة جزئيًا",
      paid: "مدفوعة",
    },
    blocksCertificates: "لا يمكن اعتماد أي شهادة قبل دفع الدفعة المقدمة بالكامل.",
    waitingApproval: "يعتمدها الرئيس التنفيذي للمالك أو ماليته.",
    notSigned: "يمكن اعتمادها بعد توقيع العقد.",
    dueAdvance: "الدفعة المقدمة",
    dueAdvanceOf: "{rate} من قيمة العقد البالغة {value}",
    vat: "ضريبة القيمة المضافة",
    toPay: "المستحق للمقاول",
    paid: "المدفوع",
    left: "المتبقي للدفع",
    approve: "اعتماد الدفعة المقدمة",
    confirmApprove: "اعتماد {amount}؟",
    confirmApproveBody: "بهذا تعتمد الدفعة المقدمة. لا يمكن التراجع. يسجل بعدها شخص آخر في المالية التحويل البنكي.",
    confirm: "اعتماد",
    cancel: "رجوع",
    guarantee: "خطاب الضمان (اختياري)",
    guaranteeHint: "ملف PDF أو صورة واحدة حتى ٢٠ ميجابايت.",
    openGuarantee: "خطاب الضمان",
    approvedOn: "اعتُمدت في {date}",
    transfersTitle: "التحويلات البنكية",
    noTransfers: "لم يُسجل أي تحويل بعد.",
    transferOn: "أُرسل في {date}",
    reference: "مرجع البنك",
    openProof: "إثبات البنك {number}",
    receivedOn: "تأكد الاستلام في {date}",
    notReceived: "بانتظار تأكيد المقاول وصوله.",
    confirmReceipt: "تأكيد وصوله",
    confirmReceiptTitle: "تأكيد وصول هذا التحويل؟",
    confirmReceiptBody: "راجع حسابك البنكي أولًا. لا يمكن التراجع.",
    confirmReceiptAction: "نعم، وصل",
    recordTitle: "تسجيل تحويل بنكي",
    recordHint: "سجّله بعد أن يرسل البنك المبلغ. لا يمكن تغييره بعد ذلك.",
    amount: "المبلغ ({currency})",
    referenceHint: "حروف أو أرقام أو نقطة أو شرطة أو شرطة مائلة، ثلاثة على الأقل.",
    when: "تاريخ ووقت التحويل",
    whenHint: "بتوقيتك المحلي.",
    proof: "إثبات البنك",
    proofHint: "ملف PDF أو صورة، حتى ١٠ ملفات كل منها ٢٠ ميجابايت.",
    record: "تسجيل التحويل",
    recovery: "استرداد الدفعة المقدمة",
    recoveryHint: "تسترد كل شهادة {rate} من قيمة أعمالها حتى تُسترد الدفعة بالكامل.",
    advancePaid: "الدفعة المدفوعة",
    recovered: "المسترد حتى الآن",
    leftToRecover: "المتبقي استرداده",
    retention: "المحتجز",
    retentionHint:
      "تحتجز كل شهادة {rate} من قيمة أعمالها. عند الاكتمال يُرد {release} من المحتجز، والباقي بعد فترة العيوب.",
    held: "المحتجز حتى الآن",
    limit: "الحد",
    noLimit: "بلا حد",
    unsettledTitle: "غير مسوّى من الشهادات",
    unsettledHint: "الشهادات المعتمدة بأقل من المحسوب تترك الفرق هنا. لا يُدفع إلا حين يسويه المالك.",
    unsettled: "غير مسوّى",
    settleAmount: "المبلغ المراد تسويته ({currency})",
    settleReason: "السبب",
    settleReasonHint: "يرى المقاول هذا السبب.",
    settle: "اعتماد هذه التسوية",
    confirmSettle: "تسوية {amount}؟",
    confirmSettleBody: "بهذا تعتمد دفعه للمقاول. لا يمكن التراجع. يسجل بعدها شخص آخر في المالية التحويل البنكي.",
    settlement: "تسوية",
    reason: "السبب",
    sending: "جارٍ الإرسال…",
    messages: {
      saved: "تم الحفظ.",
      changed: "تغيّر المبلغ بعد أن فتحت الصفحة، ولم يُحفظ شيء. راجع المبلغ الجديد وحاول مرة أخرى.",
      conflict: "لم يُحفظ شيء. تم هذا من قبل أو تغيّر. تعرض الصفحة الآن أحدث حالة.",
      denied: "لم يُحفظ شيء. دورك لا يسمح بذلك، أو أنك قمت بالخطوة السابقة.",
      invalid: "لم يُحفظ شيء. راجع الحقول وحاول مرة أخرى.",
      amount: "اكتب المبلغ رقمًا، مثل 2,900,000.50.",
      reason: "اكتب السبب أولًا، وسيراه المقاول.",
      more: "هذا أكثر من المبلغ غير المسوّى.",
      exceeds: "هذا أكثر من المتبقي للدفع.",
      duplicate: "مرجع البنك هذا مسجل بالفعل على هذه الدفعة.",
      reference: "اكتب مرجع البنك: ثلاثة حروف أو أرقام على الأقل.",
      date: "اختر تاريخ ووقت التحويل.",
      file: "تعذرت إضافة الملف. اختر PDF أو JPG أو PNG حتى ٢٠ ميجابايت.",
      proof: "أرفق إثبات البنك، من ملف إلى عشرة.",
      subscription: "لم يُحفظ شيء. يجب أن يكون اشتراك شركتك ساريًا.",
      unconfirmed: "لم نتمكن من التأكيد. تحقق من الاتصال واضغط مرة أخرى، ولن يتكرر الحفظ.",
    },
  },
};
