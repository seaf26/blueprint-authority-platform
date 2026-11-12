import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const apiController = new URL(
  "../../api/app/Modules/Site/Http/Controllers/StreamSiteNotificationsController.php",
  import.meta.url,
);
const browserRoute = new URL("../src/app/api/contracts/[contractId]/site-notifications/stream/route.ts", import.meta.url);
const localeDictionary = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);
const openApi = new URL("../../../contracts/openapi/phases/site.yaml", import.meta.url);

test("Site notification SSE is private and described as live in both dashboard locales", async () => {
  const [api, route, locale, contract] = await Promise.all([
    readFile(apiController, "utf8"),
    readFile(browserRoute, "utf8"),
    readFile(localeDictionary, "utf8"),
    readFile(openApi, "utf8"),
  ]);

  assert.match(api, /'Content-Type'\s*=>\s*'text\/event-stream'/);
  assert.match(api, /'Cache-Control'\s*=>\s*'private, no-store, no-transform'/);
  assert.match(route, /"Cache-Control": "private, no-store, no-transform"/);
  assert.match(route, /"Content-Type": "text\/event-stream"/);
  assert.match(contract, /Authenticated, private text\/event-stream snapshots/);
  assert.match(contract, /text\/event-stream:\s+schema:\s+type: string/);
  assert.match(locale, /alertsDescription: "Saved project notifications update live while this page is open\."/);
  assert.match(locale, /alertsDescription: "تتحدث إشعارات المشروع المحفوظة مباشرة أثناء فتح هذه الصفحة\."/);
});
