"use client";

import { createContext, type ReactNode, useContext } from "react";

import { canOpenSiteInspections } from "@/navigation/access/site-inspection-access.mjs";

const ViewerCompanyTypes = createContext<readonly string[] | null>(null);

/** Shares the signed-in account's company types with dashboard parts that hide links the person cannot use. */
export function ViewerAccessProvider({
  companyTypes,
  children,
}: {
  companyTypes: readonly string[];
  children: ReactNode;
}) {
  return <ViewerCompanyTypes.Provider value={companyTypes}>{children}</ViewerCompanyTypes.Provider>;
}

export function useCanOpenSiteInspections(): boolean {
  return canOpenSiteInspections(useContext(ViewerCompanyTypes));
}

/** Shows its children only to people who can open a single inspection request (owner decision 2026-12-09). */
export function WhenCanOpenSiteInspections({
  children,
  fallback = null,
}: {
  children: ReactNode;
  fallback?: ReactNode;
}) {
  return useCanOpenSiteInspections() ? children : fallback;
}
