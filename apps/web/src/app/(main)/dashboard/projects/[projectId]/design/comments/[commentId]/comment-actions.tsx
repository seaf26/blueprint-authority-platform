"use client";

import { useRef, useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { AlertTriangle, CheckCircle2, Upload } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";
import { type CommentPageCopy, commentPageCopy } from "@/lib/i18n/comment-page-copy";
import type { DashboardLocale, DashboardLocaleCopy, dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { interpolate } from "@/lib/i18n/dashboard-locale";
import type { DesignCommentAction } from "@/server/auth/dashboard-data.mjs";

type Action = "respond" | "resolve" | "close" | "dispute";
type CorrectionOption = { revisionId: string; revisionCode: string; businessVersion: number };
type Copy = DashboardLocaleCopy<(typeof dashboardMessages)["en"]["workspace"]["design"]["commentWorkspace"]>;
type Props = {
  locale: DashboardLocale;
  copy: Copy;
  projectId: string;
  commentId: string;
  recordVersion: number;
  businessVersion: number;
  viewerActions: DesignCommentAction[];
  correctionOptions: CorrectionOption[];
  resolveFileVersionId: string | null;
  /** The drawing page's new-revision form, where the corrected revision is uploaded. */
  newRevisionHref: string;
  /** Code of the revision the latest reply points to (what "Mark resolved" confirms). */
  resolveRevisionCode: string | null;
};

type Notice = { text: string; tone: "error" | "success" };

type StoredCommandReceipt = {
  key: string;
  commandId: string;
  expectedRecordVersion: number;
  expectedBusinessVersion: number;
};

function commandReceiptPrefix(projectId: string, commentId: string, action: Action) {
  return `design-comment-command:${projectId}:${commentId}:${action}`;
}

function findCommandReceipt(prefix: string, fingerprint: string): StoredCommandReceipt | null {
  try {
    for (let index = sessionStorage.length - 1; index >= 0; index -= 1) {
      const key = sessionStorage.key(index);
      if (key === null || !key.startsWith(`${prefix}:`) || !key.endsWith(`:${fingerprint}`)) continue;
      const versions = key.slice(prefix.length + 1, -fingerprint.length - 1).split(":");
      const expectedRecordVersion = Number(versions[0]);
      const expectedBusinessVersion = Number(versions[1]);
      const commandId = sessionStorage.getItem(key);
      if (
        versions.length !== 2 ||
        !Number.isSafeInteger(expectedRecordVersion) ||
        expectedRecordVersion < 1 ||
        !Number.isSafeInteger(expectedBusinessVersion) ||
        expectedBusinessVersion < 1 ||
        commandId === null
      )
        return null;
      return { key, commandId, expectedRecordVersion, expectedBusinessVersion };
    }
    return null;
  } catch {
    return null;
  }
}

function commandReceiptKey(prefix: string, recordVersion: number, businessVersion: number, fingerprint: string) {
  return `${prefix}:${recordVersion}:${businessVersion}:${fingerprint}`;
}

function writeCommandReceipt(key: string, commandId: string) {
  try {
    sessionStorage.setItem(key, commandId);
  } catch {
    // Keep the in-memory idempotency fallback when browser storage is unavailable.
  }
}

function clearCommandReceipt(key: string) {
  try {
    sessionStorage.removeItem(key);
  } catch {
    // A failed cleanup cannot change the server command result.
  }
}

async function persistedActionFingerprint(value: string): Promise<string | null> {
  try {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  } catch {
    return null;
  }
}

function csrfToken(): string | null {
  const cookie = document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("blueprint-csrf="));
  if (!cookie) return null;
  try {
    return decodeURIComponent(cookie.slice("blueprint-csrf=".length));
  } catch {
    return null;
  }
}

function actionName(action: Action): DesignCommentAction {
  return `design.comment.${action}` as DesignCommentAction;
}

export function CommentActions(props: Props) {
  const router = useRouter();
  const { hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(props.copy.leaveUnsavedConfirm);
  const commandIds = useRef<Record<string, string>>({});
  const [pending, setPending] = useState<Action | null>(null);
  const [notices, setNotices] = useState<Partial<Record<Action, Notice>>>({});
  const [dirty, setDirty] = useState<Partial<Record<Action, boolean>>>({});
  const words: CommentPageCopy = commentPageCopy[props.locale];
  const notify = (action: Action, text: string, tone: Notice["tone"] = "error") =>
    setNotices((current) => ({ ...current, [action]: { text, tone } }));
  const currentAction = useRef<Action>("respond");
  // Older checks below report through this: each message shows under the form that was sent.
  const setMessage = (text: string) => {
    if (text) notify(currentAction.current, text);
  };

  async function submit(action: Action, form: HTMLFormElement) {
    currentAction.current = action;
    setNotices((current) => ({ ...current, [action]: undefined }));
    const csrf = csrfToken();
    if (!csrf) {
      setMessage(props.copy.refreshSession);
      return;
    }
    const values = new FormData(form);
    const text = String(values.get("text") ?? "").trim();
    const explanation = String(values.get("explanation") ?? "").trim();
    const correctingRevisionId = String(values.get("correcting_revision_id") ?? "");
    if (action === "respond" && text.length === 0) {
      notify(action, words.replyNeedsText);
      return;
    }
    // The API requires every reply to point at the corrected revision (owner rule, design.yaml).
    if (action === "respond" && correctingRevisionId.length === 0) {
      notify(action, words.replyNeedsCorrection);
      return;
    }
    if (action === "dispute" && explanation.length === 0) {
      notify(action, words.disputeNeedsText);
      return;
    }

    const fingerprint = JSON.stringify({
      action,
      text: action === "respond" ? text : null,
      correctingRevisionId: action === "respond" ? correctingRevisionId || null : null,
      fileVersionId: action === "resolve" ? props.resolveFileVersionId : null,
      explanation: action === "dispute" ? explanation : null,
    });
    const retryPrefix = commandReceiptPrefix(props.projectId, props.commentId, action);
    const persistentFingerprint = await persistedActionFingerprint(fingerprint);
    const priorReceipt = persistentFingerprint === null ? null : findCommandReceipt(retryPrefix, persistentFingerprint);
    const retryKey =
      persistentFingerprint === null
        ? null
        : (priorReceipt?.key ??
          commandReceiptKey(retryPrefix, props.recordVersion, props.businessVersion, persistentFingerprint));
    const reusableReceipt = priorReceipt;
    const commandId = reusableReceipt?.commandId ?? commandIds.current[fingerprint] ?? crypto.randomUUID();
    const expectedRecordVersion = reusableReceipt?.expectedRecordVersion ?? props.recordVersion;
    const expectedBusinessVersion = reusableReceipt?.expectedBusinessVersion ?? props.businessVersion;
    commandIds.current[fingerprint] = commandId;
    if (retryKey !== null) {
      writeCommandReceipt(retryKey, commandId);
    }
    const body: Record<string, unknown> = {
      command_id: commandId,
      expected_record_version: expectedRecordVersion,
      expected_business_version: expectedBusinessVersion,
    };
    if (action === "respond") {
      body.text = text;
      body.correcting_revision_id = correctingRevisionId || null;
    } else if (action === "resolve") {
      if (!props.resolveFileVersionId) {
        setMessage(props.copy.exactFileUnavailable);
        return;
      }
      body.file_version_ids = [props.resolveFileVersionId];
    } else if (action === "dispute") {
      body.explanation = explanation;
    }

    setPending(action);
    try {
      const response = await fetch(
        `/api/design/projects/${encodeURIComponent(props.projectId)}/comments/${encodeURIComponent(props.commentId)}/${action}`,
        {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
          body: JSON.stringify(body),
        },
      );
      const result = await response.json();
      if (result?.status === "submitted") {
        delete commandIds.current[fingerprint];
        if (retryKey !== null) clearCommandReceipt(retryKey);
        clearDirty(`design-comment-${props.commentId}-${action}`);
        setDirty((current) => ({ ...current, [action]: false }));
        form.reset();
        const done: Record<Action, string> = {
          respond: words.replySent,
          resolve: words.resolveDone,
          close: words.closeDone,
          dispute: words.disputeDone,
        };
        notify(action, done[action], "success");
        router.refresh();
      } else {
        const textByStatus: Record<string, string> = {
          denied: props.copy.denied,
          inaccessible: props.copy.inaccessibleAction,
          conflict: props.copy.conflict,
          invalid: action === "respond" ? words.replyRefused : props.copy.invalid,
          unauthenticated: props.copy.unauthenticated,
        };
        setMessage(textByStatus[result?.status] ?? props.copy.actionFailed);
        if (result?.status === "conflict" || result?.status === "invalid") delete commandIds.current[fingerprint];
        if (result?.status === "conflict") router.refresh();
      }
    } catch {
      setMessage(props.copy.networkFailed);
    } finally {
      setPending(null);
    }
  }

  const actions = new Set(props.viewerActions);
  const visibleActions = (["respond", "resolve", "close", "dispute"] as const).filter((action) =>
    actions.has(actionName(action)),
  );
  if (visibleActions.length === 0) {
    return (
      <p
        lang={props.locale}
        dir={props.locale === "ar" ? "rtl" : "ltr"}
        className="text-muted-foreground text-sm"
        role="status"
      >
        {words.nothingForYou}
      </p>
    );
  }
  const noCorrection = props.correctionOptions.length === 0;

  return (
    <div lang={props.locale} dir={props.locale === "ar" ? "rtl" : "ltr"} className="space-y-4">
      {visibleActions.map((action) => {
        const notice = notices[action];
        const title = {
          respond: words.replyField,
          resolve: words.resolveTitle,
          close: words.closeTitle,
          dispute: words.disputeTitle,
        }[action];
        const button = {
          respond: words.sendReply,
          resolve: words.resolveButton,
          close: words.closeButton,
          dispute: words.disputeButton,
        }[action];
        const blocked = (action === "respond" && noCorrection) || (action === "resolve" && !props.resolveFileVersionId);
        return (
          <form
            className="space-y-3 rounded-lg border p-4"
            key={action}
            onChange={() => {
              if (action === "respond" || action === "dispute") {
                markDirty(`design-comment-${props.commentId}-${action}`);
                setDirty((current) => ({ ...current, [action]: true }));
              }
            }}
            onSubmit={(event) => {
              event.preventDefault();
              void submit(action, event.currentTarget);
            }}
          >
            <div className="space-y-1">
              <h3 className="font-medium">{action === "respond" ? words.yourTurn : title}</h3>
              {action === "resolve" ? (
                <p className="text-muted-foreground text-sm">
                  {props.resolveFileVersionId
                    ? interpolate(words.resolveBody, { code: props.resolveRevisionCode ?? "—" })
                    : words.resolveWaiting}
                </p>
              ) : null}
              {action === "close" ? <p className="text-muted-foreground text-sm">{words.closeBody}</p> : null}
              {action === "dispute" ? <p className="text-muted-foreground text-sm">{words.disputeBody}</p> : null}
            </div>

            {action === "respond" && noCorrection ? (
              <div className="flex flex-col gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-950 sm:flex-row sm:items-center dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
                <AlertTriangle aria-hidden className="size-5 shrink-0" />
                <div className="min-w-0 flex-1 space-y-1 text-sm">
                  <p className="font-semibold">{words.needCorrectionTitle}</p>
                  <p>{words.needCorrectionBody}</p>
                </div>
                <Button asChild size="sm">
                  <Link href={props.newRevisionHref}>
                    <Upload aria-hidden />
                    {words.uploadCorrection}
                  </Link>
                </Button>
              </div>
            ) : null}

            {action === "respond" ? (
              <>
                <label className="block space-y-1.5 text-sm">
                  <span className="font-medium">{words.correctionField}</span>
                  <select
                    className="border-input bg-background h-10 w-full rounded-md border px-3 text-sm disabled:opacity-60"
                    name="correcting_revision_id"
                    defaultValue={props.correctionOptions.length === 1 ? props.correctionOptions[0].revisionId : ""}
                    disabled={noCorrection}
                    required
                  >
                    <option value="" disabled>
                      {words.chooseCorrection}
                    </option>
                    {props.correctionOptions.map((revision) => (
                      <option dir="ltr" key={revision.revisionId} value={revision.revisionId}>
                        {revision.revisionCode} · v
                        {new Intl.NumberFormat(props.locale === "ar" ? "ar-EG" : "en-GB").format(
                          revision.businessVersion,
                        )}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1.5 text-sm">
                  <span className="font-medium">{words.replyField}</span>
                  <textarea
                    className="border-input bg-background min-h-24 w-full rounded-md border px-3 py-2 text-sm"
                    name="text"
                    maxLength={10000}
                    placeholder={words.replyPlaceholder}
                    required
                    dir="auto"
                  />
                </label>
              </>
            ) : null}

            {action === "dispute" ? (
              <label className="block space-y-1.5 text-sm">
                <span className="font-medium">{words.disputeField}</span>
                <textarea
                  className="border-input bg-background min-h-20 w-full rounded-md border px-3 py-2 text-sm"
                  name="explanation"
                  maxLength={10000}
                  required
                  dir="auto"
                />
              </label>
            ) : null}

            {notice ? (
              <p
                aria-live="polite"
                className={
                  notice.tone === "success"
                    ? "flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200"
                    : "flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-destructive text-sm"
                }
                role={notice.tone === "error" ? "alert" : "status"}
              >
                {notice.tone === "success" ? (
                  <CheckCircle2 aria-hidden className="size-4 shrink-0" />
                ) : (
                  <AlertTriangle aria-hidden className="size-4 shrink-0" />
                )}
                <span dir="auto">{notice.text}</span>
              </p>
            ) : null}

            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="submit"
                size="sm"
                variant={action === "dispute" ? "outline" : "default"}
                disabled={pending !== null || blocked}
              >
                {pending === action ? words.sending : button}
              </Button>
              {dirty[action] && hasUnsavedChanges ? (
                <span className="text-muted-foreground text-xs">{words.notSent}</span>
              ) : null}
            </div>
          </form>
        );
      })}
    </div>
  );
}
