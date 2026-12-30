import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SITES } from "../scripts/build.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function walk(obj, fn) {
  if (!obj || typeof obj !== "object") return;
  fn(obj);
  for (const v of Object.values(obj)) walk(v, fn);
}

describe("published release config guards", () => {
  it("keeps the crab parts addressable in both Hub wordmarks", () => {
    const hub = path.join(ROOT, "sites/hub");
    const page = fs.readFileSync(path.join(hub, "index.html"), "utf8");
    const art = fs.readFileSync(path.join(hub, "assets/kula-wordmark.svg"), "utf8");
    const buttons = [...page.matchAll(/<button class="brand\b[^"]*"[^>]*>([\s\S]*?)<\/button>/g)];
    assert.equal(buttons.length, 2);
    for (const [, contents] of buttons) {
      const parts = [...contents.matchAll(/<use\b[^>]*href="assets\/kula-wordmark\.svg#([\w-]+)"/g)];
      assert.deepEqual(parts.map(([, id]) => id), ["pen", "feet", "claw", "eyes"]);
      for (const [, id] of parts) assert.ok(art.includes(`id="${id}"`), `Missing wordmark path #${id}`);
    }
  });

  it("enforces Otari default router, alibaba/qwen3.8-flash, exact HTTPS allowed_peers, explicit sly_data allowlists, and valid template", () => {
    for (const s of SITES) {
      const siteDir = path.join(ROOT, "sites", s.dir);
      const manifest = JSON.parse(fs.readFileSync(path.join(siteDir, "agent-manifest.json"), "utf8"));
      assert.equal(manifest.llm_router.base_url, "https://api.otari.ai/api/v1", `${s.dir} base_url`);
      assert.equal(manifest.llm_router.byok_router, "https://api.otari.ai/api/v1", `${s.dir} byok_router`);
      assert.equal(manifest.llm_router.mock, false, `${s.dir} mock must be false`);
      assert.equal(manifest.peer_policy.mode, "closed", `${s.dir} peer_policy closed`);

      const hocon = fs.readFileSync(path.join(siteDir, `${s.network}.hocon`), "utf8");
      assert.match(hocon, /"model_name"\s*:\s*"alibaba\/qwen3\.8-flash"/, `${s.dir} model_name`);

      const netFile = path.join(siteDir, `${s.network}.network.json`);
      if (fs.existsSync(netFile)) {
        const net = JSON.parse(fs.readFileSync(netFile, "utf8"));
        walk(net, node => {
          if (node.allow) {
            for (const dir of ["to_downstream", "to_upstream", "from_downstream"]) {
              const rule = node.allow[dir]?.sly_data;
              if (rule === undefined) continue;
              assert.notEqual(rule, true, `${s.dir} sly_data must not be true`);
              if (Array.isArray(rule)) {
                assert.equal(rule.includes("*"), false, `${s.dir} sly_data must not contain *`);
              }
            }
          }
        });
      }

      if (s.dir === "hub") {
        assert.deepEqual(manifest.allowed_peers, [
          "https://kula-maple-hall.pages.dev",
          "https://kula-riverside.pages.dev",
          "https://kula-fixit-cafe.pages.dev",
          "https://kula-tool-library.pages.dev",
        ]);
      }
    }

    // Template stays valid JSON and carries Otari default
    const tplManifest = JSON.parse(fs.readFileSync(path.join(ROOT, "templates", "community", "agent-manifest.json"), "utf8"));
    assert.equal(tplManifest.llm_router.base_url, "https://api.otari.ai/api/v1");
  });
});
