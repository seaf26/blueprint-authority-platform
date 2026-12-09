"use client";

import { createContext, type ReactNode, useContext, useEffect, useRef, useState } from "react";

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
const ChooseWorkContext = createContext<(next: RememberedWorkContext) => void>(() => undefined);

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

  // What the cookie holds; compared with the current choice so a contract chosen by ChooseSoleContract is saved too.
  const saved = useRef<RememberedWorkContext>(initial);

  useEffect(() => {
    if (projectId !== remembered.projectId || contractId !== remembered.contractId)
      setRemembered({ projectId, contractId });
    if (projectId === saved.current.projectId && contractId === saved.current.contractId) return;
    saved.current = { projectId, contractId };
    // biome-ignore lint/suspicious/noDocumentCookie: a plain first-party cookie so the server can show the choice on reload.
    document.cookie = `${REMEMBERED_WORK_CONTEXT_COOKIE}=${serializeRememberedWorkContext(accountId, saved.current)}; Path=/; Max-Age=${REMEMBERED_WORK_CONTEXT_MAX_AGE}; SameSite=Lax`;
  }, [accountId, projectId, contractId, remembered.projectId, remembered.contractId]);

  return (
    <ChooseWorkContext.Provider value={setRemembered}>
      <WorkContext.Provider value={current}>{children}</WorkContext.Provider>
    </ChooseWorkContext.Provider>
  );
}

export function useWorkContext(): NavWorkContext {
  return useContext(WorkContext);
}

/**
 * Placed on a project page: when that project is open with no contract chosen yet and it has one obvious contract,
 * choose it, so Team chat, Payments and the Contract menu open straight away (owner report 2026-12-09).
 */
export function ChooseSoleContract({ projectId, contractId }: { projectId: string; contractId?: string }) {
  const choose = useContext(ChooseWorkContext);
  const current = useWorkContext();
  useEffect(() => {
    if (!contractId || current.projectId !== projectId || current.contractId) return;
    choose({ projectId, contractId });
  }, [choose, contractId, projectId, current.projectId, current.contractId]);
  return null;
}
