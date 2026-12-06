import "server-only";

import { projectDateInputValue } from "@/lib/i18n/project-date";
import { ipcPaymentPosition, paymentIpcStatusHistory } from "@/server/auth/bff";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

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
): Promise<{ status: "ready"; rows: PaymentRow[] } | { status: "unauthenticated" | "inaccessible" | "unavailable" }> {
  const history = await paymentIpcStatusHistory(handle, contractId);
  if (history.status === "unauthenticated") return { status: "unauthenticated" };
  if (history.status === "inaccessible" || history.status === "denied") return { status: "inaccessible" };
  if (history.status !== "ready" || !history.items) return { status: "unavailable" };
  const contractPath = `/api/v1/contracts/${encodeURIComponent(contractId)}`;
  const approved = await Promise.all(
    history.items.map(async (item) => {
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
    rows: paymentFigures({ approved, pending: [], today: projectDateInputValue(timeZone) }).rows,
  };
}
