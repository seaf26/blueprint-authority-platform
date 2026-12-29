const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const PAYMENT = `/advance#payment-${UUID}`;
const CERTIFICATE = `/certificates/${UUID}`;
const PAYMENT_OR_CERTIFICATE = `(?:/advance#payment-${UUID}|#ipc-payment-${UUID})`;
const VARIATION = `#variation-payment-${UUID}`;
const RULES = "/rules";

/**
 * Spec 374: the words of each payment step notice and the one page it may open. The bell, the project list and the
 * link opener all read this, because a notice one of them does not know hides that person's whole list.
 */
export const PAYMENT_STEP_NOTICES = {
  "payment-transfer-to-record": {
    page: PAYMENT_OR_CERTIFICATE,
    en: "A payment was approved. Record its bank transfer.",
    ar: "اعتُمدت دفعة. سجّل تحويلها البنكي.",
  },
  "payment-approved": {
    page: PAYMENT,
    en: "The Owner approved a payment on your contract.",
    ar: "اعتمد المالك دفعة في عقدك.",
  },
  "payment-receipt-to-confirm": {
    page: PAYMENT,
    en: "A bank transfer was recorded. Confirm that you received it.",
    ar: "سُجّل تحويل بنكي. أكّد استلامه.",
  },
  "payment-receipt-confirmed": {
    page: PAYMENT,
    en: "The contractor confirmed receiving a payment.",
    ar: "أكّد المقاول استلام دفعة.",
  },
  "payment-variation-claim-to-check": {
    page: VARIATION,
    en: "A claim for a variation is waiting for your check.",
    ar: "مطالبة عن أمر تغيير بانتظار مراجعتك.",
  },
  "payment-variation-claim-to-certify": {
    page: VARIATION,
    en: "A claim for a variation is waiting for you to certify it.",
    ar: "مطالبة عن أمر تغيير بانتظار تصديقك.",
  },
  "payment-variation-claim-to-approve": {
    page: CERTIFICATE,
    en: "A certificate for a variation is waiting for your approval.",
    ar: "شهادة دفع عن أمر تغيير بانتظار اعتمادك.",
  },
  "payment-variation-claim-checked": {
    page: VARIATION,
    en: "The Quantity Surveyor checked your claim for a variation.",
    ar: "راجع مهندس الكميات مطالبتك عن أمر التغيير.",
  },
  "payment-variation-claim-certified": {
    page: VARIATION,
    en: "The Resident Engineer certified your claim for a variation.",
    ar: "صدّق المهندس المقيم على مطالبتك عن أمر التغيير.",
  },
  "payment-variation-claim-approved": {
    page: VARIATION,
    en: "The Owner approved your claim for a variation.",
    ar: "اعتمد المالك مطالبتك عن أمر التغيير.",
  },
  "payment-variation-claim-sent-back": {
    page: VARIATION,
    en: "A claim for a variation was sent back. Open it to read the reason.",
    ar: "أُعيدت مطالبة عن أمر تغيير. افتحها لقراءة السبب.",
  },
  "payment-rules-to-confirm": {
    page: RULES,
    en: "New payment rules are waiting for your answer.",
    ar: "قواعد دفع جديدة بانتظار ردك.",
  },
  "payment-rules-owner-confirmed": {
    page: RULES,
    en: "The Owner CEO confirmed your payment rules. The contractor answers next.",
    ar: "أكّد الرئيس التنفيذي للمالك قواعد الدفع التي أعددتها. الرد الآن على المقاول.",
  },
  "payment-rules-started": {
    page: RULES,
    en: "Both sides confirmed the new payment rules. They are now in use.",
    ar: "أكّد الطرفان قواعد الدفع الجديدة، وبدأ العمل بها.",
  },
  "payment-rules-refused": {
    page: RULES,
    en: "The new payment rules were refused. Open them to read the reason.",
    ar: "رُفضت قواعد الدفع الجديدة. افتحها لقراءة السبب.",
  },
  "payment-rules-withdrawn": {
    page: RULES,
    en: "The new payment rules were withdrawn. No answer is needed.",
    ar: "سُحبت قواعد الدفع الجديدة. لا يلزم أي رد.",
  },
};

export function isPaymentStepNotice(code) {
  return typeof code === "string" && Object.hasOwn(PAYMENT_STEP_NOTICES, code);
}

/** The page of this notice, or null when the address is not one this notice may open in this project. */
export function paymentStepNoticeTarget(item, projectId) {
  if (!isPaymentStepNotice(item?.code) || typeof item.targetPath !== "string") return null;
  const page = new RegExp(
    `^/dashboard/projects/(${UUID})/contracts/${UUID}/payments${PAYMENT_STEP_NOTICES[item.code].page}$`,
    "i",
  );
  return page.exec(item.targetPath)?.[1] === projectId ? item.targetPath : null;
}
