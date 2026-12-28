// Serve all 5 Kula sites locally on distinct loopback hostnames/ports.
// Usage:
//   node scripts/dev-serve.mjs          # serves sites/ as-is (HTTPS URLs intact; for check_site.mjs --local-site)
//   node scripts/dev-serve.mjs --local  # stages local-origin rewritten copies for full local E2E / visual review
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { SITES, buildAll, resolveAgenticWebDir } from "./build.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function startServers({ localRewrite = false, verbose = false } = {}) {
  const agenticWebDir = resolveAgenticWebDir();
  const serveScript = path.join(agenticWebDir, "skills", "agentify-website", "scripts", "serve_site.mjs");
  const baseDir = localRewrite
    ? path.join(os.tmpdir(), "kula-local-sites")
    : path.join(ROOT, "sites");

  if (localRewrite) {
    buildAll({ localStageDir: baseDir });
  }

  const children = [];
  for (const s of SITES) {
    const dir = path.join(baseDir, s.dir);
    const child = spawn(
      process.execPath,
      [serveScript, dir, "--port", String(s.port), "--open-as", s.host],
      { stdio: ["ignore", "pipe", "pipe"] }
    );
    child.stdout.on("data", d => verbose && process.stdout.write(`[${s.dir}] ${d}`));
    child.stderr.on("data", d => process.stderr.write(`[${s.dir} err] ${d}`));
    children.push(child);
  }

  return {
    baseDir,
    stop() {
      for (const c of children) {
        try { c.kill(); } catch {}
      }
    },
  };
}

const isDirect = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirect) {
  const localRewrite = process.argv.includes("--local");
  const srv = startServers({ localRewrite, verbose: true });
  console.log(`Serving 5 sites (${localRewrite ? "local-origin rewritten" : "production URLs"}):`);
  for (const s of SITES) console.log(`  ${s.dir.padEnd(13)} -> ${s.localOrigin}/`);
  const cleanup = () => { srv.stop(); process.exit(0); };
  process.on("SIGINT", cleanup);
  process.on("SIGTERM", cleanup);
}
