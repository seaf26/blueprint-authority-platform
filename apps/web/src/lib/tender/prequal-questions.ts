/**
 * Pre-qualification questions (spec 345): the API's shapes and the page text in both languages. The owner's
 * procurement manager sets the questions, the contractor answers, the technical evaluator reads the answers next to
 * the evidence and still decides Pass or Fail by hand. Unanswered required questions are shown, never enforced.
 */

export type QuestionType = "text" | "number" | "yes-no" | "choice" | "table";
export type Label = { key?: string; en: string; ar: string };

export type Question = {
  key?: string;
  en: string;
  ar: string;
  type: QuestionType;
  required: boolean;
  hintEn?: string | null;
  hintAr?: string | null;
  options?: Label[] | null;
  columns?: Label[] | null;
};

export type AnswerValue = string | number | Record<string, string>[];
export type Answers = Record<string, AnswerValue>;

export type OwnerQuestions = {
  tenderId: string;
  questions: Question[];
  recordVersion: number;
  locked: boolean;
  starter: Question[];
};

export type ContractorAnswers = {
  tenderId: string;
  questions: Question[];
  answers: Answers;
  missingRequired: string[];
  recordVersion: number;
  answeredAt: string | null;
  editable: boolean;
};

export type EvaluatorAnswers = {
  tenderId: string;
  questions: Question[];
  contractors: {
    registrationId: string;
    company: string;
    answers: Answers;
    missingRequired: string[];
    answeredAt: string | null;
    lastSubmittedAt: string | null;
    changedAfterSubmission: boolean;
  }[];
};

export const QUESTION_TYPES: QuestionType[] = ["text", "number", "yes-no", "choice", "table"];

