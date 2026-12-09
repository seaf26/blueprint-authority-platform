import {
  changedPreferences,
  DISPLAY_PREFERENCE_KEYS,
  initialSyncPlan,
  isDisplayPreferenceChanges,
  parseAccountDisplayPreferences,
} from "../src/lib/preferences/account-preferences.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// Owner decision 2026-12-08: each person's dashboard look is saved to their account and follows them.

test("display preference keys match the dashboard preference registry", async () => {
  const config = await readFile(new URL("../src/lib/preferences/preferences-config.ts", import.meta.url), "utf8");
  const registryKeys = [...config.matchAll(/^ {2}(\w+): define(?:SSR)?Preference\(/gm)].map((match) => match[1]).sort();
  assert.deepEqual([...DISPLAY_PREFERENCE_KEYS].sort(), registryKeys);
});

test("only known keys with short slug values may be sent", () => {
  assert.equal(isDisplayPreferenceChanges({ theme_preset: "ocean", corner_style: "round" }), true);
  assert.equal(isDisplayPreferenceChanges({}), false);
  assert.equal(isDisplayPreferenceChanges({ colour: "red" }), false);
  assert.equal(isDisplayPreferenceChanges({ theme_preset: "<b>" }), false);
  assert.equal(isDisplayPreferenceChanges({ theme_preset: 1 }), false);
  assert.equal(isDisplayPreferenceChanges(["ocean"]), false);
  assert.equal(isDisplayPreferenceChanges(null), false);
});

test("the saved look is read strictly and unknown keys are dropped", () => {
  assert.deepEqual(
    parseAccountDisplayPreferences({
      saved: true,
      record_version: 3,
      preferences: { theme_preset: "rose", sidebar_tone: "bold", extra: "x", font: "BAD VALUE" },
    }),
    { saved: true, version: 3, preferences: { theme_preset: "rose", sidebar_tone: "bold" } },
  );
  assert.equal(parseAccountDisplayPreferences({ saved: "yes", record_version: 1, preferences: {} }), null);
  assert.equal(parseAccountDisplayPreferences({ saved: false, record_version: -1, preferences: {} }), null);
  assert.equal(parseAccountDisplayPreferences(null), null);
});

test("opening the dashboard applies the account look, keeps an unclaimed device look, or resets someone else's", () => {
  const saved = { saved: true, version: 1, preferences: { theme_preset: "ocean" } };
  const empty = { saved: false, version: 0, preferences: {} };
  assert.equal(initialSyncPlan(saved, "someone-else", "me"), "apply");
  assert.equal(initialSyncPlan(empty, undefined, "me"), "upload");
  assert.equal(initialSyncPlan(empty, "me", "me"), "upload");
  assert.equal(initialSyncPlan(empty, "someone-else", "me"), "reset");
});

test("only changed values are saved", () => {
  assert.deepEqual(
    changedPreferences(
      { theme_preset: "ocean", corner_style: "preset" },
      { theme_preset: "rose", corner_style: "preset" },
    ),
    { theme_preset: "rose" },
  );
});

test("the dashboard loads the account look and the browser route forwards to the API", async () => {
  const layout = await readFile(new URL("../src/app/(main)/dashboard/layout.tsx", import.meta.url), "utf8");
  assert.match(layout, /"\/api\/v1\/me\/display-preferences"/);
  assert.match(layout, /<AccountPreferencesSync /);
  const route = await readFile(new URL("../src/app/api/account/display-preferences/route.ts", import.meta.url), "utf8");
  assert.match(route, /"\/api\/v1\/me\/display-preferences"/);
  assert.match(route, /isDisplayPreferenceChanges/);
});
