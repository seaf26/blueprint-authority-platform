import { MAX_PAPER_BYTES } from "@/lib/company/equipment";
import { isUuid, sessionFilesCommand } from "@/server/onboarding/route-helpers";

/** "A machine has stopped" (spec 376): the machine with a photo, a voice note or a few words. The API decides who may. */
export async function POST(request: Request) {
  return sessionFilesCommand(
    request,
    "/api/v1/company/equipment-breakdowns",
    { photo: { most: 1 }, voice: { most: 1 } },
    MAX_PAPER_BYTES,
    {
      id: isUuid,
      machine_id: isUuid,
      contract_id: (value) => value === "" || isUuid(value),
      note: (value) => value.length <= 500,
      saved_at: (value) => value === "" || /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?Z$/.test(value),
    },
  );
}
