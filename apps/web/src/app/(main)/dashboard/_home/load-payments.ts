import { type DashboardLocale, interpolate } from "@/lib/i18n/dashboard-locale";
import { roleHomeCopy } from "@/lib/i18n/role-home-copy";
import { pendingOwnerIpcClaims, pendingQsIpcClaims, pendingReIpcClaims } from "@/server/auth/bff";

import type { HomeGroup, HomeItem } from "../role-home.mjs";
import { FAN_OUT_PROJECTS, whenText } from "./load-shared";
import type { HomeSiteContract } from "./load-site";

/** Contracts read for Home; the same cap as the Site tasks keeps Home quick. */
const CONTRACT_CAP = FAN_OUT_PROJECTS * 2;

type Queue = { status: string; items?: readonly { claimId: string; submittedAt: string; lines: readonly unknown[] }[] };
type Kind = "qs" | "re" | "owner";

const READ: Record<Kind, (handle: string, contractId: string) => Promise<Queue>> = {
  qs: pendingQsIpcClaims,
  re: pendingReIpcClaims,
  owner: pendingOwnerIpcClaims,
};

/**
 * UX plan step 2 (owner request 11 Dec 2026): payment claims waiting on this person — the QS to certify, the resident
 * engineer to certify, the Owner to approve. Each queue is read with the person's own permissions, so a queue that is
 * not theirs (denied) adds nothing. Each row opens the contract's Payments page, whose To-do tab holds the form.
 */
export async function loadPaymentGroups(
  handle: string,
  locale: DashboardLocale,
  contracts: readonly HomeSiteContract[],
): Promise<HomeGroup[]> {
  const copy = roleHomeCopy[locale].payments;
  const picked = contracts.slice(0, CONTRACT_CAP);
  if (picked.length === 0) return [];

  const kinds: Kind[] = ["qs", "re", "owner"];
  const reads = await Promise.all(
    picked.flatMap((contract) =>
      kinds.map(async (kind) => ({ kind, contract, result: await READ[kind](handle, contract.contractId) })),
    ),
  );

  const items = new Map<Kind, HomeItem[]>();
  let failed = false;
  for (const { kind, contract, result } of reads) {
    if (result.status === "unavailable") failed = true;
    if (!Array.isArray(result.items)) continue;
    for (const claim of result.items) {
      const row: HomeItem = {
        id: `${kind}:${claim.claimId}`,
        title: interpolate(copy.item, { lines: String(claim.lines.length) }),
        context: interpolate(copy.context, {
          project: contract.projectLabel,
          date: whenText(claim.submittedAt, locale),
        }),
        href: `/dashboard/projects/${encodeURIComponent(contract.projectId)}/contracts/${encodeURIComponent(contract.contractId)}/payments`,
        status: "in-review",
        due: null,
      };
      items.set(kind, [...(items.get(kind) ?? []), row]);
    }
  }

  const groups: HomeGroup[] = kinds
    .filter((kind) => items.has(kind))
    .map((kind) => ({ id: `payments-${kind}`, title: copy[kind], items: items.get(kind) ?? [] }));
  if (failed && groups.length === 0) groups.push({ id: "payments", title: copy.owner, items: [], unavailable: true });
  return groups;
}
