import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

const contractRoot = fileURLToPath(new URL("..", import.meta.url));
const fixturePath = join(contractRoot, "fixtures", "foundation-access.fixture.json");
const schemaDirectory = join(contractRoot, "schemas");
const fixtureSchemaId = "https://blueprint-authority.local/contracts/fixture-manifest/v1";
const requiredUnresolvedDependencies = [
  "JWT package, profile, session storage and refresh/revocation semantics",
  "All-five-phase transition and exact API coverage",
  "Identity and project lifecycle contracts required before the first user journey",
];

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function checkReferences(fixture) {
  const errors = [];
  const seenIds = new Set();
  for (const collection of ["companies", "actors", "projects", "grants"]) {
    for (const item of fixture[collection]) {
      if (seenIds.has(item.id)) errors.push(`${collection}: duplicate id ${item.id}`);
      seenIds.add(item.id);
    }
  }

  const companies = new Set(fixture.companies.map((company) => company.id));
  const actors = new Map(fixture.actors.map((actor) => [actor.id, actor]));
  const projects = new Set(fixture.projects.map((project) => project.id));

  for (const actor of fixture.actors) {
    if (!companies.has(actor.companyId)) errors.push(`actors/${actor.id}/companyId: unknown company`);
  }
  for (const project of fixture.projects) {
    if (!companies.has(project.ownerCompanyId)) errors.push(`projects/${project.id}/ownerCompanyId: unknown company`);
  }
  for (const grant of fixture.grants) {
    const actor = actors.get(grant.actorId);
    if (!actor) errors.push(`grants/${grant.id}/actorId: unknown actor`);
    if (!companies.has(grant.companyId)) errors.push(`grants/${grant.id}/companyId: unknown company`);
    if (actor && actor.companyId !== grant.companyId) errors.push(`grants/${grant.id}/companyId: actor company mismatch`);
    if (!projects.has(grant.projectId)) errors.push(`grants/${grant.id}/projectId: unknown project`);
  }

  if (!fixture.provenance.tasks.includes("PL-00")) errors.push("provenance/tasks: PL-00 is required");
  if (!fixture.provenance.decisions.includes("DEC-24")) errors.push("provenance/decisions: DEC-24 is required");
  if (!fixture.grants.some((grant) => grant.status === "active")) errors.push("grants: active scope is required");
  if (!fixture.grants.some((grant) => grant.status === "revoked")) errors.push("grants: revoked scope is required");
  for (const dependency of requiredUnresolvedDependencies) {
    if (!fixture.unresolvedDependencies.includes(dependency)) {
      errors.push(`unresolvedDependencies: missing ${dependency}`);
    }
  }

  return errors;
}

export function validateContracts({ overrideFixture = {} } = {}) {
  const fixture = { ...readJson(fixturePath), ...overrideFixture };
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  addFormats(ajv);

  try {
    for (const file of readdirSync(schemaDirectory).filter((name) => name.endsWith(".json"))) {
      ajv.addSchema(readJson(join(schemaDirectory, file)));
    }
    const validateFixture = ajv.getSchema(fixtureSchemaId);
    if (!validateFixture) return [`Missing schema ${fixtureSchemaId}`];
    if (!validateFixture(fixture)) {
      return validateFixture.errors.map((error) => `fixture${error.instancePath || "/"}: ${error.message}`);
    }
  } catch (error) {
    return [`Schema compilation failed: ${error.message}`];
  }

  return checkReferences(fixture);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const errors = validateContracts();
  if (errors.length > 0) {
    console.error(`Contract validation failed:\n- ${errors.join("\n- ")}`);
    process.exitCode = 1;
  } else {
    console.log("Contract validation passed: JSON Schemas and synthetic references are coherent.");
  }
}
