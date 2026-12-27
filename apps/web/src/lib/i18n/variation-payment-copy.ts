import type { VariationClaim } from "@/lib/payment-certificate-rows.mjs";

import type { DashboardLocale } from "./dashboard-locale";

type Copy = {
  title: string;
  description: string;
  todoTitle: string;
  value: string;
  paidSoFar: string;
  stages: Record<VariationClaim["stage"], string>;
  claimed: string;
  checked: string;
  certified: string;
  paidAll: string;
  unclear: string;
  revise: string;
  percentDone: string;
  claimHint: string;
  claimAction: string;
  checkAction: string;
  certifyAction: string;
  lowerHint: string;
  reason: string;
  sendBack: string;
  sendBackTitle: string;
  sendBackHint: string;
  sendBackAction: string;
  cancel: string;
  saving: string;
  openCertificate: string;
  approve: string;
  returnedBecause: string;
  notCertified: string;
  calcDescription: string;
  linesTitle: string;
  linesDescription: string;
  work: string;
  done: string;
  messages: Record<
    | "claimed"
    | "checked"
    | "certified"
    | "sentBack"
    | "percent"
    | "reason"
    | "open"
    | "value"
    | "denied"
    | "conflict"
    | "subscription"
    | "unconfirmed",
    string
  >;
};

