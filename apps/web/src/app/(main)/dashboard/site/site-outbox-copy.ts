/** Wording for offline saving on the Site page (spec 347), English and Arabic. */
export const siteOutboxCopy = {
  en: {
    keptOnPhone: "No signal. Saved on this phone; it will be sent by itself when there is signal.",
    couldNotKeep: "No signal, and this phone could not keep the request. Try again when you have signal.",
    optionsFromPhone: "No signal: these choices are the copy kept on this phone at {when}.",
    title: "Waiting to send",
    description:
      "Site work saved on this phone. It is sent by itself when there is signal; the server's arrival time is the official time.",
    savedOnSite: "Saved on site at {when}",
    kinds: {
      "inspection-request": "Inspection request",
      "ncr-raise": "New NCR",
      "ncr-response": "NCR response",
      "daily-report": "Daily report",
    } as Record<string, string>,
    status: {
      waiting: "Waiting for signal",
      server: "Server busy, will try again",
      "needs-sign-in": "Sign in again to send",
      refused: "Not accepted, kept as a draft",
    },
    reasons: {
      access: "You no longer have access to send this on this contract.",
      changed:
        "Something changed since it was saved (for example a newer drawing). Fill in the form again with the current details.",
      rejected: "The server did not accept it.",
      unexpected: "The server's answer was not as expected. Fill in the form again.",
    },
    sendNow: "Send now",
    tryAgain: "Try again",
    remove: "Remove",
    confirmRemove: "Remove for good",
    cancel: "Keep",
    removeWarning: "This deletes it from the phone. It was never sent.",
    wipeWarning: "This phone has not reached the server for a while. Unsent work is deleted after {days} more day(s).",
  },
  ar: {
    keptOnPhone: "لا توجد إشارة. حُفظ على هذا الهاتف وسيُرسل تلقائياً عند عودة الإشارة.",
    couldNotKeep: "لا توجد إشارة، وتعذّر حفظ الطلب على هذا الهاتف. حاول مرة أخرى عند توفر الإشارة.",
    optionsFromPhone: "لا توجد إشارة: هذه الخيارات من النسخة المحفوظة على الهاتف بتاريخ {when}.",
    title: "بانتظار الإرسال",
    description:
      "أعمال موقع محفوظة على هذا الهاتف، تُرسل تلقائياً عند توفر الإشارة؛ ووقت وصولها إلى الخادم هو الوقت الرسمي.",
    savedOnSite: "حُفظ في الموقع بتاريخ {when}",
    kinds: {
      "inspection-request": "طلب فحص",
      "ncr-raise": "تقرير عدم مطابقة جديد",
      "ncr-response": "رد على تقرير عدم مطابقة",
      "daily-report": "تقرير يومي",
    } as Record<string, string>,
    status: {
      waiting: "بانتظار الإشارة",
      server: "الخادم مشغول، ستُعاد المحاولة",
      "needs-sign-in": "سجّل الدخول مجدداً للإرسال",
      refused: "لم يُقبل، محفوظ كمسودة",
    },
    reasons: {
      access: "لم تعد لديك صلاحية إرسال هذا على هذا العقد.",
      changed: "تغيّر شيء منذ الحفظ (مثل إصدار أحدث للرسم). املأ النموذج مجدداً بالبيانات الحالية.",
      rejected: "لم يقبله الخادم.",
      unexpected: "جاء رد الخادم على غير المتوقع. املأ النموذج مجدداً.",
    },
    sendNow: "أرسل الآن",
    tryAgain: "أعد المحاولة",
    remove: "حذف",
    confirmRemove: "احذف نهائياً",
    cancel: "إبقاء",
    removeWarning: "سيُحذف من الهاتف، ولم يُرسل أبداً.",
    wipeWarning: "لم يتصل هذا الهاتف بالخادم منذ مدة. تُحذف الأعمال غير المرسلة بعد {days} يوم.",
  },
} as const;
