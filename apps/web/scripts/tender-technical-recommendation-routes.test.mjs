import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const create = new URL("../src/app/api/tenders/[tenderId]/technical-recommendation/route.ts", import.meta.url);
const decision = new URL(
  "../src/app/api/tenders/[tenderId]/technical-recommendation/[recommendationId]/decision/route.ts",
  import.meta.url,
);
const workflow = new URL(
  "../../api/app/Modules/Tender/Services/TenderTechnicalRecommendationWorkflow.php",
  import.meta.url,
);

test("technical recommendation writes require trusted origin, CSRF, exact references, and idempotency", async () => {
  const createSource = await readFile(create, "utf8");
  const decisionSource = await readFile(decision, "utf8");
  for (const source of [createSource, decisionSource]) {
    assert.match(source, /requestHasTrustedOrigin\(request\)\s*\|\|\s*!requestHasValidCsrf\(request\)/);
    assert.match(source, /request\.headers\.get\("Idempotency-Key"\)/);
    assert.match(source, /package_version/);
    assert.match(source, /configuration_version/);
    assert.doesNotMatch(source, /financial_envelope_id|total_price|award_value/);
  }
  assert.match(createSource, /assessment_id/);
  assert.match(createSource, /preferred.*alternative.*clarification_required/s);
  assert.match(decisionSource, /approved.*returned.*rejected/s);
});

test("recommendation decision is a separate action with no Tender award side effect", async () => {
  const source = await readFile(decision, "utf8");
  const serviceSource = await readFile(workflow, "utf8");
  assert.match(source, /decideTenderTechnicalRecommendation\(handle/);
  assert.match(serviceSource, /'award_created'\s*=>\s*false/);
  assert.doesNotMatch(
    serviceSource,
    /CreateAward|CreateLoa|openFinancial|decryptEnvelope|total_price|financial_envelope_id/,
  );
});
