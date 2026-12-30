import { NextResponse } from "next/server";

import { isUuid, sessionCommand } from "@/server/onboarding/route-helpers";
import { supplierFields } from "@/server/purchasing-fields";

type Context = { params: Promise<{ supplierId: string }> };

/** Change a supplier, or stop using it (spec 364, version-checked). */
export async function PUT(request: Request, { params }: Context) {
  const { supplierId } = await params;
  if (!isUuid(supplierId)) return NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
  return sessionCommand(request, `/api/v1/company/purchasing/suppliers/${supplierId}`, supplierFields, "PUT");
}
