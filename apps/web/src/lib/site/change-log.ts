/**
 * Change log of a contract (spec 344): the change requests raised on site and the variation orders, in one list on
 * the contract letterhead. A variation order is linked to a change request when its origin names it (the proposal
 * opened from a change request starts with "CHR-001 …"). Reads only; the variation order rules are unchanged.
 */

import {
  type PaperDoc,
  RECORD_TITLES,
  type Text2,
  type VoItem,
  type VoVersion,
  type VoWorkItem,
} from "./forms/record-papers";
import { chosenOf, projectDay, type SiteForm } from "./forms/site-forms";
import { unbroken } from "./risks";

const t = (en: string, ar: string): Text2 => ({ en, ar });

export const CHANGE_REASON_TEXT: Record<string, Text2> = {
  "owner-request": t("Owner request", "طلب المالك"),
  "design-change": t("Design change", "تعديل التصميم"),
  "site-condition": t("Site condition", "ظروف الموقع"),
  "error-omission": t("Error or omission", "خطأ أو سهو"),
  authority: t("Authority requirement", "اشتراطات الجهات"),
  other: t("Other", "أخرى"),
};

export const CHANGE_DECISION_TEXT: Record<string, Text2> = {
  proceed: t("Proceed to VO", "يحال لأمر تغيير"),
  "more-information": t("More information", "معلومات إضافية"),
  rejected: t("Rejected", "مرفوض"),
};

const VO_STATE_TEXT: Record<string, Text2> = {
  proposed: t("Proposed", "مقترح"),
  rejected: t("Rejected", "مرفوض"),
  "re-scope-approved": t("Scope approved (consultant)", "اعتماد النطاق (الاستشاري)"),
  "owner-value-approved": t("Value approved (owner)", "اعتماد القيمة (المالك)"),
  "approvals-recorded-work-start-unverified": t("Both approved", "معتمد من الطرفين"),
};

export const changeLogCopy = {
  en: {
    pageTitle: "Change log",
    intro:
      'Change requests raised on site and the variation orders on this contract, in one list. When the consultant answers a change request "proceed", the contractor can open a variation order proposal with its details filled in. Information only.',
    pickContract: "Open this page from a contract to see its changes.",
    openInspections: "Open inspections",
    print: "Print / save PDF",
    newRequest: "New change request",
    loadFailed: "The change log could not be loaded for this contract.",
  },
  ar: {
    pageTitle: "سجل التغييرات",
    intro:
      "طلبات التغيير المرفوعة من الموقع وأوامر التغيير على هذا العقد في قائمة واحدة. عندما يرد الاستشاري على طلب تغيير بـ«يحال لأمر تغيير» يمكن للمقاول فتح مقترح أمر تغيير وبياناته معبأة. للعلم فقط.",
    pickContract: "افتح هذه الصفحة من عقد لعرض تغييراته.",
    openInspections: "فتح طلبات الفحص",
    print: "طباعة / حفظ PDF",
    newRequest: "طلب تغيير جديد",
    loadFailed: "تعذر تحميل سجل التغييرات لهذا العقد.",
  },
} as const;

export const changeNumber = (number: number | null) =>
  number === null ? "" : `CHR-${String(number).padStart(3, "0")}`;

function latest(vo: VoItem): VoVersion | null {
  return vo.versions.reduce<VoVersion | null>(
    (best, one) => (best === null || one.businessVersion > best.businessVersion ? one : best),
    null,
  );
}

function str(value: unknown): string {
  if (typeof value === "string") return value;
  return typeof value === "number" ? String(value) : "";
}

const WAITING: Text2 = t("Waiting", "بانتظار الرد");

/** The variation order number shown for each order: its place in the register, VO-001 first. */
function voNumbers(items: VoItem[]): Map<string, string> {
  return new Map(items.map((item, index) => [item.variationOrderId, `VO-${String(index + 1).padStart(3, "0")}`]));
}