export const variationPaymentCopy: Record<DashboardLocale, Copy> = {
  en: {
    title: "Variation work to pay",
    description:
      "An approved variation is paid by the percentage done. The contractor claims it, the Quantity Surveyor checks it, the Resident Engineer certifies it and the owner approves the amount.",
    todoTitle: "Variation work waiting for you",
    value: "Approved value",
    paidSoFar: "Approved for payment so far: {percent}",
    stages: {
      "with-quantity-surveyor": "With the Quantity Surveyor",
      "with-resident-engineer": "With the Resident Engineer",
      "with-owner": "With the owner",
      returned: "Sent back",
    },
    claimed: "Contractor claimed {percent} done to date",
    checked: "Quantity Surveyor checked {percent}",
    certified: "Resident Engineer certified {percent}",
    paidAll: "The whole value is approved for payment.",
    unclear:
      "This variation can't be paid as written: its value must be in the contract's currency with at most 2 decimals. Submit a new version and record both approvals again.",
    revise: "Open the variation",
    percentDone: "Done to date (%)",
    claimHint: "The total done since the variation started, not only since the last claim.",
    claimAction: "Claim this work",
    checkAction: "Check and send to the Resident Engineer",
    certifyAction: "Certify",
    lowerHint: "A lower percentage needs a reason. The contractor sees it.",
    reason: "Reason",
    sendBack: "Send back",
    sendBackTitle: "Send this claim back?",
    sendBackHint: "Nothing is paid for it. The contractor can claim again. The contractor sees your reason.",
    sendBackAction: "Send it back",
    cancel: "Go back",
    saving: "Saving…",
    openCertificate: "Open certificate",
    approve: "Review and approve the amount",
    returnedBecause: "Sent back: {reason}",
    notCertified: "It appears once the Resident Engineer has certified the percentage done.",
    calcDescription:
      "Worked out by the app from the certified percentage and the signed payment rules. Nobody types the total.",
    linesTitle: "Variation work",
    linesDescription: "Approved value × certified percentage done, for each variation.",
    work: "Variation",
    done: "done",
    messages: {
      claimed: "Claimed. The Quantity Surveyor checks it next.",
      checked: "Checked. The Resident Engineer certifies it next.",
      certified: "Certified. The owner approves the amount next.",
      sentBack: "Sent back to the contractor.",
      percent: "Type a percentage above what was already approved, up to 100, and not above the step before.",
      reason: "Write the reason first. The contractor will see it.",
      open: "Nothing was saved. This variation already has a claim under way.",
      value: "Nothing was saved. This variation's value can't be paid as written.",
      denied: "Nothing was saved. Your role on this contract does not allow this step.",
      conflict: "Nothing was saved. This claim changed. The page now shows the latest.",
      subscription: "Nothing was saved. Your company's subscription must be active to do this.",
      unconfirmed: "We could not confirm it. Check your connection and press again; it will not be saved twice.",
    },
  },
  ar: {
    title: "أعمال أوامر التغيير المستحقة",
    description:
      "يُدفع أمر التغيير المعتمد بنسبة المنفذ منه: يطالب به المقاول، ويراجعه مهندس الكميات، ويصدّق عليه المهندس المقيم، ثم يعتمد المالك المبلغ.",
    todoTitle: "أعمال تغيير بانتظارك",
    value: "القيمة المعتمدة",
    paidSoFar: "المعتمد للدفع حتى الآن: {percent}",
    stages: {
      "with-quantity-surveyor": "لدى مهندس الكميات",
      "with-resident-engineer": "لدى المهندس المقيم",
      "with-owner": "لدى المالك",
      returned: "أُعيدت",
    },
    claimed: "طالب المقاول بنسبة {percent} منفذة حتى الآن",
    checked: "راجع مهندس الكميات {percent}",
    certified: "صدّق المهندس المقيم على {percent}",
    paidAll: "القيمة كلها معتمدة للدفع.",
    unclear:
      "لا يمكن دفع أمر التغيير بصيغته الحالية: يجب أن تكون قيمته بعملة العقد وبمنزلتين عشريتين على الأكثر. قدّم إصدارًا جديدًا وسجّل الموافقتين مرة أخرى.",
    revise: "فتح أمر التغيير",
    percentDone: "المنفذ حتى الآن (%)",
    claimHint: "إجمالي المنفذ منذ بدء أمر التغيير، وليس منذ آخر مطالبة فقط.",
    claimAction: "المطالبة بهذه الأعمال",
    checkAction: "مراجعة وإرسال إلى المهندس المقيم",
    certifyAction: "تصديق",
    lowerHint: "النسبة الأقل تحتاج إلى سبب يراه المقاول.",
    reason: "السبب",
    sendBack: "إعادة",
    sendBackTitle: "إعادة هذه المطالبة؟",
    sendBackHint: "لن يُدفع عنها شيء، ويمكن للمقاول المطالبة مرة أخرى. يرى المقاول السبب.",
    sendBackAction: "إعادتها",
    cancel: "رجوع",
    saving: "جارٍ الحفظ…",
    openCertificate: "فتح الشهادة",
    approve: "مراجعة المبلغ واعتماده",
    returnedBecause: "أُعيدت: {reason}",
    notCertified: "يظهر بعد أن يصدّق المهندس المقيم على نسبة المنفذ.",
    calcDescription: "يحسبه التطبيق من النسبة المصدّق عليها وقواعد الدفع الموقعة، فلا يكتب أحد الإجمالي بيده.",
    linesTitle: "أعمال أوامر التغيير",
    linesDescription: "القيمة المعتمدة × نسبة المنفذ المصدّق عليها، لكل أمر تغيير.",
    work: "أمر التغيير",
    done: "منفذ",
    messages: {
      claimed: "تمت المطالبة. يراجعها مهندس الكميات بعد ذلك.",
      checked: "تمت المراجعة. يصدّق عليها المهندس المقيم بعد ذلك.",
      certified: "تم التصديق. يعتمد المالك المبلغ بعد ذلك.",
      sentBack: "أُعيدت إلى المقاول.",
      percent: "اكتب نسبة أعلى مما اعتُمد من قبل، لا تتجاوز 100 ولا تزيد على الخطوة السابقة.",
      reason: "اكتب السبب أولًا، وسيراه المقاول.",
      open: "لم يُحفظ شيء. توجد مطالبة جارية لأمر التغيير هذا.",
      value: "لم يُحفظ شيء. لا يمكن دفع قيمة أمر التغيير بصيغتها الحالية.",
      denied: "لم يُحفظ شيء. دورك في هذا العقد لا يسمح بهذه الخطوة.",
      conflict: "لم يُحفظ شيء. تغيّرت المطالبة، وتعرض الصفحة الآن أحدث حالة.",
      subscription: "لم يُحفظ شيء. يجب أن يكون اشتراك شركتك ساريًا.",
      unconfirmed: "لم نتمكن من التأكيد. تحقق من الاتصال واضغط مرة أخرى، ولن يُحفظ مرتين.",
    },
  },
};
