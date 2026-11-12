"use client";

import { useRef, useState } from "react";

import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import type { DashboardLocale, DashboardLocaleCopy, dashboardMessages } from "@/lib/i18n/dashboard-locale";
import type { DesignCommentAction } from "@/server/auth/dashboard-data.mjs";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";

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
};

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
      if (versions.length !== 2 || !Number.isSafeInteger(expectedRecordVersion) || expectedRecordVersion < 1
        || !Number.isSafeInteger(expectedBusinessVersion) || expectedBusinessVersion < 1
        || commandId === null) return null;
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
  const [message, setMessage] = useState("");

  async function submit(action: Action, form: HTMLFormElement) {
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
      setMessage(props.copy.enterResponse);
      return;
    }
    if (action === "dispute" && explanation.length === 0) {
      setMessage(props.copy.explainDispute);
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
    const retryKey = persistentFingerprint === null
      ? null
      : priorReceipt?.key ?? commandReceiptKey(retryPrefix, props.recordVersion, props.businessVersion, persistentFingerprint);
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
    setMessage("");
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
        setMessage(props.copy.updated);
        router.refresh();
      } else {
        const textByStatus: Record<string, string> = {
          denied: props.copy.denied,
          inaccessible: props.copy.inaccessibleAction,
          conflict: props.copy.conflict,
          invalid: props.copy.invalid,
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
      <p lang={props.locale} dir={props.locale === "ar" ? "rtl" : "ltr"} className="text-muted-foreground text-sm" role="status">
        {props.copy.noActions}
      </p>
    );
  }

  return (
    <div lang={props.locale} dir={props.locale === "ar" ? "rtl" : "ltr"} className="space-y-5">
      {visibleActions.map((action) => (
        <form
          className="space-y-3 rounded-md border p-4"
          key={action}
          onChange={() => {
            if (action === "respond" || action === "dispute") markDirty(`design-comment-${props.commentId}-${action}`);
          }}
          onSubmit={(event) => {
            event.preventDefault();
            void submit(action, event.currentTarget);
          }}
        >
          <div>
            <h3 className="font-medium">{props.copy.actionTitles[action]}</h3>
            {action === "respond" ? <p className="text-muted-foreground mt-1 text-xs">{props.copy.respondHelp}</p> : null}
            {action === "resolve" ? <p className="text-muted-foreground mt-1 text-xs">{props.copy.resolveHelp}</p> : null}
          </div>
          {action === "respond" ? (
            <>
              <label className="block space-y-1 text-sm">
                <span>{props.copy.responseField}</span>
                <textarea
                  className="border-input bg-background min-h-24 w-full rounded-md border px-3 py-2 text-sm"
                  name="text"
                  maxLength={10000}
                  required
                  dir="auto"
                />
              </label>
              <label className="block space-y-1 text-sm">
                <span>{props.copy.correctingRevisionField}</span>
                <select
                  className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
                  name="correcting_revision_id"
                  defaultValue=""
                >
                  <option value="">{props.copy.noCorrection}</option>
                  {props.correctionOptions.map((revision) => (
                    <option dir="ltr" key={revision.revisionId} value={revision.revisionId}>
                      {revision.revisionCode} · v{new Intl.NumberFormat(props.locale === "ar" ? "ar-EG" : "en-GB").format(revision.businessVersion)}
                    </option>
                  ))}
                </select>
              </label>
            </>
          ) : null}
          {action === "dispute" ? (
            <label className="block space-y-1 text-sm">
              <span>{props.copy.reasonField}</span>
              <textarea
                className="border-input bg-background min-h-20 w-full rounded-md border px-3 py-2 text-sm"
                name="explanation"
                maxLength={10000}
                required
                dir="auto"
              />
            </label>
          ) : null}
          {action === "resolve" && !props.resolveFileVersionId ? (
            <p className="text-muted-foreground text-sm" role="status">{props.copy.exactEvidenceUnavailable}</p>
          ) : null}
          <Button
            type="submit"
            size="sm"
            disabled={pending !== null || (action === "resolve" && !props.resolveFileVersionId)}
          >
            {pending === action ? props.copy.submitting : props.copy.actionLabels[action]}
          </Button>
        </form>
      ))}
      {message ? (
        <p className="text-muted-foreground text-sm" role="status" aria-live="polite" dir="auto">
          {message}
        </p>
      ) : null}
      {hasUnsavedChanges ? <p className="text-muted-foreground text-sm" role="status">{props.copy.unsavedChanges}</p> : null}
    </div>
  );
}
