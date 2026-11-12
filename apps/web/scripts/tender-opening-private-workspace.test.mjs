import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../src/", import.meta.url);
const api = new URL("../../api/app/Modules/Tender/Http/Controllers/", import.meta.url);
const locale = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);

test("Tender opening workspace keeps private responses uncached and resolves project locale for metadata", async () => {
  const [page, workspace, openings, configuration, attendance] = await Promise.all([
    readFile(new URL("app/(main)/dashboard/tenders/[tenderId]/opening/page.tsx", root), "utf8"),
    readFile(new URL("ReadTenderOpeningWorkspaceController.php", api), "utf8"),
    readFile(new URL("ListMyTenderOpeningsController.php", api), "utf8"),
    readFile(new URL("ConfigureTenderOpeningController.php", api), "utf8"),
    readFile(new URL("CheckInTenderOpeningController.php", api), "utf8"),
  ]);

  assert.match(page, /generateMetadata\(\{ params \}: \{ params: Promise<\{ tenderId: string \}> \}\)/);
  assert.match(page, /tenderOpeningWorkspace\(handle, tenderId\)/);
  assert.match(page, /permittedProjectDetails\(handle, result\.workspace\.projectId\)/);
  assert.match(page, /project\.project\.settings\.uiLocale/);
  for (const source of [workspace, openings, configuration, attendance]) {
    assert.match(source, /Cache-Control', 'private, no-store'/);
  }
});

test("opening readiness explains a schedule invalidated by the current bid deadline in English and Arabic", async () => {
  const source = await readFile(locale, "utf8");

  assert.match(source, /"opening-before-current-bid-deadline": "The scheduled opening is before the current extended bid deadline\./);
  assert.match(source, /"opening-before-current-bid-deadline": "موعد الفتح المحدد يسبق الموعد الحالي بعد التمديد\./);
});
