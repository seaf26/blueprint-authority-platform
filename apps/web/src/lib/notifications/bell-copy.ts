import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

// Plain paths with their extensions, so the wording can be tested without the bundler.
import { paperName as machinePaperName, PAPER_TYPES, paperTimeLeft } from "../company/machine-papers.mjs";
import { paperName } from "../company/paper-names.mjs";
import { oneLanguage } from "../i18n/one-language.mjs";
import { PAYMENT_STEP_NOTICES } from "./payment-step-notices.mjs";

/**
 * Navbar notifications (owner request 16 Dec 2026). Wording of each notice, English and Arabic. The titles repeat the
 * ones in the daily digest e-mail and the project inbox so a person reads the same sentence everywhere.
 */
export type BellKind =
  | "notice"
  | "added-to-project"
  | "design-comment"
  | "design-revision"
  | "team-chat-message"
  | "team-member-left"
  | "access-ended"
  | "blocker-help"
  | "material-request"
  | "price-request"
  | "equipment-paper"
  | "equipment-booking"
  | "equipment-breakdown"
  | "equipment-service"
  | "person-paper"
  | "person-correction"
  | "attendance"
  | "workers"
  | "leave"
  | "overtime"
  | "loan"
  | "site-store"
  | "purchase-order"
  | "purchase-delivery"
  | "accounting";

export type BellItem = {
  id: string;
  kind: BellKind;
  code: string;
  /** null for a line about the company's own people (spec 368): it belongs to no project. */
  projectId: string | null;
  projectLabel: string;
  roleLabel?: string;
  drawingNumber?: string;
  revisionCode?: string | null;
  personLabel?: string | null;
  /** Spec 368: the Arabic name, and which paper ends when. */
  personLabelAr?: string | null;
  paperKind?: string;
  paperTitle?: string | null;
  validUntil?: string;
  /** Specs 371 and 373: the day the line is about; projectLabel is the place, empty for the office. */
  day?: string;
  /** Spec 377: the last day of the leave that starts on `day`. */
  untilDay?: string;
  /** Team chat items: messages from others not seen yet (owner request 16 Dec 2026). */
  unreadMessages?: number;
  /** Blocker reminders marked urgent by the person who is blocked (owner request 17 Dec 2026). */
  urgent?: boolean;
  /** Machine paper warnings (spec 367): the machine and the days left; paperTitle above is the paper's own name. */
  machineLabel?: string;
  daysLeft?: number;
  /** Spec 376: the day a machine service is planned for. */
  serviceOn?: string | null;
  targetPath: string;
  readAt: string | null;
  occurredAt: string;
};

const TITLES: Record<string, { en: string; ar: string }> = {
  ...PAYMENT_STEP_NOTICES,
  "design-transmittal-review-assigned": {
    en: "A transmittal was assigned to you for review.",
    ar: "أُسند إليك إرسال للمراجعة.",
  },
  "design-concept-approved": {
    en: "Your Architectural concept submission was approved.",
    ar: "تمت الموافقة على تقديمك للمفهوم المعماري.",
  },
  "design-concept-returned-for-revision": {
    en: "Your Architectural concept was returned for revision.",
    ar: "أُعيد المفهوم المعماري الذي قدمته للمراجعة والتعديل.",
  },
  "design-revision-ceo-approved": {
    en: "Your drawing revision was approved by the Owner CEO.",
    ar: "وافق الرئيس التنفيذي للمالك على مراجعة الرسم التي قدمتها.",
  },
  "design-revision-ceo-rejected": {
    en: "Your drawing revision was rejected by the Owner CEO.",
    ar: "رفض الرئيس التنفيذي للمالك مراجعة الرسم.",
  },
  "design-comment-assigned": { en: "A Design comment was assigned to you.", ar: "تم إسناد تعليق تصميم إليك." },
  "design-comment-ready-for-review": {
    en: "A Consultant correction is ready for your review.",
    ar: "تصحيح الاستشاري جاهز لمراجعتك.",
  },
  "design-comment-returned": {
    en: "A comment was returned to you for further response.",
    ar: "أُعيد تعليق إليك لاستكمال الرد.",
  },
  "contract-programme-approved": {
    en: "Your Contract programme version was approved.",
    ar: "تم اعتماد نسخة برنامج التنفيذ الخاصة بعقدك.",
  },
  "contract-programme-returned": {
    en: "Your Contract programme version was returned with a reason.",
    ar: "أُعيدت نسخة برنامج التنفيذ الخاصة بعقدك مع بيان السبب.",
  },
  "payment-ipc-quantity-reviewed": {
    en: "A quantity review decision is recorded for your payment claim.",
    ar: "تم تسجيل قرار مراجعة الكميات لمطالبتك المالية.",
  },
  "payment-ipc-re-certified": {
    en: "The Resident Engineer recorded a certification for your payment claim.",
    ar: "سجّل المهندس المقيم اعتمادًا لمطالبتك المالية.",
  },
  "payment-ipc-returned-to-qs": {
    en: "The Resident Engineer returned the payment claim to the Quantity Surveyor for review.",
    ar: "أعاد المهندس المقيم المطالبة المالية إلى حاسب الكميات للمراجعة.",
  },
  "payment-ipc-owner-dispute-reviewed": {
    en: "The Resident Engineer responded to your payment claim dispute.",
    ar: "رد المهندس المقيم على اعتراضك بشأن المطالبة المالية.",
  },
  "payment-ipc-owner-instruction-recorded": {
    en: "The Owner recorded a decision on your payment claim.",
    ar: "سجّل المالك قرارًا بشأن مطالبتك المالية.",
  },
  "payment-variation-order-decision-recorded": {
    en: "A decision was recorded on your Variation Order proposal.",
    ar: "سُجل قرار بشأن مقترح أمر التغيير.",
  },
  "tender-bid-deadline-extended": {
    en: "A Tender bid submission deadline was extended.",
    ar: "تم تمديد الموعد النهائي لتقديم العروض لمناقصة.",
  },
  "tender-addendum-issued": { en: "A new Tender addendum was issued.", ar: "صدر ملحق جديد للمناقصة." },
  "tender-clarification-answered": {
    en: "Your Tender clarification received a response.",
    ar: "تم الرد على استفسارك بشأن المناقصة.",
  },
  "tender-prequalification-decision-recorded": {
    en: "The Owner recorded a prequalification decision.",
    ar: "سجّل المالك قرارًا بشأن التأهيل المسبق.",
  },
  "tender-evaluation-committee-assigned": {
    en: "You were assigned to a Tender technical evaluation.",
    ar: "تم تكليفك بالتقييم الفني لمناقصة.",
  },
  "tender-alternative-decision-recorded": {
    en: "The Tender committee recorded a final technical decision on your alternative.",
    ar: "سجّلت لجنة المناقصة قرارًا فنيًا نهائيًا بشأن البديل الذي قدمته.",
  },
  "site-rfi-answer-issued": {
    en: "The Consultant issued an answer to your Site RFI.",
    ar: "أصدر الاستشاري ردًا على طلب المعلومات الخاص بالموقع.",
  },
  "site-meeting-action-completed": {
    en: "A Site meeting action was completed.",
    ar: "اكتمل إجراء من إجراءات اجتماع الموقع.",
  },
};