export const prequalQuestionsCopy = {
  en: {
    ownerTitle: "Pre-qualification questions",
    ownerIntro:
      "Questions every contractor answers with its pre-qualification documents. The technical evaluator sees the answers next to the evidence and still decides Pass or Fail. Unanswered required questions are shown to the evaluator; they do not stop a submission, and nothing is scored.",
    locked:
      "A contractor has already submitted pre-qualification, so the questions are fixed and every contractor answers the same list.",
    useStarter: "Start from the suggested list",
    addQuestion: "Add a question",
    none: "No questions yet. Contractors then only upload the evidence documents.",
    question: "Question",
    english: "English",
    arabic: "Arabic",
    type: "Answer type",
    types: { text: "Text", number: "Number", "yes-no": "Yes / no", choice: "One choice", table: "Table" },
    required: "Required",
    hintEn: "Hint (English)",
    hintAr: "Hint (Arabic)",
    options: "Choices",
    columns: "Table columns",
    addOption: "Add choice",
    addColumn: "Add column",
    remove: "Remove",
    up: "Move up",
    down: "Move down",
    save: "Save questions",
    saving: "Saving…",
    saved: "Saved.",
    conflict: "Someone changed this first. Reload the page and try again.",
    lockedError: "The questions became fixed because a contractor submitted. Reload the page.",
    invalid:
      "Check the questions: each needs English and Arabic text; a choice needs at least 2 choices and a table at least 1 column.",
    failed: "Could not save. Try again.",
    loadFailed:
      "The questions are not available. Only the owner's procurement manager can set them on a published tender.",
    openHub: "Back to the tender",
    contractorTitle: "Questions from the owner",
    contractorIntro:
      "Answer these with your pre-qualification. Save as often as you like; the evaluator sees your latest answers.",
    contractorLocked: "Your answers are fixed while your pre-qualification is under review or after it passed.",
    missing: "Still to answer (required):",
    allAnswered: "All required questions are answered.",
    saveAnswers: "Save answers",
    invalidAnswers: "Check the answers: numbers must be plain numbers, and text and table cells have a length limit.",
    yes: "Yes",
    no: "No",
    choose: "Choose…",
    addRow: "Add row",
    answeredAt: "Last saved",
    evaluatorTitle: "Answers to the pre-qualification questions",
    evaluatorIntro: "Each registered contractor's latest answers. Information for your decision; nothing is scored.",
    noAnswers: "No answers yet.",
    missingCount: "Required questions not answered",
    changedAfter: "Answers changed after the last submission",
    lastSubmitted: "Last submitted",
    notSubmitted: "Not submitted yet",
    questionsLink: "Pre-qualification questions",
  },
  ar: {
    ownerTitle: "أسئلة التأهيل المسبق",
    ownerIntro:
      "أسئلة يجيب عنها كل مقاول مع مستندات التأهيل المسبق. يرى المقيّم الفني الإجابات بجوار المستندات ويقرر النجاح أو الرسوب بنفسه. تظهر للمقيّم الأسئلة الإلزامية غير المجابة؛ ولا تمنع التقديم ولا توجد درجات.",
    locked: "قدّم أحد المقاولين التأهيل المسبق بالفعل، لذا أصبحت الأسئلة ثابتة ويجيب كل المقاولين عن القائمة نفسها.",
    useStarter: "البدء من القائمة المقترحة",
    addQuestion: "إضافة سؤال",
    none: "لا توجد أسئلة بعد. يرفع المقاولون المستندات فقط.",
    question: "السؤال",
    english: "بالإنجليزية",
    arabic: "بالعربية",
    type: "نوع الإجابة",
    types: { text: "نص", number: "رقم", "yes-no": "نعم / لا", choice: "اختيار واحد", table: "جدول" },
    required: "إلزامي",
    hintEn: "توضيح (بالإنجليزية)",
    hintAr: "توضيح (بالعربية)",
    options: "الاختيارات",
    columns: "أعمدة الجدول",
    addOption: "إضافة اختيار",
    addColumn: "إضافة عمود",
    remove: "حذف",
    up: "لأعلى",
    down: "لأسفل",
    save: "حفظ الأسئلة",
    saving: "جارٍ الحفظ…",
    saved: "تم الحفظ.",
    conflict: "عدّل شخص آخر هذه البيانات. أعد تحميل الصفحة وحاول مرة أخرى.",
    lockedError: "أصبحت الأسئلة ثابتة لأن أحد المقاولين قدّم. أعد تحميل الصفحة.",
    invalid: "راجع الأسئلة: يلزم نص بالإنجليزية والعربية؛ والاختيار يحتاج اختيارين على الأقل والجدول عمودًا على الأقل.",
    failed: "تعذر الحفظ. حاول مرة أخرى.",
    loadFailed: "الأسئلة غير متاحة. يضعها مدير المشتريات للمالك فقط على مناقصة منشورة.",
    openHub: "العودة للمناقصة",
    contractorTitle: "أسئلة من المالك",
    contractorIntro: "أجب عنها مع التأهيل المسبق. احفظ كلما أردت؛ يرى المقيّم آخر إجاباتك.",
    contractorLocked: "إجاباتك ثابتة أثناء مراجعة التأهيل المسبق أو بعد النجاح.",
    missing: "متبقٍ للإجابة (إلزامي):",
    allAnswered: "تمت الإجابة عن كل الأسئلة الإلزامية.",
    saveAnswers: "حفظ الإجابات",
    invalidAnswers: "راجع الإجابات: الأرقام يجب أن تكون أرقامًا فقط، وللنصوص وخانات الجدول حد أقصى للطول.",
    yes: "نعم",
    no: "لا",
    choose: "اختر…",
    addRow: "إضافة صف",
    answeredAt: "آخر حفظ",
    evaluatorTitle: "الإجابات عن أسئلة التأهيل المسبق",
    evaluatorIntro: "آخر إجابات كل مقاول مسجل. معلومات تساعد قرارك؛ لا توجد درجات.",
    noAnswers: "لا توجد إجابات بعد.",
    missingCount: "أسئلة إلزامية بلا إجابة",
    changedAfter: "تغيرت الإجابات بعد آخر تقديم",
    lastSubmitted: "آخر تقديم",
    notSubmitted: "لم يقدّم بعد",
    questionsLink: "أسئلة التأهيل المسبق",
  },
} as const;

export type PrequalQuestionsCopy = (typeof prequalQuestionsCopy)["en" | "ar"];

export const textOf = (label: { en: string; ar: string }, locale: "en" | "ar") =>
  locale === "ar" ? label.ar || label.en : label.en;
export const hintOf = (question: Question, locale: "en" | "ar") =>
  (locale === "ar" ? question.hintAr || question.hintEn : question.hintEn) ?? null;

/** An answer as plain text (tables are shown by the caller). */
export function answerText(
  question: Question,
  value: AnswerValue | undefined,
  copy: PrequalQuestionsCopy,
  locale: "en" | "ar",
) {
  if (value === undefined || value === "") return "";
  if (question.type === "yes-no") return value === "yes" ? copy.yes : copy.no;
  if (question.type === "choice") {
    const option = question.options?.find((one) => one.key === value);
    return option ? textOf(option, locale) : String(value);
  }
  if (question.type === "number" && typeof value === "number")
    return value.toLocaleString(locale === "ar" ? "ar-EG" : "en-US");
  return typeof value === "string" ? value : "";
}
