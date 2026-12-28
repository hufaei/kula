// Wires the minimalist Kula Hub stage + slide-over Assistant drawer to HubState, MapSvg, ProposalPanel, and TraceFeed.
import { CATEGORIES, COMMUNITY_META, HUB_PRESETS, labelForTag } from "./lib/catalog.js";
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

function buildTurn1Prompt() {
  return "Step 1: Call maple_swap_desk, riverside_swap_desk, fixit_swap_desk, and tool_library_swap_desk IN PARALLEL in one step, asking each for its open offers (under 140 chars). Step 2: After all four reply, call website_find_rings with {} before answering.";
}

function buildTurn2Prompt(gaps) {
  const lines = gaps.map(g => {
    const meta = COMMUNITY_META[g.fromCommunity];
    return `${meta?.networkName || g.fromCommunity}: "${g.prescreenPrompt}"`;
  });
  return `Step 1: Call ONLY the listed community board(s) IN PARALLEL in one step, forwarding each quoted request verbatim: ${lines.join(" ; ")}. Step 2: After they reply, call website_find_rings with {} before answering.`;
}

export function initHubApp({ getEngine } = {}) {
  const hostPill = document.querySelector("#hub-host-pill");
  const offerSelect = document.querySelector("#offer-select");
  const wantSelect = document.querySelector("#want-select");
  const publicToggle = document.querySelector("#public-spot-toggle");
  const presetBox = document.querySelector("#preset-buttons");
  const storyCaption = document.querySelector("#preset-story");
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
  const traceCount = document.querySelector("#trace-count");
  const tickerBtn = document.querySelector("#live-ticker-btn");
  const tickerText = document.querySelector("#live-ticker-text");
  const tickerDot = tickerBtn?.querySelector(".kula-ticker-dot");

  // Slide-over Assistant drawer controls
  const drawer = document.querySelector("#assistant-drawer");
  const backdrop = document.querySelector("#drawer-backdrop");
  const drawerToggle = document.querySelector("#assistant-toggle");
  const drawerClose = document.querySelector("#assistant-close");
  const statusDot = document.querySelector("#assistant-dot");

  if (hostPill) hostPill.textContent = location.host || "kula-hub.pages.dev";

  function openDrawer({ focusSettings = false } = {}) {
    if (!drawer) return;
    drawer.hidden = false;
    if (backdrop) backdrop.hidden = false;
    drawerToggle?.setAttribute("aria-expanded", "true");
    if (focusSettings) {
      const settingsSlot = document.querySelector('#agent-app [data-ns-slot="settings"]');
      const settingsDetails = settingsSlot?.querySelector("details")
        || document.querySelector("#ns-key")?.closest("details");
      if (settingsDetails) {
        settingsDetails.open = true;
        settingsDetails.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
      document.querySelector("#ns-key")?.focus();
    }
  }

  function closeDrawer() {
    if (!drawer) return;
    drawer.hidden = true;
    if (backdrop) backdrop.hidden = true;
    drawerToggle?.setAttribute("aria-expanded", "false");
  }

  drawerToggle?.addEventListener("click", () => {
    if (drawer?.hidden) openDrawer();
    else closeDrawer();
  });
  drawerClose?.addEventListener("click", closeDrawer);
  backdrop?.addEventListener("click", closeDrawer);
  tickerBtn?.addEventListener("click", () => {
    openDrawer();
    const traceDet = document.querySelector(".kula-trace-disclosure");
    if (traceDet) traceDet.open = true;
  });
  window.addEventListener("keydown", evt => {
    if (evt.key === "Escape" && drawer && !drawer.hidden && !document.querySelector("dialog[open]")) {
      closeDrawer();
    }
  });

  let traceEntryCount = 0;

  function summarizeTicker(state, latestText) {
    const suffix = traceEntryCount > 0 ? ` · ${traceEntryCount} events` : "";
    if (state.isTurnRunning && latestText) return latestText;
    if (state.stage === "gaps") {
      const n = state.lastRingResult?.gaps?.length || 0;
      return `${n} ${n === 1 ? "gap" : "gaps"} ready to pre-screen${suffix}`;
    }
    if (state.stage === "ring") {
      const len = state.lastRingResult?.activeRing?.nodes?.length || 0;
      return `${len}-swap ring ready${suffix}`;
    }
    if (state.stage === "proposed" && state.activeProposal) {
      const done = state.activeProposal.members.filter(m => m.status === "confirmed").length;
      return `${done}/${state.activeProposal.members.length} members confirmed${suffix}`;
    }
    if (state.stage === "complete") return `All members confirmed${suffix}`;
    if (state.stage === "failed_prescreen") return `Pre-screen did not pass${suffix}`;
    if (latestText && latestText !== "Done.") return latestText;
    return traceEntryCount > 0
      ? `Board trace (${traceEntryCount} events)`
      : "Idle — click Find swap rings to query the four boards";
  }

  const traceFeed = new TraceFeed(feedList, hubState, {
    onUpdate(entries) {
      traceEntryCount = entries.length;
      if (traceCount) traceCount.textContent = String(entries.length);
      if (tickerText) tickerText.textContent = summarizeTicker(hubState, entries[0]?.text);
      if (tickerDot) tickerDot.dataset.active = String(entries.length > 0);
    },
  });

  let syncingNewChat = false;

  populateCatalogSelect(offerSelect, `${hubState.youConfig.offer.category}/${hubState.youConfig.offer.tag}`);
  populateCatalogSelect(wantSelect, `${hubState.youConfig.want.category}/${hubState.youConfig.want.tag}`);
  publicToggle.checked = hubState.youConfig.rules.publicSpotOnly;

  offerSelect.addEventListener("change", () => {
    if (!offerSelect.value) return;
    const [category, tag] = offerSelect.value.split("/");
    hubState.setYouConfig({ presetId: "custom", offer: { category, tag, text: labelForTag(category, tag) } });
  });
  wantSelect.addEventListener("change", () => {
    if (!wantSelect.value) return;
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
      hubState.setYouConfig({
        presetId: preset.id,
        offer: { ...preset.offer },
        want: { ...preset.want },
        rules: { ...preset.rules },
      }, { clearExclusions: true });
    });
    presetBox.append(btn);
  }

  function fullReset({ clickNewChat = true } = {}) {
    hubState.resetSession();
    traceFeed.clear();
    if (clickNewChat) {
      const newChatBtn = [...document.querySelectorAll("#agent-app button")]
        .find(b => /new chat/i.test(b.textContent || ""));
      if (newChatBtn) {
        syncingNewChat = true;
        newChatBtn.click();
        syncingNewChat = false;
      }
    }
  }

  resetBtn?.addEventListener("click", () => fullReset({ clickNewChat: true }));

  function promptForKey() {
    hubState.setNotice("info", "Add an API key (or connect with Otari / OpenRouter) in Assistant settings to query the four boards.");
    openDrawer({ focusSettings: true });
  }

  function runStageAction() {
    if (hubState.isTurnRunning) return;
    const stage = hubState.stage;

    if (stage === "complete") {
      document.querySelector('[data-testid="pickup-ticket"]')?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    if (stage === "failed_prescreen") {
      const firstFail = [...hubState.failedGapAttempts.values()][0]?.gap
        || hubState.lastRingResult?.failedGaps?.[0];
      if (firstFail?.fromId) {
        hubState.excludeMember(firstFail.fromId);
      } else {
        hubState.clearExclusions();
      }
      return;
    }

    if (stage === "none" && hubState.excludedIds.size > 0) {
      hubState.clearExclusions();
      return;
    }

    const engine = getEngine?.();
    if (!hasUsableKey(engine)) {
      promptForKey();
      return;
    }

    if (stage === "idle" || stage === "none") {
      sendChatPrompt(buildTurn1Prompt());
    } else if (stage === "gaps") {
      const gaps = hubState.lastRingResult?.gaps || [];
      if (!gaps.length) return;
      hubState.beginGapChecks(gaps);
      sendChatPrompt(buildTurn2Prompt(gaps));
    } else if (stage === "ring") {
      sendChatPrompt("Create a swap proposal for the current active swap ring using website_issue_proposal.");
    }
  }

  primaryCta.addEventListener("click", runStageAction);

  function renderResultCard(state) {
    const ring = state.lastRingResult?.activeRing;
    if (!ring || state.activeProposal) {
      resultSlot.hidden = true;
      resultSlot.replaceChildren();
      return;
    }
    resultSlot.hidden = false;
    const card = el("section", "kula-sheet");
    card.dataset.testid = "result-card";

    const wantLabel = labelForTag(state.youConfig.want.category, state.youConfig.want.tag).toLowerCase();
    const head = el("div", "kula-sheet-head");
    const titleWrap = el("div");
    titleWrap.append(
      el("h2", "kula-sheet-title", `You can get a ${wantLabel} in ${ring.nodes.length} swaps`),
      el("p", "kula-sheet-sub", `Spans ${ring.communityKeys.length} independent community boards. Nothing is final until every member confirms on their own board.`)
    );
    const badge = ring.isRepaired
      ? el("span", "kula-pill kula-pill--amber", "Pre-screen passed · Not yet confirmed")
      : el("span", "kula-pill kula-pill--navy", "Exact match · Awaiting confirmation");
    head.append(titleWrap, badge);

    const routeList = el("ol", "kula-route");
    const n = ring.nodes.length;
    for (let i = 0; i < n; i++) {
      const from = ring.nodes[i];
      const to = ring.nodes[(i + 1) % n];
      const edge = ring.edges[i];
      const li = el("li", "kula-route-step");
      const left = el("div");
      left.append(
        el("strong", "", `${from.member} → ${to.member}`),
        document.createTextNode(` · ${from.offer?.text || ""}`)
      );
      if (edge.prescreen?.terms) {
        left.append(el("p", "kula-route-terms", `Pre-screened terms: ${edge.prescreen.terms}`));
      }
      const pill = edge.status === "prescreened_pass"
        ? el("span", "kula-pill kula-pill--amber", "Pre-screened")
        : el("span", "kula-pill kula-pill--navy", "Exact match");
      li.append(left, pill);
      routeList.append(li);
    }

    const foot = el("div", "kula-sheet-foot");
    foot.append(el("span", "kula-muted", "Review the route before creating shareable confirmation links."));
    const proposeBtn = el("button", "kula-cta", "Create proposal");
    proposeBtn.type = "button";
    proposeBtn.disabled = state.isTurnRunning;
    proposeBtn.addEventListener("click", runStageAction);
    foot.append(proposeBtn);

    card.append(head, routeList, foot);
    resultSlot.replaceChildren(card);
  }

  function renderGapList(state) {
    gapListSlot.replaceChildren();
    if (state.activeProposal || state.lastRingResult?.activeRing) return;

    const failed = [
      ...[...state.failedGapAttempts.values()],
      ...(state.lastRingResult?.status === "none"
        ? (state.lastRingResult?.failedGaps || []).map(g => ({ gap: g, reason: g.reason }))
        : []),
    ];
    const gaps = state.lastRingResult?.gaps || [];

    if (state.stage === "none" && !failed.length) {
      const empty = el("div", "kula-callout");
      const copy = el("div");
      copy.append(
        el("h2", "kula-callout-title", "No swap rings or checkable gaps found for this item pair"),
        el("p", "kula-muted", state.excludedIds.size
          ? "Clear excluded members or try another item pair above."
          : "Try another item pair or quick example above.")
      );
      empty.append(copy);
      if (state.excludedIds.size) {
        const clearBtn = el("button", "kula-btn", "Clear exclusions");
        clearBtn.type = "button";
        clearBtn.addEventListener("click", () => state.clearExclusions());
        empty.append(clearBtn);
      }
      gapListSlot.append(empty);
      return;
    }

    if (!gaps.length && !failed.length) return;

    if (state.stage === "gaps") {
      const total = state.allCommunityListings().length;
      const callout = el("div", "kula-callout");
      const copy = el("div");
      copy.append(
        el("h2", "kula-callout-title kula-callout-title--red", `0 exact rings across ${total} listings — ${gaps.length} ${gaps.length === 1 ? "gap" : "gaps"} can be pre-screened`),
        el("p", "kula-muted", "Ask only the affected community boards to check their members' published flexibility.")
      );
      const checkBtn = el("button", "kula-cta", "Ask agents to check →");
      checkBtn.type = "button";
      checkBtn.disabled = state.isTurnRunning;
      checkBtn.addEventListener("click", runStageAction);
      callout.append(copy, checkBtn);
      gapListSlot.append(callout);
    }

    const ul = el("ul", "kula-gap-list");
    const seen = new Set();
    for (const item of failed) {
      const key = `${item.gap.fromId}->${item.gap.toId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const fromName = state.memberNameForId(item.gap.fromId);
      const toName = state.memberNameForId(item.gap.toId);
      const li = el("li", "kula-gap-item");
      const text = el("div");
      text.append(
        el("span", "kula-pill kula-pill--red", "Pre-screen did not pass"),
        document.createTextNode(` ${fromName} → ${toName}: ${item.reason}`)
      );
      const btn = el("button", "kula-btn kula-btn--danger", `Exclude ${fromName}`);
      btn.type = "button";
      btn.addEventListener("click", () => state.excludeMember(item.gap.fromId));
      li.append(text, btn);
      ul.append(li);
    }
    if (!failed.length) {
      for (const g of gaps) {
        const fromName = state.memberNameForId(g.fromId);
        const toName = state.memberNameForId(g.toId);
        const boardName = COMMUNITY_META[g.fromCommunity]?.shortName || g.fromCommunity;
        const li = el("li", "kula-gap-item");
        const text = el("div");
        const kindLabel = g.kind === "policy_gap" ? "Meetup rule mismatch" : "Needs flexibility check";
        text.append(
          el("span", "kula-pill kula-pill--red", kindLabel),
          document.createTextNode(` ${fromName} (${boardName}) → ${toName}: ${g.reason}`)
        );
        li.append(text);
        ul.append(li);
      }
    }
    gapListSlot.append(ul);
  }

  function render(state) {
    document.body.dataset.stage = state.stage;

    const curOffer = `${state.youConfig.offer.category}/${state.youConfig.offer.tag}`;
    const curWant = `${state.youConfig.want.category}/${state.youConfig.want.tag}`;
    if (offerSelect.value !== curOffer) offerSelect.value = curOffer;
    if (wantSelect.value !== curWant) wantSelect.value = curWant;
    offerSelect.disabled = state.isTurnRunning;
    wantSelect.disabled = state.isTurnRunning;
    publicToggle.checked = Boolean(state.youConfig.rules.publicSpotOnly);
    publicToggle.disabled = state.isTurnRunning;

    const activePreset = HUB_PRESETS.find(p => p.id === state.youConfig.presetId);
    if (storyCaption) {
      storyCaption.textContent = activePreset?.story || "Custom swap pair — rings are computed live across all loaded boards.";
    }

    for (const btn of presetBox.querySelectorAll("button")) {
      btn.setAttribute("aria-pressed", String(btn.dataset.presetId === state.youConfig.presetId));
      btn.disabled = state.isTurnRunning;
    }

    const canReset = state.stage !== "idle" || state.excludedIds.size > 0 || state.offersByCommunity.size > 0;
    if (resetBtn) {
      resetBtn.hidden = !canReset;
      resetBtn.disabled = state.isTurnRunning;
    }

    if (statusDot) {
      const engine = getEngine?.();
      statusDot.dataset.state = state.isTurnRunning
        ? "busy"
        : hasUsableKey(engine) ? "ready" : "needs-key";
    }

    exclusionBox.replaceChildren();
    for (const id of state.excludedIds) {
      const name = state.memberNameForId(id);
      const chip = el("button", "kula-chip", `Excluded: ${name} ×`);
      chip.type = "button";
      chip.title = `Stop excluding ${name}`;
      chip.addEventListener("click", () => state.unexcludeMember(id));
      exclusionBox.append(chip);
    }

    primaryCta.disabled = state.isTurnRunning || state.stage === "proposed";
    if (state.isTurnRunning) {
      primaryCta.textContent = "Checking boards...";
    } else if (state.stage === "idle") {
      primaryCta.textContent = state.excludedIds.size
        ? `Find swap rings (${state.excludedIds.size} excluded)`
        : "Find swap rings";
    } else if (state.stage === "gaps") {
      primaryCta.textContent = "Ask agents to check";
    } else if (state.stage === "ring") {
      primaryCta.textContent = "Create proposal";
    } else if (state.stage === "failed_prescreen") {
      const firstFail = [...state.failedGapAttempts.values()][0]?.gap || state.lastRingResult?.failedGaps?.[0];
      const name = firstFail?.fromId ? state.memberNameForId(firstFail.fromId) : "";
      primaryCta.textContent = name ? `Exclude ${name} & retry` : "Exclude & retry";
    } else if (state.stage === "proposed") {
      const done = state.activeProposal.members.filter(m => m.status === "confirmed").length;
      primaryCta.textContent = `Waiting (${done}/${state.activeProposal.members.length})`;
    } else if (state.stage === "complete") {
      primaryCta.textContent = "View pickup ticket";
    } else {
      primaryCta.textContent = state.excludedIds.size ? "Clear exclusions" : "Find swap rings";
    }

    if (state.lastNotice) {
      noticeBox.hidden = false;
      noticeBox.className = `kula-banner kula-banner--${state.lastNotice.kind}`;
      noticeBox.replaceChildren(el("span", "", state.lastNotice.text));
      const close = el("button", "kula-btn kula-btn--quiet", "Dismiss");
      close.type = "button";
      close.addEventListener("click", () => state.setNotice(null, null));
      noticeBox.append(close);
    } else {
      noticeBox.hidden = true;
      noticeBox.replaceChildren();
    }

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
      : "0 listings · 0 rings";
    mapCounter.className = totalOffers && ringCount === 0
      ? "kula-metric kula-metric--red kula-num"
      : ringCount > 0
        ? "kula-metric kula-metric--green kula-num"
        : "kula-metric kula-num";
    if (tickerText && !state.isTurnRunning) {
      tickerText.textContent = summarizeTicker(state, null);
    }
  }

  hubState.subscribe(render);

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
    openDrawer,
    closeDrawer,
    attachRuntime(booted) {
      traceFeed.attach(booted?.trace);
      render(hubState);
      document.querySelector("#agent-app")?.addEventListener("click", evt => {
        if (syncingNewChat) return;
        const btn = evt.target?.closest?.("button");
        if (btn && /new chat/i.test(btn.textContent || "")) {
          fullReset({ clickNewChat: false });
        }
      });
    },
  };
}