/** Spec 370: what waits in the company's own books. Never an amount. */
const BOOKS_TITLES: Record<string, { en: string; ar: string }> = {
  "write-codes": {
    en: "Write your account codes to finish the accounts list.",
    ar: "اكتب أكواد الحسابات لإكمال القائمة.",
  },
  "approve-list": { en: "The accounts list needs your approval.", ar: "قائمة الحسابات تحتاج إلى اعتمادك." },
  "approve-bills": { en: "Bills are waiting for your approval.", ar: "توجد فواتير بانتظار اعتمادك." },
  "bills-sent-back": { en: "A bill was sent back to you.", ar: "أُعيدت إليك فاتورة للتعديل." },
  "approve-budgets": { en: "A project budget needs your approval.", ar: "ميزانية مشروع تحتاج إلى اعتمادك." },
  "budgets-sent-back": { en: "A project budget was sent back to you.", ar: "أُعيدت إليك ميزانية مشروع للتعديل." },
  "petty-waiting": { en: "Petty cash is waiting for you to check.", ar: "توجد حركات عهدة بانتظار مراجعتك." },
  "petty-answered": { en: "The Accountant answered on your petty cash.", ar: "ردّ المحاسب على عهدتك." },
  "split-certificates": { en: "A payment certificate needs its parts.", ar: "مستخلص يحتاج إلى كتابة تفاصيله." },
  "confirm-bank": { en: "A bank statement needs your confirmation.", ar: "كشف حساب بنكي يحتاج إلى تأكيدك." },
  "bank-sent-back": { en: "A bank statement was sent back to you.", ar: "أُعيد إليك كشف حساب بنكي للتعديل." },
};

/** Spec 368: a company's own people. "{paper}" and "{date}" are never sent to a Site Manager. */
const PEOPLE_TITLES: Record<string, { en: string; ar: string }> = {
  "person-paper-ending": { en: "{person}: {paper} ends on {date}.", ar: "{person}: تنتهي {paper} في {date}." },
  "person-paper-ended": { en: "{person}: {paper} ended on {date}.", ar: "{person}: انتهت {paper} في {date}." },
  "my-paper-ending": {
    en: "Your {paper} ends on {date}. Bring the new one to HR.",
    ar: "تنتهي {paper} لديك في {date}. سلّم الورقة الجديدة إلى الموارد البشرية.",
  },
  "my-paper-ended": {
    en: "Your {paper} ended on {date}. Bring the new one to HR.",
    ar: "انتهت {paper} لديك في {date}. سلّم الورقة الجديدة إلى الموارد البشرية.",
  },
  "person-safety-ended": {
    en: "{person}: a safety paper has ended. Ask HR for the new one.",
    ar: "{person}: انتهت ورقة سلامة. اطلب الجديدة من الموارد البشرية.",
  },
  "correction-asked": { en: "{person} asked to correct their record.", ar: "طلب تصحيح في سجل {person}." },
  "correction-done": { en: "HR corrected your record.", ar: "صحّحت الموارد البشرية سجلك." },
  "correction-refused": {
    en: "HR answered your request without a change.",
    ar: "ردّت الموارد البشرية على طلبك دون تغيير.",
  },
};

/** Spec 371: attendance. No line names another person, a time or a reason. */
const ATTENDANCE_TITLES: Record<string, { en: string; ar: string }> = {
  "attendance-site-open": {
    en: "{place}: attendance of {day} is not closed yet.",
    ar: "{place}: لم يُغلق حضور يوم {day} بعد.",
  },
  "attendance-office-open": {
    en: "Office: attendance of {day} is not closed yet.",
    ar: "المكتب: لم يُغلق حضور يوم {day} بعد.",
  },
  "attendance-absent": {
    en: "You are marked absent on {day}. Tell HR why.",
    ar: "سُجّل غيابك يوم {day}. أخبر الموارد البشرية بالسبب.",
  },
  "attendance-corrected": {
    en: "HR corrected your attendance of {day}.",
    ar: "صحّحت الموارد البشرية حضورك يوم {day}.",
  },
};

/** Spec 373: daily-paid workers. No line names a worker, a company or an amount. */
const WORKERS_TITLES: Record<string, { en: string; ar: string }> = {
  "workers-to-approve": {
    en: "{place}: daily workers of {day} wait for your approval.",
    ar: "{place}: عمال يوم {day} بانتظار اعتمادك.",
  },
  "workers-sent-back": {
    en: "{place}: the daily workers sheet of {day} was sent back to you.",
    ar: "{place}: أُعيد إليك كشف عمال يوم {day} للتصحيح.",
  },
  "workers-two-sites": {
    en: "{place}: a worker was ticked at two sites on {day}.",
    ar: "{place}: سُجّل عامل في موقعين يوم {day}.",
  },
  "workers-rate-waiting": {
    en: "A day rate for a trade waits for your approval.",
    ar: "أجر يوم لإحدى الحرف بانتظار اعتمادك.",
  },
};

