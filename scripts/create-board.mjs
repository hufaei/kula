// Create a self-contained board without an account, an API key or a network connection.
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { SITES } from "./build.mjs";
import { COMMUNITY_META, HANDOFF_MODES, isValidCategoryTag } from "../shared/catalog.js";
import { createCommunityHandlers } from "../shared/community-actions.js";
import { cloneData, validateData } from "../shared/runtime/actions.js";
import { parseHocon } from "../shared/runtime/hocon.js";
import { AgentNetwork, isMcpTool, validateNetwork } from "../shared/runtime/kernel.js";

const ROOT = path.resolve(import.meta.dirname, "..");
const TEMPLATE = path.join(ROOT, "templates/community");
const HUB = SITES.find(site => site.key === "hub").origin;
const BOARD = SITES.find(site => site.key === "maple");
const template = file => fs.readFileSync(path.join(TEMPLATE, file), "utf8").replaceAll("\r\n", "\n");
const usage = `npm run create-board -- --key oak --name "Oak Exchange" --origin https://oak.example.org
  [--listings ./offers.json]  Public listing array or board JSON. Defaults to a fictional sample.
  [--out ./oak]              New directory. Defaults to ./<key>. Never overwrites a directory.
See docs/board-onboarding.md for listing fields, hosting and Hub registration.`;

function identity({ key, name, origin }) {
  if (!/^[a-z][a-z0-9_]{0,19}$/.test(key || "")) {
    throw new Error("--key needs 1–20 lowercase letters, digits or underscores, starting with a letter.");
  }
  // Existing Tool Library listing IDs use the shorter prefix "tool-".
  if (["you", "tool", "prototype", "constructor"].includes(key) || SITES.some(site => site.key === key)) {
    throw new Error("--key is reserved or already in use. Choose a new community key.");
  }
  if (!name?.trim() || name.length > 80 || /[\p{Cc}<>{}]/u.test(name)) {
    throw new Error("--name needs 1–80 characters without controls, angle brackets or braces.");
  }
  const url = URL.parse(origin);
  if (!url || !/^https:\/\/[^/?#@\\\s]+\/?$/i.test(origin) || isMcpTool(url.href)
      || (!url.hostname.startsWith("[") && url.hostname.split(".").some(label => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)))) {
    throw new Error("--origin must be an HTTPS origin without credentials, path, query, fragment or an mcp host label.");
  }
  // After Hub registration an independent board can still regenerate its own releases.
  if (COMMUNITY_META[key] && COMMUNITY_META[key].origin !== url.origin) {
    throw new Error("--key belongs to a different HTTPS origin.");
  }
  if (url.origin === HUB || Object.values(COMMUNITY_META).some(board => board.key !== key && board.origin === url.origin)) {
    throw new Error("--origin is already registered. Use a separate HTTPS origin.");
  }
  return { community: key, name: name.trim(), origin: url.origin };
}

// Apply the same strict object, enum and calendar-date checks as the action runtime.
const record = properties => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });
const text = { type: "string", minLength: 1 };
const item = record({ category: text, tag: text, text });
const listing = record({
  id: text, member: text, offer: item, want: item,
  concessions: { type: "array", items: record({ id: text, text }) },
  handoff: { type: "string", enum: Object.values(HANDOFF_MODES) },
  contact_channel: text, expiresAt: { type: "string", format: "date" },
});

function loadListings(board, file) {
  if (file === undefined) {
    const [sample] = JSON.parse(template("listings.json")).listings;
    sample.id = `${board.community}-01`;
    sample.expiresAt = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);
    return [sample];
  }
  const raw = fs.readFileSync(file, "utf8");
  let input;
  try { input = JSON.parse(raw); }
  catch { throw new Error("--listings must contain valid JSON."); }
  if (Array.isArray(input)) return input;
  if (!Array.isArray(input?.listings)) throw new Error("--listings needs a JSON array or a board object containing listings.");
  for (const field of ["community", "name", "origin"]) {
    if (field in input && input[field] !== board[field]) throw new Error(`--listings ${field} does not match the board.`);
  }
  return input.listings;
}

async function checkListings(board) {
  const { community, listings } = board;
  validateData({ type: "array", minItems: 1, items: listing }, listings, "listings");
  const ids = new Set();
  for (const [i, row] of listings.entries()) {
    const at = `listings[${i}]`;
    // Keep both IDs short enough for the Hub's 140-character check requests.
    if (!row.id.startsWith(`${community}-`) || !/^[a-z0-9_-]{1,24}$/.test(row.id) || row.id.endsWith("-") || ids.has(row.id)) {
      throw new Error(`${at}.id must be unique, start with ${community}- and use up to 24 lowercase letters, digits, underscores or hyphens.`);
    }
    ids.add(row.id);
    for (const side of ["offer", "want"]) {
      const { category, tag } = row[side];
      if (!isValidCategoryTag(category, tag)) throw new Error(`${at}.${side} needs a category and tag pair from shared/catalog.js.`);
    }
    const clauses = new Set();
    for (const [j, clause] of row.concessions.entries()) {
      if (!/^[a-z0-9_-]{1,32}$/.test(clause.id) || clauses.has(clause.id)) {
        throw new Error(`${at}.concessions[${j}].id must be unique within this listing and use 1–32 lowercase letters, digits, underscores or hyphens.`);
      }
      clauses.add(clause.id);
    }
    if ([row.member, row.contact_channel, row.offer.text, row.want.text, ...row.concessions.map(c => c.text)].some(value => !value.trim())) {
      throw new Error(`${at} contains blank public text.`);
    }
    if (/@[\w.-]+\.\w{2,}|\b\d{3}[-.\s]?\d{3}[-.\s]?\d{4}\b/.test(JSON.stringify(row))) {
      throw new Error(`${at} appears to contain an email or phone number. Use a public group handle.`);
    }
  }
  const handlers = createCommunityHandlers({ community, loadListings: () => board });
  const offers = cloneData(await handlers.listOpenOffers());
  if (offers.count !== listings.length) throw new Error("Remove expired listings before publishing. Check expiresAt against today's UTC date.");
}

