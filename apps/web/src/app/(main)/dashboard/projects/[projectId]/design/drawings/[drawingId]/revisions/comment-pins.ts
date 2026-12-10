import type { DesignComment } from "@/server/auth/dashboard-data.mjs";

// Owner, 10 Dec 2026: pins are reviewers' comments placed on the drawing. A pinned comment carries the drawing
// viewer's own point; the review list and the drawing share one numbering (C1, C2, ...) per revision, oldest first.

export type CommentPin = {
  id: string;
  label: string;
  x: number;
  y: number;
  z: number;
  classification: "major" | "minor";
};

export const COMMENT_PIN_EVENT = "ba:design-comment-pin-select";

export function commentPinsFor(comments: DesignComment[], revisionId: string, labelTemplate: string): CommentPin[] {
  return comments
    .filter((comment) => comment.revisionId === revisionId && comment.anchor)
    .sort((a, b) => a.recordedAt.localeCompare(b.recordedAt) || a.id.localeCompare(b.id))
    .map((comment, index) => {
      const anchor = comment.anchor as { x: number; y: number; z: number };
      return {
        id: comment.id,
        label: labelTemplate.replace("{number}", String(index + 1)),
        x: anchor.x,
        y: anchor.y,
        z: anchor.z,
        classification: comment.classification,
      };
    });
}
