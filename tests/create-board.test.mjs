import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { it } from "node:test";
import { pathToFileURL } from "node:url";
import { findRings, makeYouListing } from "../shared/ring-engine.js";
import { buildProposal, encodeProposalFragment } from "../shared/proposal.js";

const root = path.resolve(import.meta.dirname, "..");
const cli = path.join(root, "scripts/create-board.mjs");
const name = 'Oak "Workshop" & Repair';
const origin = "https://oak.example.org";
const hub = "https://kula-hub.pages.dev";

function fixture(t) {
  const cwd = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "kula-board-")));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const run = (options = {}) => spawnSync(process.execPath, [
    cli, ...Object.entries({ key: "oak", name, origin, ...options }).flatMap(([k, v]) => [`--${k}`, v]),
  ], { cwd, encoding: "utf8" });
  const read = file => fs.readFileSync(path.join(cwd, "oak", file), "utf8");
  const load = file => JSON.parse(read(file));
  const write = data => fs.writeFileSync(path.join(cwd, "offers.json"), JSON.stringify(data));
  return { cwd, run, read, load, write };
}

it("creates a deployable board, self-contained network, and separate registration request", async t => {
  const { run, cwd, read, load } = fixture(t);
  const hubManifest = path.join(root, "sites/hub/agent-manifest.json");
  const before = fs.readFileSync(hubManifest, "utf8");
  const result = run({ origin: origin + "/" });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Fictional sample/);
  assert.equal(fs.readFileSync(hubManifest, "utf8"), before);
  const network = "oak_swap_desk";
  const board = load("listings.json");
  assert.equal(board.listings[0].id, "oak-01");
  assert.equal(board.origin, origin);
  assert.match(read("index.html"), /Oak "Workshop" &amp; Repair/);
  assert.match(read("index.html"), /data-community="oak"/);
  assert.match(read("confirm.html"), /oak\.example\.org/);
  assert.match(read("confirm.js"), /startConfirmation\("oak"\)/);
  const manifest = load("agent-manifest.json");
  assert.equal(manifest.brand, name);
  assert.deepEqual(manifest.allowed_peers, []);
  assert.equal(manifest.peer_policy.mode, "closed");
  assert.equal(manifest.networks[0].hocon, "./oak_swap_desk.network.json");
  assert.deepEqual(load(".well-known/nsdeploy.json"), manifest.linking);
  assert.deepEqual(load(".well-known/nsdeploy-agent.json"), manifest.agent_mcp);
  assert.deepEqual(load("agent-mcp.json"), manifest.agent_mcp);
  assert.deepEqual(load("links.json").networks, { [network]: {} });
  assert.equal(load("bridge/agent-manifest.json").networks[0].name, network);
  assert.match(read("bridge/action-bridge.html"), /runtime\/action-bridge\.js/);
  assert.ok(read("runtime/index.js") && read("runtime/sandbox-worker.js") && read("lib/confirm.js"));
  const headers = read("_headers");
  for (const file of ["agent-manifest.json", "links.json", "listings.json", "oak_swap_desk.network.json"]) {
    assert.ok(headers.includes(`/${file}\n  Access-Control-Allow-Origin: *`));
  }
  assert.match(headers, /sandbox-worker\.js\n  Content-Security-Policy: default-src 'none'/);
  const registration = load("registration.json");
  assert.equal(registration.sample, true);
  assert.deepEqual(registration.allowed_peers, [origin]);
  assert.deepEqual(registration.tools, [`${origin}/${network}`]);
  const config = load(`${network}.network.json`);
  assert.equal(config.commondefs.replacement_strings.site_name, name);
  assert.deepEqual(config.tools[0].allow.to_upstream.sly_data, ["offers_oak", "prescreen_oak"]);
  assert.deepEqual(registration.allow.from_downstream, config.tools[0].allow.to_upstream);
  assert.deepEqual(config.tools.slice(1).map(t => t.toolbox), manifest.actions.agentTools.map(a => `website_${a}`));
  const { AgentNetwork, validateNetwork } = await import(pathToFileURL(path.join(cwd, "oak/runtime/kernel.js")));
  const built = new AgentNetwork(config, network);
  assert.deepEqual(validateNetwork(built).errors, []);
  assert.equal(built.findFrontMan(), "swap_desk");
  const second = run({ name: "Replacement" });
  assert.equal(second.status, 1);
  assert.match(second.stderr, /already exists/);
  assert.deepEqual(load("listings.json"), board);
});

