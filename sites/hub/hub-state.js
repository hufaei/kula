// Central Hub state store (pure-testable with optional storage injection).
import { COMMUNITY_KEYS, COMMUNITY_META, HUB_PRESETS, HUB_USER_ID, isValidCategoryTag } from "./lib/catalog.js";
import { findRings, makeYouListing, validatePrescreenRecord } from "./lib/ring-engine.js";
import { applyConfirmation, applyDecline, buildProposal, parseConfirmReturnCode } from "./lib/proposal.js";

const PROPOSAL_PREFIX = "kula:proposal:";
const ACTIVE_PROPOSAL_KEY = "kula:activeProposalId";

function clonePreset(preset) {
  return {
    presetId: preset.id,
    offer: { ...preset.offer },
    want: { ...preset.want },
    rules: { ...preset.rules },
  };
}

function defaultStorage() {
  try {
    return typeof globalThis.localStorage !== "undefined" ? globalThis.localStorage : null;
  } catch {
    return null;
  }
}

export class HubState {
  constructor({ storage = defaultStorage(), getToday = () => new Date().toISOString().slice(0, 10) } = {}) {
    this.storage = storage;
    this.getToday = getToday;
    this.youConfig = clonePreset(HUB_PRESETS[0]);
    this.offersByCommunity = new Map();
    this.prescreens = new Map();
    this.excludedIds = new Set();
    this.pendingGapChecks = new Map();
    this.failedGapAttempts = new Map();
    this.activeCommunities = new Set();
    this.isTurnRunning = false;
    this.lastRingResult = null;
    this.activeProposal = null;
    this.ringSnapshot = null;
    this.stage = "idle";
    this.lastNotice = null;
    this._listeners = new Set();
  }

