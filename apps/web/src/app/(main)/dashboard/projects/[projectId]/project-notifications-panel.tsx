"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { isPaymentStepNotice, PAYMENT_STEP_NOTICES, type PaymentStepNoticeCode, paymentStepNoticeTarget } from "@/lib/notifications/payment-step-notices.mjs";

type Notice = { id: string; code: "design-transmittal-review-assigned" | "design-concept-approved" | "design-concept-returned-for-revision" | "design-revision-ceo-approved" | "design-revision-ceo-rejected" | "design-comment-assigned" | "design-comment-ready-for-review" | "design-comment-returned" | "contract-programme-approved" | "contract-programme-returned" | "payment-ipc-quantity-reviewed" | "payment-ipc-re-certified" | "payment-ipc-returned-to-qs" | "payment-ipc-owner-dispute-reviewed" | "payment-ipc-owner-instruction-recorded" | "payment-variation-order-decision-recorded" | PaymentStepNoticeCode | "tender-bid-deadline-extended" | "tender-addendum-issued" | "tender-clarification-answered" | "tender-prequalification-decision-recorded" | "tender-evaluation-committee-assigned" | "tender-alternative-decision-recorded" | "site-rfi-answer-issued" | "site-meeting-action-completed"; targetPath: string; readAt: string | null; occurredAt: string };
type NotificationCategory = "Design" | "Contract" | "Payments" | "Tender" | "Site";
type NotificationFilter = "all" | NotificationCategory;
type NotificationPreferences = { projectId: string; filter: NotificationFilter; hiddenCategories: NotificationCategory[] };

const NOTIFICATION_CATEGORIES: readonly NotificationCategory[] = ["Design", "Contract", "Payments", "Tender", "Site"];
const NOTICE_CATEGORY: Record<Exclude<Notice["code"], PaymentStepNoticeCode>, NotificationCategory> = {
  "design-transmittal-review-assigned": "Design",
  "design-concept-approved": "Design",
  "design-concept-returned-for-revision": "Design",
  "design-revision-ceo-approved": "Design",
  "design-revision-ceo-rejected": "Design",
  "design-comment-assigned": "Design",
  "design-comment-ready-for-review": "Design",
  "design-comment-returned": "Design",
  "contract-programme-approved": "Contract",
  "contract-programme-returned": "Contract",
  "payment-ipc-quantity-reviewed": "Payments",
  "payment-ipc-re-certified": "Payments",
  "payment-ipc-returned-to-qs": "Payments",
  "payment-ipc-owner-dispute-reviewed": "Payments",
  "payment-ipc-owner-instruction-recorded": "Payments",
  "payment-variation-order-decision-recorded": "Payments",
  "tender-bid-deadline-extended": "Tender",
  "tender-addendum-issued": "Tender",
  "tender-clarification-answered": "Tender",
  "tender-prequalification-decision-recorded": "Tender",
  "tender-evaluation-committee-assigned": "Tender",
  "tender-alternative-decision-recorded": "Tender",
  "site-rfi-answer-issued": "Site",
  "site-meeting-action-completed": "Site",
};

function noticeCategory(code: Notice["code"]): NotificationCategory {
  return isPaymentStepNotice(code) ? "Payments" : NOTICE_CATEGORY[code];
}

type Copy = {
  notificationsTitle: string;
  notificationsDescription: string;
  reviewAssignedNotice: string;
  conceptApprovedNotice: string;
  conceptReturnedNotice: string;
  revisionCeoApprovedNotice: string;
  revisionCeoRejectedNotice: string;
  commentAssignedNotice: string;
  commentReadyForReviewNotice: string;
  commentReturnedNotice: string;
  programmeApprovedNotice: string;
  programmeReturnedNotice: string;
  paymentQuantityReviewedNotice: string;
  paymentRecertifiedNotice: string;
  paymentReturnedToQsNotice: string;
  paymentOwnerDisputeReviewedNotice: string;
  paymentOwnerInstructionNotice: string;
  paymentVariationOrderDecisionNotice: string;
  tenderDeadlineExtendedNotice: string;
  tenderAddendumIssuedNotice: string;
  tenderClarificationAnsweredNotice: string;
  tenderPrequalificationDecisionNotice: string;
  tenderEvaluationCommitteeAssignedNotice: string;
  tenderAlternativeDecisionNotice: string;
  siteRfiAnswerIssuedNotice: string;
  siteMeetingActionCompletedNotice: string;
  noNotifications: string;
  notificationsUnavailable: string;
  markNotificationRead: string;
  markAllNotificationsRead: string;
  notificationsUpdating: string;
  notificationReadFailed: string;
  notificationCategoryFilter: string;
  allNotificationCategories: string;
  notificationCategory: Record<NotificationCategory, string>;
  hideNotificationCategory: string;
  unreadNotificationCount: string;
  notificationPreferenceScope: string;
  noVisibleNotifications: string;
};

