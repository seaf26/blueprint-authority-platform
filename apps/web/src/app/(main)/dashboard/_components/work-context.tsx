"use client";

import { createContext, type ReactNode, useContext, useEffect, useState } from "react";

import { usePathname, useSearchParams } from "next/navigation";

import {
  REMEMBERED_WORK_CONTEXT_COOKIE,
  REMEMBERED_WORK_CONTEXT_MAX_AGE,
  type RememberedWorkContext,
  rememberWorkContext,
  serializeRememberedWorkContext,
} from "@/navigation/sidebar/remembered-work-context.mjs";
import { type NavWorkContext, navWorkContextFromPath } from "@/navigation/sidebar/sidebar-items";

const WorkContext = createContext<NavWorkContext>({});

/** Keeps the chosen project selected in the header picker and sidebar on every dashboard page and after a reload. */
export function WorkContextProvider({
  accountId,
  initial,
  children,
}: {
  accountId: string;
  initial: RememberedWorkContext;
  children: ReactNode;
}) {
  const fromAddress = navWorkContextFromPath(usePathname(), useSearchParams());
  const [remembered, setRemembered] = useState<RememberedWorkContext>(initial);
  const current = rememberWorkContext(remembered, fromAddress);
  const { projectId, contractId } = current;

  useEffect(() => {
    if (projectId === remembered.projectId && contractId === remembered.contractId) return;
    const next = { projectId, contractId };
    setRemembered(next);
    // biome-ignore lint/suspicious/noDocumentCookie: a plain first-party cookie so the server can show the choice on reload.
    document.cookie = `${REMEMBERED_WORK_CONTEXT_COOKIE}=${serializeRememberedWorkContext(accountId, next)}; Path=/; Max-Age=${REMEMBERED_WORK_CONTEXT_MAX_AGE}; SameSite=Lax`;
  }, [accountId, projectId, contractId, remembered.projectId, remembered.contractId]);

  return <WorkContext.Provider value={current}>{children}</WorkContext.Provider>;
}

export function useWorkContext(): NavWorkContext {
  return useContext(WorkContext);
}
