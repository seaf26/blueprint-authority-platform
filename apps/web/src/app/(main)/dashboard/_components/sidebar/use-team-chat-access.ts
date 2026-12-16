"use client";

import { useEffect, useState } from "react";

export interface TeamChatMenuState {
  /** Whether the signed-in person may read this contract's chat; `undefined` while unknown, so the link does not flicker. */
  canRead: boolean | undefined;
  /** Messages from others since the newest one this person had on screen (owner request 16 Dec 2026). */
  unread: number;
}

const POLL_MS = 120_000;

/**
 * Whether the signed-in person may read this contract's team chat (only its current contract team may), and how many
 * of its messages they have not seen. Asked again every two minutes while the page is visible, and on leaving the chat
 * page. This check never marks anything read; only the chat page does. On the chat page itself the count is 0.
 * Owner decision 2026-12-09: hide links people cannot use.
 */
export function useTeamChatAccess(contractId: string | undefined, onChatPage = false): TeamChatMenuState {
  const [answers, setAnswers] = useState<Record<string, { canRead: boolean; unread: number }>>({});
  const known = contractId ? answers[contractId] : undefined;

  useEffect(() => {
    if (!contractId || onChatPage) return;
    let cancelled = false;
    const load = () => {
      if (document.visibilityState === "hidden") return;
      fetch(`/api/contracts/${encodeURIComponent(contractId)}/team-chat`, { cache: "no-store" })
        .then(async (response) => {
          // Only a clear "not found / not allowed" hides the link; a passing network fault keeps it.
          const refused = response.status === 403 || response.status === 404;
          if (cancelled || (!response.ok && !refused)) return;
          const body = response.ok
            ? ((await response.json().catch(() => null)) as { data?: { viewer?: { unread_count?: unknown } } } | null)
            : null;
          const count = body?.data?.viewer?.unread_count;
          const unread = typeof count === "number" && Number.isInteger(count) && count > 0 ? count : 0;
          if (!cancelled) setAnswers((current) => ({ ...current, [contractId]: { canRead: response.ok, unread } }));
        })
        .catch(() => undefined);
    };
    load();
    const timer = window.setInterval(load, POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [contractId, onChatPage]);

  return {
    canRead: onChatPage ? (known?.canRead ?? true) : known?.canRead,
    unread: onChatPage ? 0 : (known?.unread ?? 0),
  };
}