const UUID_BODY = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const UUID = new RegExp(`^${UUID_BODY}$`, "i");

function parseInboxEvent(raw: string, projectId: string, allowedCodes?: readonly Notice["code"][]): Notice[] | null {
  try {
    const payload = JSON.parse(raw);
    if (payload?.projectId !== projectId || !Array.isArray(payload.items) || payload.items.length > 100) return null;
    const items: Notice[] = [];
    for (const item of payload.items) {
      if (!item || typeof item !== "object" || !UUID.test(item.id ?? "") ||
          typeof item.occurredAt !== "string" || !Number.isFinite(Date.parse(item.occurredAt)) ||
          (item.readAt !== null && (typeof item.readAt !== "string" || !Number.isFinite(Date.parse(item.readAt))))) return null;
      const expectedTarget = item.code === "design-transmittal-review-assigned"
        ? new RegExp(`^/dashboard/projects/${projectId}/design/review\\?transmittalId=${UUID_BODY}$`, "i").test(item.targetPath ?? "")
        : item.code === "design-concept-approved" || item.code === "design-concept-returned-for-revision"
          ? item.targetPath === `/dashboard/projects/${projectId}/design#design-concept-approvals`
          : item.code === "design-revision-ceo-approved" || item.code === "design-revision-ceo-rejected"
            ? new RegExp(`^/dashboard/projects/${projectId}/design/drawings/${UUID_BODY}/revisions#revision-${UUID_BODY}$`, "i").test(item.targetPath ?? "")
          : item.code === "design-comment-assigned" || item.code === "design-comment-ready-for-review" || item.code === "design-comment-returned"
            ? new RegExp(`^/dashboard/projects/${projectId}/design/comments/${UUID_BODY}$`, "i").test(item.targetPath ?? "")
            : item.code === "contract-programme-approved" || item.code === "contract-programme-returned"
              ? new RegExp(`^/dashboard/projects/${projectId}/contracts/${UUID_BODY}/programme#programme-revision-${UUID_BODY}$`, "i").test(item.targetPath ?? "")
              : ["payment-ipc-quantity-reviewed", "payment-ipc-re-certified", "payment-ipc-returned-to-qs", "payment-ipc-owner-instruction-recorded"].includes(item.code)
                ? new RegExp(`^/dashboard/projects/${projectId}/contracts/${UUID_BODY}/payments#ipc-claim-${UUID_BODY}$`, "i").test(item.targetPath ?? "")
                : item.code === "payment-ipc-owner-dispute-reviewed"
                  ? new RegExp(`^/dashboard/projects/${projectId}/contracts/${UUID_BODY}/payments#ipc-owner-dispute-${UUID_BODY}$`, "i").test(item.targetPath ?? "")
                : item.code === "payment-variation-order-decision-recorded"
                  ? new RegExp(`^/dashboard/projects/${projectId}/contracts/${UUID_BODY}/payments#variation-order-${UUID_BODY}$`, "i").test(item.targetPath ?? "")
              : item.code === "tender-bid-deadline-extended"
                ? new RegExp(`^/dashboard/tenders/${UUID_BODY}/status$`, "i").test(item.targetPath ?? "")
              : item.code === "tender-addendum-issued"
                ? new RegExp(`^/dashboard/tenders/${UUID_BODY}/documents$`, "i").test(item.targetPath ?? "")
              : item.code === "tender-clarification-answered"
                ? new RegExp(`^/dashboard/tenders/${UUID_BODY}/documents#clarification-${UUID_BODY}$`, "i").test(item.targetPath ?? "")
              : item.code === "tender-prequalification-decision-recorded"
                ? new RegExp(`^/dashboard/tenders/${UUID_BODY}/prequalification$`, "i").test(item.targetPath ?? "")
              : item.code === "tender-evaluation-committee-assigned"
                ? new RegExp(`^/dashboard/tenders/${UUID_BODY}/evaluation/technical$`, "i").test(item.targetPath ?? "")
              : item.code === "tender-alternative-decision-recorded"
                ? new RegExp(`^/dashboard/tenders/${UUID_BODY}/documents$`, "i").test(item.targetPath ?? "")
              : item.code === "site-rfi-answer-issued"
                ? new RegExp(`^/dashboard/site\\?projectId=${projectId}&contractId=${UUID_BODY}#site-rfi-${UUID_BODY}$`, "i").test(item.targetPath ?? "")
              : item.code === "site-meeting-action-completed"
                ? new RegExp(`^/dashboard/site\\?projectId=${projectId}&contractId=${UUID_BODY}&meetingMinutesId=${UUID_BODY}#site-meeting-minutes$`, "i").test(item.targetPath ?? "")
              : paymentStepNoticeTarget(item, projectId) !== null;
      if (!expectedTarget) return null;
      items.push({ id: item.id, code: item.code, targetPath: item.targetPath, readAt: item.readAt, occurredAt: item.occurredAt });
    }
    return allowedCodes === undefined ? items : items.filter((item) => allowedCodes.includes(item.code));
  } catch {
    return null;
  }
}

