// Deploy Kula static sites to Cloudflare Pages via Wrangler.
// Usage:
//   node scripts/deploy.mjs                 # deploy all 5 sites
//   node scripts/deploy.mjs maple fixit     # deploy selected sites
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { SITES } from "./build.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const filter = new Set(process.argv.slice(2));
const targets = filter.size ? SITES.filter(s => filter.has(s.dir)) : SITES;

if (!targets.length) {
  console.error("No matching sites. Choices:", SITES.map(s => s.dir).join(", "));
  process.exit(2);
}

function runWrangler(args) {
  const bin = process.platform === "win32" ? "npx.cmd" : "npx";
  return spawnSync(bin, ["--yes", "wrangler", ...args], {
    cwd: ROOT,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
}

for (const site of targets) {
  const siteDir = path.join(ROOT, "sites", site.dir);
  console.log(`\n==> Deploying ${site.dir} -> ${site.cfProject} (${site.origin})`);
  let res = runWrangler([
    "pages", "deploy", siteDir,
    "--project-name", site.cfProject,
    "--branch", "main",
    "--commit-dirty=true",
  ]);
  if (res.status !== 0) {
    console.log(`Creating Pages project ${site.cfProject} and retrying deploy...`);
    const created = runWrangler([
      "pages", "project", "create", site.cfProject,
      "--production-branch", "main",
    ]);
    if (created.status !== 0) process.exit(created.status ?? 1);
    res = runWrangler([
      "pages", "deploy", siteDir,
      "--project-name", site.cfProject,
      "--branch", "main",
      "--commit-dirty=true",
    ]);
    if (res.status !== 0) process.exit(res.status ?? 1);
  }
}
console.log("\nAll requested sites deployed.");
