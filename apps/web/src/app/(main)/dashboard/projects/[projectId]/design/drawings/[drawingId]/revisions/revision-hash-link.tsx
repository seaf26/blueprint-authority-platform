"use client";

import { useEffect } from "react";

import { useRouter } from "next/navigation";

// Links across the app (review page, CEO decisions, comments, notifications) open a revision with
// ".../revisions#revision-<id>". The drawing workspace shows one revision at a time, chosen by "?revision=",
// so an anchor that names another revision of this drawing switches the workspace to it.
export function RevisionHashLink({
  basePath,
  selectedId,
  revisionIds,
}: {
  basePath: string;
  selectedId: string;
  revisionIds: string[];
}) {
  const router = useRouter();
  useEffect(() => {
    const match = /^#revision-(.+)$/.exec(window.location.hash);
    if (!match) return;
    const wanted = decodeURIComponent(match[1]);
    if (wanted === selectedId || !revisionIds.includes(wanted)) return;
    const joiner = basePath.includes("?") ? "&" : "?";
    router.replace(`${basePath}${joiner}revision=${encodeURIComponent(wanted)}${window.location.hash}`, {
      scroll: false,
    });
  }, [basePath, selectedId, revisionIds, router]);
  return null;
}