function csrfToken(): string | null {
  const value = document.cookie.match(/(?:^|; )blueprint-csrf=([^;]+)/)?.[1];
  if (!value) return null;
  try { return decodeURIComponent(value); } catch { return null; }
}

function notificationPreferencesKey(projectId: string) {
  return `blueprint:project-notifications:v1:${projectId}`;
}

function readNotificationPreferences(projectId: string): NotificationPreferences {
  const defaults: NotificationPreferences = { projectId, filter: "all", hiddenCategories: [] };
  try {
    const raw = window.localStorage.getItem(notificationPreferencesKey(projectId));
    if (!raw) return defaults;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return defaults;
    const stored = parsed as { filter?: unknown; hiddenCategories?: unknown };
    const filter = stored.filter === "all" || NOTIFICATION_CATEGORIES.includes(stored.filter as NotificationCategory)
      ? stored.filter as NotificationFilter
      : "all";
    const storedHiddenCategories = Array.isArray(stored.hiddenCategories) ? stored.hiddenCategories : [];
    const hiddenCategories = NOTIFICATION_CATEGORIES.filter((category) => storedHiddenCategories.includes(category));
    return { projectId, filter, hiddenCategories };
  } catch {
    return defaults;
  }
}

function persistNotificationPreferences(preferences: NotificationPreferences) {
  try {
    window.localStorage.setItem(notificationPreferencesKey(preferences.projectId), JSON.stringify({
      filter: preferences.filter,
      hiddenCategories: preferences.hiddenCategories,
    }));
  } catch {
    // Preferences are optional; storage failures must not interrupt the inbox.
  }
}

