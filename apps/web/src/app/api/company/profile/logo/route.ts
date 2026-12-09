import { sessionMultipartCommand } from "@/server/onboarding/route-helpers";

/** Company administrators replace the company logo: one PNG, JPEG or WebP image of 512 KB or less. */
export async function POST(request: Request) {
  return sessionMultipartCommand(request, "/api/v1/company/profile/logo", "logo", 524288, {
    record_version: (value) => /^\d{1,9}$/.test(value),
  });
}
