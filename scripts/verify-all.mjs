// Runs full Kula verification: unit tests, build drift check, 4x check_partner.mjs, and Hub check_site.mjs.
// Usage:
//   node scripts/verify-all.mjs          # local (serves sites locally + --local-site --scripted-only)
//   node scripts/verify-all.mjs --live   # live HTTPS on Cloudflare Pages (uses CONFORMANCE_OTARI_API_KEY if set)
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { SITES, resolveAgenticWebDir } from "./build.mjs";
import { startServers } from "./dev-serve.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const isLive = process.argv.includes("--live");
const sleep = ms => new Promise(r => setTimeout(r, ms));

function runOrDie(label, args) {
  console.log(`\n=== ${label} ===`);
  const res = spawnSync(process.execPath, args, { cwd: ROOT, stdio: "inherit" });
  if (res.status !== 0) {
    console.error(`FAILED: ${label} (exit ${res.status})`);
    process.exit(res.status ?? 1);
  }
}

const agenticWebDir = resolveAgenticWebDir();
const checkPartner = path.join(agenticWebDir, "skills", "agentify-website", "scripts", "check_partner.mjs");
const checkSite = path.join(agenticWebDir, "conformance", "check_site.mjs");

runOrDie("Build drift check", ["scripts/build.mjs", "--check"]);
runOrDie("Unit & invariant tests", ["--test", "tests/*.test.mjs"]);

let servers = null;
try {
  if (!isLive) {
    servers = startServers({ localRewrite: false, verbose: false });
    await sleep(1500);
  }

  const hubOrigin = isLive ? "https://kula-hub.pages.dev" : "http://127.0.0.1:8080";
  for (const s of SITES.filter(x => x.dir !== "hub")) {
    const netUrl = `${isLive ? s.origin : s.localOrigin}/${s.network}`;
    runOrDie(`check_partner (${s.dir})`, [checkPartner, netUrl, "--origin", hubOrigin]);
  }

  const hubUrl = `${hubOrigin}/`;
  const checkArgs = [checkSite, hubUrl];
  if (!isLive) {
    checkArgs.push("--local-site", "--scripted-only");
  } else if (!process.env.CONFORMANCE_OTARI_API_KEY) {
    checkArgs.push("--scripted-only");
  }
  runOrDie(`check_site (${isLive ? "live" : "local"} Hub)`, checkArgs);
  console.log(`\nALL VERIFICATIONS PASSED (${isLive ? "live" : "local"}).`);
} finally {
  servers?.stop();
}
