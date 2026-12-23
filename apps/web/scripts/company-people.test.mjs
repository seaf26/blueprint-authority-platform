import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../src/", import.meta.url));
const source = (path) => readFile(join(root, path), "utf8");
const people = "app/(main)/dashboard/company/people/";

async function files(folder) {
  const entries = await readdir(join(root, folder), { recursive: true, withFileTypes: true });
  return Promise.all(
    entries
      .filter((entry) => entry.isFile())
      .map(async (entry) => readFile(join(entry.parentPath, entry.name), "utf8")),
  );
}

test("spec 368: no HR form is kept on the device with the half-written forms", async () => {
  let forms = 0;
  for (const text of await files(people)) {
    for (const [form] of text.matchAll(/<form\b[\s\S]*?onSubmit/g)) {
      forms += 1;
      assert.match(form, /data-no-draft=""/);
    }
  }
  assert.equal(forms, 2);
});

test("spec 368: staff records are never written to the device or handed to the AI", async () => {
  const all = [...(await files(people)), await source("lib/company/people.ts")].join("\n");
  assert.doesNotMatch(all, /localStorage|sessionStorage|indexedDB|caches\.|outbox/);
  assert.match(await source("lib/company/people.ts"), /cache: "no-store"/);
});

test("spec 368: the People page is in the menu only with the marker the layout adds", async () => {
  const items = await source("navigation/sidebar/sidebar-items.ts");
  assert.match(items, /id: "company-people"[\s\S]*?roleId: "company-people", permissionId: "company\.people\.open"/);
  const layout = await source("app/(main)/dashboard/layout.tsx");
  assert.match(layout, /people\?\.enabled === true \|\| people\?\.canSwitch === true/);
});

test("spec 368: opening a paper's file from another site is refused and the answer is never cached", async () => {
  const route = await source("app/api/company/people-papers/[paperId]/content/route.ts");
  assert.match(route, /sec-fetch-site"\) === "cross-site"/);
  assert.match(route, /onboardingSessionDownload/);
});

test("spec 368: every phrase exists in both languages", async () => {
  const copy = await source("lib/i18n/company-people-copy.ts");
  const [en, ar] = copy.split("const ar: CompanyPeopleCopy = {");
  const keys = (text) => [...text.matchAll(/^ {4}"?([a-z_-]+)"?: "/gm)].map(([, key]) => key).sort();
  assert.ok(keys(en).length > 20);
  assert.deepEqual(keys(ar), keys(en));
  assert.doesNotMatch(ar.split("export const")[0], /: "[A-Za-z][^\u0600-\u06ff]*",/);
});

test("spec 368: bell lines about people name the paper and day, and lead only to the People pages", async () => {
  const { bellHref, bellTitle, parseBellFeed } = await import("../src/lib/notifications/bell-copy.ts");
  const id = "11111111-1111-4111-8111-111111111111";
  const raw = {
    id,
    kind: "person-paper",
    code: "person-paper-ending",
    projectId: null,
    projectLabel: "",
    personLabel: "Karim $& Adel",
    personLabelAr: "كريم عادل",
    paperKind: "national-id",
    paperTitle: null,
    validUntil: "2027-01-14",
    targetPath: `/dashboard/company/people/${id}`,
    readAt: null,
    occurredAt: "2026-12-15 00:00:00",
  };
  const read = (extra) => parseBellFeed({ status: "ready", unreadCount: 1, items: [{ ...raw, ...extra }] }).items[0];
  const item = read({});
  assert.equal(bellTitle(item, "en"), "Karim $& Adel: National ID ends on 14 Jan 2027.");
  assert.match(bellTitle(item, "ar"), /^كريم عادل: تنتهي بطاقة الرقم القومي في .*٢٠٢٧\.$/);
  assert.equal(bellHref(item), raw.targetPath);
  assert.equal(bellHref(read({ targetPath: "/dashboard/company/people" })), "/dashboard/company/people");
  assert.equal(bellHref(read({ targetPath: "//evil.example/dashboard/company/people" })), null);
  assert.equal(read({ kind: "notice" }), undefined);
});
