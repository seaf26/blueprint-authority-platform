import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const projectList = new URL("../src/app/(main)/dashboard/default/page.tsx", import.meta.url);
const projectOverview = new URL("../src/app/(main)/dashboard/projects/[projectId]/page.tsx", import.meta.url);

test("each permitted project card links its title and action to the scoped project overview", async () => {
  const source = await readFile(projectList, "utf8");
  const destinationCount = source.match(/`\/dashboard\/projects\/\$\{encodeURIComponent\(project\.id\)\}\$\{scopeQuery\}`/g)?.length ?? 0;

  assert.equal(destinationCount, 2);
  assert.match(source, /<Link[\s\S]*?href=\{`\/dashboard\/projects\/\$\{encodeURIComponent\(project\.id\)\}\$\{scopeQuery\}`\}[\s\S]*?>\s*\{project\.label\}/);
  assert.match(source, /<Button asChild size="sm" variant="outline">\s*<Link href=\{`\/dashboard\/projects\/\$\{encodeURIComponent\(project\.id\)\}\$\{scopeQuery\}`\}>\s*\{copy\.open\}/);
  assert.match(source, /<summary className="text-muted-foreground w-fit cursor-pointer">\{copy\.projectIdentifier\}<\/summary>/);
  assert.match(source, /<bdi[^>]*dir="ltr">\{project\.id\}<\/bdi>/);
  assert.doesNotMatch(source, /<p className="text-muted-foreground truncate text-xs" dir="ltr">\{project\.id\}<\/p>/);
});

test("project overview resolves live permitted project and contract details", async () => {
  const source = await readFile(projectOverview, "utf8");
  assert.match(source, /permittedProjectDetails\(handle, projectId, selectors\)/);
  assert.match(source, /projectContracts\(handle, projectId\)/);
  assert.match(source, /result\.status === "inaccessible"/);
});
