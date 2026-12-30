// Shared community swap-desk action definitions and validation.
// Used by site-actions.js (availability: "local-only") and bridge/bridge-actions.js (availability: "bridge").
import { isValidCategoryTag, offerCapability, PRESCREEN_VERDICTS } from "./catalog.js";

const ID_RE = /^[a-z0-9_-]{1,48}$/;

function isActiveListing(listing, today) {
  if (!listing?.expiresAt) return true;
  return String(listing.expiresAt) >= String(today);
}

async function defaultFetchListings(listingsUrl) {
  const res = await fetch(listingsUrl);
  if (!res.ok) throw new Error(`Could not load listings (${res.status}).`);
  return res.json();
}

export function createCommunityHandlers({
  community,
  listingsUrl,
  loadListings = null,
  getToday = () => new Date().toISOString().slice(0, 10),
}) {
  const offersKey = `offers_${community}`;
  const prescreenKey = `prescreen_${community}`;

  async function readBoard() {
    const data = loadListings ? await loadListings() : await defaultFetchListings(listingsUrl);
    const boardCommunity = data.community || community;
    const boardOrigin = data.origin || "";
    const today = getToday();
    const active = (data.listings || [])
      .filter(l => isActiveListing(l, today))
      .map(l => ({
        ...l,
        community: boardCommunity,
        communityOrigin: boardOrigin,
      }));
    return { boardCommunity, boardOrigin, active };
  }

  return {
    offersKey,
    prescreenKey,

    async listOpenOffers() {
      const { active } = await readBoard();
      return {
        ok: true,
        count: active.length,
        note: "Offers sent as private data.",
        sly_data: { [offersKey]: active },
      };
    },

    async checkConcession(args) {
      const offerId = String(args?.offer_id || "").trim().toLowerCase();
      if (!offerId) return { ok: false, reason: "Missing offer_id." };
      const { active } = await readBoard();
      const listing = active.find(l => l.id.toLowerCase() === offerId);
      if (!listing) return { ok: false, reason: `No active listing found for '${offerId}'.` };
      return {
        ok: true,
        offer_id: listing.id,
        offer_tag: isValidCategoryTag(listing.offer?.category, listing.offer?.tag) ? listing.offer.tag : "unspecified",
        capability: offerCapability(listing.offer),
        handoff: listing.handoff,
        concessions: (listing.concessions || []).map(({ id, text }) => ({ id, text })),
      };
    },

    async submitPrescreen(args, context) {
      const offer_id = String(args?.offer_id || "").trim().toLowerCase();
      const want_id = String(args?.want_id || "").trim().toLowerCase();
      const clause_id = args?.clause_id === null || args?.clause_id === undefined
        ? ""
        : String(args.clause_id).trim().toLowerCase();
      const verdict = String(args?.verdict || "").trim().toLowerCase();
      const reason = typeof args?.terms === "string" ? args.terms.trim() : "";

      if (!offer_id) return { ok: false, reason: "Missing offer_id." };
      if (!ID_RE.test(want_id)) {
        return { ok: false, reason: "Copy want_id exactly from the request, including any ASCII hyphen. Keep 'you' unchanged." };
      }
      if (!PRESCREEN_VERDICTS.includes(verdict)) {
        return { ok: false, reason: "verdict must be 'pass', 'fail' or 'clarify'." };
      }
      if (reason.length > 200 || (verdict !== "pass" && !reason)) {
        return { ok: false, reason: "For fail or clarify, supply a 1–200 character reason in terms. For pass, omit terms." };
      }

      const { active, boardCommunity } = await readBoard();
      const listing = active.find(l => l.id.toLowerCase() === offer_id);
      if (!listing) {
        return { ok: false, reason: `Unknown or expired offer_id '${offer_id}'.` };
      }
      const concessions = Array.isArray(listing.concessions) ? listing.concessions : [];
      const availableIds = concessions.map(c => c.id).join(", ") || "none";
      const clause = clause_id && concessions.find(c => c.id.toLowerCase() === clause_id);
      if (verdict === "pass" && (!clause || typeof clause.text !== "string" || !clause.text.trim())) {
        return {
          ok: false,
          reason: `Choose a published clause for ${listing.id}. Available clause_ids: ${availableIds}.`,
        };
      }
      if (verdict !== "pass" && clause_id) {
        return { ok: false, reason: "Use an empty string for clause_id when the verdict is fail or clarify." };
      }

      const record = {
        offer_id: listing.id,
        capability: offerCapability(listing.offer),
        want_id,
        clause_id: clause ? clause.id : null,
        clause_text: clause ? clause.text : null,
        verdict,
        // Only the board can supply terms. Older callers may still send a paraphrase.
        terms: verdict === "pass" ? clause.text : reason,
        community: boardCommunity,
        checked_at: new Date().toISOString(),
      };

      // Merge into prior slyData so ephemeral bridge iframes never overwrite an earlier prescreen in the same turn.
      const prevRaw = context?.slyData?.[prescreenKey];
      const existing = Array.isArray(prevRaw) ? [...prevRaw] : (prevRaw ? [prevRaw] : []);
      const idx = existing.findIndex(r => r?.offer_id === record.offer_id && r?.want_id === record.want_id);
      if (idx >= 0) existing[idx] = record;
      else existing.push(record);

      return {
        ok: true,
        offer_id: record.offer_id,
        want_id: record.want_id,
        clause_id: record.clause_id ?? "",
        verdict,
        note: "Pre-screen recorded privately. The member still needs to confirm.",
        sly_data: { [prescreenKey]: existing },
      };
    },
  };
}

