import type { Blocker } from "@/components/blocker-help";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

/**
 * Owner decision 17 Dec 2026: wherever a tender action is blocked, say why in plain words, link to the exact place
 * when the viewer can fix it, and name who can when they cannot (BlockerHelp does the asking and the telling).
 */
type TenderBlockerCopy = {
  publish: {
    intro: string;
    disciplines: Record<string, string>;
    designNotFrozen: string;
    designNotFrozenAny: string;
    workField: string;
    fileUnavailable: string;
    boq: string;
    conditions: string;
    specifications: string;
    bond: string;
    evidenceFormats: string;
    evidenceExpiry: string;
    dates: string;
    sectionRef: string;
    duplicated: string;
    unknown: string;
  };
  opening: {
    title: string;
    intro: string;
    refused: string;
    committeeMissing: string;
    attendance: string;
    attendanceNoCount: string;
    scheduledAt: string;
    scheduled: string;
    beforeBidDeadline: string;
    bidDeadlineAt: string;
    bidDeadline: string;
    protection: string;
    keyMissing: string;
    unknown: string;
  };
};

export const tenderBlockerCopy: Record<DashboardLocale, TenderBlockerCopy> = {
  en: {
    publish: {
      intro: "The tender was not published. Fix each item below, then press Publish again:",
      disciplines: {
        architectural: "Architecture",
        structural: "Structural",
        mep: "MEP",
        "low-current": "Low current",
        civil: "Civil",
      },
      designNotFrozen: "This design package is not frozen yet. All design packages must be frozen before a tender can go out.",
      designNotFrozenAny: "Not every design package is frozen yet. All of them must be frozen before a tender can go out.",
      workField: "The work field you chose is no longer in use. Choose another one.",
      fileUnavailable: "This document is no longer available in the project. Choose its current version.",
      boq: "Choose the Bill of Quantities file.",
      conditions: "Choose at least one contract conditions file.",
      specifications: "Choose at least one specifications file.",
      bond: "You asked for a bid bond but did not write its terms. Write the terms, or untick the bid bond.",
      evidenceFormats: "Set the allowed file types for every kind of qualification document.",
      evidenceExpiry: "Say, for every kind of qualification document, whether it must have an expiry date.",
      dates: "The dates are not in order. Qualification, questions, bids and opening must all be in the future, one after the other.",
      sectionRef: "You chose one section only, but did not name it. Write the section name, or choose the whole project.",
      duplicated: "The same file is chosen twice. Each file can be used only once in the package.",
      unknown: "Something in the package is not ready yet. Check the form and try again.",
    },
    opening: {
      title: "Why the bids cannot be opened yet",
      intro: "The sealed bids open only when every item below is cleared:",
      refused: "The bids were not opened. See why below.",
      committeeMissing: "The opening committee is not set up yet: its members, chair, opening time and how many must attend.",
      attendance: "{present} of {required} committee members have checked in. More must check in before opening.",
      attendanceNoCount: "Not enough committee members have checked in yet.",
      scheduledAt: "The opening is set for {time}. The bids cannot be opened before then.",
      scheduled: "The set opening time has not come yet. The bids cannot be opened before then.",
      beforeBidDeadline: "The opening time is before the bid deadline (it was extended). Set a new opening time after the deadline.",
      bidDeadlineAt: "Bidders can still send bids until {time}. The bids cannot be opened before then.",
      bidDeadline: "The bid deadline has not passed yet. The bids cannot be opened before then.",
      protection: "The protection of the sealed price files is checked when the bids are opened in the opening session.",
      keyMissing: "The system key that unlocks the sealed price files is not set up. Only the platform team can set it up.",
      unknown: "Something needed for the opening is not ready yet.",
    },
  },
  ar: {
    publish: {
      intro: "لم تُنشر المناقصة. عالج كل بند أدناه ثم اضغط نشر مرة أخرى:",
      disciplines: {
        architectural: "المعماري",
        structural: "الإنشائي",
        mep: "الكهروميكانيكا",
        "low-current": "التيار الخفيف",
        civil: "المدني",
      },
      designNotFrozen: "حزمة التصميم هذه لم تُجمَّد بعد. يجب تجميد كل حزم التصميم قبل طرح المناقصة.",
      designNotFrozenAny: "لم تُجمَّد كل حزم التصميم بعد. يجب تجميدها كلها قبل طرح المناقصة.",
      workField: "مجال العمل الذي اخترته لم يعد مستخدمًا. اختر مجالًا آخر.",
      fileUnavailable: "هذا المستند لم يعد متاحًا في المشروع. اختر نسخته الحالية.",
      boq: "اختر ملف جدول الكميات.",
      conditions: "اختر ملفًا واحدًا على الأقل لشروط العقد.",
      specifications: "اختر ملفًا واحدًا على الأقل للمواصفات.",
      bond: "طلبت ضمان عطاء ولم تكتب شروطه. اكتب الشروط أو ألغِ اختيار ضمان العطاء.",
      evidenceFormats: "حدّد أنواع الملفات المسموح بها لكل نوع من مستندات التأهيل.",
      evidenceExpiry: "حدّد لكل نوع من مستندات التأهيل هل يجب أن يكون له تاريخ انتهاء.",
      dates: "التواريخ ليست بالترتيب الصحيح. يجب أن تكون مواعيد التأهيل والأسئلة والعطاءات والفتح كلها في المستقبل وكل منها بعد الذي قبله.",
      sectionRef: "اخترت جزءًا واحدًا من المشروع ولم تكتب اسمه. اكتب اسم الجزء أو اختر المشروع كاملًا.",
      duplicated: "الملف نفسه مختار مرتين. يُستخدم كل ملف مرة واحدة فقط في الحزمة.",
      unknown: "هناك شيء في الحزمة غير جاهز بعد. راجع النموذج وحاول مرة أخرى.",
    },
    opening: {
      title: "لماذا لا يمكن فتح العطاءات بعد",
      intro: "لا تُفتح العطاءات المختومة إلا بعد معالجة كل بند أدناه:",
      refused: "لم تُفتح العطاءات. السبب موضح أدناه.",
      committeeMissing: "لجنة الفتح لم تُجهَّز بعد: أعضاؤها ورئيسها وموعد الفتح وعدد الحضور المطلوب.",
      attendance: "سجّل {present} من {required} من أعضاء اللجنة حضورهم. يجب أن يسجّل المزيد قبل الفتح.",
      attendanceNoCount: "لم يسجّل عدد كافٍ من أعضاء اللجنة حضورهم بعد.",
      scheduledAt: "موعد الفتح {time}. لا يمكن فتح العطاءات قبل ذلك.",
      scheduled: "لم يحن موعد الفتح المحدد بعد. لا يمكن فتح العطاءات قبل ذلك.",
      beforeBidDeadline: "موعد الفتح يسبق آخر موعد لتقديم العطاءات بعد تمديده. حدّد موعد فتح جديدًا بعد آخر موعد.",
      bidDeadlineAt: "ما زال بإمكان المتقدمين إرسال عطاءاتهم حتى {time}. لا يمكن فتح العطاءات قبل ذلك.",
      bidDeadline: "لم ينتهِ آخر موعد لتقديم العطاءات بعد. لا يمكن فتح العطاءات قبل ذلك.",
      protection: "يُتحقق من حماية ملفات الأسعار المختومة عند فتح العطاءات في جلسة الفتح.",
      keyMissing: "مفتاح النظام الذي يفتح ملفات الأسعار المختومة غير مُجهَّز. فريق المنصة وحده يستطيع تجهيزه.",
      unknown: "هناك شيء مطلوب للفتح غير جاهز بعد.",
    },
  },
};

