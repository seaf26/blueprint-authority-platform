import {
  parseDailyDigestPreference,
  sendTimeLabel,
} from "../src/app/(main)/dashboard/account/_components/daily-digest.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("the digest switch is kept only when it matches the API's promise", () => {
  assert.deepEqual(
    parseDailyDigestPreference({ enabled: false, record_version: 0, email_on_file: true, send_hour: 8 }),
    {
      enabled: false,
      version: 0,
      emailOnFile: true,
      sendHour: 8,
    },
  );
  assert.equal(
    parseDailyDigestPreference({ enabled: "yes", record_version: 0, email_on_file: true, send_hour: 8 }),
    null,
  );
  assert.equal(
    parseDailyDigestPreference({ enabled: true, record_version: -1, email_on_file: true, send_hour: 8 }),
    null,
  );
  assert.equal(
    parseDailyDigestPreference({ enabled: true, record_version: 1, email_on_file: true, send_hour: 24 }),
    null,
  );
  assert.equal(parseDailyDigestPreference(null), null);
});

test("the send time reads in either language", () => {
  assert.equal(sendTimeLabel(8, "en"), "08:00");
  assert.equal(sendTimeLabel(8, "ar"), "٠٨:٠٠");
});

test("the save route forwards only the switch and the version", async () => {
  const route = await readFile(new URL("../src/app/api/account/daily-digest/route.ts", import.meta.url), "utf8");
  assert.match(route, /"\/api\/v1\/me\/daily-digest"/);
  assert.match(route, /"PUT",\n\s*\);/);
  assert.match(route, /enabled: \{/);
  assert.match(route, /expected_record_version: \{/);
  const page = await readFile(new URL("../src/app/(main)/dashboard/account/page.tsx", import.meta.url), "utf8");
  assert.match(page, /<DailyDigestSwitch locale=\{locale\} initial=\{digest\} \/>/);
});
