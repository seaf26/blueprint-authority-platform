import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  auditApiRouteOpenApiCoverage,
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

test("active v1 aggregate exposes Identity Access grant read and mutation routes", () => {
  const aggregate = readFileSync(new URL("../openapi/v1.yaml", import.meta.url), "utf8");

  for (const pattern of [
    /^  \/api\/v1\/companies\/\{companyId\}\/invitations:/m,
    /^  \/api\/v1\/companies\/\{companyId\}\/invitations\/\{invitationId\}\/acceptances:/m,
    /^  \/api\/v1\/companies\/\{companyId\}\/nominations:/m,
    /^  \/api\/v1\/access-grants\/commands:/m,
  ]) {
    assert.doesNotMatch(aggregate, pattern);
  }

  assert.match(aggregate, /^  \/api\/v1\/access-grants\/\{grantId\}:narrow:/m);
  assert.match(aggregate, /^  \/api\/v1\/access-grants:/m);
  assert.match(aggregate, /^  \/api\/v1\/access-grants\/\{grantId\}:revoke:/m);

  const inventory = JSON.parse(readFileSync(new URL("../fixtures/api-route-inventory.fixture.json", import.meta.url), "utf8"));
  assert.ok(inventory.routes.some(({ method, uri, name }) => method === "GET" && uri === "api/v1/access-grants" && name === "identity-access.scoped-access-grants.list-managed"));
  assert.ok(inventory.routes.some(({ method, uri, name }) => method === "POST" && uri === "api/v1/access-grants" && name === "identity-access.scoped-access-grants.issue"));
});

test("Draft Contract Site inspection SLA routes are present in the committed public route inventory", () => {
  const inventory = JSON.parse(readFileSync(new URL("../fixtures/api-route-inventory.fixture.json", import.meta.url), "utf8"));
  const routes = inventory.routes.map(({ method, uri, name }) => `${method} ${uri} ${name}`);

  assert.ok(routes.includes("GET api/v1/contracts/{contractId}/draft-site-inspection-sla-configuration contracts.site-inspection-sla.configuration"));
  assert.ok(routes.includes("POST api/v1/contracts/{contractId}/commands:configure-site-inspection-sla contracts.site-inspection-sla.configure"));
});

test("Contract field-document history is present in the committed public route inventory", () => {
  const inventory = JSON.parse(readFileSync(new URL("../fixtures/api-route-inventory.fixture.json", import.meta.url), "utf8"));
  const routes = inventory.routes.map(({ method, uri, name }) => `${method} ${uri} ${name}`);

  assert.ok(routes.includes("GET api/v1/contracts/{contractId}/field-documents/history contracts.field-documents.history"));
  assert.ok(routes.includes("GET api/v1/contracts/{contractId}/field-documents/{shopDrawingId}/content site.field-documents.content"));
});

test("Consultant shop-drawing source preview has an aggregate OpenAPI operation and route inventory entry", () => {
  const inventory = JSON.parse(readFileSync(new URL("../fixtures/api-route-inventory.fixture.json", import.meta.url), "utf8"));
  const aggregate = readFileSync(new URL("../openapi/v1.yaml", import.meta.url), "utf8");
  const route = "api/v1/contracts/{contractId}/site/contractor-drawings/{drawingId}/source/{fileVersionId}/content";
  assert.ok(inventory.routes.some(({ method, uri, name }) => method === "GET" && uri === route && name === "site.contractor-drawings.submission-source"));
  assert.match(aggregate, /^  \/api\/v1\/contracts\/\{contractId\}\/site\/contractor-drawings\/\{drawingId\}\/source\/\{fileVersionId\}\/content:/m);
});

test("Owner IPC instruction uses the published IPC-version command route in the committed inventory", () => {
  const inventory = JSON.parse(readFileSync(new URL("../fixtures/api-route-inventory.fixture.json", import.meta.url), "utf8"));
  const routes = inventory.routes.map(({ method, uri, name }) => `${method} ${uri} ${name}`);

  assert.ok(routes.includes("POST api/v1/ipc-versions/{ipcVersionId}/commands/owner-approve payments.ipc.owner-approve"));
  assert.equal(routes.some((route) => route.includes("payment-ipc-claims/{claimId}/commands:owner-approve")), false);
});

test("Owner IPC disputes and RE re-review use the published scoped routes", () => {
  const inventory = JSON.parse(readFileSync(new URL("../fixtures/api-route-inventory.fixture.json", import.meta.url), "utf8"));
  const routes = inventory.routes.map(({ method, uri, name }) => `${method} ${uri} ${name}`);
  assert.ok(routes.includes("GET api/v1/contracts/{contractId}/payment-ipc-owner-disputes payments.ipc-owner-disputes.index"));
  assert.ok(routes.includes("GET api/v1/contracts/{contractId}/payment-ipc-owner-disputes/re-queue payments.ipc-owner-disputes.re-queue"));
  assert.ok(routes.includes("POST api/v1/contracts/{contractId}/payment-ipc-claims/{claimId}/owner-dispute payments.ipc-owner-disputes.create"));
  assert.ok(routes.includes("POST api/v1/contracts/{contractId}/payment-ipc-owner-disputes/{disputeId}/re-review payments.ipc-owner-disputes.re-review"));
});

test("Contract field-document history resolves from the aggregate to the Contracts phase operation", () => {
  const errors = auditApiRouteOpenApiCoverage();
  assert.equal(
    errors.some((error) => error.method === "GET" && error.path === "/api/v1/contracts/{contractId}/field-documents/history"),
    false,
  );
});

test("permitted project listing, creation, and exact evidence streaming resolve from approved phase operations", () => {
  const errors = auditApiRouteOpenApiCoverage();
  const coveredOperations = [
    { method: "GET", path: "/api/v1/projects" },
    { method: "POST", path: "/api/v1/projects" },
    { method: "GET", path: "/api/v1/projects/{projectId}/evidence/{fileVersionId}/content" },
  ];

  for (const { method, path } of coveredOperations) {
    assert.equal(errors.some((error) => error.method === method && error.path === path), false, `${method} ${path} must resolve through an approved phase source`);
  }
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
