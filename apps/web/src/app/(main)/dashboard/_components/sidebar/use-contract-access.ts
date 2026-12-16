"use client";

import { useEffect, useMemo, useRef, useState } from "react";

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

/**
 * The contract pages the server refuses to this person, each asked of its own list route once per contract.
 * A page stays listed while its answer is unknown, so people who may open it never see it flicker away.
 */
export function useRefusedContractPages(
  contractId: string | undefined,
  routes: Readonly<Record<string, string>>,
): readonly string[] {
  const [answers, setAnswers] = useState<Record<string, boolean>>({});
  const asked = useRef(new Set<string>());

  useEffect(() => {
    if (!contractId) return;
    for (const route of new Set(Object.values(routes))) {
      const key = `${contractId}/${route}`;
      if (asked.current.has(key)) continue;
      asked.current.add(key);
      fetch(`/api/contracts/${encodeURIComponent(contractId)}/${route}`, { cache: "no-store" })
        .then((response) => {
          const refused = response.status === 403 || response.status === 404;
          if (!response.ok && !refused) return;
          setAnswers((current) => ({ ...current, [key]: response.ok }));
        })
        .catch(() => undefined);
    }
  }, [contractId, routes]);

  return useMemo(
    () =>
      contractId
        ? Object.entries(routes)
            .filter(([, route]) => answers[`${contractId}/${route}`] === false)
            .map(([page]) => page)
        : [],
    [contractId, routes, answers],
  );
}
