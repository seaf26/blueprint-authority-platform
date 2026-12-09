"use client";

import { useEffect, useState } from "react";

/**
 * Whether the signed-in person may read this contract's team chat (only its current contract team may).
 * `undefined` while unknown, so the link does not flicker for people who can use it.
 * Owner decision 2026-12-09: hide links people cannot use.
 */
export function useTeamChatAccess(contractId: string | undefined): boolean | undefined {
  const [answers, setAnswers] = useState<Record<string, boolean>>({});
  const known = contractId ? answers[contractId] : undefined;

  useEffect(() => {
    if (!contractId || known !== undefined) return;
    let cancelled = false;
    fetch(`/api/contracts/${encodeURIComponent(contractId)}/team-chat`, { cache: "no-store" })
      .then((response) => {
        // Only a clear "not found / not allowed" hides the link; a passing network fault keeps it.
        const refused = response.status === 403 || response.status === 404;
        if (cancelled || (!response.ok && !refused)) return;
        setAnswers((current) => ({ ...current, [contractId]: response.ok }));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [contractId, known]);

  return known;
}
