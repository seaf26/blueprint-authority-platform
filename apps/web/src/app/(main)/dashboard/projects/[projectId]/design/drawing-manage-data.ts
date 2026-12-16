// Owner decision 16 Dec 2026: reads the drawing edit/delete answers from the API. Plain functions, so the
// server pages can call them; the client parts only import the types.

export type DrawingManageView = {
  drawingNumber: string;
  title: string;
  drawingType: string;
  scale: string | null;
  sheetSize: string | null;
  recordVersion: number;
  canEdit: boolean;
  canRequestRemoval: boolean;
  canDecideRemoval: boolean;
  lockReason: "approved" | "frozen" | "transmitted" | "removed" | null;
  removalRequestedBy: string | null;
};

function requestedBy(request: { requested_by_label?: unknown } | null | undefined): string | null {
  if (!request) return null;
  return typeof request.requested_by_label === "string" ? request.requested_by_label : "—";
}

/** Reads the API's manage answer; anything unexpected shows no buttons. */
export function parseDrawingManageView(data: unknown): DrawingManageView | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  if (
    typeof d.drawing_number !== "string" ||
    typeof d.title !== "string" ||
    typeof d.drawing_type !== "string" ||
    !Number.isSafeInteger(d.record_version)
  ) {
    return null;
  }
  const lock = d.lock_reason;
  const request = d.removal_request as { requested_by_label?: unknown } | null | undefined;
  return {
    drawingNumber: d.drawing_number,
    title: d.title,
    drawingType: d.drawing_type,
    scale: typeof d.scale === "string" ? d.scale : null,
    sheetSize: typeof d.sheet_size === "string" ? d.sheet_size : null,
    recordVersion: d.record_version as number,
    canEdit: d.can_edit === true,
    canRequestRemoval: d.can_request_removal === true,
    canDecideRemoval: d.can_decide_removal === true,
    lockReason: lock === "approved" || lock === "frozen" || lock === "transmitted" || lock === "removed" ? lock : null,
    removalRequestedBy: requestedBy(request),
  };
}

export type RemovalRequest = {
  id: string;
  drawingNumber: string;
  title: string;
  recordVersion: number;
  requestedBy: string;
  reason: string;
  canDecide: boolean;
};

export function parseRemovalRequests(data: unknown): RemovalRequest[] {
  const list = (data as { requests?: unknown } | null)?.requests;
  if (!Array.isArray(list)) return [];
  const items: RemovalRequest[] = [];
  for (const raw of list) {
    const d = raw as Record<string, unknown>;
    const request = d.removal_request as { requested_by_label?: unknown; reason?: unknown } | null;
    if (
      typeof d.id !== "string" ||
      typeof d.drawing_number !== "string" ||
      !Number.isSafeInteger(d.record_version) ||
      !request
    )
      continue;
    items.push({
      id: d.id,
      drawingNumber: d.drawing_number,
      title: typeof d.title === "string" ? d.title : "",
      recordVersion: d.record_version as number,
      requestedBy: typeof request.requested_by_label === "string" ? request.requested_by_label : "—",
      reason: typeof request.reason === "string" ? request.reason : "",
      canDecide: d.can_decide_removal === true,
    });
  }
  return items;
}