function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? "");
}

/**
 * One tender-opening blocker code as a plain BlockerHelp row. Times arrive already formatted for the reader; a fact
 * the page does not know is simply left out of the sentence.
 */
export function tenderOpeningBlocker(
  code: string,
  context: {
    locale: DashboardLocale;
    tenderId: string;
    openingAt?: string | null;
    bidDeadline?: string | null;
    present?: string | null;
    required?: string | null;
    /** True when the page knows the viewer may change the opening schedule. */
    canConfigure?: boolean;
    /** Reason text the page already had for codes this file does not know. */
    fallback?: string;
  },
): Blocker {
  const copy = tenderBlockerCopy[context.locale].opening;
  const tenderPath = `/dashboard/tenders/${encodeURIComponent(context.tenderId)}`;
  switch (code) {
    case "committee-configuration-missing":
      return {
        kind: "tender.committee-missing",
        subjectId: context.tenderId,
        reason: copy.committeeMissing,
        fixHref: `${tenderPath}/opening#opening-configuration`,
      };
    case "attendance-threshold-not-met":
      return {
        kind: "tender.attendance-missing",
        subjectId: context.tenderId,
        reason:
          context.present && context.required
            ? fill(copy.attendance, { present: context.present, required: context.required })
            : copy.attendanceNoCount,
        fixHref: `${tenderPath}/opening#opening-check-in`,
      };
    case "scheduled-time-not-reached":
      return { reason: context.openingAt ? fill(copy.scheduledAt, { time: context.openingAt }) : copy.scheduled };
    case "opening-before-current-bid-deadline":
      // Nobody else is told: the viewer reschedules it, and only gets the link when the page knows they may.
      return { reason: copy.beforeBidDeadline, fixHref: context.canConfigure ? `${tenderPath}/opening#opening-configuration` : undefined };
    case "bid-deadline-not-passed":
      return { reason: context.bidDeadline ? fill(copy.bidDeadlineAt, { time: context.bidDeadline }) : copy.bidDeadline };
    case "financial-envelope-protection-unvalidated":
      return { reason: copy.protection };
    case "financial-envelope-key-unavailable":
      return { reason: copy.keyMissing };
    default:
      return { reason: context.fallback ?? copy.unknown };
  }
}
