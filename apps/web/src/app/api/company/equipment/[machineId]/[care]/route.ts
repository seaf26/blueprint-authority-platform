import { NextResponse } from "next/server";

import { MAX_PAPER_BYTES } from "@/lib/company/equipment";
import { MAX_SERVICE_PHOTOS } from "@/lib/company/equipment-care";
import { isObject, isUuid, sessionCommand, sessionFilesCommand } from "@/server/onboarding/route-helpers";

type Context = { params: Promise<{ machineId: string; care: string }> };

const notFound = () => NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
const version = { check: Number.isSafeInteger };

/** The service plan of a machine (spec 376). */
export async function PUT(request: Request, { params }: Context) {
  const { machineId, care } = await params;
  if (!isUuid(machineId) || care !== "service-plan") return notFound();
  const path = `/api/v1/company/equipment/${machineId}/service-plan`;
  return sessionCommand(request, path, { recordVersion: version, plan: { check: isObject } }, "PUT");
}

/** An hour-meter reading, a planned day, or the work that was done with its photos (spec 376). */
export async function POST(request: Request, { params }: Context) {
  const { machineId, care } = await params;
  if (!isUuid(machineId)) return notFound();
  const path = `/api/v1/company/equipment/${machineId}/${care}`;
  if (care === "meter-readings") {
    return sessionCommand(request, path, { recordVersion: version, reading: { check: isObject } });
  }
  if (care === "services") {
    return sessionCommand(request, path, { recordVersion: version, service: { check: isObject } });
  }
  if (care !== "service-records") return notFound();
  return sessionFilesCommand(request, path, { "photos[]": { most: MAX_SERVICE_PHOTOS } }, MAX_PAPER_BYTES, {
    service_id: (value) => value === "" || isUuid(value),
    record_version: (value) => /^\d{1,9}$/.test(value),
    done_on: (value) => /^\d{4}-\d{2}-\d{2}$/.test(value),
    done_by: (value) => value.length <= 160,
    work: (value) => value.trim() !== "" && value.length <= 1000,
    parts_note: (value) => value.length <= 500,
    hour_meter: (value) => /^(\d{1,7}(\.\d)?)?$/.test(value),
  });
}
