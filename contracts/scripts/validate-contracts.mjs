import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const contractRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
const fixturePath = join(contractRoot, "fixtures", "foundation-access.fixture.json");
const schemaDirectory = join(contractRoot, "schemas");

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function addIfMissing(errors, value, label) {
  if (value === undefined || value === null || value === "") {
    errors.push(`${label} is required`);
  }
}

export function validateContracts({ overrideFixture = {} } = {}) {
  const errors = [];
  const fixture = { ...readJson(fixturePath), ...overrideFixture };

  for (const file of readdirSync(schemaDirectory).filter((name) => name.endsWith(".json"))) {
    const schema = readJson(join(schemaDirectory, file));
    addIfMissing(errors, schema.$id, `schema ${file}.$id`);
    addIfMissing(errors, schema.$schema, `schema ${file}.$schema`);
  }

  if (!/^FX-[A-Z0-9-]+$/.test(fixture.fixtureId ?? "")) {
    errors.push("fixture.fixtureId must use the FX-* identifier format");
  }
  if (fixture.schemaVersion !== 1) {
    errors.push("fixture.schemaVersion must equal 1");
  }
  if (fixture.synthetic !== true) {
    errors.push("fixture.synthetic must be true");
  }
  if (fixture.clock?.timezone !== "Africa/Cairo" || !fixture.clock?.now) {
    errors.push("fixture.clock must provide a fixed Africa/Cairo time");
  }
  if (!Array.isArray(fixture.provenance?.tasks) || !fixture.provenance.tasks.includes("PL-00")) {
    errors.push("fixture.provenance must include PL-00");
  }
  if (!Array.isArray(fixture.provenance?.decisions) || !fixture.provenance.decisions.includes("DEC-24")) {
    errors.push("fixture.provenance must include DEC-24");
  }
  if (!Array.isArray(fixture.actors) || fixture.actors.length < 2) {
    errors.push("fixture.actors must include allowed and rival synthetic actors");
  }
  if (!Array.isArray(fixture.grants) || !fixture.grants.some((grant) => grant.status === "active")) {
    errors.push("fixture.grants must include an active scoped grant");
  }
  if (!Array.isArray(fixture.grants) || !fixture.grants.some((grant) => grant.status === "revoked")) {
    errors.push("fixture.grants must include a revoked scoped grant");
  }
  if (!Array.isArray(fixture.scenarios) || !fixture.scenarios.every((scenario) => Array.isArray(scenario.forbiddenEffects))) {
    errors.push("each fixture scenario must identify forbidden effects");
  }
  if (!Array.isArray(fixture.unresolvedDependencies) || fixture.unresolvedDependencies.length === 0) {
    errors.push("fixture must label unresolved dependencies");
  }

  return errors;
}

const errors = validateContracts();
if (errors.length > 0) {
  console.error(`Contract validation failed:\n- ${errors.join("\n- ")}`);
  process.exitCode = 1;
} else {
  console.log("Contract validation passed: schemas and FX-FOUNDATION-ACCESS-001 are coherent.");
}
