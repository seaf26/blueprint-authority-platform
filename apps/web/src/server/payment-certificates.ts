import "server-only";

import type {
  CertificateCalculation,
  CertificateHeading,
  CertificateSummary,
} from "@/lib/payment-certificate-rows.mjs";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

export type PaymentCertificates = CertificateHeading & { items: CertificateSummary[] };
export type PaymentCertificate = CertificateHeading & {
  certificate: CertificateSummary & { calculation: CertificateCalculation | null };
};
type Read<T> = { status: "ready"; data: T } | { status: "unauthenticated" | "inaccessible" | "unavailable" };

async function read<T>(handle: string, path: string): Promise<Read<T>> {
  const result = await onboardingSessionRequest(handle, "GET", path);
  if (result.status === "ok") return { status: "ready", data: result.data as T };
  if (result.status === "unauthenticated") return { status: "unauthenticated" };
  return {
    status: result.status === "failed" && [403, 404].includes(result.httpStatus) ? "inaccessible" : "unavailable",
  };
}

/** The certificates of one contract with the reader's own session; amounts are there only when their role sees them. */
export const paymentCertificates = (handle: string, contractId: string) =>
  read<PaymentCertificates>(handle, `/api/v1/contracts/${encodeURIComponent(contractId)}/payment-certificates`);

export const paymentCertificate = (handle: string, contractId: string, claimId: string) =>
  read<PaymentCertificate>(
    handle,
    `/api/v1/contracts/${encodeURIComponent(contractId)}/payment-certificates/${encodeURIComponent(claimId)}`,
  );
