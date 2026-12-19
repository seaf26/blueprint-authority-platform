import type { DashboardLocale } from "./dashboard-locale";

type NextStepCopy = { title: string; body: string; action?: string; start?: string };

/** Owner decision 18 Dec 2026 (mock-up option B): the owner's tender page leads with the next step, steps on the side, details in tabs. */
export const tenderHubCopy = {
  en: {
    nextLabel: "Next step",
    countdown: {
      title: "Bids can be opened in",
      days: "Days",
      hours: "Hours",
      minutes: "Minutes",
      seconds: "Seconds",
      reached: "The opening time has arrived.",
    },
    datesTitle: "Key dates",
    prequalCloses: "Prequalification closes",
    bidDeadline: "Bid deadline",
    opening: "Opening",
    extendDeadline: "Extend the bid deadline…",
    questionsClose: "Questions close",
    questionsNotOpened: "Not opened",
    extendQuestions: "Extend the question deadline…",
    questionForm: {
      title: "Extend the question deadline",
      description: "Bidders can ask questions until the new time. It cannot be later than the bid deadline.",
      newDeadline: "New question deadline",
      invalid: "Enter a later time, not after the bid deadline, and a reason of up to 1,000 characters.",
    },
    tabsLabel: "Tender details",
    tabs: { companies: "Companies", questions: "Questions and addenda", bids: "Bids and award" },
    countsTitle: "Prequalification",
    namesHidden: "Company names stay hidden until the bids are opened.",
    reviewPrequal: "Review prequalification answers",
    openQuestions: "Open questions",
    openAddenda: "Open addenda",
    pendingWith: "With",
    next: {
      draft: {
        title: "Finish the tender and publish it",
        body: "The tender is still a draft. Nobody outside your company can see it yet.",
      },
      prequal: {
        title: "Review the prequalification answers",
        body: "{count} registered companies have no decision yet. Only companies that pass can send a bid. Prequalification closes {date}.",
        action: "Start the review",
      },
      questions: {
        title: "Answer the open questions",
        body: "{count} items are waiting for an answer. If an answer changes the documents, send it as an addendum.",
        action: "Open the questions",
      },
      bidding: {
        title: "Bids are coming in",
        body: "{count} sealed bids so far. Nobody can see prices before the opening. The bid deadline is {date}.",
      },
      open: {
        title: "Open the bids with the committee",
        body: "The bid deadline has passed. The committee opens the envelopes together.",
        action: "Go to the opening",
      },
      minutes: {
        title: "Confirm the opening minutes",
        body: "{confirmed} of {total} committee members have confirmed the minutes.",
        action: "Open the minutes",
      },
      evaluate: {
        title: "Evaluate and award",
        body: "The minutes are final. Score the technical offers, then the CEO awards.",
        action: "Go to evaluation and award",
      },
      letter: {
        title: "Waiting for the contractor's answer",
        body: "The Letter of Award went to {company}. Their director must accept it.",
      },
      accepted: {
        title: "Award accepted",
        body: "{company} accepted the Letter of Award. The contract draft is next.",
        action: "Open the contract draft",
        start: "Start the contract",
      },
      declined: {
        title: "The award was declined",
        body: "The contractor declined the Letter of Award. A new award is needed.",
        action: "Go to evaluation and award",
      },
      unknown: { title: "Nothing waiting for you", body: "There is no step for you to take on this tender right now." },
    } satisfies Record<string, NextStepCopy>,
  },
  ar: {
    nextLabel: "الخطوة التالية",
    countdown: {
      title: "يمكن فتح المظاريف بعد",
      days: "يوم",
      hours: "ساعة",
      minutes: "دقيقة",
      seconds: "ثانية",
      reached: "حان موعد فتح المظاريف.",
    },
    datesTitle: "المواعيد",
    prequalCloses: "يُغلق التأهيل",
    bidDeadline: "آخر موعد للعطاءات",
    opening: "فتح المظاريف",
    extendDeadline: "تمديد آخر موعد للعطاءات…",
    questionsClose: "آخر موعد للأسئلة",
    questionsNotOpened: "لم يُفتح",
    extendQuestions: "تمديد مهلة الأسئلة…",
    questionForm: {
      title: "تمديد مهلة الأسئلة",
      description: "يمكن لمقدمي العروض طرح الأسئلة حتى الموعد الجديد، على ألا يتجاوز آخر موعد للعطاءات.",
      newDeadline: "الموعد الجديد للأسئلة",
      invalid: "أدخل موعدًا لاحقًا لا يتجاوز آخر موعد للعطاءات، وسببًا لا يزيد على 1000 حرف.",
    },
    tabsLabel: "تفاصيل المناقصة",
    tabs: { companies: "الشركات", questions: "الأسئلة والملاحق", bids: "العطاءات والترسية" },
    countsTitle: "التأهيل المسبق",
    namesHidden: "تبقى أسماء الشركات مخفية حتى فتح المظاريف.",
    reviewPrequal: "مراجعة إجابات التأهيل",
    openQuestions: "الأسئلة",
    openAddenda: "الملاحق",
    pendingWith: "على",
    next: {
      draft: { title: "أكمل المناقصة وانشرها", body: "المناقصة ما زالت مسودة. لا يراها أحد خارج شركتك بعد." },
      prequal: {
        title: "راجع إجابات التأهيل",
        body: "{count} شركات مسجّلة بلا قرار بعد. الشركة الناجحة فقط تقدّم عطاءً. يُغلق التأهيل {date}.",
        action: "ابدأ المراجعة",
      },
      questions: {
        title: "أجب عن الأسئلة المفتوحة",
        body: "{count} بنود بانتظار الرد. إن غيّر الرد المستندات فأرسله كملحق.",
        action: "فتح الأسئلة",
      },
      bidding: {
        title: "العطاءات تصل",
        body: "{count} عطاءات مختومة حتى الآن. لا يرى أحد الأسعار قبل الفتح. آخر موعد {date}.",
      },
      open: {
        title: "افتح العطاءات مع اللجنة",
        body: "انتهى آخر موعد للعطاءات. تفتح اللجنة المظاريف معاً.",
        action: "الذهاب إلى الفتح",
      },
      minutes: {
        title: "أكّدوا محضر الفتح",
        body: "أكّد {confirmed} من {total} من أعضاء اللجنة المحضر.",
        action: "فتح المحضر",
      },
      evaluate: {
        title: "التقييم والترسية",
        body: "المحضر نهائي. قيّموا العروض الفنية، ثم يرسي الرئيس التنفيذي.",
        action: "الذهاب إلى التقييم والترسية",
      },
      letter: { title: "بانتظار رد المقاول", body: "أُرسل خطاب الترسية إلى {company}. على مديرها قبوله." },
      accepted: {
        title: "قُبلت الترسية",
        body: "قبلت {company} خطاب الترسية. الخطوة التالية مسودة العقد.",
        action: "فتح مسودة العقد",
        start: "بدء العقد",
      },
      declined: {
        title: "رُفضت الترسية",
        body: "رفض المقاول خطاب الترسية. يلزم قرار ترسية جديد.",
        action: "الذهاب إلى التقييم والترسية",
      },
      unknown: { title: "لا شيء بانتظارك", body: "لا توجد خطوة عليك في هذه المناقصة الآن." },
    } satisfies Record<string, NextStepCopy>,
  },
} as const;

export type TenderHubCopy = (typeof tenderHubCopy)[DashboardLocale];
