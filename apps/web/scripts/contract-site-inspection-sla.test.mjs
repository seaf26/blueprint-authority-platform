import assert from "node:assert/strict";
import test from "node:test";

import { loadDraftContractSiteInspectionSlaConfiguration } from "../src/server/auth/dashboard-data.mjs";

test("loads an Owner draft SLA configuration with every current work item", async () => {
  const contractId = "00000000-0000-4000-8000-000000000001";
  const result = await loadDraftContractSiteInspectionSlaConfiguration(
    "opaque-session",
    {
      getSessionCredentials: async () => ({
        access_token: "server-access-token",
        access_token_expires_at: "2030-01-01T00:00:00Z",
      }),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestDraftContractSiteInspectionSlaConfiguration: async (token, id) => {
        assert.equal(token, "server-access-token");
        assert.equal(id, contractId);
        return new Response(
          JSON.stringify({
            data: {
              contract_id: contractId,
              state: "Draft",
              site_activation: "Locked",
              business_version: 3,
              record_version: 5,
              work_items: [
                {
                  work_item_id: "00000000-0000-4000-8000-000000000002",
                  item_code: "CW-01",
                  display_label: "Cast concrete plinth",
                  inspection_class: null,
                },
              ],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      },
    },
    contractId,
  );
  assert.deepEqual(result, {
    status: "ready",
    configuration: {
      contractId,
      businessVersion: 3,
      recordVersion: 5,
      workItems: [{ id: "00000000-0000-4000-8000-000000000002", itemCode: "CW-01", label: "Cast concrete plinth" }],
    },
  });
});
