import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  filterPublicApiRouteOperations,
  validateApiRouteOpenApiCoverage,
} from "./validate-api-route-openapi-coverage.mjs";

const routeList = [
  { method: "GET|HEAD", uri: "api/v1/projects/{projectId}/drawings", name: "drawings.index" },
  { method: "POST", uri: "api/v1/projects/{projectId}/drawings", name: "drawings.store" },
  { method: "GET|HEAD", uri: "oauth/clients", name: "passport.clients.index" },
  { method: "POST", uri: "api/v1/bff/session", name: "identity.bff.session" },
  { method: "GET|HEAD", uri: "storage/{path}", name: "storage.local" },
  { method: "GET|HEAD", uri: "up", name: "health.framework" },
];

const phaseDocument = {
  paths: {
    "/api/v1/projects/{projectId}/drawings": {
      get: { operationId: "listProjectDrawings" },
      post: { operationId: "registerProjectDrawing" },
    },
  },
};

test("public Laravel inventory keeps only API v1 methods and drops HEAD", () => {
  assert.deepEqual(filterPublicApiRouteOperations(routeList), [
    { method: "GET", path: "/api/v1/projects/{projectId}/drawings", name: "drawings.index" },
    { method: "POST", path: "/api/v1/projects/{projectId}/drawings", name: "drawings.store" },
  ]);
});

test("aggregate route coverage requires an approved contract operation", () => {
  const errors = validateApiRouteOpenApiCoverage({
    routeList,
    aggregateDocument: structuredClone(phaseDocument),
    approvedContractDocuments: new Map([["site", phaseDocument]]),
  });

  assert.deepEqual(errors, []);
});

test("unverified Tender email reply ingress is absent from the committed public route inventory", () => {
  const inventory = JSON.parse(readFileSync(new URL("../fixtures/api-route-inventory.fixture.json", import.meta.url), "utf8"));
  assert.equal(inventory.routes.some(({ uri }) => uri === "api/v1/tender-clarification-email-replies"), false);
});

test("aggregate route coverage reports a route absent from aggregate and approved contracts", () => {
  const aggregateDocument = structuredClone(phaseDocument);
  delete aggregateDocument.paths["/api/v1/projects/{projectId}/drawings"].post;
  const phaseWithoutCommand = structuredClone(phaseDocument);
  delete phaseWithoutCommand.paths["/api/v1/projects/{projectId}/drawings"].post;

  const errors = validateApiRouteOpenApiCoverage({
    routeList,
    aggregateDocument,
    approvedContractDocuments: new Map([["site", phaseWithoutCommand]]),
  });

  assert.ok(errors.includes("POST /api/v1/projects/{projectId}/drawings [drawings.store]: missing from aggregate OpenAPI"));
  assert.ok(errors.includes("POST /api/v1/projects/{projectId}/drawings [drawings.store]: no matching operation in an approved phase document"));
});

test("a versioned exception permits only the exact known route gap", () => {
  const aggregateDocument = structuredClone(phaseDocument);
  delete aggregateDocument.paths["/api/v1/projects/{projectId}/drawings"].post;
  const phaseWithoutCommand = structuredClone(phaseDocument);
  delete phaseWithoutCommand.paths["/api/v1/projects/{projectId}/drawings"].post;
  const acceptedGaps = [
    { method: "POST", path: "/api/v1/projects/{projectId}/drawings", name: "drawings.store", code: "missing from aggregate OpenAPI", reason: "The aggregate operation is intentionally pending." },
    { method: "POST", path: "/api/v1/projects/{projectId}/drawings", name: "drawings.store", code: "no matching operation in an approved phase document", reason: "The approved phase operation is intentionally pending." },
  ];

  assert.deepEqual(validateApiRouteOpenApiCoverage({ routeList, aggregateDocument, approvedContractDocuments: new Map([["site", phaseWithoutCommand]]), acceptedGaps }), []);
  assert.match(validateApiRouteOpenApiCoverage({ routeList, aggregateDocument, approvedContractDocuments: new Map([["site", phaseWithoutCommand]]), acceptedGaps: acceptedGaps.slice(0, 1) }).join("\n"), /no matching operation/);
});

test("the exception registry rejects duplicate and unexplained entries", () => {
  const aggregateDocument = structuredClone(phaseDocument);
  delete aggregateDocument.paths["/api/v1/projects/{projectId}/drawings"].post;
  const phaseWithoutCommand = structuredClone(phaseDocument);
  delete phaseWithoutCommand.paths["/api/v1/projects/{projectId}/drawings"].post;
  const missingAggregate = {
    method: "POST",
    path: "/api/v1/projects/{projectId}/drawings",
    name: "drawings.store",
    code: "missing from aggregate OpenAPI",
    reason: "The aggregate operation is intentionally pending.",
  };

  const errors = validateApiRouteOpenApiCoverage({
    routeList,
    aggregateDocument,
    approvedContractDocuments: new Map([["site", phaseWithoutCommand]]),
    acceptedGaps: [missingAggregate, { ...missingAggregate, reason: "" }],
  });

  assert.match(errors.join("\n"), /unresolved-gap registry entry is malformed/);
  assert.match(errors.join("\n"), /unresolved-gap registry entry is duplicated/);
});
