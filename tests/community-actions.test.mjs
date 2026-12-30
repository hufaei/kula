import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { registerCommunityActions } from "../shared/community-actions.js";

const MOCK_BOARD = {
  community: "fixit",
  origin: "https://kula-fixit-cafe.pages.dev",
  listings: [
    {
      id: "fixit-01",
      member: "Sam",
      offer: { category: "repair", tag: "soldering", text: "2 hours soldering" },
      want: { category: "monitor", tag: "monitor_24", text: "24-inch monitor" },
      concessions: [{ id: "c1", text: "Will inspect first; requester supplies replacement parts." }],
      handoff: "public_spot",
      contact_channel: "Fixit Cafe @Sam",
      expiresAt: "2027-12-31",
    },
    {
      id: "fixit-02",
      member: "Pat",
      offer: { category: "repair", tag: "bike_tuneup", text: "Bike tune-up" },
      want: { category: "tools", tag: "socket_set", text: "Socket set" },
      concessions: [{ id: "c9", text: "Saturday mornings only." }],
      handoff: "public_spot",
      contact_channel: "Fixit Cafe @Pat",
      expiresAt: "2027-12-31",
    },
    {
      id: "fixit-old",
      member: "Old",
      offer: { category: "repair", tag: "soldering", text: "Expired" },
      want: { category: "books", tag: "cookbooks", text: "Books" },
      concessions: [],
      handoff: "public_spot",
      contact_channel: "Fixit Cafe @Old",
      expiresAt: "2024-01-01",
    },
  ],
};

function setup(availability) {
  const registered = new Map();
  registerCommunityActions(
    { register: def => registered.set(def.name, def) },
    {
      community: "fixit",
      listingsUrl: "./listings.json",
      availability,
      callerOrigins: availability === "bridge" ? ["*"] : [],
      loadListings: async () => MOCK_BOARD,
      getToday: () => "2026-12-28",
    }
  );
  return registered;
}

describe("community actions contract", () => {
  it("lists only active offers into sly_data, stamps community metadata, and checks concessions", async () => {
    const local = setup("local-only");
    const bridge = setup("bridge");

    assert.equal(local.get("list_open_offers").availability, "local-only");
    assert.equal(bridge.get("list_open_offers").availability, "bridge");
    assert.deepEqual(bridge.get("list_open_offers").slyData.writes, ["offers_fixit"]);
    assert.deepEqual(bridge.get("submit_prescreen").slyData.writes, ["prescreen_fixit"]);

    const offers = await bridge.get("list_open_offers").execute({});
    assert.equal(offers.ok, true);
    assert.equal(offers.count, 2);
    assert.equal(offers.sly_data.offers_fixit[0].community, "fixit");
    assert.equal(offers.sly_data.offers_fixit[0].communityOrigin, "https://kula-fixit-cafe.pages.dev");

    const okConc = await bridge.get("check_concession").execute({ offer_id: "fixit-01" });
    assert.equal(okConc.ok, true);
    assert.equal(okConc.concessions[0].id, "c1");
    assert.equal(okConc.capability, "soldering");
    assert.deepEqual(Object.keys(okConc).sort(), ["capability", "concessions", "handoff", "offer_id", "offer_tag", "ok"]);

    const badConc = await bridge.get("check_concession").execute({ offer_id: "fixit-old" });
    assert.equal(badConc.ok, false);
  });

  it("validates submit_prescreen boundaries and blocks invalid writes", async () => {
    const actions = setup("bridge");
    const submit = actions.get("submit_prescreen");
    // Runtime checkSchema forbids 'pattern' keyword
    assert.equal("pattern" in submit.inputSchema.properties.want_id, false);

    const invalidCases = [
      { offer_id: "unknown", want_id: "riverside-01", clause_id: "c1", verdict: "pass", terms: "ok" },
      { offer_id: "fixit-01", want_id: "riverside-01", clause_id: "c9", verdict: "pass", terms: "wrong listing clause" },
      { offer_id: "fixit-01", want_id: "riverside-01", clause_id: "", verdict: "pass", terms: "missing clause on pass" },
      { offer_id: "fixit-01", want_id: "bad id!", clause_id: "c1", verdict: "pass", terms: "bad want_id" },
      { offer_id: "fixit-01", want_id: "riverside-01", clause_id: "c1", verdict: "maybe", terms: "bad verdict" },
      { offer_id: "fixit-01", want_id: "riverside-01", clause_id: "c1", verdict: "pass", terms: "x".repeat(201) },
    ];
    for (const args of invalidCases) {
      const res = await submit.execute(args);
      assert.equal(res.ok, false);
      assert.equal(res.sly_data, undefined);
    }

    // Valid pass (including mixed-case LLM input normalized to lowercase)
    const passRes = await submit.execute({
      offer_id: "Fixit-01",
      want_id: "Riverside-01",
      clause_id: "C1",
      verdict: "Pass",
      terms: "Sam will take a look first; Leo buys replacement parts.",
    }, { slyData: {} });
    assert.equal(passRes.ok, true);
    assert.equal(passRes.sly_data.prescreen_fixit.length, 1);
    assert.equal(passRes.sly_data.prescreen_fixit[0].offer_id, "fixit-01");
    assert.equal(passRes.sly_data.prescreen_fixit[0].want_id, "riverside-01");

    // Ephemeral bridge iframe: second fresh handler merges with context.slyData from first call
    const freshBridge = setup("bridge").get("submit_prescreen");
    const failRes = await freshBridge.execute({
      offer_id: "fixit-02",
      want_id: "You",
      clause_id: "",
      verdict: "fail",
      terms: "Only does bicycle work, not electronics.",
    }, { slyData: passRes.sly_data });
    assert.equal(failRes.ok, true);
    assert.equal(failRes.sly_data.prescreen_fixit.length, 2);
    assert.equal(failRes.sly_data.prescreen_fixit[1].clause_id, null);
  });

  it("requires a short explanation without a selected clause for clarification", async () => {
    const submit = setup("bridge").get("submit_prescreen");
    const args = { offer_id: "fixit-01", want_id: "you", clause_id: "", verdict: "clarify" };
    for (const fields of [
      {}, { terms: "  " }, { terms: 42 }, { terms: "x".repeat(201) },
      { terms: "What symptom?", clause_id: "c1" },
    ]) {
      const receipt = await submit.execute({ ...args, ...fields });
      assert.equal(receipt.ok, false);
      assert.equal(receipt.sly_data, undefined);
    }
    const question = await submit.execute({ ...args, terms: "What symptom?" });
    const updated = await submit.execute({ ...args, clause_id: "c1", verdict: "pass" }, { slyData: question.sly_data });
    assert.deepEqual(updated.sly_data.prescreen_fixit.map(r => r.verdict), ["pass"]);
  });
});
