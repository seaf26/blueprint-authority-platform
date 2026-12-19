/**
 * Owner request 19 Dec 2026: "Browse tenders" shows what a contractor may read before registering interest. It never
 * shows quantities, prices or files; those open after prequalification.
 */
export const tenderSummaryCopy = {
  en: {
    title: "Before you register",
    owner: "Owner",
    works: "Parts of the works",
    conditions: "Tender conditions",
    bond: "Bid bond",
    bondRequired: "A bid bond is required.",
    bondNotRequired: "No bid bond is required.",
    questions: "Questions you will answer",
    later: "Quantities, drawings and specifications open after you pass prequalification.",
  },
  ar: {
    title: "قبل تسجيل الاهتمام",
    owner: "المالك",
    works: "أقسام الأعمال",
    conditions: "شروط المناقصة",
    bond: "التأمين الابتدائي",
    bondRequired: "مطلوب تأمين ابتدائي.",
    bondNotRequired: "لا يُطلب تأمين ابتدائي.",
    questions: "أسئلة ستجيب عنها",
    later: "تُتاح الكميات والرسومات والمواصفات بعد اجتياز التأهيل المسبق.",
  },
} as const;