  subscribe(fn) {
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  _emit() {
    for (const fn of this._listeners) fn(this);
  }

  allCommunityListings() {
    const out = [];
    for (const list of this.offersByCommunity.values()) out.push(...list);
    return out;
  }

  memberNameForId(id) {
    if (id === HUB_USER_ID) return "You";
    for (const list of this.offersByCommunity.values()) {
      const found = list.find(l => l.id === id);
      if (found) return found.member;
    }
    const fromProp = this.activeProposal?.members?.find(m => m.listingId === id);
    return fromProp?.member || id;
  }

  setNotice(kind, text) {
    this.lastNotice = text ? { kind, text } : null;
    this._emit();
  }

  setTurnRunning(running) {
    this.isTurnRunning = Boolean(running);
    if (!running) this.activeCommunities.clear();
    this._emit();
  }

  setCommunityActive(originOrKey, active) {
    let key = originOrKey;
    if (!COMMUNITY_META[key]) {
      const found = Object.values(COMMUNITY_META).find(m => originOrKey && originOrKey.includes(m.origin.replace(/^https?:\/\//, "")));
      if (found) key = found.key;
    }
    if (!COMMUNITY_META[key]) return;
    if (active) this.activeCommunities.add(key);
    else this.activeCommunities.delete(key);
    this._emit();
  }

  setYouConfig(patch, { clearExclusions = false } = {}) {
    const next = {
      presetId: patch.presetId ?? this.youConfig.presetId,
      offer: patch.offer ? { ...this.youConfig.offer, ...patch.offer } : { ...this.youConfig.offer },
      want: patch.want ? { ...this.youConfig.want, ...patch.want } : { ...this.youConfig.want },
      rules: patch.rules ? { ...this.youConfig.rules, ...patch.rules } : { ...this.youConfig.rules },
    };
    this.youConfig = next;

    // Prevent stale prescreens touching "you" from turning a new gap amber.
    for (const key of [...this.prescreens.keys()]) {
      if (key.startsWith(`${HUB_USER_ID}->`) || key.endsWith(`->${HUB_USER_ID}`)) {
        this.prescreens.delete(key);
      }
    }
    this.failedGapAttempts.clear();
    this.pendingGapChecks.clear();
    this._clearActiveProposalOnly();
    if (clearExclusions) this.excludedIds.clear();

    if (this.offersByCommunity.size > 0) {
      this.computeRings();
    } else {
      this._recomputeStage();
      this._emit();
    }
  }

  applyOptionalFindArgs(args) {
    if (!args || typeof args !== "object") return false;
    let changed = false;
    const patch = {};
    if (args.offer_category && args.offer_tag) {
      if (isValidCategoryTag(args.offer_category, args.offer_tag)) {
        if (args.offer_category !== this.youConfig.offer.category || args.offer_tag !== this.youConfig.offer.tag) {
          const keepCustomText = this.youConfig.presetId === "custom" && this.youConfig.offer.text;
          patch.offer = {
            category: args.offer_category,
            tag: args.offer_tag,
            text: keepCustomText ? this.youConfig.offer.text : args.offer_tag.replace(/_/g, " "),
          };
          patch.presetId = "custom";
          changed = true;
        }
      } else if (args.offer_category === "unmatched" || args.offer_tag === "unmatched") {
        patch.offer = { category: "custom", tag: "unmatched", text: this.youConfig.offer.text };
        patch.presetId = "custom";
        changed = true;
      }
    }
    if (args.want_category && args.want_tag) {
      if (isValidCategoryTag(args.want_category, args.want_tag)) {
        if (args.want_category !== this.youConfig.want.category || args.want_tag !== this.youConfig.want.tag) {
          const keepCustomText = this.youConfig.presetId === "custom" && this.youConfig.want.text;
          patch.want = {
            category: args.want_category,
            tag: args.want_tag,
            text: keepCustomText ? this.youConfig.want.text : args.want_tag.replace(/_/g, " "),
          };
          patch.presetId = "custom";
          changed = true;
        }
      } else if (args.want_category === "unmatched" || args.want_tag === "unmatched") {
        patch.want = { category: "custom", tag: "unmatched", text: this.youConfig.want.text };
        patch.presetId = "custom";
        changed = true;
      }
    }
    if (typeof args.public_spot_only === "boolean" && args.public_spot_only !== this.youConfig.rules.publicSpotOnly) {
      patch.rules = { publicSpotOnly: args.public_spot_only };
      changed = true;
    }
    if (changed) this.setYouConfig(patch);
    return changed;
  }

  ingestSlyData(slyData) {
    if (!slyData || typeof slyData !== "object") return { offersLoaded: 0, prescreensAccepted: 0 };
    let offersLoaded = 0;

    // Track IDs owned by other communities so a rogue board cannot spoof another board's listing ID.
    const claimedByOther = (id, key) => {
      for (const [k, list] of this.offersByCommunity.entries()) {
        if (k !== key && list.some(item => item.id === id)) return true;
      }
      return false;
    };

    for (const key of COMMUNITY_KEYS) {
      const rawOffers = slyData[`offers_${key}`];
      if (Array.isArray(rawOffers) && rawOffers.length) {
        const meta = COMMUNITY_META[key];
        // Authoritatively stamp community & origin from COMMUNITY_META (never trust partner-supplied origin).
        const stamped = rawOffers
          .filter(l => l && typeof l.id === "string" && l.id && l.id !== HUB_USER_ID && !claimedByOther(l.id, key))
          .map(l => ({
            ...l,
            community: key,
            communityOrigin: meta.origin,
          }));
        this.offersByCommunity.set(key, stamped);
        offersLoaded += stamped.length;
      }
    }

    const listingsById = new Map(this.allCommunityListings().map(l => [l.id, l]));
    let prescreensAccepted = 0;

    for (const key of COMMUNITY_KEYS) {
      const rawPs = slyData[`prescreen_${key}`];
      if (!rawPs) continue;
      const items = Array.isArray(rawPs) ? rawPs : [rawPs];
      for (const rec of items) {
        if (!rec || typeof rec !== "object") continue;
        // Enforce community ownership: prescreen_<key> can only attest to listings owned by <key>.
        if (listingsById.get(rec.offer_id)?.community !== key) continue;
        const check = validatePrescreenRecord(rec, listingsById, HUB_USER_ID);
        if (!check.ok) continue;
        const edgeKey = `${rec.offer_id}->${rec.want_id}`;
        this.prescreens.set(edgeKey, rec);
        if (rec.verdict === "pass") {
          this.failedGapAttempts.delete(edgeKey);
        } else {
          this.failedGapAttempts.set(edgeKey, {
            gap: { fromId: rec.offer_id, toId: rec.want_id, fromCommunity: key },
            reason: `Pre-screen did not pass: ${rec.terms}`,
          });
        }
        prescreensAccepted++;
      }
    }

    return { offersLoaded, prescreensAccepted };
  }

  computeRings() {
    const youListing = makeYouListing(this.youConfig);
    this.lastRingResult = findRings({
      youListing,
      communityListings: this.allCommunityListings(),
      prescreens: [...this.prescreens.values()],
      excludedIds: [...this.excludedIds],
      today: this.getToday(),
    });
    this._recomputeStage();
    this._emit();
    return this.lastRingResult;
  }

  beginGapChecks(gaps) {
    this.pendingGapChecks.clear();
    this.failedGapAttempts.clear();
    for (const g of gaps || []) {
      this.pendingGapChecks.set(`${g.fromId}->${g.toId}`, g);
    }
    this._emit();
  }

  onTurnEnd({ declinedOrigins = [], erroredOrigins = [] } = {}) {
    this.isTurnRunning = false;
    this.activeCommunities.clear();
    if (this.pendingGapChecks.size > 0) {
      for (const [edgeKey, gap] of this.pendingGapChecks.entries()) {
        const ps = this.prescreens.get(edgeKey);
        if (ps && ps.verdict === "pass") continue;
        const meta = COMMUNITY_META[gap.fromCommunity];
        const origin = meta?.origin || "";
        let reason = ps?.verdict === "fail"
          ? `Pre-screen did not pass: ${ps.terms}`
          : "Community agent did not submit a validated pre-screen.";
        if (origin && declinedOrigins.some(o => o.includes(origin.replace(/^https?:\/\//, "")))) {
          reason = `You declined to contact ${meta.shortName}.`;
        } else if (origin && erroredOrigins.some(o => o.includes(origin.replace(/^https?:\/\//, "")))) {
          reason = `Could not complete pre-screen with ${meta.shortName}.`;
        }
        this.failedGapAttempts.set(edgeKey, { gap, reason });
      }
      this.pendingGapChecks.clear();
      if (this.offersByCommunity.size > 0) {
        this.computeRings();
        return;
      }
    }
    this._recomputeStage();
    this._emit();
  }

  excludeMember(listingId) {
    if (!listingId || listingId === HUB_USER_ID) return;
    this.excludedIds.add(listingId);
    this.failedGapAttempts.clear();
    this.pendingGapChecks.clear();
    this._clearActiveProposalOnly();
    if (this.offersByCommunity.size > 0) {
      this.computeRings();
    } else {
      this.lastRingResult = null;
      this.stage = "idle";
      this._emit();
    }
  }

  unexcludeMember(listingId) {
    if (!this.excludedIds.has(listingId)) return;
    this.excludedIds.delete(listingId);
    this.failedGapAttempts.clear();
    this.pendingGapChecks.clear();
    this._clearActiveProposalOnly();
    if (this.offersByCommunity.size > 0) {
      this.computeRings();
    } else {
      this._recomputeStage();
      this._emit();
    }
  }

  clearExclusions() {
    this.excludedIds.clear();
    this.failedGapAttempts.clear();
    this.pendingGapChecks.clear();
    if (this.offersByCommunity.size > 0) {
      this.computeRings();
    } else {
      this._recomputeStage();
      this._emit();
    }
  }

  resetSession() {
    this.offersByCommunity.clear();
    this.prescreens.clear();
    this.excludedIds.clear();
    this.failedGapAttempts.clear();
    this.pendingGapChecks.clear();
    this.activeCommunities.clear();
    this._clearActiveProposalOnly();
    this.lastRingResult = null;
    this.lastNotice = null;
    this.stage = "idle";
    this._emit();
  }

  _clearActiveProposalOnly() {
    this.activeProposal = null;
    this.ringSnapshot = null;
    if (this.storage) {
      try { this.storage.removeItem(ACTIVE_PROPOSAL_KEY); } catch {}
    }
  }

  _persistProposal(proposal, ringSnapshot) {
    if (!this.storage || !proposal) return;
    try {
      this.storage.setItem(`${PROPOSAL_PREFIX}${proposal.id}`, JSON.stringify({ proposal, ringSnapshot }));
      this.storage.setItem(ACTIVE_PROPOSAL_KEY, proposal.id);
    } catch {
      this.lastNotice = {
        kind: "info",
        text: "Browser storage is unavailable; confirmation links will only update inside this tab.",
      };
    }
  }

  _readStoredProposal(proposalId) {
    if (!this.storage || !proposalId) return null;
    try {
      const raw = this.storage.getItem(`${PROPOSAL_PREFIX}${proposalId}`);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  async createProposalFromActiveRing(opts = {}) {
    const cycle = this.lastRingResult?.activeRing;
    if (!cycle) {
      return { ok: false, reason: "There is no swap ring to propose yet." };
    }
    const proposal = await buildProposal({ cycle, ...opts });
    const ringSnapshot = {
      isRepaired: cycle.isRepaired,
      communityKeys: cycle.communityKeys,
      nodes: cycle.nodes.map(n => ({ id: n.id, member: n.member, community: n.community, offerText: n.offer?.text || "" })),
      edges: cycle.edges.map(e => ({ fromId: e.fromId, toId: e.toId, kind: e.kind, status: e.status, reason: e.reason })),
    };
    this.activeProposal = proposal;
    this.ringSnapshot = ringSnapshot;
    this._persistProposal(proposal, ringSnapshot);
    this._recomputeStage();
    this._emit();
    return { ok: true, proposal };
  }

  restoreActiveProposal() {
    if (!this.storage) return false;
    let activeId = null;
    try { activeId = this.storage.getItem(ACTIVE_PROPOSAL_KEY); } catch {}
    if (!activeId) return false;
    const stored = this._readStoredProposal(activeId);
    if (!stored?.proposal) return false;
    this.activeProposal = stored.proposal;
    this.ringSnapshot = stored.ringSnapshot || null;
    this._recomputeStage();
    this._emit();
    return true;
  }

  syncFromStorage() {
    if (!this.activeProposal) return this.restoreActiveProposal();
    const stored = this._readStoredProposal(this.activeProposal.id);
    if (!stored?.proposal) return false;
    this.activeProposal = stored.proposal;
    this.ringSnapshot = stored.ringSnapshot || this.ringSnapshot;
    this._recomputeStage();
    this._emit();
    return true;
  }

  handleReturnCode(input, now = Date.now()) {
    const parsed = parseConfirmReturnCode(input);
    if (!parsed.ok) {
      this.setNotice("error", parsed.reason);
      return { ok: false, reason: parsed.reason };
    }
    const stored = this._readStoredProposal(parsed.proposalId);
    const proposal = stored?.proposal || (this.activeProposal?.id === parsed.proposalId ? this.activeProposal : null);
    if (!proposal) {
      const reason = `No saved proposal found for ${parsed.proposalId} in this browser.`;
      this.setNotice("error", reason);
      return { ok: false, reason };
    }
    const applied = applyConfirmation(proposal, { ...parsed, now });
    if (!applied.ok) {
      this.setNotice("error", applied.reason);
      return { ok: false, reason: applied.reason };
    }
    this.activeProposal = applied.proposal;
    this.ringSnapshot = stored?.ringSnapshot || this.ringSnapshot;
    this._persistProposal(this.activeProposal, this.ringSnapshot);
    const member = this.activeProposal.members.find(m => m.listingId === parsed.listingId);
    const doneCount = this.activeProposal.members.filter(m => m.status === "confirmed").length;
    const isNowComplete = doneCount === this.activeProposal.members.length;
    const msg = applied.changed
      ? `${member?.member || parsed.listingId} confirmed (${doneCount}/${this.activeProposal.members.length}).`
      : `${member?.member || parsed.listingId} was already confirmed (${doneCount}/${this.activeProposal.members.length}).`;
    // Suppress redundant top banner once the completed Pickup Ticket panel takes over.
    this.lastNotice = isNowComplete ? null : { kind: "ok", text: msg };
    this._recomputeStage();
    this._emit();
    return { ok: true, changed: applied.changed, message: msg, proposal: this.activeProposal };
  }

  markMemberDeclined(listingId) {
    if (!this.activeProposal) return { ok: false, reason: "No active proposal." };
    const res = applyDecline(this.activeProposal, listingId);
    if (!res.ok) return res;
    this.activeProposal = res.proposal;
    this._persistProposal(this.activeProposal, this.ringSnapshot);
    this._recomputeStage();
    this._emit();
    return { ok: true, proposal: this.activeProposal };
  }

  _recomputeStage() {
    if (this.activeProposal) {
      const allConfirmed = this.activeProposal.members.every(m => m.status === "confirmed");
      this.stage = allConfirmed ? "complete" : "proposed";
      return;
    }
    if (!this.lastRingResult || this.lastRingResult.status === "empty") {
      this.stage = "idle";
      return;
    }
    if (this.lastRingResult.status === "ring") {
      this.stage = "ring";
      return;
    }
    // Current-turn failure surfaces first so the visitor sees why a pre-screen failed;
    // once they exclude or switch presets, failedGapAttempts is cleared and valid open gaps win.
    if (this.failedGapAttempts.size > 0) {
      this.stage = "failed_prescreen";
      return;
    }
    if (this.lastRingResult.status === "gaps") {
      this.stage = "gaps";
      return;
    }
    if (this.lastRingResult.failedGaps.length > 0) {
      this.stage = "failed_prescreen";
      return;
    }
    this.stage = "none";
  }
}

export const hubState = new HubState();
