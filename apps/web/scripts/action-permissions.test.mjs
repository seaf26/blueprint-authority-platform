import assert from "node:assert/strict";
import test from "node:test";

import permissions from "../src/lib/action-permissions.js";

const { canUseAuthoritativeAction } = permissions;

const actions = [
  "shop.submit",
  "shop.decide",
  "design.ceo.approve",
  "contract.record-signature",
  "design.evidence.export",
];

for (const action of actions) {
  test(`web gate permits an explicitly authoritative ${action} action`, () => {
    assert.equal(canUseAuthoritativeAction(action, new Set([action])), true);
  });
}

test("web gate denies by default without an authoritative action set", () => {
  assert.equal(canUseAuthoritativeAction("shop.submit"), false);
});

test("web gate denies an action absent from the authoritative action set", () => {
  assert.equal(canUseAuthoritativeAction("shop.decide", new Set(["shop.submit"])), false);
});
