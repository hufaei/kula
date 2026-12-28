// Wires the Hub 3-column interface to HubState, MapSvg, ProposalPanel, TraceFeed, and #ns-input/#ns-send.
import { CATEGORIES, COMMUNITY_META, HUB_PRESETS, allCatalogOptions, labelForTag } from "./lib/catalog.js";
import { hubState } from "./hub-state.js";
import { renderNetworkMap } from "./map-svg.js";
import { renderProposalPanel } from "./proposal-panel.js";
import { TraceFeed } from "./trace-feed.js";

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function populateCatalogSelect(selectEl, selectedValue) {
  selectEl.replaceChildren();
  for (const cat of CATEGORIES) {
    const group = document.createElement("optgroup");
    group.label = cat.label;
    for (const tag of cat.tags) {
      const opt = document.createElement("option");
      opt.value = `${cat.id}/${tag.id}`;
      opt.textContent = tag.label;
      if (opt.value === selectedValue) opt.selected = true;
      group.append(opt);
    }
    selectEl.append(group);
  }
}

function hasUsableKey(engine) {
  if (!engine) return false;
  return Boolean(engine.mockLLM || engine.publisherFundedLLM || (engine.byokKey && engine.byokKey !== "demo"));
}

function sendChatPrompt(text) {
  const input = document.querySelector("#ns-input");
  const send = document.querySelector("#ns-send");
  if (!input || !send) return false;
  input.value = text;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  send.click();
  return true;
}

function buildTurn1Prompt(state) {
  const offer = labelForTag(state.youConfig.offer.category, state.youConfig.offer.tag);
  const want = labelForTag(state.youConfig.want.category, state.youConfig.want.tag);
  return `Ask all four community boards (maple_swap_desk, riverside_swap_desk, fixit_swap_desk, tool_library_swap_desk) for their open offers. Wait for their replies, then call website_find_rings to check for a swap ring from ${offer} to ${want}.`;
}

function buildTurn2Prompt(gaps) {
  const lines = gaps.map(g => {
    const meta = COMMUNITY_META[g.fromCommunity];
    return `${meta?.networkName || g.fromCommunity}: "${g.prescreenPrompt}"`;
  });
  return `Pre-screen these swap gaps by calling ONLY the listed board(s), waiting for their replies, then calling website_find_rings on the next step: ${lines.join(" ; ")}`;
}