/** Spec 377: leave. No line holds the type or the reason, and whoever covers is not told that it is leave. */
const LEAVE_TITLES: Record<string, { en: string; ar: string }> = {
  "leave-to-agree": {
    en: "{person} asks for leave: {dates}. Answer it.",
    ar: "طلب إجازة من {person}: {dates}. بانتظار ردك.",
  },
  "leave-to-confirm": {
    en: "Leave of {person}: {dates}. Confirm the days.",
    ar: "إجازة {person}: {dates}. بانتظار تأكيدك للأيام.",
  },
  "leave-approved": { en: "Your leave is approved: {dates}.", ar: "اعتُمدت إجازتك: {dates}." },
  "leave-refused": { en: "Your leave request was refused: {dates}.", ar: "رُفض طلب إجازتك: {dates}." },
  "leave-cancelled": { en: "HR cancelled your leave: {dates}.", ar: "ألغت الموارد البشرية إجازتك: {dates}." },
  "leave-shorter": { en: "Your leave has a new last day: {dates}.", ar: "أصبح لإجازتك آخر يوم جديد: {dates}." },
  "leave-cover": { en: "You cover the tasks of {person}: {dates}.", ar: "تتولى مهام {person}: {dates}." },
  "leave-called-off": {
    en: "{person} is not on leave after all: {dates}.",
    ar: "لم تعد هناك إجازة لـ{person}: {dates}.",
  },
  "leave-type-waiting": {
    en: "A leave type waits for your confirmation.",
    ar: "نوع إجازة بانتظار تأكيدك.",
  },
};

/** Spec 378: overtime. No line holds a reason or anything about pay. */
const OVERTIME_TITLES: Record<string, { en: string; ar: string }> = {
  "overtime-to-agree": {
    en: "{person} asks for overtime on {day}. Answer it.",
    ar: "طلب عمل إضافي من {person} يوم {day}. بانتظار ردك.",
  },
  "overtime-extra": {
    en: "{person} worked longer than agreed on {day}. Accept or refuse the extra time.",
    ar: "عمل {person} وقتًا أطول من المتفق عليه يوم {day}. اقبل الوقت الزائد أو ارفضه.",
  },
  "overtime-agreed": { en: "Your overtime on {day} is agreed.", ar: "تمت الموافقة على عملك الإضافي يوم {day}." },
  "overtime-arranged": { en: "Overtime is arranged for you on {day}.", ar: "رُتّب لك عمل إضافي يوم {day}." },
  "overtime-refused": { en: "Your overtime on {day} was refused.", ar: "رُفض عملك الإضافي يوم {day}." },
  "overtime-called-off": { en: "Your overtime on {day} is called off.", ar: "أُلغي عملك الإضافي يوم {day}." },
  "overtime-extra-accepted": {
    en: "Your extra time on {day} is accepted.",
    ar: "قُبل وقتك الزائد يوم {day}.",
  },
  "overtime-extra-refused": {
    en: "Your extra time on {day} was refused.",
    ar: "رُفض وقتك الزائد يوم {day}.",
  },
  "overtime-rules-waiting": {
    en: "Overtime rules wait for your confirmation.",
    ar: "قواعد العمل الإضافي بانتظار تأكيدك.",
  },
  "overtime-month": {
    en: "Overtime totals of {month} are ready to check.",
    ar: "إجماليات العمل الإضافي لشهر {month} جاهزة للمراجعة.",
  },
};

/** Spec 379: loans and salary advances. No line holds an amount, a reason or anything about pay. */
const LOAN_TITLES: Record<string, { en: string; ar: string }> = {
  "loan-rules-waiting": {
    en: "The monthly loan limit waits for your confirmation.",
    ar: "الحد الشهري للسلف بانتظار تأكيدك.",
  },
  "loan-to-check": { en: "{person} asks for a loan. Check it.", ar: "يوجد طلب سلفة من {person}. راجعه." },
  "loan-to-approve": { en: "A loan for {person} waits for your approval.", ar: "سلفة {person} بانتظار اعتمادك." },
  "loan-to-pay": {
    en: "A loan for {person} is approved. Record it once it is paid.",
    ar: "اعتُمدت سلفة {person}. سجّل الصرف بعد تسليم المبلغ.",
  },
  "loan-instalments": {
    en: "Loan instalments of {month} are not recorded yet.",
    ar: "لم تُسجَّل أقساط السلف لشهر {month} بعد.",
  },
  "loan-approved": { en: "Your loan is approved.", ar: "تم اعتماد سلفتك." },
  "loan-refused": { en: "Your loan was refused.", ar: "رُفض طلب سلفتك." },
  "loan-paid": { en: "Your loan is recorded as paid out.", ar: "سُجّل صرف سلفتك." },
  "loan-closed": { en: "Your loan is paid back.", ar: "اكتمل سداد سلفتك." },
};

