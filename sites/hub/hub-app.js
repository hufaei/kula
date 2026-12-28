// Wires the 62/38 Modernist Folio Kula Hub:
// - Free-text Have/Want comboboxes + AI semantic tag resolution in Turn 1
// - De-duplicated right inspector rail (3-step guide + live community board preview links)
// - Key TTL / Forget key / Clear-on-close drawer guard + living draggable Swap network
import { allCatalogOptions, COMMUNITY_KEYS, COMMUNITY_META, HUB_PRESETS, isValidCategoryTag, labelForTag } from "./lib/catalog.js";
import { hubState } from "./hub-state.js";
import { renderNetworkMap } from "./map-svg.js";
import { renderProposalPanel } from "./proposal-panel.js";
import { TraceFeed } from "./trace-feed.js";

const LOCAL_PORTS = { maple: 8081, riverside: 8082, fixit: 8083, tool_library: 8084 };

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function boardUrlFor(key) {
  if (location.hostname === "127.0.0.1" || location.hostname === "localhost") {
    return `http://localhost:${LOCAL_PORTS[key]}/`;
  }
  return `${COMMUNITY_META[key]?.origin || ""}/`;
}

const CATALOG_OPTIONS = allCatalogOptions();
const LABEL_TO_CAT_TAG = new Map(CATALOG_OPTIONS.map(o => [o.tagLabel.toLowerCase(), o]));

