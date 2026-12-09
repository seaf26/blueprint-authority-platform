import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { parseProjectReach, projectEntryHref, roleReachedFromGrants } from "../src/navigation/sidebar/project-reach.mjs";

// Owner decision 2026-12-09: "My projects" and the picker list projects reached only through a tender or contract role;
// they open on that contract or tender, never on the project page.
const root = new URL("../src/", import.meta.url);
const source = (path) => readFile(new URL(path, root), "utf8");

const project = "ea58c72a-1f48-4d41-8c11-24e156fe1f99";
const contract = "bb89e6ae-66b1-4e53-9572-fd98b1b64896";
const tender = "09473686-f5c2-4779-8335-677c672ce0a8";
const grant = (kind, permissionIds = []) => ({
  permissionIds,
  scope: { kind, projectId: project, tenderId: kind === "tender" ? tender : null, contractId: kind === "contract" ? contract : null },
});

test("reach from the API: missing means project-wide, malformed is refused", () => {
  assert.deepEqual(parseProjectReach(undefined), { kind: "project" });
  assert.deepEqual(parseProjectReach({ kind: "contract", contract_id: contract }), { kind: "contract", contractId: contract });
  assert.deepEqual(parseProjectReach({ kind: "tender", tender_id: tender }), { kind: "tender", tenderId: tender });
  assert.equal(parseProjectReach({ kind: "contract" }), null);
  assert.equal(parseProjectReach({ kind: "other" }), null);
  assert.equal(parseProjectReach(null), null);
});

test("each project opens on a page the role can open", () => {
  assert.equal(projectEntryHref(project, { kind: "project" }), `/dashboard/projects/${project}`);
  assert.equal(
    projectEntryHref(project, { kind: "contract", contractId: contract }, [grant("contract", ["contract.read"])]),
    `/dashboard/projects/${project}/contracts/${contract}`,
  );
  // Site roles without contract.read go to the Site page of that contract.
  assert.equal(
    projectEntryHref(project, { kind: "contract", contractId: contract }, [grant("contract", ["site.inspection.request"])]),
    `/dashboard/site?contractId=${contract}&projectId=${project}`,
  );
  assert.equal(projectEntryHref(project, { kind: "tender", tenderId: tender }), `/dashboard/tenders/${tender}/status?projectId=${project}`);
});

test("an older server's list is completed from tender and contract grants, contract first, no duplicates", () => {
  assert.deepEqual(roleReachedFromGrants([grant("tender"), grant("contract")], []), [
    { projectId: project, reach: { kind: "contract", contractId: contract } },
  ]);
  assert.deepEqual(roleReachedFromGrants([grant("tender")], [project]), []);
  assert.deepEqual(roleReachedFromGrants([{ scope: { kind: "company", projectId: null } }], []), []);
});

test("the picker, My projects and the list parser use the reach", async () => {
  const [layout, picker, myProjects, parser, listed, items] = await Promise.all([
    source("app/(main)/dashboard/layout.tsx"),
    source("app/(main)/dashboard/_components/header/project-context-switcher.tsx"),
    source("app/(main)/dashboard/default/page.tsx"),
    source("server/auth/dashboard-data.mjs"),
    source("server/auth/listed-projects.ts"),
    source("navigation/sidebar/sidebar-items.ts"),
  ]);
  // The tender page carries the project in its query, so the chosen project stays selected there.
  assert.match(items, /if \(search && \(SITE_PATH\.test\(pathname\) \|\| TENDER_PATH\.test\(pathname\)\)\) \{/);
  assert.match(layout, /await listedProjects\(sessionHandle, permittedProjectList\.projects/);
  assert.match(layout, /projects=\{pickerProjects\}/);
  assert.match(picker, /<Link href=\{project\.href\} prefetch=\{false\}>/);
  assert.match(myProjects, /if \(project\.reach\.kind !== "project"\) return \{ project, readiness: null, contracts: null, metrics: null \};/);
  assert.match(parser, /const reach = parseProjectReach\(item\.reach\);\s*if \(reach === null\) return null;/);
  assert.match(listed, /roleReachedFromGrants\(grants/);
  // Older server: a tender-only project stays only while the tender is open, so losing bidders lose it after the award.
  assert.match(listed, /reach\.kind !== "tender" \|\| \(await tenderIsOpen\(handle, reach\.tenderId\)\)/);
  assert.match(listed, /if \(workspace\.audience === "owner"\) return true;/);
  assert.match(listed, /workspace\.stage === "published" && Date\.parse\(workspace\.bidDeadline\) > Date\.now\(\)/);
});
