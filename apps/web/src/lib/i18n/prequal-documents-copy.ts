/**
 * Owner request 18 Dec 2026: the contractor's prequalification page shows one row per required document, with its
 * own upload, instead of a "choose a version" table and a separate upload form.
 */
export const prequalDocumentsCopy = {
  en: {
    title: "Company documents",
    intro: "Upload each document below. The newest file you upload is the one sent for review.",
    progress: "{ready} of {required} ready",
    deadlines: "Due {initial} · Resubmission until {resubmission}",
    notUploaded: "Not uploaded yet",
    ready: "Ready",
    expiredBadge: "Expired",
    expires: "Expires {date}",
    uploadFile: "Upload file",
    replaceFile: "Replace file",
    cancel: "Cancel",
    useEarlier: "Send an earlier file instead",
    send: "Send {required} documents for review",
    sendProgress: "Upload all {required} documents to send them ({ready} ready)",
    history: "Earlier submissions",
  },
  ar: {
    title: "مستندات الشركة",
    intro: "ارفع كل مستند من القائمة أدناه. آخر ملف ترفعه هو الذي يُرسل للمراجعة.",
    progress: "{ready} من {required} جاهزة",
    deadlines: "آخر موعد {initial} · إعادة التقديم حتى {resubmission}",
    notUploaded: "لم يُرفع بعد",
    ready: "جاهز",
    expiredBadge: "منتهي",
    expires: "ينتهي {date}",
    uploadFile: "رفع الملف",
    replaceFile: "استبدال الملف",
    cancel: "إلغاء",
    useEarlier: "إرسال ملف سابق بدلاً منه",
    send: "إرسال {required} مستندات للمراجعة",
    sendProgress: "ارفع المستندات الـ{required} كلها لإرسالها ({ready} جاهزة)",
    history: "التقديمات السابقة",
  },
} as const;
