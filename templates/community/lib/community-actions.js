// Shared community swap-desk action definitions and validation.
// Used by site-actions.js (availability: "local-only") and bridge/bridge-actions.js (availability: "bridge").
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
        member: listing.member,
        offer: listing.offer,
        handoff: listing.handoff,
        concessions: listing.concessions || [],
      };
    },

    async submitPrescreen(args, context) {
      const offer_id = String(args?.offer_id || "").trim().toLowerCase();
      const want_id = String(args?.want_id || "").trim().toLowerCase();
      const clause_id = args?.clause_id === null || args?.clause_id === undefined
        ? ""
        : String(args.clause_id).trim().toLowerCase();
      const verdict = String(args?.verdict || "").trim().toLowerCase();
      const terms = String(args?.terms || "").trim();

      if (!offer_id) return { ok: false, reason: "Missing offer_id." };
      if (!ID_RE.test(want_id)) {
        return { ok: false, reason: `Invalid want_id '${want_id}'. Use exact lowercase listing id (e.g. 'riverside-01') or 'you'.` };
      }
      if (verdict !== "pass" && verdict !== "fail") {
        return { ok: false, reason: "verdict must be 'pass' or 'fail'." };
      }
      if (!terms || terms.length > 200) {
        return { ok: false, reason: "terms must be 1 to 200 characters." };
      }

      const { active, boardCommunity } = await readBoard();
      const listing = active.find(l => l.id.toLowerCase() === offer_id);
      if (!listing) {
        return { ok: false, reason: `Unknown or expired offer_id '${offer_id}'.` };
      }
      const concessions = Array.isArray(listing.concessions) ? listing.concessions : [];
      const availableIds = concessions.map(c => c.id).join(", ") || "none";
      let clause = null;
      if (verdict === "pass") {
        clause = concessions.find(c => c.id.toLowerCase() === clause_id);
        if (!clause) {
          return {
            ok: false,
            reason: `clause_id '${clause_id}' does not exist on ${listing.id}. Available clause_ids: ${availableIds}.`,
          };
        }
      } else if (clause_id) {
        clause = concessions.find(c => c.id.toLowerCase() === clause_id);
        if (!clause) {
          return {
            ok: false,
            reason: `clause_id '${clause_id}' does not exist on ${listing.id}. Available clause_ids: ${availableIds} (or pass empty string for verdict 'fail').`,
          };
        }
      }

      const record = {
        offer_id: listing.id,
        want_id,
        clause_id: clause ? clause.id : null,
        clause_text: clause ? clause.text : null,
        verdict,
        terms,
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
        clause_id: record.clause_id,
        verdict,
        note: "Pre-screen recorded as private data. This is not final member agreement.",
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

  actions.register({
    name: "list_open_offers",
    description: "List this community's active swap offers as private data. Changes nothing. Call when asked what is on offer.",
    effect: "read",
    ...baseMeta,
    slyData: { reads: [], writes: [h.offersKey] },
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    execute: h.listOpenOffers,
  });

  actions.register({
    name: "check_concession",
    description: "Read a listing's published concession clauses and default handoff mode. Changes nothing. Call before pre-screening a swap gap.",
    effect: "read",
    ...baseMeta,
    slyData: { reads: [], writes: [] },
    inputSchema: {
      type: "object",
      properties: {
        offer_id: { type: "string", minLength: 1, maxLength: 48, description: "The listing id on this board." },
      },
      required: ["offer_id"],
      additionalProperties: false,
    },
    execute: h.checkConcession,
  });

  actions.register({
    name: "submit_prescreen",
    description: "Validate and record a pre-screen verdict against a listing's published concession clauses. Changes nothing on the board; sends the validated result privately.",
    effect: "read",
    ...baseMeta,
    slyData: { reads: [h.prescreenKey], writes: [h.prescreenKey] },
    inputSchema: {
      type: "object",
      properties: {
        offer_id: { type: "string", minLength: 1, maxLength: 48, description: "Listing id on this board." },
        want_id: { type: "string", minLength: 1, maxLength: 48, description: "Requester listing id (e.g. riverside-01) or 'you'." },
        clause_id: { type: "string", maxLength: 32, description: "Concession clause id from check_concession (required when verdict is pass)." },
        verdict: { type: "string", enum: ["pass", "fail"], description: "Whether the offer and concession cover the request." },
        terms: { type: "string", minLength: 1, maxLength: 200, description: "Short plain-language proposed terms or failure reason." },
      },
      required: ["offer_id", "want_id", "verdict", "terms"],
      additionalProperties: false,
    },
    execute: h.submitPrescreen,
  });
}