export function ProjectNotificationsPanel({
  projectId,
  locale,
  timeZone,
  initialItems,
  status,
  copy,
  allowedCodes,
  allowMarkAll = true,
}: {
  projectId: string;
  locale: string;
  timeZone: string;
  initialItems: Notice[];
  status: "ready" | "inaccessible" | "unavailable";
  copy: Copy;
  allowedCodes?: readonly Notice["code"][];
  allowMarkAll?: boolean;
}) {
  const router = useRouter();
  const [items, setItems] = useState(() => allowedCodes === undefined ? initialItems : initialItems.filter((item) => allowedCodes.includes(item.code)));
  const [preferences, setPreferences] = useState<NotificationPreferences>({ projectId: "", filter: "all", hiddenCategories: [] });
  const revokedRef = useRef(false);
  const [pending, setPending] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!revokedRef.current) setItems(allowedCodes === undefined ? initialItems : initialItems.filter((item) => allowedCodes.includes(item.code)));
  }, [allowedCodes, initialItems]);

  useEffect(() => {
    setPreferences(readNotificationPreferences(projectId));
  }, [projectId]);

  useEffect(() => {
    if (preferences.projectId === projectId) persistNotificationPreferences(preferences);
  }, [preferences, projectId]);

  useEffect(() => {
    if (status !== "ready") return;
    revokedRef.current = false;
    const stream = new EventSource(`/api/projects/${encodeURIComponent(projectId)}/notifications/stream`);
    const onInbox = (event: MessageEvent<string>) => {
      if (revokedRef.current) return;
      const next = parseInboxEvent(event.data, projectId, allowedCodes);
      if (next !== null) setItems(next);
    };
    const onAccessRevoked = () => {
      revokedRef.current = true;
      setItems([]);
      setPending(null);
      setFailed(false);
      stream.close();
    };
    stream.addEventListener("inbox", onInbox as EventListener);
    stream.addEventListener("access-revoked", onAccessRevoked);
    return () => stream.close();
  }, [allowedCodes, projectId, status]);

  const markRead = async (notificationId: string | null) => {
    const csrf = csrfToken();
    if (pending !== null) return;
    if (!csrf) {
      setFailed(true);
      return;
    }
    const key = notificationId ?? "all";
    setPending(key);
    setFailed(false);
    try {
      const path = notificationId === null
        ? `/api/projects/${encodeURIComponent(projectId)}/notifications/read-all`
        : `/api/projects/${encodeURIComponent(projectId)}/notifications/${encodeURIComponent(notificationId)}/read`;
      const response = await fetch(path, {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: "{}",
      });
      if (!response.ok || (await response.json().catch(() => null))?.status !== "ready") {
        setFailed(true);
        return;
      }
      router.refresh();
    } catch {
      setFailed(true);
    } finally {
      setPending(null);
    }
  };

  const currentPreferences = preferences.projectId === projectId
    ? preferences
    : { projectId, filter: "all" as const, hiddenCategories: [] as NotificationCategory[] };
  const unreadCount = items.filter((item) => item.readAt === null).length;
  const visibleItems = items.filter((item) => {
    const category = noticeCategory(item.code);
    return !currentPreferences.hiddenCategories.includes(category) &&
      (currentPreferences.filter === "all" || currentPreferences.filter === category);
  });

  const updatePreferences = (update: (current: NotificationPreferences) => NotificationPreferences) => {
    setPreferences((current) => update(current.projectId === projectId
      ? current
      : { projectId, filter: "all", hiddenCategories: [] }));
  };

  // Someone with no access to this project's notices sees no card at all, not a message about access.
  if (status === "inaccessible") return null;

  return (
    <Card lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <CardTitle>{copy.notificationsTitle}</CardTitle>
            <CardDescription>{copy.notificationsDescription}</CardDescription>
          </div>
          {allowMarkAll && status === "ready" && unreadCount > 0 ? (
            <Button type="button" variant="outline" size="sm" disabled={pending !== null} onClick={() => void markRead(null)}>
              {pending === "all" ? copy.notificationsUpdating : copy.markAllNotificationsRead}
            </Button>
          ) : null}
        </div>
      </CardHeader>
      <CardContent aria-busy={pending !== null}>
        {pending !== null ? <p className="sr-only" role="status">{copy.notificationsUpdating}</p> : null}
        {failed ? <p className="mb-3 text-destructive text-sm" role="alert">{copy.notificationReadFailed}</p> : null}
        {status === "ready" ? (
          <div className="mb-4 space-y-3">
            <div className="flex flex-wrap items-end gap-4">
              <label className="grid gap-1 text-sm">
                <span>{copy.notificationCategoryFilter}</span>
                <select
                  className="h-9 rounded-md border bg-background px-3 text-start"
                  value={currentPreferences.filter}
                  onChange={(event) => updatePreferences((current) => ({ ...current, filter: event.target.value as NotificationFilter }))}
                >
                  <option value="all">{copy.allNotificationCategories}</option>
                  {NOTIFICATION_CATEGORIES.map((category) => (
                    <option key={category} value={category}>{copy.notificationCategory[category]}</option>
                  ))}
                </select>
              </label>
              <fieldset className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
                <legend className="mb-1">{copy.hideNotificationCategory}</legend>
                {NOTIFICATION_CATEGORIES.map((category) => (
                  <label key={category} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={currentPreferences.hiddenCategories.includes(category)}
                      onChange={(event) => updatePreferences((current) => ({
                        ...current,
                        hiddenCategories: event.target.checked
                          ? [...current.hiddenCategories, category]
                          : current.hiddenCategories.filter((hidden) => hidden !== category),
                      }))}
                    />
                    {copy.notificationCategory[category]}
                  </label>
                ))}
              </fieldset>
            </div>
            <p className="text-muted-foreground text-xs" role="status">
              {copy.unreadNotificationCount.replace("{count}", new Intl.NumberFormat(locale).format(unreadCount))} {copy.notificationPreferenceScope}
            </p>
          </div>
        ) : null}
        {status === "ready" && visibleItems.length > 0 ? (
          <ul className="space-y-3">
            {visibleItems.map((notice) => (
              <li key={notice.id} className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3">
                <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                  <Link className="text-primary underline-offset-4 hover:underline" href={`/api/projects/${encodeURIComponent(projectId)}/notifications/${encodeURIComponent(notice.id)}/open`}>
                    {isPaymentStepNotice(notice.code)
                      ? PAYMENT_STEP_NOTICES[notice.code][locale === "ar" ? "ar" : "en"]
                      : notice.code === "design-transmittal-review-assigned" ? copy.reviewAssignedNotice
                      : notice.code === "design-concept-approved" ? copy.conceptApprovedNotice
                        : notice.code === "design-concept-returned-for-revision" ? copy.conceptReturnedNotice
                        : notice.code === "design-revision-ceo-approved" ? copy.revisionCeoApprovedNotice
                          : notice.code === "design-revision-ceo-rejected" ? copy.revisionCeoRejectedNotice
                          : notice.code === "design-comment-assigned" ? copy.commentAssignedNotice
                            : notice.code === "design-comment-ready-for-review" ? copy.commentReadyForReviewNotice
                              : notice.code === "design-comment-returned" ? copy.commentReturnedNotice
                                : notice.code === "contract-programme-approved" ? copy.programmeApprovedNotice
                                  : notice.code === "contract-programme-returned" ? copy.programmeReturnedNotice
                                    : notice.code === "payment-ipc-re-certified" ? copy.paymentRecertifiedNotice
                                      : notice.code === "payment-ipc-returned-to-qs" ? copy.paymentReturnedToQsNotice
                                        : notice.code === "payment-ipc-owner-dispute-reviewed" ? copy.paymentOwnerDisputeReviewedNotice
                                          : notice.code === "payment-ipc-owner-instruction-recorded" ? copy.paymentOwnerInstructionNotice
                                            : notice.code === "tender-bid-deadline-extended" ? copy.tenderDeadlineExtendedNotice
                                              : notice.code === "tender-addendum-issued" ? copy.tenderAddendumIssuedNotice
                                                : notice.code === "tender-clarification-answered" ? copy.tenderClarificationAnsweredNotice
                                                  : notice.code === "tender-prequalification-decision-recorded" ? copy.tenderPrequalificationDecisionNotice
                                            : notice.code === "tender-evaluation-committee-assigned" ? copy.tenderEvaluationCommitteeAssignedNotice
                                              : notice.code === "tender-alternative-decision-recorded" ? copy.tenderAlternativeDecisionNotice
                                                : notice.code === "site-rfi-answer-issued" ? copy.siteRfiAnswerIssuedNotice
                                                  : notice.code === "site-meeting-action-completed" ? copy.siteMeetingActionCompletedNotice
                                              : notice.code === "payment-variation-order-decision-recorded" ? copy.paymentVariationOrderDecisionNotice : copy.paymentQuantityReviewedNotice}
                  </Link>
                  <time className="text-muted-foreground text-xs" dateTime={notice.occurredAt}>
                    {new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone }).format(new Date(notice.occurredAt))}
                  </time>
                </div>
                {notice.readAt === null ? (
                  <Button type="button" variant="ghost" size="sm" disabled={pending !== null} onClick={() => void markRead(notice.id)}>
                    {pending === notice.id ? copy.notificationsUpdating : copy.markNotificationRead}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : status === "ready" ? (
          <p className="text-muted-foreground text-sm" role="status">{items.length === 0 ? copy.noNotifications : copy.noVisibleNotifications}</p>
        ) : (
          <p className="text-muted-foreground text-sm" role="status">{copy.notificationsUnavailable}</p>
        )}
      </CardContent>
    </Card>
  );
}
