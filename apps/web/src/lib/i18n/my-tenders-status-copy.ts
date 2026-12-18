/**
 * Owner request 18 Dec 2026: each "My tenders" card shows where the company stands, so nobody has to open the
 * tender status page to find out.
 */
export const myTendersStatusCopy = {
  en: {
    registered: "Registered",
    qualification: "Prequalification",
    bid: "Bid",
    notSent: "Documents not sent",
    underReview: "Under review",
    passed: "Passed",
    failed: "Not passed",
    notCurrent: "Documents need updating",
    bidLocked: "Opens after prequalification",
    bidNotSent: "Not sent · due {date}",
    bidSent: "Sent",
    noBid: "No bid sent",
    closed: "Tender closed",
    nextPrequal: "Send prequalification documents",
    nextFix: "Update the documents",
    nextBid: "Price and send the bid",
    details: "All details",
  },
  ar: {
    registered: "مسجَّل",
    qualification: "التأهيل",
    bid: "العطاء",
    notSent: "لم تُرسل المستندات",
    underReview: "قيد المراجعة",
    passed: "ناجح",
    failed: "غير ناجح",
    notCurrent: "المستندات تحتاج تحديثاً",
    bidLocked: "يُفتح بعد التأهيل",
    bidNotSent: "لم يُرسل · آخر موعد {date}",
    bidSent: "أُرسل",
    noBid: "لم يُرسل عطاء",
    closed: "المناقصة مغلقة",
    nextPrequal: "إرسال مستندات التأهيل",
    nextFix: "تحديث المستندات",
    nextBid: "تسعير العطاء وإرساله",
    details: "كل التفاصيل",
  },
} as const;
