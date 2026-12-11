"use client";

import { useEffect, useState } from "react";

/**
 * Whether the signed-in person may open one contract page, asked of its list route (for example "staff-tasks").
 * `undefined` while unknown, so a link that needs a yes stays hidden until the answer comes.
 * Owner decision 2026-12-09: show links only to people who can open the page.
 */
export function useContractAccess(contractId: string | undefined, route: string): boolean | undefined {
  const [answers, setAnswers] = useState<Record<string, boolean>>({});
  const key = contractId ? `${contractId}/${route}` : "";
  const known = contractId ? answers[key] : undefined;

  useEffect(() => {
    if (!contractId || known !== undefined) return;
    let cancelled = false;
    fetch(`/api/contracts/${encodeURIComponent(contractId)}/${route}`, { cache: "no-store" })
      .then((response) => {
        const refused = response.status === 403 || response.status === 404;
        if (cancelled || (!response.ok && !refused)) return;
        setAnswers((current) => ({ ...current, [key]: response.ok }));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [contractId, route, key, known]);

  return known;
}