/** Specs 366, 372 and 380: what waits in the company's own stores. {number} is the number of that record. */
const STORE_TITLES: Record<string, { en: string; ar: string }> = {
  "stock-asked": {
    en: "Request for material {number} is waiting in the store.",
    ar: "طلب مادة رقم {number} بانتظار التسليم.",
  },
  "stock-confirm": { en: "Did you receive material hand-over {number}?", ar: "هل استلمت المادة في الصرف {number}؟" },
  "stock-questioned": {
    en: "The site did not receive material hand-over {number}.",
    ar: "الموقع لم يستلم المادة في الصرف {number}.",
  },
  "stock-over-plan": {
    en: "Hand-over {number} gave out more than planned.",
    ar: "صُرف أكثر من المخطط في الصرف {number}.",
  },
  "stock-inspect": {
    en: "Delivery {number} needs an inspection request.",
    ar: "التوريد {number} يحتاج إلى طلب فحص.",
  },
  "stock-settle": { en: "The consultant answered on delivery {number}.", ar: "ردّ الاستشاري على التوريد {number}." },
  "stock-move-arrive": {
    en: "Material is on the way to your store. Count move {number} when it arrives.",
    ar: "مادة في الطريق إلى مخزنك. اجرد النقل {number} عند وصوله.",
  },
  "stock-move-settle": {
    en: "Move {number} arrived with a different quantity. Settle it.",
    ar: "وصل النقل {number} بكمية مختلفة. احسم الفرق.",
  },
  "stock-move-director": {
    en: "Material was lost in move {number}. Your approval is needed.",
    ar: "فُقدت مادة في النقل {number}. يلزم اعتمادك.",
  },
  "stock-count-explain": {
    en: "Count {number} differs from the app. Write why.",
    ar: "الجرد {number} يختلف عن التطبيق. اكتب السبب.",
  },
  "stock-count-approve": {
    en: "Store count {number} needs your approval.",
    ar: "جرد المخزن {number} يحتاج إلى اعتمادك.",
  },
  "stock-count-again": {
    en: "Count {number} was not accepted. Count the store again.",
    ar: "لم يُقبل الجرد {number}. أعد جرد المخزن.",
  },
  "stock-waste-photo": { en: "Waste {number} still needs its photo.", ar: "ما زال الهالك {number} يحتاج إلى صورة." },
  "stock-waste-approve": { en: "Waste {number} needs your approval.", ar: "الهالك {number} يحتاج إلى اعتمادك." },
  // Here {number} is how many materials, in one notice a day for each store.
  "stock-low": {
    en: "Materials running low or close to their use-by date: {number}.",
    ar: "مواد قاربت على النفاد أو على انتهاء الصلاحية: {number}.",
  },
  "stock-request-asked": {
    en: "Another store asks you for material (store request {number}).",
    ar: "مخزن آخر يطلب منك مادة (طلب النقل {number}).",
  },
  "stock-request-declined": {
    en: "The other store said no to store request {number}.",
    ar: "اعتذر المخزن الآخر عن طلب النقل {number}.",
  },
  "stock-use-asked": {
    en: "Why was more material used than planned? Question {number} waits for your answer.",
    ar: "لماذا استُهلكت مادة أكثر من المخطط؟ السؤال {number} بانتظار ردك.",
  },
  "stock-use-answered": {
    en: "The Site Engineer answered question {number} about material used.",
    ar: "ردّ مهندس الموقع على السؤال {number} عن المواد المستخدمة.",
  },
};

/** Spec 375: machine bookings inside the contractor's company; {machine} is what was asked for until one is chosen. */
const BOOKING_TITLES: Record<string, { en: string; ar: string }> = {
  "equipment-booking-asked": { en: "A site asks for a machine: {machine}.", ar: "موقع يطلب معدة: {machine}." },
  "equipment-booking-approved": { en: "Booked for your site: {machine}.", ar: "حُجزت لموقعك: {machine}." },
  "equipment-booking-refused": { en: "Your request was refused: {machine}.", ar: "رُفض طلبك: {machine}." },
  "equipment-booking-sent": {
    en: "On the way to your site: {machine}. Confirm when it arrives.",
    ar: "في الطريق إلى موقعك: {machine}. أكّد وصولها عندما تصل.",
  },
  "equipment-booking-overdue": {
    en: "{machine} should have left the site. Record the return or change the dates.",
    ar: "كان يجب أن تغادر {machine} الموقع. سجّل خروجها أو غيّر التواريخ.",
  },
};

/** Spec 376: a machine that stopped and what is done about it; {project} is left out for a machine in the yard. */
const BREAKDOWN_TITLES: Record<string, { en: string; ar: string }> = {
  "equipment-breakdown-reported": { en: "A machine has stopped: {machine}.", ar: "توقفت معدة: {machine}." },
  "equipment-breakdown-repair": { en: "{machine} is being repaired.", ar: "جارٍ إصلاح {machine}." },
  "equipment-breakdown-swap": {
    en: "Another machine will take the place of {machine}.",
    ar: "ستحل معدة أخرى محل {machine}.",
  },
  "equipment-breakdown-rental-company": {
    en: "The rental company was called about {machine}.",
    ar: "تم إبلاغ شركة التأجير بشأن {machine}.",
  },
  "equipment-breakdown-fixed": { en: "{machine} works again.", ar: "عادت {machine} للعمل." },
  "equipment-breakdown-at-risk": {
    en: "{machine}, booked for your site, has stopped.",
    ar: "توقفت {machine} المحجوزة لموقعك.",
  },
};

/** Spec 376: planned maintenance. A rented machine is serviced by its rental company, so the words only remind. */
const SERVICE_TITLES: Record<string, { en: string; ar: string }> = {
  "equipment-service-soon": { en: "{machine} needs a service soon.", ar: "{machine} تحتاج إلى صيانة قريبًا." },
  "equipment-service-due": { en: "The service of {machine} is due now.", ar: "حان موعد صيانة {machine}." },
  "equipment-service-rented-soon": {
    en: "{machine} needs a service soon. Ask the rental company.",
    ar: "{machine} تحتاج إلى صيانة قريبًا. اطلبها من شركة التأجير.",
  },
  "equipment-service-rented-due": {
    en: "The service of {machine} is due now. Ask the rental company.",
    ar: "حان موعد صيانة {machine}. اطلبها من شركة التأجير.",
  },
  "equipment-service-planned": {
    en: "{machine} on your site will be serviced on {date}.",
    ar: "ستتم صيانة {machine} في موقعك يوم {date}.",
  },
  "equipment-service-missed": {
    en: "{machine} was to be serviced by {date}. Record the work or choose another day.",
    ar: "كان موعد صيانة {machine} حتى {date}. سجّل العمل أو اختر يومًا آخر.",
  },
};

