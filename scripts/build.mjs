// Build, sync, check, or locally stage all 5 Kula static sites.
// Usage:
//   node scripts/build.mjs                  # sync runtime + shared libs + _headers + build networks
//   node scripts/build.mjs --sync-shared    # sync shared/*.js into sites/*/lib/ only (offline-safe)
//   node scripts/build.mjs --check          # verify zero drift + official build_network.mjs --check
//   node scripts/build.mjs --local-stage <dir>  # build local-origin copies for offline E2E/visual tests
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SHARED_DIR = path.join(ROOT, "shared");
const RUNTIME_SRC = path.join(SHARED_DIR, "runtime");
const HEADERS_TPL = path.join(SHARED_DIR, "headers-template.txt");

const BOARD_LIBS = ["community-actions.js", "handoff.js", "proposal.js", "catalog.js", "board.js", "board.css", "confirm.js", "confirm.css", "community.css", "board-marks.svg", "pixel-items.js"];

// Local previews and verification can coexist with another checkout.
const basePort = Number(process.env.KULA_BASE_PORT || 8080);
if (!Number.isInteger(basePort) || basePort < 1024 || basePort > 65531) {
  throw new Error("KULA_BASE_PORT must be an integer from 1024 to 65531.");
}

export const SITES = [
  {
    dir: "hub",
    key: "hub",
    network: "kula_hub",
    cfProject: "kula-hub",
    origin: "https://kula-hub.pages.dev",
    host: "127.0.0.1",
    sharedLibs: ["catalog.js", "handoff.js", "ring-engine.js", "proposal.js", "board-marks.svg", "pixel-items.js"],
  },
  {
    dir: "maple",
    key: "maple",
    network: "maple_swap_desk",
    cfProject: "kula-maple-hall",
    origin: "https://kula-maple-hall.pages.dev",
    host: "localhost",
    sharedLibs: BOARD_LIBS,
  },
  {
    dir: "riverside",
    key: "riverside",
    network: "riverside_swap_desk",
    cfProject: "kula-riverside",
    origin: "https://kula-riverside.pages.dev",
    host: "localhost",
    sharedLibs: BOARD_LIBS,
  },
  {
    dir: "fixit",
    key: "fixit",
    network: "fixit_swap_desk",
    cfProject: "kula-fixit-cafe",
    origin: "https://kula-fixit-cafe.pages.dev",
    host: "localhost",
    sharedLibs: BOARD_LIBS,
  },
  {
    dir: "tool-library",
    key: "tool_library",
    network: "tool_library_swap_desk",
    cfProject: "kula-tool-library",
    origin: "https://kula-tool-library.pages.dev",
    host: "localhost",
    sharedLibs: BOARD_LIBS,
  },
].map((site, i) => {
  const port = basePort + i;
  return { ...site, port, localOrigin: `http://${site.host}:${port}` };
});

export function resolveAgenticWebDir() {
  const candidates = [
    process.env.AGENTIC_WEB_DIR,
    path.resolve(ROOT, "..", "agentic-web"),
  ].filter(Boolean);
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, "skills", "agentify-website", "scripts", "build_network.mjs"))) {
      return dir;
    }
  }
  throw new Error("Could not find agentic-web repo. Set AGENTIC_WEB_DIR to your local cognizant-ai-labs/agentic-web clone.");
}

function listFiles(dir, base = dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full, base));
    else out.push(path.relative(base, full).replace(/\\/g, "/"));
  }
  return out.sort();
}

function assertDirsIdentical(srcDir, dstDir, label) {
  const srcFiles = listFiles(srcDir);
  const dstFiles = listFiles(dstDir);
  if (JSON.stringify(srcFiles) !== JSON.stringify(dstFiles)) {
    throw new Error(`${label} file list differs from source.`);
  }
  for (const rel of srcFiles) {
    const a = fs.readFileSync(path.join(srcDir, rel));
    const b = fs.readFileSync(path.join(dstDir, rel));
    if (!a.equals(b)) throw new Error(`${label} drift in ${rel}`);
  }
}

function renderHeaders(network) {
  const tpl = fs.readFileSync(HEADERS_TPL, "utf8").replace(/\r\n/g, "\n");
  return tpl.replace(/__NETWORK_FILE__/g, `${network}.network.json`);
}

function syncSharedLibsFor(siteDir, libs, checkOnly) {
  const libDir = path.join(siteDir, "lib");
  for (const file of libs) {
    const src = path.join(SHARED_DIR, file);
    if (!fs.existsSync(src)) throw new Error(`Missing shared library: ${file}`);
    const dst = path.join(libDir, file);
    if (checkOnly) {
      if (!fs.existsSync(dst) || !fs.readFileSync(src).equals(fs.readFileSync(dst))) {
        throw new Error(`Shared lib drift: ${path.relative(ROOT, dst)}`);
      }
    } else {
      fs.mkdirSync(libDir, { recursive: true });
      fs.copyFileSync(src, dst);
    }
  }
}

