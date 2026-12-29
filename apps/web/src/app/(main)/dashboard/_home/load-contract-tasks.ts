import type { ContractPayments } from "@/lib/contract-payments.mjs";
import { type DashboardLocale, interpolate } from "@/lib/i18n/dashboard-locale";
import { roleHomeCopy } from "@/lib/i18n/role-home-copy";
import type { VariationPayments } from "@/lib/payment-certificate-rows.mjs";
import type { PaymentRuleState } from "@/lib/payment-rule-changes.mjs";
import { myTenderRegistrations } from "@/server/auth/bff";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

import type { HomeGroup, HomeItem } from "../role-home.mjs";
import { FAN_OUT_PROJECTS, whenText } from "./load-shared";
import { type PaymentStepKind, paymentStepTasks } from "./payment-step-tasks.mjs";

/** Contracts read for Home; the same cap as the Site and payment tasks keeps Home quick. */
const CONTRACT_CAP = FAN_OUT_PROJECTS * 2;
/** Payment certificates checked for "to record", per contract. */
const PAYMENT_CAP = 6;

export type HomeContract = {
  readonly projectId: string;
  readonly projectLabel: string;
  readonly contractId: string;
  readonly state: string;
};

type Read = { ok: boolean; data: unknown };

async function read(handle: string, path: string): Promise<Read> {
  const result = await onboardingSessionRequest(handle, "GET", path);
  if (result.status === "ok") return { ok: true, data: result.data };
  // A record closed to this person (404/403) is simply not theirs; anything else is a failed read.
  return { ok: result.status === "failed" && (result.httpStatus === 404 || result.httpStatus === 403), data: null };
}

const record = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;

type Kind =
  | "sign"
  | "programme"
  | "record"
  | "award"
  | "rules"
  | "variationCheck"
  | "variationCertify"
  | "variationReturned"
  | "approve"
  | "receipt";
const ORDER: readonly Kind[] = [
  "award",
  "sign",
  "rules",
  "programme",
  "variationCheck",
  "variationCertify",
  "variationReturned",
  "approve",
  "record",
  "receipt",
];
/** Which list each newer payment step joins (spec 374). */
const STEP_GROUP: Record<PaymentStepKind, Kind> = {
  rules: "rules",
  variationCheck: "variationCheck",
  variationCertify: "variationCertify",
  variationApprove: "approve",
  variationReturned: "variationReturned",
  approveAdvance: "approve",
  approveRetention: "approve",
  recordPayment: "record",
  receipt: "receipt",
};

/**
 * UX plan step 2 (owner request 11 Dec 2026): contract work waiting on the person — a contract to sign (Owner CEO or
 * Contractor Director, all blockers cleared, not yet signed by them), a submitted programme to review (scheduler or
 * resident engineer), a payment certificate whose transfer they may record (owner finance), and for the contractor a
 * letter of award to accept or decline. Spec 374 adds the newer payment steps: rules to answer, variation claims,
 * advances and returned retention to approve or record, and transfers to confirm. Every read uses the person's own
 * access; what the API says they may do decides.
 */
