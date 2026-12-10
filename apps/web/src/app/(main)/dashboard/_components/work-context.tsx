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
const LeaveProject = createContext<() => void>(() => undefined);
const ShowingAllWork = createContext(false);
const ClearProject = createContext<() => void>(() => undefined);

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
  const pathname = usePathname();
  const fromAddress = navWorkContextFromPath(pathname, useSearchParams());
  const [remembered, setRemembered] = useState<RememberedWorkContext>(initial);
  // Owner report 2026-12-10: "All my work" shows the company menu but keeps the chosen project in the header; only
  // the picker un-chooses it. The all-work menu stays until the address names a project again.
  // `left` turns true once the page where it was pressed is left; from then on a project page ends it.
  const [allWork, setAllWork] = useState<{ from: string; left: boolean } | null>(null);
  const showingAllWork = allWork !== null && (!allWork.left || !fromAddress.projectId);
  // The picker's "Clear project choice": nothing is chosen from the click on, even while still on the project's page.
  const [clearingFrom, setClearingFrom] = useState<string | null>(null);
  const clearing = clearingFrom !== null && pathname === clearingFrom && Boolean(fromAddress.projectId);
  const current: RememberedWorkContext = clearingFrom !== null ? {} : rememberWorkContext(remembered, fromAddress);
  const { projectId, contractId } = current;

  // What the cookie holds; compared with the current choice so a contract chosen by ChooseSoleContract is saved too.
  const saved = useRef<RememberedWorkContext>(initial);

  useEffect(() => {
    if (allWork !== null && !allWork.left && pathname !== allWork.from) setAllWork({ ...allWork, left: true });
    if (allWork?.left && !showingAllWork) setAllWork(null);
    if (clearingFrom !== null && !clearing) setClearingFrom(null);
  }, [allWork, pathname, showingAllWork, clearingFrom, clearing]);

  useEffect(() => {
    if (projectId !== remembered.projectId || contractId !== remembered.contractId)
      setRemembered({ projectId, contractId });
    if (projectId === saved.current.projectId && contractId === saved.current.contractId) return;
    saved.current = { projectId, contractId };
    // biome-ignore lint/suspicious/noDocumentCookie: a plain first-party cookie so the server can show the choice on reload.
    document.cookie = `${REMEMBERED_WORK_CONTEXT_COOKIE}=${serializeRememberedWorkContext(accountId, saved.current)}; Path=/; Max-Age=${REMEMBERED_WORK_CONTEXT_MAX_AGE}; SameSite=Lax`;
  }, [accountId, projectId, contractId, remembered.projectId, remembered.contractId]);

  return (
    <LeaveProject.Provider value={() => setAllWork({ from: pathname, left: false })}>
      <ChooseWorkContext.Provider value={setRemembered}>
        <ClearProject.Provider value={() => setClearingFrom(pathname)}>
          <ShowingAllWork.Provider value={showingAllWork}>
            <WorkContext.Provider value={current}>{children}</WorkContext.Provider>
          </ShowingAllWork.Provider>
        </ClearProject.Provider>
      </ChooseWorkContext.Provider>
    </LeaveProject.Provider>
  );
}

export function useWorkContext(): NavWorkContext {
  return useContext(WorkContext);
}

/** Chooses a project and contract (or clears both) without leaving the page; the sidebar and place bar follow. */
export function useChooseWorkContext(): (next: RememberedWorkContext) => void {
  return useContext(ChooseWorkContext);
}

/** "All my work": the sidebar shows the company menu; the chosen project stays chosen in the header. */
export function useLeaveProject(): () => void {
  return useContext(LeaveProject);
}

/** Un-chooses the project on purpose (the picker's "Clear project choice"); the caller then goes to Home. */
export function useClearProject(): () => void {
  return useContext(ClearProject);
}

/** True while the sidebar shows "All my work" although a project is chosen. */
export function useShowingAllWork(): boolean {
  return useContext(ShowingAllWork);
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
