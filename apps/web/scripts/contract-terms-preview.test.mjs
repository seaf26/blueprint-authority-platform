import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const preview = new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/programme/contract-terms-preview.tsx", import.meta.url);
const page = new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/programme/page.tsx", import.meta.url);
const proxy = new URL("../src/app/api/contracts/[contractId]/terms/content/route.ts", import.meta.url);
const copy = new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/programme/programme-copy.ts", import.meta.url);
const data = new URL("../src/server/auth/dashboard-data.mjs", import.meta.url);
const bff = new URL("../src/server/auth/bff.ts", import.meta.url);

test("Contract terms preview streams only the server-resolved pinned terms source through the authenticated BFF", async () => {
  const [previewSource, pageSource, proxySource, copySource, dataSource, bffSource] = await Promise.all([
    readFile(preview, "utf8"), readFile(page, "utf8"), readFile(proxy, "utf8"), readFile(copy, "utf8"), readFile(data, "utf8"), readFile(bff, "utf8"),
  ]);
  assert.match(pageSource, /<ContractTermsPreview contractId=\{contractId\} locale=\{locale\} \/>/);
  assert.match(previewSource, /\/api\/contracts\/\$\{encodeURIComponent\(contractId\)\}\/terms\/content/);
  assert.doesNotMatch(previewSource, /fileVersionId|terms_file_version_id/);
  assert.match(previewSource, /readBoundedPrivateFilePreview\(response\)/);
  assert.match(previewSource, /application\/octet-stream/);
  assert.match(previewSource, /Cache-Control|cache: "no-store"/);
  assert.match(proxySource, /downloadContractTerms\(handle, contractId\)/);
  assert.match(proxySource, /private, no-store/);
  assert.match(dataSource, /export async function downloadContractTerms/);
  assert.match(dataSource, /dependencies\.requestContractTerms\(token, contractId\)/);
  assert.match(bffSource, /\/api\/v1\/contracts\/\$\{encodeURIComponent\(id\)\}\/terms\/content/);
  assert.match(copySource, /termsTitle: "Contract terms"/);
  assert.match(copySource, /termsTitle: "شروط العقد"/);
  assert.match(copySource, /termsDescription: .*does not change the Contract/);
  assert.match(copySource, /termsDescription: .*لا يغيّر عرض الملف العقد/);
});

test("closing Contract terms preview while a request is pending ignores a late response", async () => {
  const previewSource = await readFile(preview, "utf8");
  assert.match(previewSource, /const requestGeneration = useRef\(0\)/);
  assert.match(previewSource, /const requestController = useRef<AbortController \| null>\(null\)/);
  assert.match(previewSource, /function closePreview\(\) \{[\s\S]*?requestGeneration\.current \+= 1;[\s\S]*?requestController\.current\?\.abort\(\);[\s\S]*?setPreview\(null\);/);
  assert.match(previewSource, /signal: controller\.signal/);
  assert.match(previewSource, /const file = await readBoundedPrivateFilePreview\(response\);\s*if \(generation !== requestGeneration\.current\) return;/);
  assert.match(previewSource, /if \(generation === requestGeneration\.current\) setPreview\(\{ status: "failed" \}\)/);
  assert.match(previewSource, /if \(generation !== requestGeneration\.current\) \{ URL\.revokeObjectURL\(url\); return; \}/);
});
