import "server-only";

import type { ContractorAnswers, EvaluatorAnswers, OwnerQuestions } from "@/lib/tender/prequal-questions";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

/** Pre-qualification questions (spec 345). Each read is null when this person cannot see it. */
async function read<T>(handle: string, path: string, valid: (data: T) => boolean): Promise<T | null> {
  const result = await onboardingSessionRequest(handle, "GET", path);
  const data = result.status === "ok" ? (result.data as T | null) : null;
  return data && valid(data) ? data : null;
}

export const ownerQuestions = (handle: string, tenderId: string) =>
  read<OwnerQuestions>(handle, `/api/v1/tenders/${tenderId}/prequalification/questions`, (data) =>
    Array.isArray(data.questions),
  );

export const contractorAnswers = (handle: string, tenderId: string) =>
  read<ContractorAnswers>(handle, `/api/v1/tenders/${tenderId}/prequalification/answers`, (data) =>
    Array.isArray(data.questions),
  );

export const evaluatorAnswers = (handle: string, tenderId: string) =>
  read<EvaluatorAnswers>(handle, `/api/v1/tenders/${tenderId}/prequalification/evaluation/answers`, (data) =>
    Array.isArray(data.contractors),
  );
