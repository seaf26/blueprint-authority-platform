import type { Blocker } from "@/components/blocker-help";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

/**
 * Owner rule 17 Dec 2026: wherever a contract, handover, payment or site action is blocked, say why in plain words,
 * and either point the viewer to the fix or name who can fix it.
 */
export const executionBlockerCopy: Record<
  DashboardLocale,
  {
    signTitle: string;
    signIntro: string;
    signRefusedIntro: string;
    boqEmpty: string;
    boqLineMissingRate: string;
    commercialTermsMissing: string;
    paymentRulesMissing: string;
    inspectionSlaMissing: string;
    handoverTitle: string;
    handoverNotSigner: string;
    handoverEvidenceMissing: string;
    claimTitle: string;
    claimQuantityExceeded: string;
    claimWorkItemMismatch: string;
    claimGradeNotClaimable: string;
    claimSubscriptionRequired: string;
    siteTitle: string;
    inspectionClaimNeedsRe: string;
    inspectionReassignNeedsRe: string;
    inspectionSendNeedsRe: string;
    ncrRaiseNeedsRe: string;
    ncrRespondNeedsContractor: string;
    ncrReviewNeedsRe: string;
  }
> = {
  en: {
    signTitle: "Why this contract can't be signed yet",
    signIntro: "Both parties can sign once these are done:",
    signRefusedIntro: "Signing was refused. These must be done first:",
    boqEmpty: "The bill of quantities is empty. The priced lines must be added first.",
    boqLineMissingRate: "Some lines in the bill of quantities have no unit rate. Every line needs a price.",
    commercialTermsMissing: "The commercial terms are not complete. The currency, payment period and completion date must all be set.",
    paymentRulesMissing: "The payment rules are not set yet: advance payment, retention limit, VAT and deductions.",
    inspectionSlaMissing: "The inspection response times for this contract are not set yet.",
    handoverTitle: "Why you can't sign this handover",
    handoverNotSigner: "Your account is not one of the three people named to sign this handover.",
    handoverEvidenceMissing: "The Resident Engineer must attach the handover evidence before anyone can sign.",
    claimTitle: "Why this claim wasn't sent",
    claimQuantityExceeded: "One of the quantities is more than what is accepted and not yet claimed. Lower it to the available amount.",
    claimWorkItemMismatch: "A claim can cover only one contract work item. Send a separate claim for each item.",
    claimGradeNotClaimable:
      "Only quantities from inspections graded A or B can be claimed. Grade C needs correcting and inspecting again; Grade D needs its NCR closed first.",
    claimSubscriptionRequired:
      "Your company's subscription is not active, so claims can't be sent. Ask your company admin to renew it on the Billing page.",
    siteTitle: "Why this didn't go through",
    inspectionClaimNeedsRe: "This inspection is not in your discipline or role. The Resident Engineer can send it to the right engineer.",
    inspectionReassignNeedsRe: "Only the Resident Engineer can hand an inspection to another engineer.",
    inspectionSendNeedsRe: "Only the Resident Engineer can send a request to an engineer.",
    ncrRaiseNeedsRe: "Your role can't raise an NCR in this discipline. The Resident Engineer can raise it.",
    ncrRespondNeedsContractor: "Only the contractor's Site Manager can answer this NCR.",
    ncrReviewNeedsRe: "Only the Resident Engineer can review the contractor's answer and close this NCR.",
  },
  ar: {
    signTitle: "لماذا لا يمكن توقيع هذا العقد بعد",
    signIntro: "يمكن للطرفين التوقيع بعد إنجاز ما يلي:",
    signRefusedIntro: "رُفض التوقيع. يجب إنجاز ما يلي أولاً:",
    boqEmpty: "جدول الكميات فارغ. يجب إضافة البنود المسعّرة أولاً.",
    boqLineMissingRate: "بعض بنود جدول الكميات بلا سعر وحدة. كل بند يحتاج إلى سعر.",
    commercialTermsMissing: "الشروط التجارية غير مكتملة. يجب تحديد العملة ومدة السداد وتاريخ الإنجاز.",
    paymentRulesMissing: "لم تُحدد قواعد الدفع بعد: الدفعة المقدمة وحد المحتجز وضريبة القيمة المضافة والاستقطاعات.",
    inspectionSlaMissing: "لم تُحدَّد بعد مُدد الرد على طلبات الفحص لهذا العقد.",
    handoverTitle: "لماذا لا يمكنك توقيع محضر التسليم هذا",
    handoverNotSigner: "حسابك ليس من الأشخاص الثلاثة المحددين لتوقيع محضر التسليم هذا.",
    handoverEvidenceMissing: "يجب أن يرفق المهندس المقيم مستندات التسليم قبل أن يوقّع أي طرف.",
    claimTitle: "لماذا لم تُرسل هذه المطالبة",
    claimQuantityExceeded: "إحدى الكميات أكبر من المقبول وغير المطالَب به بعد. خفّضها إلى الكمية المتاحة.",
    claimWorkItemMismatch: "المطالبة تغطي بندًا واحدًا فقط من بنود العقد. أرسل مطالبة منفصلة لكل بند.",
    claimGradeNotClaimable:
      "لا يمكن المطالبة إلا بكميات من فحوص بتقدير A أو B. التقدير C يحتاج إلى تصحيح وإعادة فحص، والتقدير D يحتاج إلى إغلاق حالة عدم المطابقة أولاً.",
    claimSubscriptionRequired: "اشتراك شركتك غير نشط، لذلك لا يمكن إرسال المطالبات. اطلب من مسؤول شركتك تجديده من صفحة الفوترة.",
    siteTitle: "لماذا لم يتم هذا الإجراء",
    inspectionClaimNeedsRe: "هذا الفحص ليس ضمن تخصصك أو دورك. يستطيع المهندس المقيم إرساله إلى المهندس المناسب.",
    inspectionReassignNeedsRe: "المهندس المقيم وحده يستطيع تحويل الفحص إلى مهندس آخر.",
    inspectionSendNeedsRe: "المهندس المقيم وحده يستطيع إرسال طلب إلى مهندس.",
    ncrRaiseNeedsRe: "لا يسمح دورك بإصدار حالة عدم مطابقة في هذا التخصص. يستطيع المهندس المقيم إصدارها.",
    ncrRespondNeedsContractor: "مدير موقع المقاول وحده يستطيع الرد على حالة عدم المطابقة هذه.",
    ncrReviewNeedsRe: "المهندس المقيم وحده يستطيع مراجعة رد المقاول وإغلاق حالة عدم المطابقة هذه.",
  },
};

