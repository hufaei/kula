// Serve all 5 Kula sites locally on distinct loopback hostnames/ports.
// Usage:
//   node scripts/dev-serve.mjs          # serves sites/ as-is (HTTPS URLs intact; for check_site.mjs --local-site)
//   node scripts/dev-serve.mjs --local  # stages local-origin rewritten copies for full local E2E / visual review
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { SITES, buildAll, resolveAgenticWebDir } from "./build.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".txt": "text/plain; charset=utf-8",
  ".hocon": "text/plain; charset=utf-8",
};

function startBuiltinServer(dir, host, port) {
  const srv = http.createServer((req, res) => {
    const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
    let filePath = path.resolve(dir, `.${urlPath}`);
    if (!filePath.startsWith(path.resolve(dir))) { res.writeHead(403); return res.end(); }
    if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
      filePath = path.join(filePath, "index.html");
    }
    if (!fs.existsSync(filePath)) { res.writeHead(404); return res.end("Not found"); }
    const ext = path.extname(filePath).toLowerCase();
    const headers = {
      "Content-Type": MIME[ext] || "application/octet-stream",
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "no-store",
    };
    if (urlPath.endsWith("/runtime/sandbox-worker.js")) {
      headers["Content-Security-Policy"] = "default-src 'none'; script-src 'self' 'unsafe-eval'; connect-src 'none';";
    }
    res.writeHead(200, headers);
    fs.createReadStream(filePath).pipe(res);
  });
  srv.listen(port, host);
  return srv;
}

export function startServers({ localRewrite = false, verbose = false } = {}) {
  let serveScript = null;
  try {
    const agenticWebDir = resolveAgenticWebDir();
    const candidate = path.join(agenticWebDir, "skills", "agentify-website", "scripts", "serve_site.mjs");
    if (fs.existsSync(candidate)) serveScript = candidate;
  } catch {}

  const baseDir = localRewrite
    ? path.join(os.tmpdir(), `kula-local-sites-${SITES[0].port}`)
    : path.join(ROOT, "sites");

  if (localRewrite) {
    buildAll({ localStageDir: baseDir });
  }

  const children = [];
  const servers = [];
  for (const s of SITES) {
    const dir = path.join(baseDir, s.dir);
    if (serveScript) {
      const child = spawn(
        process.execPath,
        [serveScript, dir, "--port", String(s.port), "--open-as", s.host],
        { stdio: ["ignore", "pipe", "pipe"] }
      );
      child.stdout.on("data", d => verbose && process.stdout.write(`[${s.dir}] ${d}`));
      child.stderr.on("data", d => process.stderr.write(`[${s.dir} err] ${d}`));
      children.push(child);
    } else {
      servers.push(startBuiltinServer(dir, s.host, s.port));
    }
  }

  return {
    baseDir,
    stop() {
      for (const c of children) { try { c.kill(); } catch {} }
      for (const s of servers) { try { s.close(); } catch {} }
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