export function registerCommunityActions(actions, {
  community,
  listingsUrl,
  availability = "local-only",
  callerOrigins = [],
  loadListings = null,
  getToday,
}) {
  const h = createCommunityHandlers({ community, listingsUrl, loadListings, getToday });
  const baseMeta = availability === "bridge"
    ? { availability: "bridge", callerOrigins }
    : { availability: "local-only" };
  const text = { type: "string" };
  const id = { type: "string", minLength: 1, maxLength: 48 };
  const offerId = { ...id, description: "Copy offer_id from the current request, including ASCII hyphens." };
  const clauseId = { type: "string", maxLength: 32 };
  const verdict = { type: "string", enum: PRESCREEN_VERDICTS };
  // The runtime validates just the public receipt. Failure receipts carry ok and reason.
  const result = (properties, required = []) => ({
    type: "object",
    properties: { ok: { type: "boolean" }, reason: text, ...properties },
    required: ["ok", ...required],
    additionalProperties: false,
  });

  actions.register({
    name: "list_open_offers",
    description: "Load open offers privately. Takes no arguments. Report the returned count.",
    effect: "read",
    ...baseMeta,
    slyData: { reads: [], writes: [h.offersKey] },
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    outputSchema: result({ count: { type: "integer", minimum: 0 }, note: text }, ["count", "note"]),
    execute: h.listOpenOffers,
  });

  actions.register({
    name: "check_concession",
    description: "Read the offer’s capability, handoff and published clauses before a pre-screen. Use only IDs returned for this offer.",
    effect: "read",
    ...baseMeta,
    slyData: { reads: [], writes: [] },
    inputSchema: {
      type: "object",
      properties: { offer_id: offerId },
      required: ["offer_id"],
      additionalProperties: false,
    },
    outputSchema: result({
      offer_id: id,
      offer_tag: text,
      capability: text,
      handoff: text,
      concessions: {
        type: "array",
        items: {
          type: "object",
          properties: { id: { ...clauseId, minLength: 1 }, text },
          required: ["id", "text"],
          additionalProperties: false,
        },
      },
    }),
    execute: h.checkConcession,
  });

  actions.register({
    name: "submit_prescreen",
    description: "Record a private pre-screen after checking clauses. Verify result.ok, both IDs and the returned verdict before reporting it.",
    effect: "read",
    ...baseMeta,
    slyData: { reads: [h.prescreenKey], writes: [h.prescreenKey] },
    inputSchema: {
      type: "object",
      properties: {
        offer_id: offerId,
        want_id: { ...id, description: "Copy want_id from this request, including ASCII hyphens. Preserve 'you'." },
        clause_id: { ...clauseId, description: "For pass, the exact id from check_concession. For fail or clarify, an empty string." },
        verdict: { ...verdict, description: "Pass for a compatible clause, fail for a conflict, clarify for missing detail." },
        terms: { type: "string", maxLength: 200, description: "For fail, explain the conflict. For clarify, name the missing detail. For pass, omit this field. The board supplies the exact terms." },
      },
      required: ["offer_id", "want_id", "clause_id", "verdict"],
      additionalProperties: false,
    },
    outputSchema: result({ offer_id: id, want_id: id, clause_id: clauseId, verdict, note: text }),
    execute: h.submitPrescreen,
  });
}
