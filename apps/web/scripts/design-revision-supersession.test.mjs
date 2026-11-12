import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../src/", import.meta.url);

test("Design revision supersession is explicit, scoped, retained, and localized", async () => {
  const [form, page, apiRoute, parser, bff, locale, apiService, repository, openapi, migration] = await Promise.all([
    readFile(new URL("app/(main)/dashboard/projects/[projectId]/design/drawings/[drawingId]/revisions/revision-reservation-form.tsx", root), "utf8"),
    readFile(new URL("app/(main)/dashboard/projects/[projectId]/design/drawings/[drawingId]/revisions/page.tsx", root), "utf8"),
    readFile(new URL("app/api/design/projects/[projectId]/drawings/[drawingId]/revisions/route.ts", root), "utf8"),
    readFile(new URL("server/auth/dashboard-data.mjs", root), "utf8"),
    readFile(new URL("server/auth/bff.ts", root), "utf8"),
    readFile(new URL("lib/i18n/dashboard-locale.ts", root), "utf8"),
    readFile(new URL("../../api/app/Modules/Design/Services/DesignDrawingRevisionService.php", import.meta.url), "utf8"),
    readFile(new URL("../../api/app/Modules/Design/Repositories/Eloquent/EloquentDesignDrawingRevisionRepository.php", import.meta.url), "utf8"),
    readFile(new URL("../../../contracts/openapi/phases/design.yaml", import.meta.url), "utf8"),
    readFile(new URL("../../api/database/migrations/2026_11_12_100000_add_design_revision_supersession.php", import.meta.url), "utf8"),
  ]);

  assert.match(form, /supersedes_revision_id/);
  assert.match(form, /import type \{ ProjectDesignDrawingRevision \} from "@\/server\/auth\/dashboard-data\.mjs"/);
  assert.match(form, /revisions: ProjectDesignDrawingRevision\[\]/);
  assert.match(form, /revision\.status !== "awaiting_evidence" && revision\.supersededBy === null && !reservedPredecessorIds\.has\(revision\.revisionId\)/);
  assert.match(page, /revision\.supersedesRevisionId/);
  assert.match(page, /revision\.supersededBy/);
  assert.match(apiRoute, /supersedes_revision_id/);
  assert.match(bff, /supersedes_revision_id: reservation\.supersedesRevisionId/);
  assert.match(parser, /supersedesRevisionId: item\.supersedes_revision_id/);
  assert.match(parser, /supersedes_revision_id === null/);
  assert.match(parser, /predecessor\.supersededBy\?\.revisionId !== revision\.revisionId/);
  assert.match(apiService, /lockUnsupersededRevisionForDrawing/);
  assert.match(apiService, /supersedesRevisionId === \$id/);
  assert.match(apiService, /use\s*\([^)]*\$fingerprint,\s*\$supersedesRevisionId\)/);
  assert.match(apiService, /supersedesRevisionId/);
  assert.match(repository, /where\('project_id', \$projectId\)[\s\S]*?where\('drawing_id', \$drawingId\)/);
  assert.match(repository, /where\('supersedes_revision_id', \$revisionId\)/);
  assert.match(openapi, /supersedes_revision_id/);
  assert.match(openapi, /superseded_by/);
  assert.match(migration, /design_drawing_revision_supersession_unique/);
  assert.match(locale, /supersedesRevision: "Revision being superseded \(optional\)"/);
  assert.match(locale, /supersedesRevision: "المراجعة السابقة \(اختياري\)"/);
  assert.match(locale, /superseded: "This revision already has a successor/);
  assert.match(locale, /superseded: "لهذه المراجعة بديل بالفعل/);
  assert.doesNotMatch(apiService, /orderByDesc\('recorded_at'\).*supersedes/);
});