export const bellCopy = {
  en: {
    title: "Notifications",
    open: "Open notifications",
    unread: "{count} unread",
    markAll: "Mark all as read",
    seeAll: "See all notifications",
    empty: "Nothing new. When something happens on your projects, it appears here.",
    unavailable: "Notifications could not be loaded. Try again in a moment.",
    loading: "Loading…",
    addedTitle: "You were added to {project} as {role}.",
    commentTitle: "New comment on drawing {drawing}.",
    revisionTitle: "Drawing {drawing} has a new revision {revision}.",
    chatTitle: "New message in the team chat.",
    chatTitleMany: "{count} new messages in the team chat.",
    leftTitle: "{person} no longer has access as {role}.",
    endedTitle: "Your access to {project} as {role} ended.",
    blockerTitle: "{person} is waiting on you: {subject} — {what}.",
    urgentPrefix: "URGENT: ",
    paperTitle: "{machine}: {paper} — {left}.",
    fallbackTitle: "Something new happened on your project.",
    pageIntro: "Everything new across your projects, newest first.",
    newBadge: "New",
  },
  ar: {
    title: "الإشعارات",
    open: "افتح الإشعارات",
    unread: "{count} غير مقروء",
    markAll: "تعليم الكل كمقروء",
    seeAll: "عرض كل الإشعارات",
    empty: "لا جديد. عندما يحدث شيء في مشاريعك سيظهر هنا.",
    unavailable: "تعذّر تحميل الإشعارات. حاول مرة أخرى بعد قليل.",
    loading: "جارٍ التحميل…",
    addedTitle: "تمت إضافتك إلى مشروع {project} بدور {role}.",
    commentTitle: "تعليق جديد على الرسم {drawing}.",
    revisionTitle: "الرسم {drawing} له مراجعة جديدة {revision}.",
    chatTitle: "رسالة جديدة في دردشة الفريق.",
    chatTitleMany: "{count} رسائل جديدة في دردشة الفريق.",
    leftTitle: "لم يعد {person} يملك الوصول بدور {role}.",
    endedTitle: "انتهى وصولك إلى مشروع {project} بدور {role}.",
    blockerTitle: "{person} ينتظرك: {subject} — {what}.",
    urgentPrefix: "عاجل: ",
    paperTitle: "{machine}: {paper} — {left}.",
    fallbackTitle: "حدث جديد في مشروعك.",
    pageIntro: "كل جديد في مشاريعك، الأحدث أولًا.",
    newBadge: "جديد",
  },
} as const;

/** Spec 364: the contractor company's own requests to buy. */
const MATERIAL_REQUEST: Record<string, { en: string; ar: string }> = {
  "material-request-waiting": {
    en: "Request to buy {number} is waiting for your approval.",
    ar: "طلب الشراء {number} بانتظار اعتمادك.",
  },
  "material-request-approved": {
    en: "Your request to buy {number} was approved.",
    ar: "تم اعتماد طلب الشراء {number} الذي قدمته.",
  },
  "material-request-sent-back": {
    en: "Your request to buy {number} was sent back to you.",
    ar: "أُعيد إليك طلب الشراء {number}.",
  },
  "material-request-to-buy": {
    en: "Request to buy {number} was approved. You can ask suppliers for prices.",
    ar: "تم اعتماد طلب الشراء {number}. يمكنك الآن طلب الأسعار من الموردين.",
  },
};

/** Spec 364: the choice of a supplier's offer. No supplier and no amount, as a bell can show on a locked phone. */
const PRICE_REQUEST: Record<string, { en: string; ar: string }> = {
  "price-choice-waiting": {
    en: "A supplier was chosen for {number}. It is waiting for your approval.",
    ar: "تم اختيار مورد لطلب الأسعار {number}، وهو بانتظار اعتمادك.",
  },
  "price-choice-approved": {
    en: "Your choice of supplier for {number} was approved.",
    ar: "تم اعتماد اختيارك للمورد في طلب الأسعار {number}.",
  },
  "price-choice-sent-back": {
    en: "Your choice of supplier for {number} was sent back to you.",
    ar: "أُعيد إليك اختيار المورد في طلب الأسعار {number}.",
  },
};

/** Specs 382 and 383: orders and deliveries. The order number only: no supplier and no amount. */
const PURCHASE_ORDER: Record<string, { en: string; ar: string }> = {
  "order-change-waiting": {
    en: "The purchase order {number} was changed. It is waiting for your approval.",
    ar: "تم تعديل أمر الشراء {number}، وهو بانتظار اعتمادك.",
  },
  "order-change-approved": {
    en: "Your change to the purchase order {number} was approved.",
    ar: "تم اعتماد تعديلك على أمر الشراء {number}.",
  },
  "order-change-sent-back": {
    en: "Your change to the purchase order {number} was sent back to you.",
    ar: "أُعيد إليك تعديلك على أمر الشراء {number}.",
  },
  "delivery-expected": {
    en: "The material on {number} is on its way. Count it when it arrives.",
    ar: "مواد أمر الشراء {number} في الطريق. راجع الكميات عند وصولها.",
  },
  "delivery-arrived": {
    en: "A delivery on {number} arrived.",
    ar: "وصل توريد على أمر الشراء {number}.",
  },
  "delivery-problem": {
    en: "A delivery on {number} arrived with material missing or refused.",
    ar: "وصل توريد على أمر الشراء {number} وبه مواد ناقصة أو مرفوضة.",
  },
  "delivery-refused": {
    en: "The consultant refused material delivered on {number}. It goes back to the supplier.",
    ar: "رفض الاستشاري مواد وردت على أمر الشراء {number}، وتُعاد إلى المورد.",
  },
  "delivery-inspection": {
    en: "Material on {number} arrived. Ask the consultant to inspect it.",
    ar: "وصلت مواد أمر الشراء {number}. اطلب من الاستشاري فحصها.",
  },
};