export function initHubApp({ getEngine } = {}) {
  const offerSelect = document.querySelector("#offer-select");
  const wantSelect = document.querySelector("#want-select");
  const offerFilter = document.querySelector("#offer-filter");
  const wantFilter = document.querySelector("#want-filter");
  const publicToggle = document.querySelector("#public-spot-toggle");
  const presetBox = document.querySelector("#preset-buttons");
  const exclusionBox = document.querySelector("#exclusion-chips");
  const primaryCta = document.querySelector("#primary-cta");
  const resetBtn = document.querySelector("#reset-session-btn");
  const noticeBox = document.querySelector("#hub-notice");
  const resultSlot = document.querySelector("#result-slot");
  const proposalSlot = document.querySelector("#proposal-slot");
  const mapSlot = document.querySelector("#map-slot");
  const mapCounter = document.querySelector("#map-counter");
  const mapHeading = document.querySelector("#map-heading");
  const gapListSlot = document.querySelector("#gap-list-slot");
  const feedList = document.querySelector("#trace-feed");

  const traceFeed = new TraceFeed(feedList, hubState);
  const allOptions = allCatalogOptions();

  function filterSelect(selectEl, query, currentVal) {
    const q = String(query || "").trim().toLowerCase();
    if (!q) {
      populateCatalogSelect(selectEl, currentVal);
      return;
    }
    selectEl.replaceChildren();
    for (const item of allOptions) {
      if (item.tagLabel.toLowerCase().includes(q) || item.categoryLabel.toLowerCase().includes(q)) {
        const opt = document.createElement("option");
        opt.value = `${item.category}/${item.tag}`;
        opt.textContent = `${item.tagLabel} (${item.categoryLabel})`;
        if (opt.value === currentVal) opt.selected = true;
        selectEl.append(opt);
      }
    }
  }

  // Initial dropdowns & presets
  populateCatalogSelect(offerSelect, `${hubState.youConfig.offer.category}/${hubState.youConfig.offer.tag}`);
  populateCatalogSelect(wantSelect, `${hubState.youConfig.want.category}/${hubState.youConfig.want.tag}`);
  publicToggle.checked = hubState.youConfig.rules.publicSpotOnly;

  offerFilter.addEventListener("input", () => {
    filterSelect(offerSelect, offerFilter.value, `${hubState.youConfig.offer.category}/${hubState.youConfig.offer.tag}`);
  });
  wantFilter.addEventListener("input", () => {
    filterSelect(wantSelect, wantFilter.value, `${hubState.youConfig.want.category}/${hubState.youConfig.want.tag}`);
  });

  offerSelect.addEventListener("change", () => {
    const [category, tag] = offerSelect.value.split("/");
    hubState.setYouConfig({ presetId: "custom", offer: { category, tag, text: labelForTag(category, tag) } });
  });
  wantSelect.addEventListener("change", () => {
    const [category, tag] = wantSelect.value.split("/");
    hubState.setYouConfig({ presetId: "custom", want: { category, tag, text: labelForTag(category, tag) } });
  });
  publicToggle.addEventListener("change", () => {
    hubState.setYouConfig({ rules: { publicSpotOnly: publicToggle.checked } });
  });

  for (const preset of HUB_PRESETS) {
    const btn = el("button", "kula-preset-btn", preset.label);
    btn.type = "button";
    btn.dataset.presetId = preset.id;
    btn.addEventListener("click", () => {
      offerFilter.value = "";
      wantFilter.value = "";
      hubState.setYouConfig({
        presetId: preset.id,
        offer: { ...preset.offer },
        want: { ...preset.want },
        rules: { ...preset.rules },
      }, { clearExclusions: true });
    });
    presetBox.append(btn);
  }

  resetBtn?.addEventListener("click", () => {
    hubState.resetSession();
    traceFeed.clear();
  });

  primaryCta.addEventListener("click", () => {
    if (hubState.isTurnRunning) return;
    const stage = hubState.stage;

    if (stage === "complete") {
      document.querySelector('[data-testid="pickup-ticket"]')?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    if (stage === "failed_prescreen") {
      const firstFail = hubState.lastRingResult?.failedGaps?.[0]
        || [...hubState.failedGapAttempts.values()][0]?.gap;
      if (firstFail?.fromId) {
        hubState.excludeMember(firstFail.fromId);
      } else {
        hubState.clearExclusions();
      }
      return;
    }

    if (stage === "none") {
      if (hubState.excludedIds.size > 0) {
        hubState.clearExclusions();
      } else {
        const engine = getEngine?.();
        if (!hasUsableKey(engine)) {
          promptForKey();
          return;
        }
        sendChatPrompt(buildTurn1Prompt(hubState));
      }
      return;
    }

    const engine = getEngine?.();
    if (!hasUsableKey(engine)) {
      promptForKey();
      return;
    }

    if (stage === "idle") {
      sendChatPrompt(buildTurn1Prompt(hubState));
    } else if (stage === "gaps") {
      const gaps = hubState.lastRingResult?.gaps || [];
      if (!gaps.length) return;
      hubState.beginGapChecks(gaps);
      sendChatPrompt(buildTurn2Prompt(gaps));
    } else if (stage === "ring") {
      sendChatPrompt("Create a swap proposal for the active swap ring using website_issue_proposal.");
    }
  });

  function promptForKey() {
    hubState.setNotice("info", "Add an API key (or connect with Otari / OpenRouter) in AI model settings on the right before running the agents.");
    const settingsDetails = document.querySelector("#agent-app details");
    if (settingsDetails) settingsDetails.open = true;
    document.querySelector("#ns-key")?.focus();
  }

  function renderResultCard(state) {
    const ring = state.lastRingResult?.activeRing;
    if (!ring || state.activeProposal) {
      resultSlot.hidden = true;
      resultSlot.replaceChildren();
      return;
    }
    resultSlot.hidden = false;
    const card = el("section", "kula-result-card");
    card.dataset.testid = "result-card";

    const badge = ring.isRepaired
      ? el("span", "kula-pill kula-pill--amber", "Pre-screen passed · Not yet confirmed by members")
      : el("span", "kula-pill kula-pill--navy", "Exact match · Waiting for member confirmation");

    const wantLabel = labelForTag(state.youConfig.want.category, state.youConfig.want.tag).toLowerCase();
    const title = el("h2", "kula-result-title", `You can get a ${wantLabel} in ${ring.nodes.length} swaps`);
    const sub = el("p", "kula-muted", `Spans ${ring.communityKeys.length} independent community boards. Nothing is final until every member confirms on their own board.`);

    const routeList = el("ol", "kula-route");
    const n = ring.nodes.length;
    for (let i = 0; i < n; i++) {
      const from = ring.nodes[i];
      const to = ring.nodes[(i + 1) % n];
      const edge = ring.edges[i];
      const li = el("li", "kula-route-step");
      const left = el("div");
      left.append(
        el("strong", "", `${from.member} -> ${to.member}`),
        document.createTextNode(` · ${from.offer?.text || ""}`)
      );
      const pill = edge.status === "prescreened_pass"
        ? el("span", "kula-pill kula-pill--amber", "Pre-screened")
        : el("span", "kula-pill kula-pill--navy", "Exact match");
      li.append(left, pill);
      routeList.append(li);
    }

    card.append(badge, title, sub, routeList);
    resultSlot.replaceChildren(card);
  }

  function renderGapList(state) {
    gapListSlot.replaceChildren();
    if (state.activeProposal || state.lastRingResult?.activeRing) return;
    const gaps = state.lastRingResult?.gaps || [];
    const failed = [
      ...(state.lastRingResult?.failedGaps || []).map(g => ({ gap: g, reason: g.reason })),
      ...[...state.failedGapAttempts.values()],
    ];
    if (!gaps.length && !failed.length) return;

    const ul = el("ul", "kula-gap-list");
    const seen = new Set();
    for (const item of failed) {
      const key = `${item.gap.fromId}->${item.gap.toId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const li = el("li", "kula-gap-item");
      const text = el("div");
      text.append(
        el("span", "kula-pill kula-pill--red", "Pre-screen did not pass"),
        document.createTextNode(` ${item.gap.fromId} -> ${item.gap.toId}: ${item.reason}`)
      );
      const btn = el("button", "kula-btn kula-btn--danger", `Exclude ${item.gap.fromId}`);
      btn.type = "button";
      btn.addEventListener("click", () => state.excludeMember(item.gap.fromId));
      li.append(text, btn);
      ul.append(li);
    }
    for (const g of gaps) {
      const key = `${g.fromId}->${g.toId}`;
      if (seen.has(key)) continue;
      const li = el("li", "kula-gap-item");
      const text = el("div");
      const kindLabel = g.kind === "policy_gap" ? "Policy gap" : "Semantic gap";
      text.append(
        el("span", "kula-pill kula-pill--red", kindLabel),
        document.createTextNode(` ${g.reason}`)
      );
      li.append(text);
      ul.append(li);
    }
    gapListSlot.append(ul);
  }

  function render(state) {
    document.body.dataset.stage = state.stage;

    // Sync left-panel form with HubState
    const curOffer = `${state.youConfig.offer.category}/${state.youConfig.offer.tag}`;
    const curWant = `${state.youConfig.want.category}/${state.youConfig.want.tag}`;
    if (!offerFilter.value) populateCatalogSelect(offerSelect, curOffer);
    if (!wantFilter.value) populateCatalogSelect(wantSelect, curWant);
    publicToggle.checked = Boolean(state.youConfig.rules.publicSpotOnly);

    for (const btn of presetBox.querySelectorAll("button")) {
      btn.setAttribute("aria-pressed", String(btn.dataset.presetId === state.youConfig.presetId));
      btn.disabled = state.isTurnRunning;
    }

    // Exclusion chips
    exclusionBox.replaceChildren();
    for (const id of state.excludedIds) {
      const chip = el("button", "kula-chip", `Excluded: ${id} ×`);
      chip.type = "button";
      chip.title = "Click to stop excluding this listing";
      chip.addEventListener("click", () => {
        state.excludedIds.delete(id);
        state.offersByCommunity.size > 0 ? state.computeRings() : state._emit();
      });
      exclusionBox.append(chip);
    }

    // Stage-adaptive primary CTA
    primaryCta.disabled = state.isTurnRunning || state.stage === "proposed";
    if (state.isTurnRunning) {
      primaryCta.textContent = "Agents working...";
    } else if (state.stage === "idle") {
      primaryCta.textContent = state.excludedIds.size
        ? `Find swap rings (${state.excludedIds.size} excluded)`
        : "Find swap rings";
    } else if (state.stage === "gaps") {
      primaryCta.textContent = "Ask agents to check";
    } else if (state.stage === "ring") {
      primaryCta.textContent = "Create proposal";
    } else if (state.stage === "failed_prescreen") {
      primaryCta.textContent = "Exclude & find another ring";
    } else if (state.stage === "proposed") {
      const done = state.activeProposal.members.filter(m => m.status === "confirmed").length;
      primaryCta.textContent = `Waiting for confirmations (${done}/${state.activeProposal.members.length})`;
    } else if (state.stage === "complete") {
      primaryCta.textContent = "View pickup ticket";
    } else {
      primaryCta.textContent = state.excludedIds.size ? "Clear exclusions" : "Find swap rings";
    }

    // Notice banner
    if (state.lastNotice) {
      noticeBox.hidden = false;
      noticeBox.className = `kula-banner kula-banner--${state.lastNotice.kind}`;
      noticeBox.replaceChildren(el("span", "", state.lastNotice.text));
      const close = el("button", "kula-btn", "Dismiss");
      close.type = "button";
      close.addEventListener("click", () => state.setNotice(null, null));
      noticeBox.append(close);
    } else {
      noticeBox.hidden = true;
      noticeBox.replaceChildren();
    }

    // Center: Result card, Proposal panel, SVG map
    renderResultCard(state);
    renderProposalPanel(proposalSlot, state);
    renderNetworkMap(mapSlot, state);
    renderGapList(state);

    const totalOffers = state.allCommunityListings().length;
    const loadedBoards = state.offersByCommunity.size;
    const ringCount = state.lastRingResult?.rings?.length || (state.activeProposal ? 1 : 0);
    mapHeading.textContent = (state.lastRingResult?.activeRing || state.activeProposal)
      ? "Why this swap works"
      : "Community swap network";
    mapCounter.textContent = totalOffers
      ? `${totalOffers} listings · ${loadedBoards}/4 boards · ${ringCount} ${ringCount === 1 ? "ring" : "rings"}`
      : "0 listings loaded · 0 rings";
  }

  hubState.subscribe(render);

  // Restore saved proposal and process any #confirm= return link
  function processHash() {
    if (location.hash && location.hash.includes("confirm=")) {
      hubState.handleReturnCode(location.hash);
      try { history.replaceState(null, "", location.pathname + location.search); } catch {}
    }
  }
  hubState.restoreActiveProposal();
  processHash();
  window.addEventListener("hashchange", processHash);
  window.addEventListener("storage", () => hubState.syncFromStorage());

  render(hubState);

  return {
    attachRuntime(booted) {
      traceFeed.attach(booted?.trace);
      // Keep HubState clean if visitor clicks the runtime's New chat button.
      document.querySelector("#agent-app")?.addEventListener("click", evt => {
        const btn = evt.target?.closest?.("button");
        if (btn && /new chat/i.test(btn.textContent || "")) {
          hubState.resetSession();
          traceFeed.clear();
        }
      });
    },
  };
}
