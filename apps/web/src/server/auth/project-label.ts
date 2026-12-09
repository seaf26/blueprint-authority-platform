import { permittedProjects } from "./bff";

/**
 * The project's name from the person's own project list. Used when the project's details record is not readable
 * for them (for example a design consultant), so pages that only need the name still open (page check 2026-12-09).
 */
export async function permittedProjectLabel(handle: string, projectId: string): Promise<string | null> {
  let cursor: string | null = null;
  for (let page = 0; page < 5; page++) {
    const result = await permittedProjects(handle, cursor);
    if (result.status !== "ready") return null;
    const match = result.projects.find((project) => project.id === projectId);
    if (match) return match.label;
    if (result.nextCursor === null) return null;
    cursor = result.nextCursor;
  }
  return null;
}
