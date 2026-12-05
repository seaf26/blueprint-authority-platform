import type {
  DesignComment,
  ProjectDesignDrawingRevision,
  ProjectDesignTenderReadiness,
} from "@/server/auth/dashboard-data.mjs";

export function latestRevision(revisions: readonly ProjectDesignDrawingRevision[] | null | undefined): ProjectDesignDrawingRevision | null;

export function freezeBlockersByDrawing(
  readiness: ProjectDesignTenderReadiness | null,
): Map<string, { notApproved: boolean; openMajorComments: number }>;

export function frozenDrawingIds(readiness: ProjectDesignTenderReadiness | null): Set<string>;

export function commentCountsByDrawing(
  comments: readonly Pick<DesignComment, "drawingId" | "state" | "classification">[] | null | undefined,
): Map<string, { majorOpen: number; minorOpen: number; closed: number }>;

export function firstGateBlocker(readiness: ProjectDesignTenderReadiness | null): {
  discipline: ProjectDesignTenderReadiness["blockers"][number]["discipline"];
  reason: ProjectDesignTenderReadiness["blockers"][number]["reasons"][number]["type"] | null;
  drawingNumber: string | null;
  blockerType: "drawing-not-approved" | "major-comment-not-closed" | null;
} | null;
