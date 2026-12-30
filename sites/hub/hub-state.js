// Central Hub state store (pure-testable with optional storage injection).
import { COMMUNITY_KEYS, COMMUNITY_META, HUB_PRESETS, HUB_USER_ID, isValidCategoryTag } from "./lib/catalog.js";
import { findRings, makeYouListing, validatePrescreenRecord } from "./lib/ring-engine.js";
import { applyConfirmation, buildProposal, parseConfirmReturnCode } from "./lib/proposal.js";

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

function blankSwap() {
  const item = () => ({ category: "custom", tag: "free_text", text: "" });
  return { presetId: "custom", offer: item(), want: item(), rules: { publicSpotOnly: true } };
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
    this.youConfig = blankSwap();
    this.offersByCommunity = new Map();
    this.prescreens = new Map();
    this.excludedIds = new Set();
    this.pendingGapChecks = new Map();
    this.failedGapAttempts = new Map();
    this.activeCommunities = new Set();
    this.isTurnRunning = false;
    this.lastRingResult = null;
    this.activeProposal = null;
    this.proposalReview = null;
    this.ringSnapshot = null;
    this.stage = "idle";
    this.lastNotice = null;
    this.requestedBoards = [];
    this.boardIssues = new Map();
    this.receivedBoards = new Set();
    this.localOnly = !storage;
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
    if (running) {
      this.lastNotice = null;
      this.receivedBoards.clear();
    }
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
    this.lastNotice = null;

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

  // The form owns known items and meetup rules. The matcher can only classify
  // unresolved descriptions. Validate both sides before changing either one.
  validateOptionalFindArgs(args = {}) {
    if (!args || typeof args !== "object" || Array.isArray(args)) {
      return { ok: false, reason: "Expected an object of matching arguments." };
    }
    if (Object.hasOwn(args, "public_spot_only") && args.public_spot_only !== this.youConfig.rules.publicSpotOnly) {
      return { ok: false, reason: "Edit the public meetup preference in the swap form before searching again." };
    }
    const patch = {};
    for (const side of ["offer", "want"]) {
      const item = this.youConfig[side];
      const categoryKey = `${side}_category`;
      const tagKey = `${side}_tag`;
      const hasCategory = Object.hasOwn(args, categoryKey);
      const hasTag = Object.hasOwn(args, tagKey);
      if (!hasCategory && !hasTag && item.tag !== "free_text") continue;
      if (!item.text?.trim()) {
        return { ok: false, reason: `Enter the ${side} item in the swap form before searching.` };
      }
      if (!hasCategory || !hasTag) {
        return { ok: false, reason: `Provide both ${categoryKey} and ${tagKey} for the same item.` };
      }
      const category = args[categoryKey];
      const tag = args[tagKey];
      const unmatched = category === "unmatched" && tag === "unmatched";
      if (typeof category !== "string" || typeof tag !== "string" || (!unmatched && !isValidCategoryTag(category, tag))) {
        return { ok: false, reason: `Use a valid ${categoryKey} and ${tagKey} pair, or "unmatched" for both.` };
      }
      const nextCategory = unmatched ? "custom" : category;
      if (item.category === nextCategory && item.tag === tag) continue;
      if (item.tag !== "free_text" && item.tag !== "unmatched") {
        return { ok: false, reason: `Edit the ${side} item in the swap form before changing the match.` };
      }
      patch[side] = { category: nextCategory, tag, text: item.text };
    }
    return { ok: true, patch: patch.offer || patch.want ? { presetId: "custom", ...patch } : null };
  }

  applyOptionalFindArgs(args) {
    const input = this.validateOptionalFindArgs(args);
    if (!input.ok || !input.patch) return false;
    this.setYouConfig(input.patch);
    return true;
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
      if (Array.isArray(rawOffers)) {
        const meta = COMMUNITY_META[key];
        // Authoritatively stamp community & origin from COMMUNITY_META (never trust partner-supplied origin).
        const stamped = rawOffers
          .filter(l => l && typeof l.id === "string" && l.id && l.id !== HUB_USER_ID && !claimedByOther(l.id, key))
          .map(l => ({
            ...l,
            community: key,
            communityOrigin: meta.origin,
          }));
        const previous = this.offersByCommunity.get(key);
        if (previous) {
          const byId = new Map(stamped.map(item => [item.id, item]));
          const changed = new Set(previous.filter(item =>
            JSON.stringify(byId.get(item.id)) !== JSON.stringify(item)
          ).map(item => item.id));
          for (const cache of [this.prescreens, this.failedGapAttempts, this.pendingGapChecks]) {
            for (const edge of cache.keys()) {
              if (edge.split("->").some(id => changed.has(id))) cache.delete(edge);
            }
          }
        }
        this.receivedBoards.add(key);
        this.boardIssues.delete(key);
        this.offersByCommunity.set(key, stamped);
        offersLoaded += stamped.length;
      }
    }

    const listingsById = new Map(this.allCommunityListings().map(l => [l.id, l]));
    listingsById.set(HUB_USER_ID, makeYouListing(this.youConfig));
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
        const pending = this.pendingGapChecks.get(edgeKey);
        if (pending?.fromCommunity !== key || !this.currentGap(pending)) continue;
        this.prescreens.set(edgeKey, check.record);
        if (rec.verdict !== "fail") {
          this.failedGapAttempts.delete(edgeKey);
        } else {
          this.failedGapAttempts.set(edgeKey, {
            gap: { fromId: rec.offer_id, toId: rec.want_id, fromCommunity: key },
            kind: "terms",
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
    // A failed edge can immediately select a different cycle. Show all its
    // questions for review, even if it shares a member with the old cycle.
    // The completed checks remain in prescreens for matching and the trace.
    if (this.lastRingResult.status === "none") {
      for (const [key, attempt] of this.failedGapAttempts) {
        const blocked = this.lastRingResult.failedGaps.some(g => `${g.fromId}->${g.toId}` === key);
        if (attempt.kind !== "terms" || !blocked) this.failedGapAttempts.delete(key);
      }
    } else if (this.retryGaps.length !== this.failedGapAttempts.size) {
      this.failedGapAttempts.clear();
    }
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
    this._recomputeStage();
    this._emit();
  }

  checkResults(gaps) {
    return Array.from(gaps, ({ fromId, toId }) => ({
      offer_id: fromId,
      want_id: toId,
      status: this.prescreens.get(`${fromId}->${toId}`)?.verdict || "missing",
    }));
  }

  onTurnEnd({ declinedOrigins = [], erroredOrigins = [], billingOrigins = new Set(), checkIssues = new Map(), turnError = false } = {}) {
    this.isTurnRunning = false;
    this.activeCommunities.clear();
    const statusFor = key => {
      const host = new URL(COMMUNITY_META[key].origin).host;
      if (declinedOrigins.some(origin => origin.includes(host))) return "consent";
      if (billingOrigins.has(host)) return "billing";
      if (checkIssues.has(host)) return checkIssues.get(host);
      if (erroredOrigins.some(origin => origin.includes(host))) return "connection";
      // A Hub model refusal can stop the search before any board was asked.
      // Keep earlier board outcomes in that case.
      if (turnError && billingOrigins.size) return null;
      if (turnError) return "connection";
      return "missing";
    };
    const requested = this.requestedBoards;
    this.requestedBoards = [];
    for (const key of requested) {
      const issue = statusFor(key);
      if (issue && !this.receivedBoards.has(key)) this.boardIssues.set(key, issue);
    }
    for (const [edgeKey, gap] of this.pendingGapChecks) {
      const ps = this.prescreens.get(edgeKey);
      if (ps?.verdict === "pass" || ps?.verdict === "clarify") continue;
      const name = COMMUNITY_META[gap.fromCommunity].shortName;
      const kind = ps?.verdict === "fail" ? "terms" : statusFor(gap.fromCommunity) ?? "billing";
      const reason = {
        terms: ps?.terms,
        model: `${name}’s model stopped before returning a complete answer.`,
        invalid_decision: `${name} returned an invalid answer twice. Nothing was submitted.`,
        receipt: `${name}’s receipt could not be verified. No swap was approved.`,
        unavailable: `${name}’s check is unavailable. Refresh the listings.`,
        concession: `${name}’s published conditions could not be verified.`,
        consent: `You chose not to contact ${name}. You can review the request again.`,
        billing: `The ${name} check needs AI credit. Retry after updating your model settings.`,
        connection: `The connection to ${name} failed. No member declined.`,
        missing: `${name} returned no validated check. You can try again.`,
      }[kind];
      this.failedGapAttempts.set(edgeKey, { gap, reason, kind });
    }
    const checking = this.pendingGapChecks.size > 0;
    this.pendingGapChecks.clear();
    if (billingOrigins.size) {
      this.lastNotice = {
        kind: "error", action: "model-settings",
        text: "AI credit required (HTTP 402). Check your balance or switch providers.",
      };
    } else if (turnError && !checking && !requested.length && !this.activeProposal) {
      this.lastNotice = { kind: "error", text: "The assistant stopped. Check the connection or API key and try again." };
    }
    if ((checking || requested.length) && !this.activeProposal) {
      this.computeRings();
    } else {
      this._recomputeStage();
      this._emit();
    }
  }

  currentGap(gap) {
    return this.lastRingResult?.gaps.find(g => g.fromId === gap.fromId && g.toId === gap.toId &&
      g.fromCommunity === gap.fromCommunity && g.prescreenPrompt === gap.prescreenPrompt);
  }

  // A clarification stays attached to its edge until a listing changes.
  // Retrying the same question cannot supply the missing information.
  get clarification() {
    return this.lastRingResult?.gaps.find(g => g.prescreen?.verdict === "clarify");
  }

  get retryGaps() {
    return [...this.failedGapAttempts.values()]
      .filter(attempt => attempt.kind !== "terms")
      .map(attempt => this.currentGap(attempt.gap))
      .filter(Boolean);
  }

  excludeMember(listingId) {
    if (!listingId || listingId === HUB_USER_ID) return;
    this.lastNotice = null;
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
    this.lastNotice = null;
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
    this._clearActiveProposalOnly();
    this.lastNotice = null;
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
    this.youConfig = blankSwap();
    this.requestedBoards = [];
    this.boardIssues.clear();
    this.receivedBoards.clear();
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

  _activeId() {
    if (this.localOnly) return this.activeProposal?.id;
    try { return this.storage.getItem(ACTIVE_PROPOSAL_KEY); }
    catch { return this.activeProposal?.id; }
  }

  _clearActiveProposalOnly() {
    const id = this.activeProposal?.id;
    if (id && !this.localOnly && this._activeId() === id) {
      try {
        this.storage.removeItem(ACTIVE_PROPOSAL_KEY);
        this.storage.removeItem(PROPOSAL_PREFIX + id);
      } catch {}
    }
    this.activeProposal = null;
    this.ringSnapshot = null;
  }

  _persistProposal(proposal, ringSnapshot, creating = false) {
    if (this.storage) {
      try {
        const record = { proposal, ringSnapshot, youConfig: this.youConfig, excludedIds: [...this.excludedIds] };
        this.storage.setItem(PROPOSAL_PREFIX + proposal.id, JSON.stringify(record));
        // Only creation can select a proposal. A reply cannot reopen an older route.
        if (creating) this.storage.setItem(ACTIVE_PROPOSAL_KEY, proposal.id);
        this.localOnly = false;
        return;
      } catch {}
    }
    this.localOnly = true;
    this.lastNotice = { kind: "info", text: "Storage is unavailable. Keep this tab open and paste replies here." };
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
    const review = this.proposalReview;
    if (!cycle) {
      return { ok: false, reason: "There is no swap ring to propose yet." };
    }
    if (!this.activeProposal && this._activeId()) this.syncFromStorage();
    if (this.activeProposal) {
      return { ok: false, reason: "Finish or dismiss the current proposal first." };
    }
    const proposal = await buildProposal({ cycle, ...opts });
    // The button waits for the action's validated receipt before it publishes
    // invitations to this tab or any other tab.
    if (review) review.proposal = proposal;
    else if (!this.publishProposal(cycle, proposal)) {
      return { ok: false, reason: "The route changed. Review the current swap before proposing." };
    }
    return { ok: true, proposal };
  }

  publishProposal(cycle, proposal) {
    if (this.lastRingResult?.activeRing !== cycle || this.activeProposal || this._activeId()) return false;
    const ringSnapshot = {
      isRepaired: cycle.isRepaired,
      communityKeys: cycle.communityKeys,
      nodes: cycle.nodes.map(n => ({ id: n.id, member: n.member, community: n.community, wantTag: n.want?.tag, offer: n.offer, offerText: n.offer?.text || "" })),
      edges: cycle.edges.map(e => ({
        fromId: e.fromId, toId: e.toId, kind: e.kind, status: e.status, reason: e.reason,
        publishedTerm: e.prescreen?.terms, clauseId: e.prescreen?.clause_id,
      })),
    };
    this.activeProposal = proposal;
    this.ringSnapshot = ringSnapshot;
    this._persistProposal(proposal, ringSnapshot, true);
    this._recomputeStage();
    this._emit();
    return true;
  }

  _restoreRecord(stored) {
    if (this.lastNotice?.kind === "ok") this.lastNotice = null;
    if (this.activeProposal?.id !== stored.proposal.id) {
      this.lastRingResult = null;
      this.prescreens.clear();
      this.pendingGapChecks.clear();
      this.failedGapAttempts.clear();
      this.lastNotice = null;
    }
    this.activeProposal = stored.proposal;
    this.ringSnapshot = stored.ringSnapshot;
    this.excludedIds = new Set(stored.excludedIds || []);
    if (stored.youConfig) this.youConfig = stored.youConfig;
    else {
      // Pre-upgrade proposals saved the two item ids but not the search form.
      const you = stored.proposal.members.find(m => m.listingId === HUB_USER_ID);
      const preset = HUB_PRESETS.find(p => p.offer.tag === you?.gives.itemId && p.want.tag === you?.receives.itemId);
      if (preset) this.youConfig = clonePreset(preset);
    }
  }

  restoreActiveProposal() {
    return this.syncFromStorage();
  }

  syncFromStorage() {
    if (this.localOnly) return false;
    const activeId = this._activeId();
    const stored = this._readStoredProposal(activeId);
    if (!stored?.proposal || stored.proposal.id !== activeId) {
      if (activeId && activeId === this._activeId()) {
        try { this.storage.removeItem(ACTIVE_PROPOSAL_KEY); } catch {}
      }
      if (this.activeProposal) {
        this.activeProposal = null;
        this.ringSnapshot = null;
        this.resetSession();
      }
      return false;
    }
    this._restoreRecord(stored);
    this._recomputeStage();
    this._emit();
    return true;
  }

  // Preview and commit use the same validation, including a fresh read of
  // storage on commit in case the organizer changed routes in another tab.
  previewReturnCode(input, now = Date.now()) {
    const parsed = parseConfirmReturnCode(input);
    if (!parsed.ok) {
      this.setNotice("error", parsed.reason);
      return parsed;
    }
    const activeId = this._activeId();
    if (activeId !== this.activeProposal?.id) this.syncFromStorage();
    if (!activeId || activeId !== parsed.proposalId || !this.activeProposal) {
      const reason = activeId || this._readStoredProposal(parsed.proposalId)
        ? "This reply belongs to a different or closed proposal. The current swap is unchanged."
        : "This browser has no open proposal for this reply. Send the code to the organizer in your board chat.";
      this.lastNotice = { kind: "info", text: reason, code: input.trim().split("confirm=").pop().split("&")[0] };
      this._emit();
      return { ok: false, reason };
    }
    const proposal = this.localOnly ? this.activeProposal : this._readStoredProposal(activeId)?.proposal;
    const applied = applyConfirmation(proposal, { ...parsed, now });
    if (!applied.ok) {
      this.setNotice("error", applied.reason);
      return applied;
    }
    const member = applied.proposal.members.find(m => m.listingId === parsed.listingId);
    return { ...applied, member };
  }

  handleReturnCode(input, now = Date.now(), { requireStorage = false } = {}) {
    const applied = this.previewReturnCode(input, now);
    if (!applied.ok) return applied;
    const { member } = applied;
    const previous = this.activeProposal;
    this.activeProposal = applied.proposal;
    const done = this.activeProposal.members.filter(m => m.status === "confirmed").length;
    const total = this.activeProposal.members.length;
    const declined = member.status === "declined";
    const msg = declined ? `${member.member} declined. You can look for a new route.`
      : `${member.member} ${applied.changed ? "confirmed" : "already confirmed"} (${done}/${total}).`;
    this.lastNotice = done === total || declined ? null : { kind: "ok", text: msg };
    if (applied.changed) this._persistProposal(this.activeProposal, this.ringSnapshot);
    if (requireStorage && this.localOnly) {
      this.activeProposal = previous;
      const reason = "Couldn’t save this reply. Paste the code in the original Kula tab.";
      this.lastNotice = { kind: "error", text: reason, code: input };
      this._emit();
      return { ok: false, reason };
    }
    this._recomputeStage();
    this._emit();
    return { ok: true, changed: applied.changed, message: msg, proposal: this.activeProposal };
  }

  markMemberDeclined(listingId) {
    const p = this.activeProposal;
    if (!p) return { ok: false, reason: "No active proposal." };
    return this.handleReturnCode(`${p.id}.${listingId}.${p.termsHash}.decline`);
  }

  _recomputeStage() {
    if (this.activeProposal) {
      const allConfirmed = this.activeProposal.members.every(m => m.status === "confirmed");
      this.stage = allConfirmed ? "complete" : "proposed";
      return;
    }
    if (!this.lastRingResult || (this.lastRingResult.status === "empty" && !this.offersByCommunity.size)) {
      this.stage = "idle";
      return;
    }
    if (this.lastRingResult.status === "ring") {
      this.stage = "ring";
      return;
    }
    if (this.lastRingResult.status === "gaps") {
      this.stage = this.retryGaps.length ? "failed_prescreen" : "gaps";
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