export async function loadContractTaskGroups(
  handle: string,
  locale: DashboardLocale,
  contracts: readonly HomeContract[],
  contractor: boolean,
): Promise<HomeGroup[]> {
  // A contractor answers its letter of award; the tenders it registered for are where one can arrive.
  const registrations = contractor ? await myTenderRegistrations(handle) : null;
  const tenders =
    registrations?.status === "ready"
      ? registrations.registrations.map((registration) => ({
          tenderId: registration.tenderId,
          label: registration.packageNumber,
        }))
      : [];
  const copy = roleHomeCopy[locale].contractTasks;
  const picked = contracts.slice(0, CONTRACT_CAP);
  const found: { kind: Kind; item: HomeItem }[] = [];
  let failed = false;

  const contractPage = (contract: HomeContract, path = "") =>
    `/dashboard/projects/${encodeURIComponent(contract.projectId)}/contracts/${encodeURIComponent(contract.contractId)}${path}`;

  await Promise.all([
    ...picked.map(async (contract) => {
      const base = `/api/v1/contracts/${encodeURIComponent(contract.contractId)}`;
      if (contract.state === "Draft") {
        const draft = await read(handle, `${base}/draft`);
        failed ||= !draft.ok;
        const data = record(draft.data);
        const viewer = record(data?.viewer);
        const signatures = Array.isArray(data?.signatures) ? data.signatures : [];
        const blockers = Array.isArray(data?.signing_blockers) ? data.signing_blockers : null;
        const signer = viewer?.role === "owner-ceo" || viewer?.role === "contractor-director";
        const signed = signatures.some((signature) => {
          const row = record(signature);
          return row?.account_id === viewer?.account_id && row?.matches_current_content === true;
        });
        if (data?.state === "Draft" && signer && blockers?.length === 0 && !signed)
          found.push({
            kind: "sign",
            item: {
              id: `sign:${contract.contractId}`,
              title: contract.projectLabel,
              context: copy.signContext,
              href: contractPage(contract, "/draft"),
              status: "pending",
              due: null,
            },
          });
        return;
      }
      if (contract.state !== "Active") return;
      const [programme, history, payments, variations, rules] = await Promise.all([
        read(handle, `${base}/programme`),
        read(handle, `${base}/payment-ipc-status-history`),
        read(handle, `${base}/contract-payments`),
        read(handle, `${base}/payment-variations`),
        read(handle, `${base}/payment-rules`),
      ]);
      for (const task of paymentStepTasks({
        payments: payments.data as ContractPayments | null,
        variations: variations.data as VariationPayments | null,
        rules: rules.data as PaymentRuleState | null,
      }))
        found.push({
          kind: STEP_GROUP[task.kind],
          item: {
            id: `${task.kind}:${contract.contractId}:${task.id}`,
            title: contract.projectLabel,
            context: interpolate(copy.steps[task.kind], { date: whenText(task.at, locale) }),
            href: contractPage(contract, task.path),
            status: "pending",
            due: null,
          },
        });
      failed ||= !programme.ok && !history.ok;
      const plan = record(programme.data);
      if (plan?.programme_status === "Submitted" && record(plan.capabilities)?.can_review === true)
        found.push({
          kind: "programme",
          item: {
            id: `programme:${contract.contractId}`,
            title: contract.projectLabel,
            context: copy.programmeContext,
            href: contractPage(contract, "/programme"),
            status: "in-review",
            due: null,
          },
        });

      // Payment certificates approved and not yet fully paid; the position says whether this person records transfers.
      const items = Array.isArray(history.data) ? history.data : (record(history.data)?.items ?? []);
      const open = (Array.isArray(items) ? items : [])
        .map(record)
        .filter(
          (item) =>
            (item?.paymentStatus === "Unpaid" || item?.paymentStatus === "PartiallyPaid") &&
            record(item?.paymentAvailability)?.status === "Available",
        )
        .slice(0, PAYMENT_CAP);
      await Promise.all(
        open.map(async (item) => {
          const ipcVersionId = record(item?.ipcVersionRef)?.recordId;
          if (typeof ipcVersionId !== "string") return;
          const position = await read(
            handle,
            `${base}/ipc-versions/${encodeURIComponent(ipcVersionId)}/payment-position`,
          );
          if (record(position.data)?.canVerifyInstallment !== true) return;
          found.push({
            kind: "record",
            item: {
              id: `record:${ipcVersionId}`,
              title: contract.projectLabel,
              context: interpolate(copy.recordContext, { date: whenText(item?.issuedAt as string | null, locale) }),
              href: contractPage(contract, "/payments"),
              status: "pending",
              due: null,
            },
          });
        }),
      );
    }),
    ...tenders.slice(0, CONTRACT_CAP).map(async (tender) => {
      const letter = await read(handle, `/api/v1/tenders/${encodeURIComponent(tender.tenderId)}/letter-of-award`);
      if (record(letter.data)?.state !== "issued") return;
      found.push({
        kind: "award",
        item: {
          id: `award:${tender.tenderId}`,
          title: tender.label,
          context: interpolate(copy.awardContext, {
            date: whenText(record(letter.data)?.awarded_at as string | null, locale),
          }),
          href: `/dashboard/tenders/${encodeURIComponent(tender.tenderId)}/letter-of-award`,
          status: "pending",
          due: null,
        },
      });
    }),
  ]);

  const groups: HomeGroup[] = ORDER.filter((kind) => found.some((entry) => entry.kind === kind)).map((kind) => ({
    id: `contract-${kind}`,
    title: copy[kind],
    items: found.filter((entry) => entry.kind === kind).map((entry) => entry.item),
  }));
  if (failed && groups.length === 0 && picked.length > 0)
    groups.push({ id: "contract-tasks", title: copy.sign, items: [], unavailable: true });
  return groups;
}
