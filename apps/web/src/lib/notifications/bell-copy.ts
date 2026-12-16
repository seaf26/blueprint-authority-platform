import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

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
  | "access-ended";

export type BellItem = {
  id: string;
  kind: BellKind;
  code: string;
  projectId: string;
  projectLabel: string;
  roleLabel?: string;
  drawingNumber?: string;
  revisionCode?: string | null;
  personLabel?: string | null;
  /** Team chat items: messages from others not seen yet (owner request 16 Dec 2026). */
  unreadMessages?: number;
  targetPath: string;
  readAt: string | null;
  occurredAt: string;
};

const TITLES: Record<string, { en: string; ar: string }> = {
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
    fallbackTitle: "حدث جديد في مشروعك.",
    pageIntro: "كل جديد في مشاريعك، الأحدث أولًا.",
    newBadge: "جديد",
  },
} as const;

export function bellTitle(item: BellItem, locale: DashboardLocale): string {
  const copy = bellCopy[locale];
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
  if (!UUID.test(item.projectId) || !UUID.test(item.id)) return null;
  const project = `/dashboard/projects/${item.projectId}`;
  const U = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
  switch (item.kind) {
    case "notice":
      return `/api/projects/${item.projectId}/notifications/${item.id}/open`;
    case "added-to-project":
      return item.targetPath === project ? item.targetPath : null;
    case "team-chat-message":
      return new RegExp(`^${project}/contracts/${U}/chat$`, "i").test(item.targetPath) ? item.targetPath : null;
    case "team-member-left":
      return item.targetPath === project ? item.targetPath : null;
    case "access-ended":
      return item.targetPath === "/dashboard/projects" ? item.targetPath : null;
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
      ].includes(item.kind as string) ||
      typeof item.code !== "string" ||
      typeof item.projectId !== "string" ||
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
