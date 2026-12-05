// Read-only summaries for the Drawings page. Every figure comes from records the viewer can already read:
// the tender-readiness record, the drawing register, each drawing's revisions and the visible comments.

/** The newest revision of a drawing that nothing has superseded, or null when none exists yet. */
export function latestRevision(revisions) {
  if (!Array.isArray(revisions) || revisions.length === 0) return null;
  const current = revisions.filter((revision) => revision.supersededBy === null);
  const pool = current.length > 0 ? current : revisions;
  return pool.reduce((latest, revision) => {
    if (revision.businessVersion !== latest.businessVersion) {
      return revision.businessVersion > latest.businessVersion ? revision : latest;
    }
    return String(revision.createdAt) > String(latest.createdAt) ? revision : latest;
  });
}

/** Drawings named as freeze blockers in the readiness record, keyed by drawing ID. */
export function freezeBlockersByDrawing(readiness) {
  const byDrawing = new Map();
  for (const entry of readiness?.blockers ?? []) {
    for (const reason of entry.reasons ?? []) {
      for (const blocker of reason.blockers ?? []) {
        const current = byDrawing.get(blocker.drawingId) ?? { notApproved: false, openMajorComments: 0 };
        if (blocker.type === "drawing-not-approved") current.notApproved = true;
        else if (blocker.type === "major-comment-not-closed") current.openMajorComments += 1;
        byDrawing.set(blocker.drawingId, current);
      }
    }
  }
  return byDrawing;
}

/** Drawing IDs whose revision is pinned in a discipline's freeze record. */
export function frozenDrawingIds(readiness) {
  const ids = new Set();
  for (const ref of readiness?.freezeRefs ?? []) {
    for (const revision of ref.includedRevisions ?? []) ids.add(revision.drawingId);
  }
  return ids;
}

/** Visible comments per drawing: open major, open minor and closed. Only "closed" counts as closed. */
export function commentCountsByDrawing(comments) {
  const byDrawing = new Map();
  for (const comment of comments ?? []) {
    const current = byDrawing.get(comment.drawingId) ?? { majorOpen: 0, minorOpen: 0, closed: 0 };
    if (comment.state === "closed") current.closed += 1;
    else if (comment.classification === "major") current.majorOpen += 1;
    else current.minorOpen += 1;
    byDrawing.set(comment.drawingId, current);
  }
  return byDrawing;
}

/** First blocker to point the reader at: a drawing or comment if one is named, otherwise the discipline. */
export function firstGateBlocker(readiness) {
  for (const entry of readiness?.blockers ?? []) {
    for (const reason of entry.reasons ?? []) {
      const blocker = reason.blockers?.[0];
      if (blocker) return { discipline: entry.discipline, reason: reason.type, drawingNumber: blocker.drawingNumber, blockerType: blocker.type };
    }
  }
  const entry = readiness?.blockers?.[0];
  if (entry) return { discipline: entry.discipline, reason: entry.reasons?.[0]?.type ?? null, drawingNumber: null, blockerType: null };
  return null;
}
