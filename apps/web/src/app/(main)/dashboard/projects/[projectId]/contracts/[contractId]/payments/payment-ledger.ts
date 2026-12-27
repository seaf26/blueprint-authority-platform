import "server-only";

import { projectDateInputValue } from "@/lib/i18n/project-date";
import { ipcPaymentPosition, paymentIpcStatusHistory } from "@/server/auth/bff";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";
import { paymentCertificates } from "@/server/payment-certificates";

import type { AccountingCertificateInput } from "./payment-accounting.mjs";
import { type PaymentRow, paymentFigures } from "./payment-figures.mjs";

/**
 * The Owner-approved certificate ledger the Payments page shows, read with the caller's own session: the approved
 * certificate history, each certificate's verified payment position and its payment due date. "inaccessible" when
 * the caller cannot read the history (the page then shows no ledger either).
 */
export async function approvedPaymentLedger(
  handle: string,
  contractId: string,
  timeZone: string,
): Promise<
  | { status: "ready"; rows: PaymentRow[]; certificates: AccountingCertificateInput[] }
  | { status: "unauthenticated" | "inaccessible" | "unavailable" }
> {
  const [history, certificates] = await Promise.all([
    paymentIpcStatusHistory(handle, contractId),
    paymentCertificates(handle, contractId),
  ]);
  if (history.status === "unauthenticated") return { status: "unauthenticated" };
  if (history.status === "inaccessible" || history.status === "denied") return { status: "inaccessible" };
  if (history.status !== "ready" || !history.items) return { status: "unavailable" };
  // Spec 363, section 10: roles that see only the stage of a certificate get no money file, and an unknown answer is not a yes.
  if (certificates.status !== "ready") return { status: certificates.status };
  if (!certificates.data.sees_amounts) return { status: "inaccessible" };
  const nothingToPay = new Set(
    certificates.data.items.filter((item) => item.stage === "nothing-to-pay").map((item) => item.claim_id),
  );
  const contractPath = `/api/v1/contracts/${encodeURIComponent(contractId)}`;
  const approved = await Promise.all(
    history.items.filter((item) => !nothingToPay.has(item.ipcVersionRef.recordId)).map(async (item) => {
      const ipcId = item.ipcVersionRef.recordId;
      const [position, due] = await Promise.all([
        ipcPaymentPosition(handle, contractId, ipcId),
        onboardingSessionRequest(
          handle,
          "GET",
          `${contractPath}/ipc-versions/${encodeURIComponent(ipcId)}/payment-due-date`,
        ),
      ]);
      const dueDate =
        due.status === "ok" ? (due.data as { payment_due_date?: unknown } | null)?.payment_due_date : null;
      return {
        ipcId,
        issuedAt: item.issuedAt,
        paymentStatus: item.paymentStatus,
        position: position.status === "ready" && position.position ? position.position : null,
        dueDate: typeof dueDate === "string" ? dueDate : null,
      };
    }),
  );
  return {
    status: "ready",
    // The same certificates with their verified payments, for the accounting file.
    certificates: approved.map(({ ipcId, issuedAt, position }) => ({ ipcId, issuedAt, position })),
    rows: paymentFigures({ approved, pending: [], today: projectDateInputValue(timeZone) }).rows,
  };
}