/**
 * Turns the contract's signing blocker codes into BlockerHelp rows that name who fixes them and link to the draft.
 * The bill-of-quantities and terms gaps share one server kind, so they are one row (BlockerHelp keys rows by kind and
 * contract); the inspection times are their own row.
 */
export function contractSigningBlockers(
  locale: DashboardLocale,
  codes: string[],
  projectId: string,
  contractId: string,
  fallback: Record<string, string> = {},
): Blocker[] {
  const copy = executionBlockerCopy[locale];
  const fixHref = `/dashboard/projects/${encodeURIComponent(projectId)}/contracts/${encodeURIComponent(contractId)}/draft`;
  const draftReasons: Record<string, string> = {
    "boq-empty": copy.boqEmpty,
    "boq-line-missing-rate": copy.boqLineMissingRate,
    "commercial-terms-missing": copy.commercialTermsMissing,
    "payment-rules-missing": copy.paymentRulesMissing,
  };
  const draft = codes.filter((code) => code in draftReasons).map((code) => draftReasons[code]);
  const rows: Blocker[] = [];
  if (draft.length > 0) rows.push({ kind: "contract.draft-incomplete", subjectId: contractId, reason: draft.join(" "), fixHref });
  if (codes.includes("inspection-sla-not-configured")) {
    rows.push({ kind: "contract.inspection-sla-missing", subjectId: contractId, reason: copy.inspectionSlaMissing, fixHref });
  }
  // A code this page does not know yet still shows, as its plain text, without a fixer.
  for (const code of codes) {
    if (!(code in draftReasons) && code !== "inspection-sla-not-configured") rows.push({ reason: fallback[code] ?? code });
  }
  return rows;
}
