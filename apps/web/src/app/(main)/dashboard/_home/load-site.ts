import { type DashboardLocale, interpolate } from "@/lib/i18n/dashboard-locale";
import { roleHomeCopy } from "@/lib/i18n/role-home-copy";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

import type { HomeGroup } from "../role-home.mjs";
import { FAN_OUT_PROJECTS, whenText } from "./load-shared";
import {
  consultantSiteTasks,
  contractorSiteTasks,
  type SiteTask,
  type SiteTaskKind,
  staffSiteTasks,
} from "./site-today.mjs";

export type HomeSiteContract = {
  readonly projectId: string;
  readonly projectLabel: string;
  readonly contractId: string;
};

/** Contracts read for Home: enough for a busy site team, small enough to keep Home quick. */
const CONTRACT_CAP = FAN_OUT_PROJECTS * 2;

type ListRead = { ok: boolean; data: unknown };

async function read(handle: string, path: string): Promise<ListRead> {
  const result = await onboardingSessionRequest(handle, "GET", path);
  if (result.status === "ok") return { ok: true, data: result.data };
  // A list closed to this person (404/403) is simply not theirs; anything else is a failed read.
  return { ok: result.status === "failed" && (result.httpStatus === 404 || result.httpStatus === 403), data: null };
}

const ORDER: readonly SiteTaskKind[] = [
  "inspectionToSend",
  "inspectionNew",
  "inspectionMine",
  "inspectionReturned",
  "staffTask",
  "ncrAnswer",
  "rfiAnswer",
  "rfiRoute",
];

/**
 * Site work waiting on the person today (owner request 11 Dec 2026): inspection requests to take or carry out, RFIs to
 * route or answer, and for the contractor, requests sent back and NCRs to answer. Each Site list is read with the
 * person's own permissions, so a list they may not open adds nothing.
 */
export async function loadSiteGroups(
  handle: string,
  locale: DashboardLocale,
  now: number,
  side: "consultant" | "contractor",
  accountId: string,
  contracts: readonly HomeSiteContract[],
): Promise<HomeGroup[]> {
  const copy = roleHomeCopy[locale].site;
  const picked = contracts.slice(0, CONTRACT_CAP);
  if (picked.length === 0) return [];

  const perContract = await Promise.all(
    picked.map(async (contract) => {
      const base = `/api/v1/contracts/${encodeURIComponent(contract.contractId)}/site`;
      if (side === "consultant") {
        const [queue, routing, answers, staff, toSend] = await Promise.all([
          read(handle, `${base}/inspections/queue`),
          read(handle, `${base}/rfi-routing-options`),
          read(handle, `${base}/rfi-response-options`),
          read(handle, `${base}/staff-tasks`),
          read(handle, `${base}/inspections/to-send`),
        ]);
        return {
          contract,
          failed: !queue.ok && !routing.ok && !answers.ok && !staff.ok,
          tasks: [
            ...staffSiteTasks(
              { projectId: contract.projectId, contractId: contract.contractId, staff: staff.data },
              now,
            ),
            ...consultantSiteTasks(
              {
                projectId: contract.projectId,
                contractId: contract.contractId,
                accountId,
                queue: queue.data,
                routing: routing.data,
                answers: answers.data,
                toSend: toSend.data,
              },
              now,
            ),
          ],
        };
      }
      const [mine, ncrs, staff] = await Promise.all([
        read(handle, `${base}/my-inspection-requests`),
        read(handle, `${base}/ncrs`),
        read(handle, `${base}/staff-tasks`),
      ]);
      return {
        contract,
        failed: !mine.ok && !ncrs.ok && !staff.ok,
        tasks: [
          ...staffSiteTasks({ projectId: contract.projectId, contractId: contract.contractId, staff: staff.data }, now),
          ...contractorSiteTasks(
            { projectId: contract.projectId, contractId: contract.contractId, mine: mine.data, ncrs: ncrs.data },
            now,
          ),
        ],
      };
    }),
  );

  const byKind = new Map<SiteTaskKind, { task: SiteTask; projectLabel: string }[]>();
  for (const { contract, tasks } of perContract)
    for (const task of tasks)
      byKind.set(task.kind, [...(byKind.get(task.kind) ?? []), { task, projectLabel: contract.projectLabel }]);

  // Request numbers in the reader's own digits, like every other number on Home.
  const requestNumbers = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US", { useGrouping: false });
  const groups: HomeGroup[] = ORDER.filter((kind) => byKind.has(kind)).map((kind) => ({
    id: `site-${kind}`,
    title: copy[kind].title,
    items: (byKind.get(kind) ?? []).map(({ task, projectLabel }) => {
      const parts = [projectLabel];
      if (task.place) parts.push(task.kind === "staffTask" ? interpolate(copy.from, { name: task.place }) : task.place);
      if (task.due) parts.push(interpolate(copy.due, { date: whenText(task.due, locale) }));
      else if (task.since) parts.push(interpolate(copy.since, { date: whenText(task.since, locale) }));
      return {
        id: task.id,
        title:
          task.number === null
            ? task.title
            : interpolate(copy.numbered, { number: requestNumbers.format(task.number), title: task.title }),
        context: parts.join(" · "),
        href: task.href,
        status: task.status,
        due: task.due,
      };
    }),
  }));
  if (perContract.some((entry) => entry.failed) && groups.length === 0)
    groups.push({ id: "site", title: copy.inspectionNew.title, items: [], unavailable: true });
  return groups;
}
