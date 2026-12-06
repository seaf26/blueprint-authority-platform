import { NextResponse } from "next/server";

import { sessionCommand, UUID } from "@/server/onboarding/route-helpers";

const TYPES = [
  "residential",
  "commercial",
  "mixed-use",
  "hospitality",
  "healthcare",
  "education",
  "industrial",
  "infrastructure",
  "other",
];
const isArea = (value: unknown) =>
  value === null || (typeof value === "number" && Number.isFinite(value) && value > 0 && value <= 100_000_000);

/** Saves the Stitch M1 project profile. The API checks who may change it and every value again. */
export async function PUT(request: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  if (!UUID.test(projectId)) return NextResponse.json({ status: "invalid" }, { status: 404 });
  return sessionCommand(
    request,
    `/api/v1/projects/${projectId}/profile`,
    {
      expected_profile_version: { check: (value) => Number.isSafeInteger(value) && (value as number) >= 1 },
      project_type: { check: (value) => value === null || (typeof value === "string" && TYPES.includes(value)) },
      location: {
        check: (value) => value === null || (typeof value === "string" && value.length >= 1 && value.length <= 200),
      },
      budget: {
        check: (value) => {
          if (value === null) return true;
          if (typeof value !== "object" || Array.isArray(value)) return false;
          const budget = value as Record<string, unknown>;
          return (
            Object.keys(budget).join(",") === "amount_minor,currency" &&
            Number.isSafeInteger(budget.amount_minor) &&
            (budget.amount_minor as number) >= 0 &&
            typeof budget.currency === "string" &&
            /^[A-Z]{3}$/.test(budget.currency)
          );
        },
      },
      site_area_m2: { check: isArea },
      gfa_m2: { check: isArea },
    },
    "PUT",
  );
}