/** Owner decision 17 Dec 2026: what the blocked person needs from you, per blocker kind. */
const BLOCKER_WHAT: Record<string, { en: string; ar: string }> = {
  "design.revision-awaiting-ceo": { en: "your CEO decision on this drawing", ar: "قرارك كرئيس تنفيذي على هذه اللوحة" },
  "design.revision-not-submitted": { en: "submit this revision for review", ar: "تقديم هذه المراجعة للمراجعة" },
  "design.revision-rejected": { en: "upload a corrected revision", ar: "رفع مراجعة مصححة" },
  "design.revision-in-review": { en: "finish your technical review", ar: "إنهاء مراجعتك الفنية" },
  "design.revision-not-sent": {
    en: "send this revision to the owner in a transmittal",
    ar: "إرسال هذه المراجعة إلى المالك في إرسال مستندي",
  },
  "design.transmittal-not-received": { en: "record receipt of the transmittal", ar: "تسجيل استلام الإرسال المستندي" },
  "design.major-comment-open": {
    en: "close the Major comment on this drawing",
    ar: "إغلاق الملاحظة الرئيسية على هذه اللوحة",
  },
  "design.concept-gate-unconfigured": { en: "set the concept approval gate", ar: "تحديد بوابة اعتماد الفكرة" },
  "design.concept-approval-required": {
    en: "approve the latest architectural concept",
    ar: "اعتماد أحدث فكرة معمارية",
  },
  "design.package-not-frozen": { en: "freeze the design packages", ar: "تجميد حزم التصميم" },
  "tender.package-incomplete": { en: "complete the tender package", ar: "استكمال حزمة المناقصة" },
  "tender.committee-missing": { en: "set up the opening committee", ar: "تشكيل لجنة الفتح" },
  "tender.attendance-missing": { en: "join the bid opening session", ar: "حضور جلسة فتح العطاءات" },
  "tender.award-not-approved": { en: "approve the award", ar: "اعتماد الترسية" },
  "contract.draft-incomplete": { en: "complete the contract draft", ar: "استكمال مسودة العقد" },
  "contract.inspection-sla-missing": { en: "set the inspection response time", ar: "تحديد مدة الرد على طلبات الفحص" },
  "contract.handover-not-signed": { en: "sign the site handover", ar: "توقيع تسليم الموقع" },
  "payments.ipc-waiting-re": { en: "review the payment claim", ar: "مراجعة المستخلص" },
  "payments.ipc-waiting-qs": { en: "certify the payment claim", ar: "اعتماد المستخلص" },
  "payments.ipc-waiting-owner": { en: "decide on the payment certificate", ar: "اتخاذ قرار بشأن شهادة الدفع" },
  "site.inspection-needs-re": { en: "act on the inspection request", ar: "اتخاذ إجراء على طلب الفحص" },
  "site.inspection-needs-contractor": { en: "act on the inspection request", ar: "اتخاذ إجراء على طلب الفحص" },
  "site.ncr-needs-contractor": { en: "respond to the NCR", ar: "الرد على تقرير عدم المطابقة" },
  "site.ncr-needs-re": { en: "review the NCR response", ar: "مراجعة الرد على تقرير عدم المطابقة" },
};