function example() {
  const [item] = JSON.parse(fs.readFileSync(path.join(root, "templates/community/listings.json"))).listings;
  return { ...item, id: "oak-99", expiresAt: "2099-12-31", concessions: [{ id: "plaza", text: "Can meet at the library plaza on Monday." }] };
}

it("runs the generated bridge with supplied terms and decodes a matching invitation on that board", async t => {
  const { run, cwd, read, load, write } = fixture(t);
  const item = example();
  write([item]);
  const result = run({ listings: "offers.json" });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(load("listings.json"), { community: "oak", name, origin, listings: [item] });
  assert.equal(load("registration.json").sample, false);
  assert.doesNotMatch(read("index.html"), /sample listings/i);
  const local = file => pathToFileURL(path.join(cwd, "oak", file));
  t.mock.method(globalThis, "fetch", async url => {
    assert.equal(url, local("listings.json").href);
    return Response.json(load("listings.json"));
  });
  const { registerActions } = await import(local("bridge/bridge-actions.js"));
  const actions = new Map();
  registerActions({ register: action => actions.set(action.name, action) });
  for (const action of actions.values()) {
    assert.equal(action.availability, "bridge");
    assert.deepEqual(action.callerOrigins, [hub]);
  }
  const { sly_data: { offers_oak: communityListings } } = await actions.get("list_open_offers").execute({});
  assert.equal(communityListings[0].community, "oak");
  const offer_id = item.id;
  const check = await actions.get("check_concession").execute({ offer_id });
  assert.deepEqual(check.concessions, item.concessions);
  const pass = await actions.get("submit_prescreen").execute({ offer_id, want_id: "you", verdict: "pass", clause_id: "plaza" });
  const { activeRing } = findRings({
    youListing: makeYouListing({ offer: item.want, want: item.offer, rules: { publicSpotOnly: true } }),
    communityListings, prescreens: pass.sly_data.prescreen_oak,
  });
  const proposal = await buildProposal({ cycle: activeRing });
  const { decodeProposalFragment } = await import(local("lib/proposal.js"));
  const invitation = await decodeProposalFragment(encodeProposalFragment(proposal, item.id));
  assert.equal(invitation.ok, true);
  assert.equal(invitation.leg.community, "oak");
  assert.equal(invitation.leg.termsSummary, item.concessions[0].text);
});

it("rejects ambiguous identities, malformed offers, expired terms and private fields before writing", t => {
  const { run, cwd, write } = fixture(t);
  const bad = (args, error) => {
    const result = run(args);
    assert.equal(result.status, 1, result.stdout);
    assert.match(result.stderr, error);
    assert.equal(fs.existsSync(path.join(cwd, "oak")), false);
  };
  for (const key of ["../oak", "maple", "constructor"]) bad({ key }, /--key/);
  for (const origin of ["http://oak.example.org", "https://user@oak.example.org", "https://oak.example.org/a", "https://..", hub]) {
    bad({ origin }, /--origin/);
  }
  bad({ name: "</title>" }, /--name/);
  const row = example();
  for (const [data, error] of [
    [{ community: "another", listings: [row] }, /community does not match/],
    [[row, row], /must be unique/],
    [[{ ...row, concessions: [...row.concessions, ...row.concessions] }], /concessions.*unique/],
    [[{ ...row, want: { ...row.want, category: "bike" } }], /category and tag/],
    [[{ ...row, handoff: "ship" }], /handoff/],
    [[{ ...row, expiresAt: "2099-02-29" }], /expiresAt/],
    [[{ ...row, expiresAt: "2000-01-01" }], /expired/],
    [[{ ...row, contact_channel: "private@example.org" }], /email or phone/],
    [[{ ...row, private_notes: "omit" }], /Unexpected.*private_notes/],
  ]) {
    write(data);
    bad({ listings: "offers.json" }, error);
  }
});
