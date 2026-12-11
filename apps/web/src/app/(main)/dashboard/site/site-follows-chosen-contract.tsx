"use client";

import { useEffect } from "react";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { soleContractOf } from "@/navigation/sidebar/remembered-work-context.mjs";

import { useChooseWorkContext, useWorkContext } from "../_components/work-context";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Owner request 11 Dec 2026 (UX plan step 1): a Site page opened without a contract (Home tile, contractor project
 * link, an old bookmark) stopped at "select a contract" even when the contract was already chosen. It now opens the
 * contract chosen for that project, else the project's only (or only active) contract. With several contracts and
 * none chosen, the page still asks, and the header picker chooses. It only fills in the address; it grants nothing.
 */
export function SiteFollowsChosenContract() {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const chosen = useWorkContext();
  const choose = useChooseWorkContext();
  const addressContract = search.get("contractId") ?? "";
  const addressProject = search.get("projectId") ?? "";

  useEffect(() => {
    if (UUID.test(addressContract)) return;
    const projectId = UUID.test(addressProject) ? addressProject : chosen.projectId;
    if (!projectId || !UUID.test(projectId)) return;

    const open = (contractId: string) => {
      const next = new URLSearchParams(search.toString());
      next.set("projectId", projectId);
      next.set("contractId", contractId);
      router.replace(`${pathname}?${next.toString()}${window.location.hash}`);
    };

    if (chosen.projectId === projectId && chosen.contractId && UUID.test(chosen.contractId)) {
      open(chosen.contractId);
      return;
    }

    let cancelled = false;
    fetch(`/api/projects/${encodeURIComponent(projectId)}/contracts`, { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((body) => {
        if (cancelled) return;
        const contractId = soleContractOf(body?.data?.contracts);
        if (!contractId) return;
        choose({ projectId, contractId });
        open(contractId);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [addressContract, addressProject, chosen.projectId, chosen.contractId, choose, pathname, router, search]);

  return null;
}