export function bellTitle(item: BellItem, locale: DashboardLocale): string {
  const copy = bellCopy[locale];
  if (item.kind === "blocker-help") {
    return (
      (item.urgent === true ? copy.urgentPrefix : "") +
      copy.blockerTitle
        .replace("{person}", item.personLabel ?? "")
        .replace("{subject}", item.drawingNumber ?? item.projectLabel)
        .replace("{what}", BLOCKER_WHAT[item.code]?.[locale] ?? copy.fallbackTitle)
    );
  }
  if (item.kind === "material-request" || item.kind === "price-request") {
    const words = item.kind === "material-request" ? MATERIAL_REQUEST : PRICE_REQUEST;
    return (words[item.code]?.[locale] ?? copy.fallbackTitle).replace("{number}", item.drawingNumber ?? "");
  }
  if (item.kind === "purchase-order" || item.kind === "purchase-delivery")
    return (PURCHASE_ORDER[item.code]?.[locale] ?? copy.fallbackTitle).replace("{number}", item.drawingNumber ?? "");
  if (item.kind === "equipment-paper") {
    const type = PAPER_TYPES.find((known) => item.code === `equipment-paper-${known}`) ?? "other";
    return copy.paperTitle
      .replace("{machine}", () => item.machineLabel ?? "")
      .replace("{paper}", () => machinePaperName({ type, title: item.paperTitle ?? null }, locale))
      .replace("{left}", paperTimeLeft(item.daysLeft ?? 0, locale).text);
  }
  if (item.kind === "equipment-booking") {
    return (BOOKING_TITLES[item.code]?.[locale] ?? copy.fallbackTitle).replace(
      "{machine}",
      () => item.machineLabel ?? "",
    );
  }
  if (item.kind === "equipment-breakdown" || item.kind === "equipment-service") {
    const titles = item.kind === "equipment-breakdown" ? BREAKDOWN_TITLES : SERVICE_TITLES;
    const day = /^\d{4}-\d{2}-\d{2}$/.test(item.serviceOn ?? "")
      ? new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { dateStyle: "medium", timeZone: "UTC" }).format(
          new Date(`${item.serviceOn}T00:00:00Z`),
        )
      : "";
    return (titles[item.code]?.[locale] ?? copy.fallbackTitle)
      .replace("{machine}", () => item.machineLabel ?? "")
      .replace("{date}", () => day);
  }
  if (item.kind === "person-paper" || item.kind === "person-correction") {
    const person = (locale === "ar" ? item.personLabelAr : item.personLabel) ?? "";
    const date = item.validUntil
      ? new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { dateStyle: "medium", timeZone: "UTC" }).format(
          new Date(`${item.validUntil}T00:00:00Z`),
        )
      : "";
    const paper = paperName({ kind: item.paperKind ?? "other", title: item.paperTitle ?? null }, locale);
    // Replaced by a function, so a "$" in a typed title is not read as a pattern.
    return (PEOPLE_TITLES[item.code]?.[locale] ?? copy.fallbackTitle)
      .replace("{person}", () => person)
      .replace("{paper}", () => paper)
      .replace("{date}", () => date);
  }
  if (item.kind === "attendance" || item.kind === "workers") {
    const titles = item.kind === "workers" ? WORKERS_TITLES : ATTENDANCE_TITLES;
    const day = /^\d{4}-\d{2}-\d{2}$/.test(item.day ?? "")
      ? new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { dateStyle: "medium", timeZone: "UTC" }).format(
          new Date(`${item.day}T00:00:00Z`),
        )
      : "";
    return (titles[item.code]?.[locale] ?? copy.fallbackTitle)
      .replace("{place}", () => oneLanguage(item.projectLabel, locale) ?? "")
      .replace("{day}", () => day);
  }
  if (item.kind === "leave") {
    const day = (value?: string) =>
      /^\d{4}-\d{2}-\d{2}$/.test(value ?? "")
        ? new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { dateStyle: "medium", timeZone: "UTC" }).format(
            new Date(`${value}T00:00:00Z`),
          )
        : "";
    const dates =
      item.day === item.untilDay
        ? day(item.day)
        : (locale === "ar" ? "من {from} إلى {to}" : "{from} to {to}")
            .replace("{from}", day(item.day))
            .replace("{to}", day(item.untilDay));
    return (LEAVE_TITLES[item.code]?.[locale] ?? copy.fallbackTitle)
      .replace("{person}", () => (locale === "ar" ? item.personLabelAr : item.personLabel) ?? "")
      .replace("{dates}", () => dates);
  }
  if (item.kind === "overtime") {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(item.day ?? "") ? new Date(`${item.day}T00:00:00Z`) : null;
    const say = (options: Intl.DateTimeFormatOptions) =>
      date
        ? new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { ...options, timeZone: "UTC" }).format(date)
        : "";
    return (OVERTIME_TITLES[item.code]?.[locale] ?? copy.fallbackTitle)
      .replace("{person}", () => (locale === "ar" ? item.personLabelAr : item.personLabel) ?? "")
      .replace("{day}", () => say({ dateStyle: "medium" }))
      .replace("{month}", () => say({ month: "long", year: "numeric" }));
  }
  if (item.kind === "loan") {
    const month = /^\d{4}-\d{2}-\d{2}$/.test(item.day ?? "") ? new Date(`${item.day}T00:00:00Z`) : null;
    return (LOAN_TITLES[item.code]?.[locale] ?? copy.fallbackTitle)
      .replace("{person}", () => (locale === "ar" ? item.personLabelAr : item.personLabel) ?? "")
      .replace("{month}", () =>
        month
          ? new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
              month: "long",
              year: "numeric",
              timeZone: "UTC",
            }).format(month)
          : "",
      );
  }
  if (item.kind === "accounting") return BOOKS_TITLES[item.code]?.[locale] ?? copy.fallbackTitle;
  if (item.kind === "added-to-project") {
    return copy.addedTitle.replace("{project}", item.projectLabel).replace("{role}", item.roleLabel ?? "");
  }
  if (item.kind === "team-chat-message") {
    const count = item.unreadMessages ?? 0;
    return count > 1 ? copy.chatTitleMany.replace("{count}", count > 99 ? "99+" : String(count)) : copy.chatTitle;
  }
  if (item.kind === "team-member-left") {
    return copy.leftTitle.replace("{person}", item.personLabel ?? "").replace("{role}", item.roleLabel ?? "");
  }
  if (item.kind === "access-ended") {
    return copy.endedTitle.replace("{project}", item.projectLabel).replace("{role}", item.roleLabel ?? "");
  }
  if (item.kind === "site-store") {
    return (STORE_TITLES[item.code]?.[locale] ?? copy.fallbackTitle).replace("{number}", item.drawingNumber ?? "");
  }
  if (item.kind === "design-comment") return copy.commentTitle.replace("{drawing}", item.drawingNumber ?? "");
  if (item.kind === "design-revision") {
    return copy.revisionTitle
      .replace("{drawing}", item.drawingNumber ?? "")
      .replace("{revision}", item.revisionCode ?? "");
  }
  return TITLES[item.code]?.[locale] ?? copy.fallbackTitle;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Where a click goes. Project notices use the checked "open" route; the other kinds go to a fixed page of the project. */