/** Pre-filled variation order proposal from an answered change request (opened from the change request page). */
export function voPrefill(form: SiteForm, workItems: VoWorkItem[]) {
  const content = form.content as Record<string, unknown>;
  const item = content.workItem as { id?: string; code?: string } | null;
  const current = workItems.find((one) => one.id === item?.id) ?? workItems.find((one) => one.itemCode === item?.code);
  const reason = chosenOf(content.reason)[0];
  const days = str(content.timeImpactDays);
  return {
    workItemId: current?.id ?? "",
    origin: `${changeNumber(form.formNumber)} ${str(content.title)}`.trim().slice(0, 200),
    reason: [reason ? CHANGE_REASON_TEXT[reason]?.en : "", str(content.drawingRef)].filter(Boolean).join(" — "),
    changedScope: str(content.description),
    estimatedValue: str(content.estimatedCost),
    currency: str(content.estimatedCost) ? "EGP" : "",
    timeImpact: days ? `${days} days` : "",
  };
}

export function changeLogPaper(
  requests: SiteForm[],
  variations: { items: VoItem[]; workItems: VoWorkItem[] },
  timeZone: string,
  locale: "en" | "ar",
): PaperDoc {
  const numbers = voNumbers(variations.items);
  const linked = (form: SiteForm) => {
    const tag = changeNumber(form.formNumber);
    return variations.items
      .filter((vo) => latest(vo)?.origin.startsWith(tag))
      .map((vo) => unbroken(numbers.get(vo.variationOrderId) ?? ""))
      .join(", ");
  };
  const code = (id: string | undefined, fallback: string | undefined) =>
    variations.workItems.find((one) => one.id === id)?.itemCode ?? fallback ?? "";
  return {
    title: RECORD_TITLES["change-log"],
    number: "",
    issued: projectDay(new Date().toISOString(), timeZone),
    blocks: [
      { kind: "part", title: t("1. Change requests from site", "١. طلبات التغيير من الموقع") },
      {
        kind: "table",
        label: null,
        columns: [
          { label: t("No.", "رقم") },
          { label: t("Submitted", "التقديم") },
          { label: t("Change", "التغيير") },
          { label: t("Reason", "السبب") },
          { label: t("BOQ", "البند") },
          { label: t("Est. cost (EGP)", "التكلفة (جنيه)"), numeric: true },
          { label: t("Days", "أيام"), numeric: true },
          { label: t("Decision", "القرار") },
          { label: t("VO", "أمر التغيير") },
        ],
        rows: requests.map((form) => {
          const content = form.content as Record<string, unknown>;
          const reason = chosenOf(content.reason)[0];
          const decision = chosenOf((form.reply as Record<string, unknown> | null)?.decision)[0];
          const item = content.workItem as { id?: string; code?: string } | null;
          return [
            unbroken(changeNumber(form.formNumber)),
            unbroken(projectDay(form.submittedAt, timeZone)),
            str(content.title),
            reason ? (CHANGE_REASON_TEXT[reason]?.[locale] ?? reason) : "",
            unbroken(code(item?.id, item?.code)),
            str(content.estimatedCost),
            str(content.timeImpactDays),
            decision ? (CHANGE_DECISION_TEXT[decision]?.[locale] ?? decision) : WAITING[locale],
            linked(form),
          ];
        }),
        printRows: 2,
      },
      { kind: "part", title: t("2. Variation orders", "٢. أوامر التغيير") },
      {
        kind: "table",
        label: null,
        columns: [
          { label: t("No.", "رقم") },
          { label: t("BOQ", "البند") },
          { label: t("Origin", "المصدر") },
          { label: t("Changed scope", "النطاق المعدل") },
          { label: t("Est. value", "القيمة"), numeric: true },
          { label: t("Time", "المدة") },
          { label: t("State", "الحالة") },
        ],
        rows: variations.items.map((vo) => {
          const version = latest(vo);
          return [
            unbroken(numbers.get(vo.variationOrderId) ?? ""),
            unbroken(code(version?.workItem.id, version?.workItem.itemCode)),
            version?.origin ?? "",
            (version?.changedScope ?? "").slice(0, 160),
            unbroken(version ? `${version.estimatedValue} ${version.currency}` : ""),
            version?.timeImpact ?? "",
            VO_STATE_TEXT[vo.state]?.[locale] ?? vo.state,
          ];
        }),
        printRows: 2,
      },
    ],
    signatures: [
      { label: t("Contractor", "المقاول"), who: null, at: null },
      { label: t("Resident engineer", "المهندس المقيم"), who: null, at: null },
      { label: t("Owner", "المالك"), who: null, at: null },
    ],
  };
}