function writeSite(out, board, sample) {
  const { community: key, name, origin } = board;
  const networkName = `${key}_swap_desk`;
  const networkUrl = `${origin}/${networkName}`;
  const manifest = JSON.parse(template("agent-manifest.json").replaceAll("community_swap_desk", networkName));
  manifest.brand = name;
  const hocon = template("community_swap_desk.hocon")
    .replaceAll("offers_community", `offers_${key}`).replaceAll("prescreen_community", `prescreen_${key}`)
    .replaceAll("Community Swap Board", () => JSON.stringify(name).slice(1, -1));
  const config = parseHocon(hocon);
  // This single-agent template lists exactly its three website actions. Materialize
  // their toolbox entries as build_network.mjs does, using the vendored runtime.
  const [desk] = config.tools;
  for (const tool of desk.tools) config.tools.push({ name: tool, toolbox: tool });
  const network = new AgentNetwork(config, networkName);
  const { errors } = validateNetwork(network);
  if (errors.length) throw new Error(errors.join("\n"));

  fs.mkdirSync(path.dirname(out), { recursive: true });
  try { fs.mkdirSync(out); }
  catch (error) {
    if (error.code === "EEXIST") throw new Error(`Output already exists. Choose a new --out directory. No files changed in ${out}.`);
    throw error;
  }
  const write = (file, data) => fs.writeFileSync(path.join(out, file), data);
  const json = (file, data) => write(file, JSON.stringify(data, null, 2) + "\n");
  fs.mkdirSync(path.join(out, "bridge"));
  fs.mkdirSync(path.join(out, ".well-known"));
  fs.mkdirSync(path.join(out, "lib"));
  fs.cpSync(path.join(ROOT, "shared/runtime"), path.join(out, "runtime"), { recursive: true });
  for (const file of BOARD.sharedLibs) fs.copyFileSync(path.join(ROOT, "shared", file), path.join(out, "lib", file));
  fs.copyFileSync(path.join(ROOT, "LICENSE"), path.join(out, "LICENSE"));
  // The official bridge HTML is identical for all boards. Only its adjacent manifest varies.
  fs.copyFileSync(path.join(ROOT, "sites", BOARD.dir, "bridge/action-bridge.html"), path.join(out, "bridge/action-bridge.html"));
  json("bridge/agent-manifest.json", { networks: [{ name: networkName }], actions: { version: 1, module: "./bridge-actions.js" } });
  for (const file of ["site-actions.js", "bridge/bridge-actions.js", "confirm.js"]) {
    write(file, template(file).replaceAll('"community"', JSON.stringify(key)));
  }
  for (const file of ["styles.css", "assistant.css", "site.js"]) write(file, template(file));
  const title = name.replaceAll("&", "&amp;");
  const index = template("index.html").replace('data-community="community"', `data-community="${key}"`);
  write("index.html", (sample ? index : index.replace("Sample listings", "Open listings").replace("Filter sample listings", "Filter listings"))
    .replaceAll("Community Swap Board", () => title));
  write("confirm.html", template("confirm.html").replace("community.pages.dev", new URL(origin).host)
    .replaceAll("Community Swap Board", () => title));
  json("listings.json", board);
  json("agent-manifest.json", manifest);
  json("agent-mcp.json", manifest.agent_mcp);
  json(".well-known/nsdeploy-agent.json", manifest.agent_mcp);
  json(".well-known/nsdeploy.json", manifest.linking);
  json(`${networkName}.network.json`, config);
  write(`${networkName}.hocon`, hocon);
  write("links.json", template("links.json").replaceAll("community_swap_desk", networkName));
  write("_headers", template("_headers").replaceAll("community_swap_desk", networkName));
  json("registration.json", {
    hubOrigin: HUB, sample,
    communityMeta: {
      key, dir: key.replaceAll("_", "-"), name, shortName: name, subtitle: "Community swap board",
      origin, networkName, networkUrl, color: "#B45309", soft: "#FEF3C7", paper: "#FFFBF2",
    },
    allowed_peers: [origin],
    link_labels: { [networkUrl]: name },
    tools: [networkUrl],
    allow: { from_downstream: { sly_data: desk.allow.to_upstream.sly_data } },
  });
  console.log(`Created ${out}\nNetwork URL after deployment: ${networkUrl}`);
  if (sample) console.log("Fictional sample only. Use --listings with public, approved offers before registration.");
  console.log("To request Hub registration, follow docs/board-onboarding.md with registration.json. Nothing was published or registered.");
}

async function main() {
  const { values } = parseArgs({ options: {
    key: { type: "string" }, name: { type: "string" }, origin: { type: "string" },
    listings: { type: "string" }, out: { type: "string" }, help: { type: "boolean", short: "h" },
  } });
  if (values.help) return console.log(usage);
  const board = identity(values);
  board.listings = loadListings(board, values.listings);
  await checkListings(board);
  writeSite(path.resolve(values.out ?? board.community), board, values.listings === undefined);
}

main().catch(error => {
  console.error(`create-board: ${error.message}\n${usage}`);
  process.exitCode = 1;
});
