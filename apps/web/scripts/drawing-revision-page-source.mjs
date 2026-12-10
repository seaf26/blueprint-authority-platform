import { readFile } from "node:fs/promises";

// The design drawing page (".../design/drawings/[drawingId]/revisions") was rebuilt as one workspace on 10 Dec 2026:
// page.tsx loads the data, drawing-workspace.tsx lays out the selected revision, workspace-parts.tsx holds the
// approval steps, revision list and review thread, and revision-hash-link.tsx opens "#revision-<id>" links.
// Source checks read all four together, so they hold wherever on the page the code lives.
const folder = new URL(
  "../src/app/(main)/dashboard/projects/[projectId]/design/drawings/[drawingId]/revisions/",
  import.meta.url,
);
const files = ["page.tsx", "drawing-workspace.tsx", "workspace-parts.tsx", "revision-hash-link.tsx"];

export async function readDrawingRevisionPage() {
  const sources = await Promise.all(files.map((file) => readFile(new URL(file, folder), "utf8")));
  return sources.join("\n");
}