function syncTemplate(checkOnly) {
  const tplDir = path.join(ROOT, "templates", "community");
  if (!fs.existsSync(tplDir)) return;
  syncSharedLibsFor(tplDir, BOARD_LIBS, checkOnly);
  const expectedHeaders = renderHeaders("community_swap_desk");
  const headersPath = path.join(tplDir, "_headers");
  if (checkOnly) {
    const actual = fs.existsSync(headersPath) ? fs.readFileSync(headersPath, "utf8").replace(/\r\n/g, "\n") : "";
    if (actual !== expectedHeaders) throw new Error("_headers drift in templates/community");
  } else {
    fs.writeFileSync(headersPath, expectedHeaders);
  }
}

function runBuildNetwork(agenticWebDir, siteDir, network, checkOnly) {
  const script = path.join(agenticWebDir, "skills", "agentify-website", "scripts", "build_network.mjs");
  const args = [
    script,
    path.join(siteDir, `${network}.hocon`),
    "--manifest",
    path.join(siteDir, "agent-manifest.json"),
  ];
  if (checkOnly) args.push("--check");
  const out = execFileSync(process.execPath, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  return out.trim();
}

function rewriteOriginsInFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  let text = fs.readFileSync(filePath, "utf8");
  for (const s of SITES) {
    text = text.split(s.origin).join(s.localOrigin);
  }
  fs.writeFileSync(filePath, text);
}

export function buildAll({ syncSharedOnly = false, checkOnly = false, localStageDir = null } = {}) {
  if (syncSharedOnly) {
    for (const s of SITES) {
      const siteDir = path.join(ROOT, "sites", s.dir);
      if (fs.existsSync(siteDir)) syncSharedLibsFor(siteDir, s.sharedLibs, false);
    }
    syncTemplate(false);
    return;
  }

  if (localStageDir) {
    let agenticWebDir = null;
    try { agenticWebDir = resolveAgenticWebDir(); } catch {}
    fs.rmSync(localStageDir, { recursive: true, force: true });
    fs.mkdirSync(localStageDir, { recursive: true });
    for (const s of SITES) {
      const srcDir = path.join(ROOT, "sites", s.dir);
      const dstDir = path.join(localStageDir, s.dir);
      fs.cpSync(srcDir, dstDir, { recursive: true });
      fs.rmSync(path.join(dstDir, "runtime"), { recursive: true, force: true });
      fs.cpSync(RUNTIME_SRC, path.join(dstDir, "runtime"), { recursive: true });
      syncSharedLibsFor(dstDir, s.sharedLibs, false);
      fs.writeFileSync(path.join(dstDir, "_headers"), renderHeaders(s.network));
      for (const rel of [
        `${s.network}.hocon`,
        `${s.network}.network.json`,
        "agent-manifest.json",
        "index.html",
        "listings.json",
        "lib/catalog.js",
        "lib/confirm.js",
        ".well-known/nsdeploy.json",
      ]) {
        rewriteOriginsInFile(path.join(dstDir, rel));
      }
      if (agenticWebDir) runBuildNetwork(agenticWebDir, dstDir, s.network, false);
    }
    return;
  }

  const agenticWebDir = resolveAgenticWebDir();

  for (const s of SITES) {
    const siteDir = path.join(ROOT, "sites", s.dir);
    if (!fs.existsSync(siteDir)) throw new Error(`Missing site directory: ${siteDir}`);
    const runtimeDst = path.join(siteDir, "runtime");
    if (checkOnly) {
      assertDirsIdentical(RUNTIME_SRC, runtimeDst, `${s.dir}/runtime`);
      syncSharedLibsFor(siteDir, s.sharedLibs, true);
      const expectedHeaders = renderHeaders(s.network);
      const actualHeaders = fs.readFileSync(path.join(siteDir, "_headers"), "utf8").replace(/\r\n/g, "\n");
      if (actualHeaders !== expectedHeaders) throw new Error(`_headers drift in ${s.dir}`);
      runBuildNetwork(agenticWebDir, siteDir, s.network, true);
    } else {
      fs.rmSync(runtimeDst, { recursive: true, force: true });
      fs.cpSync(RUNTIME_SRC, runtimeDst, { recursive: true });
      syncSharedLibsFor(siteDir, s.sharedLibs, false);
      fs.writeFileSync(path.join(siteDir, "_headers"), renderHeaders(s.network));
      const report = runBuildNetwork(agenticWebDir, siteDir, s.network, false);
      console.log(`== built ${s.dir} (${s.network})\n${report}`);
    }
  }
  syncTemplate(checkOnly);
}

const isDirect = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirect) {
  const args = process.argv.slice(2);
  const stageIdx = args.indexOf("--local-stage");
  const localStageDir = stageIdx >= 0 ? path.resolve(args[stageIdx + 1]) : null;
  buildAll({
    syncSharedOnly: args.includes("--sync-shared"),
    checkOnly: args.includes("--check"),
    localStageDir,
  });
}
