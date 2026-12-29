// Deploy Kula static sites to Cloudflare Pages via pinned Wrangler v4.
// Usage:
//   node scripts/deploy.mjs                 # deploy all 5 sites
//   node scripts/deploy.mjs maple fixit     # deploy selected sites
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { SITES } from "./build.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WRANGLER_PKG = "wrangler@4";
const filter = new Set(process.argv.slice(2));
// Publish backward-compatible invitation readers before the Hub starts writing new links.
const targets = SITES.filter(site => !filter.size || filter.has(site.dir))
  .sort((a, b) => Number(a.key === "hub") - Number(b.key === "hub"));

if (!targets.length) {
  console.error("No matching sites. Choices:", SITES.map(s => s.dir).join(", "));
  process.exit(2);
}

if (process.env.CI && (!process.env.CLOUDFLARE_API_TOKEN || !process.env.CLOUDFLARE_ACCOUNT_ID)) {
  console.error("Missing CLOUDFLARE_API_TOKEN or CLOUDFLARE_ACCOUNT_ID in CI environment.");
  process.exit(2);
}

function runWrangler(args) {
  const isWin = process.platform === "win32";
  const res = spawnSync(
    isWin ? "cmd.exe" : "npx",
    isWin ? ["/d", "/s", "/c", "npx", "--yes", WRANGLER_PKG, ...args] : ["--yes", WRANGLER_PKG, ...args],
    {
      cwd: ROOT,
      encoding: "utf8",
      env: { ...process.env, WRANGLER_HIDE_BANNER: "true" },
      stdio: ["inherit", "pipe", "pipe"],
    }
  );
  if (res.stdout) process.stdout.write(res.stdout);
  if (res.stderr) process.stderr.write(res.stderr);
  return res;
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
  const output = `${res.stdout || ""}\n${res.stderr || ""}`;
  if (res.status !== 0 && /8000007|Project not found|does not exist/i.test(output)) {
    console.log(`Project ${site.cfProject} not found — creating it first...`);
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
  }
  if (res.status !== 0) process.exit(res.status ?? 1);

  const finalOut = `${res.stdout || ""}\n${res.stderr || ""}`;
  const urls = [...finalOut.matchAll(/https:\/\/[a-z0-9-]+\.pages\.dev/gi)].map(m => m[0].toLowerCase());
  const expectedHost = site.origin.toLowerCase();
  if (urls.length && !urls.some(u => u === expectedHost || u.endsWith(`.${expectedHost.replace(/^https:\/\//, "")}`))) {
    console.warn(`WARNING: Cloudflare assigned ${urls[0]} instead of expected ${site.origin}. Update site origins if subdomain was taken.`);
  }
}
console.log("\nAll requested sites deployed.");