function resolveInputItem(rawText) {
  const text = String(rawText || "").trim();
  if (!text) return null;
  const exact = LABEL_TO_CAT_TAG.get(text.toLowerCase());
  if (exact) {
    return { category: exact.category, tag: exact.tag, text: exact.tagLabel };
  }
  return { category: "custom", tag: "free_text", text };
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

function needsAiMapping(youConfig) {
  return !isValidCategoryTag(youConfig.offer?.category, youConfig.offer?.tag)
    || !isValidCategoryTag(youConfig.want?.category, youConfig.want?.tag);
}

function buildTurn1Prompt(youConfig, { boardsAlreadyLoaded = false } = {}) {
  const customMapping = needsAiMapping(youConfig);
  if (customMapping && boardsAlreadyLoaded) {
    return `The visitor typed custom items: Have="${youConfig.offer.text}", Want="${youConfig.want.text}". Map each to the closest valid catalog category/tag in website_find_rings (or "unmatched"/"unmatched" if none fits) and call website_find_rings now.`;
  }
  if (customMapping) {
    return `The visitor typed custom items: Have="${youConfig.offer.text}", Want="${youConfig.want.text}". Step 1: Call maple_swap_desk, riverside_swap_desk, fixit_swap_desk, and tool_library_swap_desk IN PARALLEL in one step, asking each for its open offers (under 140 chars). Step 2: After all four reply, call website_find_rings passing the closest valid catalog offer_category/offer_tag and want_category/want_tag for the visitor's items (or "unmatched"/"unmatched" if none fits).`;
  }
  return "Step 1: Call maple_swap_desk, riverside_swap_desk, fixit_swap_desk, and tool_library_swap_desk IN PARALLEL in one step, asking each for its open offers (under 140 chars). Step 2: After all four reply, call website_find_rings with {} before answering.";
}

function buildTurn2Prompt(gaps) {
  const lines = gaps.map(g => {
    const meta = COMMUNITY_META[g.fromCommunity];
    return `${meta?.networkName || g.fromCommunity}: "${g.prescreenPrompt}"`;
  });
  return `Step 1: Call ONLY the listed community board(s) IN PARALLEL in one step, forwarding each quoted request verbatim: ${lines.join(" ; ")}. Step 2: After they reply, call website_find_rings with {} before answering.`;
}

function displayValueFor(item) {
  if (!item) return "";
  if (item.category === "custom") return item.text || "";
  if (item.text && item.text.length <= 42 && !item.text.includes(".")) return item.text;
  return labelForTag(item.category, item.tag);
}

export function initHubApp({ getEngine, keyStorage } = {}) {
  const offerInput = document.querySelector("#offer-input");
  const wantInput = document.querySelector("#want-input");
  const datalist = document.querySelector("#kula-catalog-list");
  const publicToggle = document.querySelector("#public-spot-toggle");
  const examplesMenu = document.querySelector("#examples-menu");
  const presetBox = document.querySelector("#preset-buttons");
  const exclusionBox = document.querySelector("#exclusion-chips");
  const primaryCtaWrap = document.querySelector("#primary-cta-wrap");
  const primaryCta = document.querySelector("#primary-cta");
  const resetBtn = document.querySelector("#reset-session-btn");
  const noticeBox = document.querySelector("#hub-notice");
  const railPhaseSlot = document.querySelector("#rail-phase-slot");
  const resultSlot = document.querySelector("#result-slot");
  const proposalSlot = document.querySelector("#proposal-slot");
  const mapSlot = document.querySelector("#map-slot");
  const mapCounter = document.querySelector("#map-counter");
  const mapHeading = document.querySelector("#map-heading");
  const mapLegend = document.querySelector("#map-legend");
  const mapHint = document.querySelector("#map-hint");
  const nodeInspector = document.querySelector("#node-inspector");
  const gapListSlot = document.querySelector("#gap-list-slot");
  const feedList = document.querySelector("#trace-feed");
  const traceCount = document.querySelector("#trace-count");
  const tickerBtn = document.querySelector("#live-ticker-btn");
  const tickerText = document.querySelector("#live-ticker-text");
  const tickerDot = tickerBtn?.querySelector(".kula-ticker-dot");
  const railDrawerLink = document.querySelector("#rail-drawer-link");

  // Slide-over Assistant drawer + key security guard
  const drawer = document.querySelector("#assistant-drawer");
  const drawerResize = document.querySelector("#drawer-resize");
  const backdrop = document.querySelector("#drawer-backdrop");
  const drawerToggle = document.querySelector("#assistant-toggle");
  const drawerClose = document.querySelector("#assistant-close");
  const statusDot = document.querySelector("#assistant-dot");
  const clearOnExitToggle = document.querySelector("#clear-on-exit-toggle");
  const forgetKeyBtn = document.querySelector("#forget-key-btn");

  // Fluid draggable resize handle on the slide-over drawer (persisted in session)
  if (drawer && drawerResize) {
    try {
      const savedW = Number(sessionStorage.getItem("kula:drawerWidth"));
      if (Number.isFinite(savedW) && savedW >= 340 && savedW <= 740) {
        drawer.style.setProperty("--drawer-w", `${savedW}px`);
      }
    } catch {}
    drawerResize.addEventListener("pointerdown", evt => {
      evt.preventDefault();
      drawerResize.classList.add("is-resizing");
      drawerResize.setPointerCapture?.(evt.pointerId);
      const onMove = e => {
        const maxW = Math.min(740, Math.round(window.innerWidth * 0.94));
        const nextW = Math.max(340, Math.min(maxW, Math.round(window.innerWidth - e.clientX)));
        drawer.style.setProperty("--drawer-w", `${nextW}px`);
      };
      const onUp = () => {
        drawerResize.classList.remove("is-resizing");
        const w = Math.round(drawer.getBoundingClientRect().width);
        try { sessionStorage.setItem("kula:drawerWidth", String(w)); } catch {}
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    });
  }

  if (datalist) {
    datalist.replaceChildren();
    for (const opt of CATALOG_OPTIONS) {
      const o = document.createElement("option");
      o.value = opt.tagLabel;
      datalist.append(o);
    }
  }

  if (clearOnExitToggle && keyStorage) {
    clearOnExitToggle.checked = keyStorage.getClearOnExit();
    clearOnExitToggle.addEventListener("change", () => {
      keyStorage.setClearOnExit(clearOnExitToggle.checked);
    });
  }
  forgetKeyBtn?.addEventListener("click", () => {
    keyStorage?.clearKeys();
    location.reload();
  });

  let selectedNode = null;
  let traceEntryCount = 0;
  let syncingNewChat = false;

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
  railDrawerLink?.addEventListener("click", () => openDrawer());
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

  function summarizeTicker(state, latestText) {
    const suffix = traceEntryCount > 0 ? ` · ${traceEntryCount} events` : "";
    if (state.isTurnRunning && latestText) return latestText;
    if (state.stage === "gaps") {
      const n = state.lastRingResult?.gaps?.length || 0;
      return `${n} ${n === 1 ? "gap" : "gaps"} ready${suffix}`;
    }
    if (state.stage === "ring") {
      const len = state.lastRingResult?.activeRing?.nodes?.length || 0;
      return `${len}-swap ring ready${suffix}`;
    }
    if (state.stage === "proposed" && state.activeProposal) {
      const done = state.activeProposal.members.filter(m => m.status === "confirmed").length;
      return `${done}/${state.activeProposal.members.length} confirmed${suffix}`;
    }
    if (state.stage === "complete") return `4/4 confirmed${suffix}`;
    if (state.stage === "failed_prescreen") return `Pre-screen failed${suffix}`;
    if (latestText && latestText !== "Done.") return latestText;
    return traceEntryCount > 0 ? `${traceEntryCount} events` : "0 events";
  }

  const traceFeed = new TraceFeed(feedList, hubState, {
    onUpdate(entries) {
      traceEntryCount = entries.length;
      if (traceCount) traceCount.textContent = String(entries.length);
      if (tickerText) tickerText.textContent = summarizeTicker(hubState, entries[0]?.text);
      if (tickerDot) tickerDot.dataset.active = String(entries.length > 0);
    },
  });

  if (offerInput) offerInput.value = displayValueFor(hubState.youConfig.offer);
  if (wantInput) wantInput.value = displayValueFor(hubState.youConfig.want);
  publicToggle.checked = hubState.youConfig.rules.publicSpotOnly;

  function commitFreeInput(side, inputEl) {
    const item = resolveInputItem(inputEl.value);
    if (!item) return;
    selectedNode = null;
    hubState.setYouConfig({ presetId: "custom", [side]: item });
  }

  offerInput?.addEventListener("change", () => commitFreeInput("offer", offerInput));
  wantInput?.addEventListener("change", () => commitFreeInput("want", wantInput));
  offerInput?.addEventListener("keydown", evt => {
    if (evt.key === "Enter") { commitFreeInput("offer", offerInput); offerInput.blur(); }
  });
  wantInput?.addEventListener("keydown", evt => {
    if (evt.key === "Enter") { commitFreeInput("want", wantInput); wantInput.blur(); }
  });
  publicToggle.addEventListener("change", () => {
    selectedNode = null;
    hubState.setYouConfig({ rules: { publicSpotOnly: publicToggle.checked } });
  });

  const SHORT_PRESET_META = {
    "monitor-for-bike": { title: "Monitor → Bike", note: "AI gap check · 4-party" },
    "tent-for-espresso": { title: "Tent → Espresso", note: "Exact match · 4-party" },
    "headphones-for-turntable": { title: "Headphones → Turntable", note: "Quick ring · 3-party" },
  };

  for (const preset of HUB_PRESETS) {
    const meta = SHORT_PRESET_META[preset.id] || { title: preset.label, note: "" };
    const btn = el("button", "kula-example-item");
    btn.type = "button";
    btn.dataset.presetId = preset.id;
    btn.title = preset.label;
    btn.append(el("strong", "", meta.title), el("span", "", meta.note));
    btn.addEventListener("click", () => {
      selectedNode = null;
      hubState.setYouConfig({
        presetId: preset.id,
        offer: { ...preset.offer },
        want: { ...preset.want },
        rules: { ...preset.rules },
      }, { clearExclusions: true });
      if (examplesMenu) examplesMenu.open = false;
    });
    presetBox.append(btn);
  }

  document.addEventListener("click", evt => {
    if (examplesMenu?.open && !examplesMenu.contains(evt.target)) {
      examplesMenu.open = false;
    }
  });
  window.addEventListener("keydown", evt => {
    if (evt.key === "Escape" && examplesMenu?.open) {
      examplesMenu.open = false;
    }
  });

  function fullReset({ clickNewChat = true } = {}) {
    selectedNode = null;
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
    hubState.setNotice("info", "Add an API key in Assistant settings to run the swap search.");
    openDrawer({ focusSettings: true });
  }

  function runStageAction() {
    if (hubState.isTurnRunning) return;

    // Commit any unsaved text currently typed in Have/Want before searching
    if (offerInput && offerInput.value.trim() && offerInput.value.trim() !== displayValueFor(hubState.youConfig.offer)) {
      commitFreeInput("offer", offerInput);
    }
    if (wantInput && wantInput.value.trim() && wantInput.value.trim() !== displayValueFor(hubState.youConfig.want)) {
      commitFreeInput("want", wantInput);
    }

    const stage = hubState.stage;

    if (stage === "complete") {
      document.querySelector('[data-testid="pickup-ticket"]')?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    if (stage === "failed_prescreen") {
      const firstFail = [...hubState.failedGapAttempts.values()][0]?.gap
        || hubState.lastRingResult?.failedGaps?.[0];
      if (firstFail?.fromId) {
        selectedNode = null;
        hubState.excludeMember(firstFail.fromId);
      } else {
        hubState.clearExclusions();
      }
      return;
    }

    if (stage === "none" && hubState.excludedIds.size > 0 && !needsAiMapping(hubState.youConfig)) {
      hubState.clearExclusions();
      return;
    }

    const engine = getEngine?.();
    if (!hasUsableKey(engine)) {
      promptForKey();
      return;
    }

    if (stage === "idle" || stage === "none") {
      const boardsAlreadyLoaded = hubState.offersByCommunity.size >= COMMUNITY_KEYS.length;
      sendChatPrompt(buildTurn1Prompt(hubState.youConfig, { boardsAlreadyLoaded }));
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

  function renderNodeInspector(state) {
    if (!nodeInspector) return;
    if (!selectedNode) {
      nodeInspector.hidden = true;
      nodeInspector.replaceChildren();
      return;
    }
    const currentNodes = state.activeProposal?.members?.map(m => m.listingId)
      || state.lastRingResult?.activeRing?.nodes?.map(n => n.id)
      || state.lastRingResult?.candidateRing?.nodes?.map(n => n.id)
      || [];
    if (!currentNodes.includes(selectedNode.id)) {
      selectedNode = null;
      nodeInspector.hidden = true;
      nodeInspector.replaceChildren();
      return;
    }

    const meta = COMMUNITY_META[selectedNode.community];
    const boardName = meta?.shortName || selectedNode.community;
    nodeInspector.hidden = false;
    const metaWrap = el("div", "kula-node-inspector-meta");
    metaWrap.append(
      el("strong", "", `${selectedNode.member} · ${boardName}`),
      el("span", "kula-muted", selectedNode.offer?.text || "—")
    );
    const actions = el("div", "kula-node-inspector-actions");
    const closeBtn = el("button", "kula-btn kula-btn--quiet", "Close");
    closeBtn.type = "button";
    closeBtn.addEventListener("click", () => {
      selectedNode = null;
      render(hubState);
    });
    const excludeBtn = el("button", "kula-btn kula-btn--danger", `Exclude ${selectedNode.member}`);
    excludeBtn.type = "button";
    excludeBtn.disabled = state.isTurnRunning;
    excludeBtn.addEventListener("click", () => {
      const targetId = selectedNode.id;
      selectedNode = null;
      state.excludeMember(targetId);
    });
    actions.append(closeBtn, excludeBtn);
    nodeInspector.replaceChildren(metaWrap, actions);
  }

  function renderRailPhase(state) {
    railPhaseSlot.replaceChildren();
    if (state.activeProposal || state.lastRingResult?.activeRing) return;

    if (state.stage === "idle") {
      const head = el("div", "kula-rail-head");
      head.append(el("h2", "kula-serif-title", "How it works"));

      const steps = el("ol", "kula-steps-list");
      const items = [
        ["01", "Local ring search", "Pulls 4 boards privately into your browser; listings never go to the LLM."],
        ["02", "AI gap check", "Understands your phrasing and checks only fuzzy flexibility gaps."],
        ["03", "Human sign-off", "Each member confirms on their own board to unlock the pickup pass."],
      ];
      for (const [num, title, desc] of items) {
        const li = el("li", "kula-step-row");
        const body = el("div");
        body.append(el("strong", "", title), el("span", "", desc));
        li.append(el("span", "kula-step-num", num), body);
        steps.append(li);
      }

      const links = el("div", "kula-board-links");
      for (const key of COMMUNITY_KEYS) {
        const meta = COMMUNITY_META[key];
        const a = el("a", "kula-board-link");
        a.href = boardUrlFor(key);
        a.target = "_blank";
        a.rel = "noopener";
        const badge = el("span", `kula-comm-badge kula-comm-badge--${key}`);
        badge.setAttribute("aria-hidden", "true");
        a.append(badge, document.createTextNode(`${meta.shortName} ↗`));
        links.append(a);
      }

      railPhaseSlot.append(head, steps, links);
      return;
    }

    if (state.stage === "none" && !state.failedGapAttempts.size && !(state.lastRingResult?.failedGaps?.length)) {
      const head = el("div", "kula-rail-head");
      const unmapped = needsAiMapping(state.youConfig);
      head.append(el("h2", "kula-serif-title", unmapped ? "Custom item ready" : "No swap ring"));
      const sub = el(
        "p",
        "kula-rail-sub",
        unmapped
          ? "Let the assistant match your description against the loaded boards."
          : state.excludedIds.size
            ? "Clear exclusions or try another item pair."
            : "None of the 60 listings form a ring for this pair."
      );
      railPhaseSlot.append(head, sub);
    }
  }

  function renderResultCard(state) {
    const ring = state.lastRingResult?.activeRing;
    if (!ring || state.activeProposal) {
      resultSlot.hidden = true;
      resultSlot.replaceChildren();
      return;
    }
    resultSlot.hidden = false;
    const card = el("section", "kula-result-rail");
    card.dataset.testid = "result-card";

    const head = el("div", "kula-rail-head");
    head.append(
      el("h2", "kula-serif-title", `${ring.nodes.length}-swap ring`),
      ring.isRepaired
        ? el("span", "kula-pill kula-pill--amber", "Pre-screened")
        : el("span", "kula-pill kula-pill--navy", "Exact match")
    );

    const routeList = el("ol", "kula-route");
    const n = ring.nodes.length;
    for (let i = 0; i < n; i++) {
      const from = ring.nodes[i];
      const to = ring.nodes[(i + 1) % n];
      const edge = ring.edges[i];
      const li = el("li", "kula-route-step");
      const top = el("div", "kula-route-head");
      top.append(
        el("strong", "", `${from.member} → ${to.member}`),
        edge.status === "prescreened_pass"
          ? el("span", "kula-pill kula-pill--amber", "Pre-screened")
          : el("span", "kula-pill kula-pill--navy", "Exact")
      );
      li.append(top, el("span", "kula-muted", from.offer?.text || ""));
      if (edge.prescreen?.terms) {
        li.append(el("p", "kula-route-terms", edge.prescreen.terms));
      }
      routeList.append(li);
    }

    card.append(head, routeList);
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
    if (!gaps.length && !failed.length) return;

    const head = el("div", "kula-rail-head");
    head.append(
      el(
        "h2",
        "kula-serif-title kula-serif-title--red",
        failed.length
          ? "Pre-screen failed"
          : `${gaps.length} ${gaps.length === 1 ? "gap" : "gaps"} to check`
      )
    );
    gapListSlot.append(head);

    const ul = el("ul", "kula-gap-list");
    const seen = new Set();
    for (const item of failed) {
      const key = `${item.gap.fromId}->${item.gap.toId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const fromName = state.memberNameForId(item.gap.fromId);
      const toName = state.memberNameForId(item.gap.toId);
      const li = el("li", "kula-gap-item");
      const top = el("div", "kula-gap-item-head");
      top.append(
        el("strong", "", `${fromName} → ${toName}`),
        el("span", "kula-pill kula-pill--red", "Failed")
      );
      li.append(top, el("p", "kula-muted", item.reason));
      ul.append(li);
    }

    if (!failed.length) {
      for (const g of gaps) {
        const fromName = state.memberNameForId(g.fromId);
        const toName = state.memberNameForId(g.toId);
        const boardName = COMMUNITY_META[g.fromCommunity]?.name || g.fromCommunity;
        const li = el("li", "kula-gap-item");
        const top = el("div", "kula-gap-item-head");
        const kindLabel = g.kind === "policy_gap" ? "Meetup" : "Flexibility";
        top.append(
          el("strong", "", `${fromName} → ${toName}`),
          el("span", "kula-pill kula-pill--red", kindLabel)
        );
        li.append(
          top,
          el("p", "kula-muted", g.reason),
          el("span", "kula-gap-target kula-mono", boardName)
        );
        ul.append(li);
      }
    }
    gapListSlot.append(ul);
  }

  function render(state) {
    document.body.dataset.stage = state.stage;

    const offerVal = displayValueFor(state.youConfig.offer);
    const wantVal = displayValueFor(state.youConfig.want);
    if (offerInput && document.activeElement !== offerInput && offerInput.value !== offerVal) {
      offerInput.value = offerVal;
    }
    if (wantInput && document.activeElement !== wantInput && wantInput.value !== wantVal) {
      wantInput.value = wantVal;
    }
    if (offerInput) offerInput.disabled = state.isTurnRunning;
    if (wantInput) wantInput.disabled = state.isTurnRunning;
    publicToggle.checked = Boolean(state.youConfig.rules.publicSpotOnly);
    publicToggle.disabled = state.isTurnRunning;

    for (const btn of presetBox.querySelectorAll("button")) {
      btn.setAttribute("aria-pressed", String(btn.dataset.presetId === state.youConfig.presetId));
      btn.disabled = state.isTurnRunning;
    }

    const canReset = state.stage !== "idle" || state.excludedIds.size > 0 || state.offersByCommunity.size > 0;
    if (resetBtn) {
      resetBtn.hidden = !canReset;
      resetBtn.disabled = state.isTurnRunning;
    }

    const engine = getEngine?.();
    const readyKey = hasUsableKey(engine);
    if (statusDot) {
      statusDot.dataset.state = state.isTurnRunning ? "busy" : readyKey ? "ready" : "needs-key";
    }
    if (forgetKeyBtn) {
      forgetKeyBtn.hidden = !readyKey;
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

    const hideCta = state.stage === "proposed" || state.stage === "complete";
    if (primaryCtaWrap) primaryCtaWrap.hidden = hideCta;
    primaryCta.disabled = state.isTurnRunning || state.stage === "proposed";

    if (state.isTurnRunning) {
      primaryCta.textContent = "Checking boards…";
    } else if (state.stage === "idle") {
      primaryCta.textContent = state.excludedIds.size
        ? `Find swap rings (${state.excludedIds.size} excluded) →`
        : "Find swap rings →";
    } else if (state.stage === "gaps") {
      const n = state.lastRingResult?.gaps?.length || 0;
      primaryCta.textContent = `Ask ${n} ${n === 1 ? "board" : "boards"} →`;
    } else if (state.stage === "ring") {
      primaryCta.textContent = "Create proposal →";
    } else if (state.stage === "failed_prescreen") {
      const firstFail = [...state.failedGapAttempts.values()][0]?.gap || state.lastRingResult?.failedGaps?.[0];
      const name = firstFail?.fromId ? state.memberNameForId(firstFail.fromId) : "";
      primaryCta.textContent = name ? `Exclude ${name} & reroute →` : "Exclude & reroute →";
    } else if (state.stage === "none") {
      if (needsAiMapping(state.youConfig)) {
        primaryCta.textContent = "Match with AI & find rings →";
      } else {
        primaryCta.textContent = state.excludedIds.size ? "Clear exclusions" : "Find swap rings →";
      }
    } else {
      primaryCta.textContent = "View pass";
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

    renderRailPhase(state);
    renderGapList(state);
    renderResultCard(state);
    renderProposalPanel(proposalSlot, state);
    renderNetworkMap(mapSlot, state, {
      selectedNodeId: selectedNode?.id || null,
      onSelectNode(node) {
        selectedNode = selectedNode?.id === node.id ? null : node;
        render(hubState);
      },
    });
    renderNodeInspector(state);

    const totalOffers = state.allCommunityListings().length;
    const ringCount = state.lastRingResult?.rings?.length || (state.activeProposal ? 1 : 0);
    const gapCount = state.lastRingResult?.gaps?.length || 0;
    const hasCycle = Boolean(state.activeProposal || state.lastRingResult?.activeRing || state.lastRingResult?.candidateRing);

    if (mapLegend) mapLegend.hidden = !hasCycle;
    if (mapHint) {
      mapHint.textContent = hasCycle
        ? "Click a member to inspect or exclude"
        : "Drag any board · listings stay local";
    }

    if (!totalOffers) {
      mapHeading.textContent = "Swap network";
      mapCounter.textContent = state.isTurnRunning ? "querying 4 boards…" : "4 boards · local";
      mapCounter.className = "kula-metric kula-num";
    } else if (state.stage === "complete") {
      mapHeading.textContent = "Confirmed ring";
      mapCounter.textContent = `${totalOffers} offers · 4/4`;
      mapCounter.className = "kula-metric kula-metric--green kula-num";
    } else if (ringCount > 0) {
      mapHeading.textContent = "Swap ring";
      mapCounter.textContent = `${totalOffers} offers · 1 ring`;
      mapCounter.className = state.lastRingResult?.activeRing?.isRepaired || state.stage === "proposed"
        ? "kula-metric kula-metric--amber kula-num"
        : "kula-metric kula-metric--green kula-num";
    } else {
      mapHeading.textContent = gapCount ? "Candidate ring" : "Swap network";
      mapCounter.textContent = `${totalOffers} offers · ${gapCount} ${gapCount === 1 ? "gap" : "gaps"}`;
      mapCounter.className = "kula-metric kula-metric--red kula-num";
    }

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
