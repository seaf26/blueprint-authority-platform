import {
  parseRememberedWorkContext,
  REMEMBERED_WORK_CONTEXT_COOKIE,
  rememberWorkContext,
  serializeRememberedWorkContext,
  soleContractOf,
} from "../src/navigation/sidebar/remembered-work-context.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// Owner report 2026-12-09: "when I switch between tabs the project I select got removed".
const root = new URL("../src/", import.meta.url);
const source = (path) => readFile(new URL(path, root), "utf8");

const account = "acct-nile-admin";
const nileTower = "1c9ada8a-f4f2-41ac-8493-3906c6f88e1c";
const nileGardens = "2d0beb9b-05a3-42bd-95a4-4a17d7f99f2d";
const contractA = "3e1cfcac-16b4-43ce-a6b5-5b28e8000a3e";

test("the chosen project stays chosen on pages whose address names no project", () => {
  const chosen = rememberWorkContext({}, { projectId: nileTower });
  assert.deepEqual(chosen, { projectId: nileTower });
  // Site forms, Billing, Company profile … carry no project in the address.
  assert.deepEqual(rememberWorkContext(chosen, {}), { projectId: nileTower });
});

test("opening a contract remembers it; opening the same project keeps it; another project forgets it", () => {
  const inContract = rememberWorkContext({ projectId: nileTower }, { projectId: nileTower, contractId: contractA });
  assert.deepEqual(inContract, { projectId: nileTower, contractId: contractA });
  assert.deepEqual(rememberWorkContext(inContract, {}), inContract);
  assert.deepEqual(rememberWorkContext(inContract, { projectId: nileTower }), inContract);
  assert.deepEqual(rememberWorkContext(inContract, { projectId: nileGardens }), { projectId: nileGardens });
});

test("the remembered choice survives a reload, but only for the same account and a project it can still see", () => {
  const saved = serializeRememberedWorkContext(account, { projectId: nileTower, contractId: contractA });
  assert.deepEqual(parseRememberedWorkContext(saved, account, [nileTower, nileGardens]), {
    projectId: nileTower,
    contractId: contractA,
  });
  // A list that is not complete cannot rule the project out; the pages still check access themselves.
  assert.deepEqual(parseRememberedWorkContext(saved, account, null), { projectId: nileTower, contractId: contractA });
  assert.deepEqual(parseRememberedWorkContext(saved, "another-account", [nileTower]), {});
  assert.deepEqual(parseRememberedWorkContext(saved, account, [nileGardens]), {});
  assert.deepEqual(parseRememberedWorkContext("not json", account, null), {});
  assert.deepEqual(parseRememberedWorkContext(undefined, account, null), {});
  assert.deepEqual(
    parseRememberedWorkContext(serializeRememberedWorkContext(account, { projectId: "../etc" }), account, null),
    {},
  );
  assert.equal(REMEMBERED_WORK_CONTEXT_COOKIE, "ba_work_context");
});

test("the header picker and the sidebar both read the remembered choice", async () => {
  const [layout, provider, picker, sidebar, items] = await Promise.all([
    source("app/(main)/dashboard/layout.tsx"),
    source("app/(main)/dashboard/_components/work-context.tsx"),
    source("app/(main)/dashboard/_components/header/project-context-switcher.tsx"),
    source("app/(main)/dashboard/_components/sidebar/app-sidebar.tsx"),
    source("navigation/sidebar/sidebar-items.ts"),
  ]);
  assert.match(
    layout,
    /parseRememberedWorkContext\(\s*cookieStore\.get\(REMEMBERED_WORK_CONTEXT_COOKIE\)\?\.value,\s*account\.customer\.id/,
  );
  assert.match(layout, /<WorkContextProvider accountId=\{account\.customer\.id\} initial=\{rememberedWork\}>/);
  assert.match(provider, /rememberWorkContext\(remembered, fromAddress\)/);
  assert.match(provider, /document\.cookie = `\$\{REMEMBERED_WORK_CONTEXT_COOKIE\}=/);
  assert.match(picker, /useWorkContext\(\)\.projectId/);
  assert.doesNotMatch(picker, /usePathname/);
  assert.match(sidebar, /const context = useWorkContext\(\);/);
  // Site links take the chosen project along even before a contract is open.
  assert.match(items, /\$\{link\.url\}\?projectId=\$\{encodeURIComponent\(context\.projectId\)\}/);
  assert.match(items, /\/dashboard\/site\?projectId=\$\{encodeURIComponent\(context\.projectId\)\}/);
});

// Owner report 2026-12-09: after signing in and choosing a project, Team chat would not open.
test("choosing a project with one contract opens that contract, so Team chat and Payments work at once", () => {
  const contractB = "4f2d0dbd-27c5-44df-b7c6-6c39f9111b4f";
  assert.equal(soleContractOf([{ id: contractA, state: "Draft" }]), contractA);
  assert.equal(
    soleContractOf([
      { id: contractA, state: "Closed" },
      { id: contractB, state: "Active" },
    ]),
    contractB,
  );
  // Several active contracts: the person picks one; none at all: nothing to open.
  assert.equal(
    soleContractOf([
      { id: contractA, state: "Active" },
      { id: contractB, state: "Active" },
    ]),
    undefined,
  );
  assert.equal(soleContractOf([]), undefined);
  assert.equal(soleContractOf(null), undefined);
});

test("the project page chooses its sole contract only when no contract is chosen yet", async () => {
  const page = await source("app/(main)/dashboard/projects/[projectId]/page.tsx");
  assert.match(
    page,
    /<ChooseSoleContract projectId=\{result\.project\.id\} contractId=\{soleContractOf\(contractsResult\.contracts\)\}/,
  );
  const context = await source("app/(main)/dashboard/_components/work-context.tsx");
  assert.match(context, /current\.projectId !== projectId \|\| current\.contractId\) return;/);
});
