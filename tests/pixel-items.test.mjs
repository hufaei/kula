import { it } from "node:test";
import assert from "node:assert/strict";
import { allCatalogOptions } from "../shared/catalog.js";
import { itemPath, pixelItems } from "../shared/pixel-items.js";

it("gives each catalog item a known drawing on the Hub and the boards", () => {
  for (const { tag, category } of allCatalogOptions()) {
    const path = itemPath(tag, category);
    assert.match(path, /^M[\d\sMHVhvZ-]+Z$/, tag);
    assert.notEqual(path, pixelItems.custom, tag);
    assert.equal(itemPath(tag), path, "Saved proposals only have an item ID");
  }
  assert.equal(itemPath("new-item"), pixelItems.custom);
  assert.equal(itemPath("__proto__"), pixelItems.custom);
});
