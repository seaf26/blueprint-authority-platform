import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

import { parseDesignMetrics } from "../projects/[projectId]/design/design-metrics.mjs";
import { TIME_ZONE } from "./load-shared";

/**
 * One project's status at a glance for the owner's Home (owner report 2026-12-10: the CEO should see every project's
 * status without choosing a project first). Every figure is read with the viewer's own permissions; a figure they
 * cannot read stays null and the card says so, never zero.
 */
export type ProjectStatus = {
  readonly design: {
    readonly approvedPercent: number | null;
    readonly awaitingCeo: number;
    readonly openComments: number;
  } | null;
  readonly activeContracts: number | null;
  readonly payments: { readonly certificates: number; readonly paid: number } | null;
  readonly site: {
    readonly openNcrs: number;
    readonly lateNcrs: number;
    readonly openRfis: number | null;
    readonly openRisks: number | null;
    readonly highRisks: number | null;
  } | null;
  readonly firstTimePass: number | null;
};

type Json = Record<string, unknown>;

function record(value: unknown): Json | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : null;
}

function items(value: unknown, key = "items"): Json[] | null {
  const list = record(value)?.[key];
  return Array.isArray(list) ? list.flatMap((item) => (record(item) ? [item as Json] : [])) : null;
}

async function read(handle: string, path: string): Promise<unknown | null> {
  const result = await onboardingSessionRequest(handle, "GET", path);
  return result.status === "ok" ? result.data : null;
}

function cairoMonth(now: number): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    timeZone: TIME_ZONE,
  }).formatToParts(new Date(now));
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}`;
}

function sum(values: readonly (number | null)[]): number | null {
  const known = values.filter((value): value is number => value !== null);
  return known.length === 0 ? null : known.reduce((total, value) => total + value, 0);
}

/** Reads one contract's payments and site figures. */
async function contractStatus(handle: string, contractId: string, month: string, now: number) {
  const base = `/api/v1/contracts/${encodeURIComponent(contractId)}`;
  const [ipcs, ncrs, rfis, risks, quality] = await Promise.all([
    read(handle, `${base}/payment-ipc-status-history`),
    read(handle, `${base}/site/ncrs`),
    read(handle, `${base}/site/registers/rfis`),
    read(handle, `${base}/site/risks`),
    read(handle, `${base}/site/quality-report?month=${encodeURIComponent(month)}`),
  ]);
  const ipcItems = items(ipcs);
  const ncrItems = items(ncrs);
  const rfiItems = items(rfis);
  const riskItems = items(risks, "risks");
  const openNcrs = ncrItems?.filter((item) => item.state !== "closed") ?? null;
  const openRisks = riskItems?.filter((item) => item.status !== "closed") ?? null;
  const inspections = record(record(quality)?.inspections);
  const passRate = inspections?.firstTimePassRate;
  const submitted = inspections?.submitted;
  return {
    certificates: ipcItems ? ipcItems.length : null,
    paid: ipcItems ? ipcItems.filter((item) => item.paymentStatus === "Paid").length : null,
    // A further page of NCRs is not read here, so a long list shows as "at least" this many: still never zero.
    openNcrs: openNcrs ? openNcrs.length : null,
    lateNcrs: openNcrs
      ? openNcrs.filter((item) => typeof item.deadlineAt === "string" && Date.parse(item.deadlineAt) < now).length
      : null,
    openRfis: rfiItems ? rfiItems.filter((item) => item.state !== "answered" && item.state !== "closed").length : null,
    openRisks: openRisks ? openRisks.length : null,
    highRisks: openRisks ? openRisks.filter((item) => item.band === "high" || item.band === "extreme").length : null,
    passRate: typeof passRate === "number" && typeof submitted === "number" && submitted > 0 ? passRate : null,
  };
}

export async function loadProjectStatus(
  handle: string,
  projectId: string,
  contracts: readonly { id: string; state: string }[] | null,
  now: number,
): Promise<ProjectStatus> {
  const metricsData = await read(handle, `/api/v1/projects/${encodeURIComponent(projectId)}/design/metrics`);
  const metrics = parseDesignMetrics(metricsData);
  const totals = metrics && metrics.projectId === projectId ? metrics.totals : null;
  const active = contracts ? contracts.filter((contract) => contract.state === "Active") : null;
  const month = cairoMonth(now);
  const perContract = await Promise.all(
    (active ?? []).map((contract) => contractStatus(handle, contract.id, month, now)),
  );
  const certificates = sum(perContract.map((row) => row.certificates));
  const openNcrs = sum(perContract.map((row) => row.openNcrs));
  const rates = perContract.flatMap((row) => (row.passRate === null ? [] : [row.passRate]));
  return {
    design:
      totals && totals.drawings > 0
        ? {
            approvedPercent: totals.approvedPercent,
            awaitingCeo: totals.awaitingCeo,
            openComments: totals.openComments,
          }
        : null,
    activeContracts: active ? active.length : null,
    payments: certificates === null ? null : { certificates, paid: sum(perContract.map((row) => row.paid)) ?? 0 },
    site:
      openNcrs === null
        ? null
        : {
            openNcrs,
            lateNcrs: sum(perContract.map((row) => row.lateNcrs)) ?? 0,
            openRfis: sum(perContract.map((row) => row.openRfis)),
            openRisks: sum(perContract.map((row) => row.openRisks)),
            highRisks: sum(perContract.map((row) => row.highRisks)),
          },
    firstTimePass: rates.length === 0 ? null : Math.round(rates.reduce((a, b) => a + b, 0) / rates.length),
  };
}
