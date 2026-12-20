import assert from "node:assert/strict";
import { test } from "node:test";
import { selectVersion } from "../scripts/drawio-release.mjs";

test("draw.io upgrades use numeric ordering and never roll the pin back", () => {
  assert.equal(selectVersion("33.9.1"), "33.9.1");
  assert.equal(selectVersion("33.9.1", { tag_name: "v33.10.0" }), "33.10.0");
  assert.equal(selectVersion("33.10.0", { tag_name: "v33.9.1" }), "33.10.0");
});

test("reject draft, prerelease or malformed upstream metadata", () => {
  for (const latest of [
    { tag_name: "v34.0.0", prerelease: true },
    { tag_name: "v34.0.0", draft: true },
    { tag_name: "v34.0.0-beta" },
    { tag_name: "v../../bad" },
    {},
  ]) {
    assert.throws(() => selectVersion("33.0.3", latest), /stable draw.io release/);
  }
});
