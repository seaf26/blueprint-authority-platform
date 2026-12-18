"use client";

import { useEffect, useState } from "react";

/**
 * Whether the signed-in person may open the project's BOQ sheets page, asked of its list route.
 * `undefined` while unknown, so the menu line stays hidden until the answer comes.
 * Owner decision 2026-12-09: show links only to people who can open the page.
 */
export function useBoqSheetsAccess(projectId: string, ask: boolean): boolean | undefined {
  const [answers, setAnswers] = useState<Record<string, boolean>>({});
  const known = ask ? answers[projectId] : undefined;

  useEffect(() => {
    if (!ask || known !== undefined) return;
    let cancelled = false;
    fetch(`/api/projects/${encodeURIComponent(projectId)}/boq-sheets`, { cache: "no-store" })
      .then((response) => {
        const refused = response.status === 403 || response.status === 404;
        if (cancelled || (!response.ok && !refused)) return;
        setAnswers((current) => ({ ...current, [projectId]: response.ok }));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [projectId, ask, known]);

  return known;
}
