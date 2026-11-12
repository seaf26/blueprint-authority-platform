import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";

const workflowPath = fileURLToPath(new URL("../../.github/workflows/ci.yml", import.meta.url));
const workflow = () => readFileSync(workflowPath, "utf8");

function job(source, name, followingName) {
  const start = source.indexOf(`\n  ${name}:\n`);
  const end = followingName ? source.indexOf(`\n  ${followingName}:\n`, start + 1) : source.length;

  assert.notEqual(start, -1, `missing ${name} job`);
  assert.notEqual(end, -1, `missing boundary after ${name} job`);

  return source.slice(start, end);
}

function step(source, marker) {
  const start = source.indexOf(marker);
  const end = source.indexOf("\n      - ", start + marker.length);

  assert.notEqual(start, -1, `missing workflow step: ${marker}`);

  return source.slice(start, end === -1 ? source.length : end);
}

const mysqlEnvironment = [
  "DB_CONNECTION: mysql",
  "DB_HOST: 127.0.0.1",
  "DB_PORT: 3306",
  "DB_DATABASE: blueprint_authority_test",
  "DB_USERNAME: root",
  'DB_PASSWORD: ""',
  "CACHE_STORE: redis",
  "QUEUE_CONNECTION: redis",
  "REDIS_HOST: 127.0.0.1",
  "REDIS_PORT: 6379",
];

test("PL-10 workflow pins supported runtimes and waits for disposable API services", () => {
  const source = workflow();
  const api = job(source, "api", "contracts");

  assert.match(source, /php-version: "8\.3"/);
  assert.equal((source.match(/node-version: "22"/g) ?? []).length, 2);
  assert.match(source, /permissions:\n  contents: read/);
  assert.match(api, /image: mysql:8\.4/);
  assert.match(api, /MYSQL_DATABASE: blueprint_authority_test/);
  assert.match(api, /ports: \["127\.0\.0\.1:3306:3306"\]/);
  assert.match(api, /--health-cmd="mysqladmin ping -h localhost -uroot --silent"/);
  assert.match(api, /--health-interval=10s --health-timeout=5s --health-retries=10/);
  assert.match(api, /image: redis:7\.4-alpine/);
  assert.match(api, /ports: \["127\.0\.0\.1:6379:6379"\]/);
  assert.match(api, /--health-cmd="redis-cli ping"/);
  assert.match(api, /working-directory: apps\/api/);
});

test("PL-10 workflow runs the exact MySQL-focused API paths with the service environment", () => {
  const source = workflow();
  const api = job(source, "api", "contracts");
  const fullSuite = step(api, "- run: php artisan test");
  const focusedSuite = step(api, "- run: >-");

  for (const requiredGate of [
    "tests/Feature/FoundationBootstrapTest.php",
    "tests/Feature/Projects/ProjectReadRuntimeTest.php",
    "tests/Feature/IdentityAccess/ScopedAccessTest.php",
    "tests/Feature/ControlledEvidence/FileVersionMetadataRepositoryTest.php",
    "tests/Feature/Design/DesignDrawingRegistrationTest.php",
    "tests/Feature/Design/DesignTransmittalTest.php",
    "tests/Feature/Tender/TenderPackagePublicationTest.php",
    "tests/Feature/Tender/TenderOpeningConfigurationTest.php",
    "tests/Feature/Tender/TenderAddendumBidRevisionTest.php",
    "tests/Feature/Payments/CertifyIpcQuantityTest.php",
  ]) {
    assert.ok(focusedSuite.includes(requiredGate), `missing focused API path: ${requiredGate}`);
  }

  for (const requiredSetting of mysqlEnvironment) {
    assert.ok(fullSuite.includes(requiredSetting), `full API suite missing MySQL/Redis setting: ${requiredSetting}`);
    assert.ok(focusedSuite.includes(requiredSetting), `focused API suite missing MySQL/Redis setting: ${requiredSetting}`);
  }

  assert.ok(
    api.indexOf("- run: >-") < api.indexOf("- run: php artisan test"),
    "focused authorization/version/transaction boundaries must fail before the full API suite",
  );

  assert.match(api, /composer run format:check/);
  assert.match(api, /composer run analyse/);
});

test("PL-10 workflow creates Passport signing keys before authenticated API tests", () => {
  const source = workflow();
  const api = job(source, "api", "contracts");
  const keyGeneration = api.indexOf("php artisan passport:keys --force --no-interaction");
  const fullSuite = api.indexOf("- run: php artisan test");

  assert.ok(keyGeneration >= 0, "API job must create ephemeral Passport signing keys");
  assert.ok(fullSuite > keyGeneration, "Passport keys must exist before authenticated API tests run");
});

test("PL-10 workflow keeps aggregate validation, nine-document OpenAPI lint, and web gates mandatory", () => {
  const source = workflow();
  const contracts = job(source, "contracts", "web");
  const web = job(source, "web");
  const linter = readFileSync(new URL("./lint-openapi.mjs", import.meta.url), "utf8");
  const aggregateTests = contracts.indexOf("node --test contracts/scripts/validate-contracts.test.mjs contracts/scripts/validate-ci-gates.test.mjs");
  const aggregateValidator = contracts.indexOf("node contracts/scripts/validate-contracts.mjs");
  const openApiLint = contracts.indexOf("npm run lint:openapi --prefix contracts");

  assert.ok(aggregateTests >= 0, "missing aggregate contract test command");
  assert.ok(aggregateValidator > aggregateTests, "aggregate contract validator must run after its tests");
  assert.ok(openApiLint > aggregateValidator, "OpenAPI lint must run after the required aggregate validator");

  for (const document of [
    "openapi/v1.yaml",
    "openapi/access-delegation.yaml",
    "openapi/company-verification-recovery.yaml",
    "openapi/first-administrator.yaml",
    "openapi/phases/design.yaml",
    "openapi/phases/tender.yaml",
    "openapi/phases/contracts-phase.yaml",
    "openapi/phases/site.yaml",
    "openapi/phases/payments-closeout.yaml",
  ]) {
    assert.ok(linter.includes(`\"${document}\"`), `OpenAPI lint omitted ${document}`);
  }

  assert.match(web, /working-directory: apps\/web/);
  for (const requiredGate of ["npm run test:foundation", "npm run lint", "npm run typecheck", "npm run build"]) {
    assert.ok(web.includes(requiredGate), `missing required web gate: ${requiredGate}`);
  }
});

test("PL-10 workflow does not hide failed required gates", () => {
  const source = workflow();

  assert.doesNotMatch(source, /^\s*continue-on-error:/m);
  assert.doesNotMatch(source, /^\s*if:/m);
  assert.doesNotMatch(source, /secrets\./);
});