export function bellHref(item: BellItem): string | null {
  // A machine in the company yard belongs to no project, so this one is checked before the project id.
  if (item.kind === "equipment-paper") {
    return item.targetPath === "/dashboard/company/equipment" ? item.targetPath : null;
  }
  if (item.kind === "equipment-breakdown" && item.targetPath === "/dashboard/company/equipment/breakdowns") {
    return item.targetPath;
  }
  if (item.kind === "equipment-service" && item.targetPath === "/dashboard/company/equipment/services") {
    return item.targetPath;
  }
  // A line about the company's own people belongs to no project, so it is checked before the project id.
  if (item.kind === "person-paper" || item.kind === "person-correction") {
    return /^\/dashboard\/company\/people(\/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})?$/i.test(item.targetPath)
      ? item.targetPath
      : null;
  }
  if (item.kind === "attendance") {
    return /^\/dashboard\/company\/attendance(\?place=(office|[0-9a-f-]{36})&day=\d{4}-\d{2}-\d{2}|\/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\?month=\d{4}-\d{2})$/i.test(
      item.targetPath,
    )
      ? item.targetPath
      : null;
  }
  if (item.kind === "workers") {
    return /^\/dashboard\/company\/workers(\/rates|\?place=[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}&day=\d{4}-\d{2}-\d{2})$/i.test(
      item.targetPath,
    )
      ? item.targetPath
      : null;
  }
  if (item.kind === "leave") {
    return /^\/dashboard\/company\/leave(\/types|\/requests\/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})?$/i.test(
      item.targetPath,
    )
      ? item.targetPath
      : null;
  }
  if (item.kind === "loan") {
    return /^\/dashboard\/company\/loans(\/rules|\/requests\/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})?$/i.test(
      item.targetPath,
    )
      ? item.targetPath
      : null;
  }
  if (item.kind === "overtime") {
    return /^\/dashboard\/company\/overtime(\/rules|\/months\/20\d{2}-\d{2}|\/requests\/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i.test(
      item.targetPath,
    )
      ? item.targetPath
      : null;
  }
  // Before the project check: the company's main store belongs to no project (spec 372).
  if (item.kind === "site-store") {
    return /^\/dashboard\/company\/stock\/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}#stock-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(
      item.targetPath,
    )
      ? item.targetPath
      : null;
  }
  if (item.kind === "accounting") {
    return /^\/dashboard\/company\/accounting\/(accounts|bills|costs|petty-cash|money-due|bank)$/.test(item.targetPath)
      ? item.targetPath
      : null;
  }
  if (item.projectId === null || !UUID.test(item.projectId) || !UUID.test(item.id)) return null;
  const project = `/dashboard/projects/${item.projectId}`;
  const U = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
  switch (item.kind) {
    case "notice":
      return `/api/projects/${item.projectId}/notifications/${item.id}/open`;
    case "added-to-project":
      // A storekeeper is sent to the stores: the project's own pages are closed to that role (spec 366).
      return item.targetPath === project || item.targetPath === "/dashboard/company/stock" ? item.targetPath : null;
    case "team-chat-message":
      return new RegExp(`^${project}/contracts/${U}/chat$`, "i").test(item.targetPath) ? item.targetPath : null;
    case "team-member-left":
      return item.targetPath === project ? item.targetPath : null;
    case "access-ended":
      return item.targetPath === "/dashboard/projects" ? item.targetPath : null;
    case "blocker-help":
      // The server worked the link out; only same-site dashboard paths are followed.
      return /^\/dashboard\/[A-Za-z0-9/_#-]+(\?(projectId|contractId)=[0-9a-f-]{36}(&contractId=[0-9a-f-]{36})?)?$/i.test(
        item.targetPath,
      )
        ? item.targetPath
        : null;
    case "equipment-booking":
      return item.targetPath === "/dashboard/company/equipment/bookings" ||
        new RegExp(`^/dashboard/site/machines\\?projectId=${item.projectId}&contractId=${U}$`, "i").test(
          item.targetPath,
        )
        ? item.targetPath
        : null;
    case "equipment-breakdown":
    case "equipment-service":
      return new RegExp(`^/dashboard/site/machines\\?projectId=${item.projectId}&contractId=${U}$`, "i").test(
        item.targetPath,
      )
        ? item.targetPath
        : null;
    case "material-request":
    case "price-request":
      return new RegExp(`^/dashboard/site/${item.kind}s\\?projectId=${item.projectId}&contractId=${U}$`, "i").test(
        item.targetPath,
      )
        ? item.targetPath
        : null;
    case "purchase-order":
    case "purchase-delivery":
      return new RegExp(
        `^/dashboard/site/${item.kind === "purchase-order" ? "purchase-orders" : "deliveries"}\\?projectId=${item.projectId}&contractId=${U}$`,
        "i",
      ).test(item.targetPath)
        ? item.targetPath
        : null;
    case "design-comment":
      return new RegExp(`^${project}/design/comments/${U}$`, "i").test(item.targetPath) ? item.targetPath : null;
    case "design-revision":
      return new RegExp(`^${project}/design/drawings/${U}/revisions#revision-${U}$`, "i").test(item.targetPath)
        ? item.targetPath
        : null;
    default:
      return null;
  }
}

/** Reads the answer of /api/me/notifications; anything unexpected is dropped rather than shown. */
export function parseBellFeed(data: unknown): { unreadCount: number; items: BellItem[] } | null {
  const record = data as { status?: unknown; unreadCount?: unknown; items?: unknown } | null;
  if (!record || record.status !== "ready" || !Array.isArray(record.items)) return null;
  const items: BellItem[] = [];
  for (const raw of record.items.slice(0, 50)) {
    const item = raw as Partial<BellItem> | null;
    if (
      !item ||
      typeof item.id !== "string" ||
      ![
        "notice",
        "added-to-project",
        "design-comment",
        "design-revision",
        "team-chat-message",
        "team-member-left",
        "access-ended",
        "blocker-help",
        "equipment-paper",
        "equipment-booking",
        "equipment-breakdown",
        "equipment-service",
        "person-paper",
        "person-correction",
        "attendance",
        "workers",
        "leave",
        "overtime",
        "loan",
        "site-store",
        "material-request",
        "price-request",
        "purchase-order",
        "purchase-delivery",
        "accounting",
      ].includes(item.kind as string) ||
      typeof item.code !== "string" ||
      (typeof item.projectId !== "string" &&
        !(
          item.projectId === null &&
          [
            "person-paper",
            "person-correction",
            "attendance",
            "workers",
            "site-store",
            "leave",
            "overtime",
            "loan",
            "accounting",
          ].includes(item.kind as string)
        )) ||
      typeof item.projectLabel !== "string" ||
      typeof item.targetPath !== "string" ||
      typeof item.occurredAt !== "string" ||
      !Number.isFinite(Date.parse(item.occurredAt)) ||
      (item.readAt !== null && typeof item.readAt !== "string")
    )
      continue;
    const { unreadMessages, ...rest } = item as BellItem;
    items.push(
      Number.isSafeInteger(unreadMessages) && (unreadMessages as number) >= 0
        ? { ...rest, unreadMessages: unreadMessages as number }
        : rest,
    );
  }
  const unread = Number.isSafeInteger(record.unreadCount)
    ? (record.unreadCount as number)
    : items.filter((i) => i.readAt === null).length;
  return { unreadCount: Math.max(0, unread), items };
}
