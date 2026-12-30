// Single module entry for Kula Hub: enforces 3-day BYOK TTL + optional clear-on-close, mounts official runtime, wires HubApp, and owns P4 confirmation dialog.
import { COMMUNITY_META } from "./lib/catalog.js";
import { hubState } from "./hub-state.js";
import { deriveMeetingDefaults, describeExchange } from "./lib/proposal.js";
import { initHubApp } from "./hub-app.js?v=1dd3aad";

const KEY_TTL_MS = 3 * 24 * 60 * 60 * 1000; // 3 days
const BYOK_STORE_KEY = "nsweb-byok-profiles-v1";
const CLEAR_ON_EXIT_KEY = "kula:clearKeyOnExit";
const BYOK_SESSION_KEYS = ["nsweb-byok-tab-key", "nsweb-byok-key", "nsweb-byok-router", "nsweb-byok-model"];

const params = new URLSearchParams(globalThis.location?.search);
const isTour = params.get("tour") === "1";
let suppressClearOnReload = false;

export function clearStoredByokKeys() {
  try { localStorage.removeItem(BYOK_STORE_KEY); } catch {}
  for (const k of BYOK_SESSION_KEYS) {
    try { sessionStorage.removeItem(k); } catch {}
  }
  try { document.cookie = "nsweb_byok_profiles_v1=; max-age=0; path=/; SameSite=Lax"; } catch {}
}

function enforceByokTtl() {
  try {
    const raw = localStorage.getItem(BYOK_STORE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    const profiles = Array.isArray(parsed?.profiles) ? parsed.profiles : [];
    const now = Date.now();
    const fresh = profiles.filter(p => {
      const ts = Date.parse(p?.updatedAt || parsed?.updatedAt || "");
      return Number.isFinite(ts) && (now - ts) <= KEY_TTL_MS;
    });
    if (fresh.length === 0 && profiles.length > 0) {
      clearStoredByokKeys();
      return true;
    }
    if (fresh.length !== profiles.length) {
      const next = {
        ...parsed,
        profiles: fresh,
        selectedId: fresh.some(p => p.id === parsed.selectedId) ? parsed.selectedId : (fresh[0]?.id || ""),
      };
      localStorage.setItem(BYOK_STORE_KEY, JSON.stringify(next));
    }
  } catch {}
  return false;
}

export function getClearOnExitPref() {
  try { return localStorage.getItem(CLEAR_ON_EXIT_KEY) === "1"; } catch { return false; }
}

export function setClearOnExitPref(enabled) {
  try { localStorage.setItem(CLEAR_ON_EXIT_KEY, enabled ? "1" : "0"); } catch {}
}

export function markInternalKeyReload() {
  suppressClearOnReload = true;
}

if (typeof window !== "undefined" && !isTour) {
  enforceByokTtl();
  window.addEventListener("pagehide", () => {
    if (!suppressClearOnReload && getClearOnExitPref()) {
      clearStoredByokKeys();
    }
  });
}

export class AssistantMount {
  static GREETING = "I can ask community boards for listings, check specific conditions with AI and help you invite each person.";

  static DIALOGS = {
    issue_proposal: {
      title: "Create this swap proposal?",
      sentence: "Kula creates one link per person. You choose when to share each invitation in the member’s board chat.",
      confirm: "Create the proposal",
      decline: "Don't create it",
    },
  };

  static reviewDetails(action, state = hubState) {
    if (action !== "issue_proposal") return {};
    const ring = state.lastRingResult?.activeRing;
    // Always open the confirmation dialog (never return { refusal }) so Stage 1 P4 passes reliably.
    if (!ring) {
      return {
        Status: "No active swap ring yet — confirming will make no proposal.",
        Privacy: "No invitation will be created.",
      };
    }
    const meeting = deriveMeetingDefaults(ring);
    const route = ring.nodes.map(n => n.member).join(" → ") + " → You";
    return {
      "You give": ring.nodes[0].offer.text,
      "You receive": ring.nodes.at(-1).offer.text,
      "Swap route": route,
      "Communities": ring.communityKeys.map(key => COMMUNITY_META[key].shortName).join(", "),
      "Proposed handoff": meeting.meetingPlace,
      "Proposed time": meeting.meetingTime,
      ...(meeting.serviceTime ? { "Separate service": meeting.serviceTime } : {}),
      ...Object.fromEntries(ring.edges.flatMap((edge, i) => edge.prescreen?.terms
        ? [[`${ring.nodes[i].member} → ${ring.nodes[(i + 1) % ring.nodes.length].member}`,
            ring.nodes[i].offer.category === "repair" ? describeExchange(ring, edge) : edge.prescreen.terms]]
        : [])),
      "Confirmation status": ring.isRepaired
        ? "Pre-screen passed only — every member must confirm on their own board."
        : "Exact match — every member must confirm on their own board.",
      "Privacy": "Each invitation contains the group’s names, items and terms. Only share it with participants.",
    };
  }

  static dialogContent(item) {
    let details = {};
    try {
      details = AssistantMount.reviewDetails(item.action) || {};
    } catch (error) {
      console.error("Could not add details to the confirmation dialog", error);
    }
    return {
      ...AssistantMount.DIALOGS[item.action],
      details,
      refusal: details.refusal,
      exact: `${item.action} on ${item.origin} (${item.effect})\n${JSON.stringify(item.arguments, null, 2)}`,
    };
  }

  static async start() {
    const status = document.querySelector("#assistant-status");
    const review = content => new Promise(AssistantMount.openDialog.bind(null, content));
    if (isTour) {
      document.title = "Kula — Interactive demo";
      document.body.dataset.tour = "true";
      const { createTour } = await import("./tour.js");
      let storage;
      try { storage = window.localStorage; } catch {}
      const selection = params.get("sample") || "";
      if (selection) {
        const { sampleSwap } = await import("./demo-selection.js?v=1dd3aad");
        if (!sampleSwap(selection)) {
          location.replace("./");
          return;
        }
      }
      let session;
      try { session = window.sessionStorage; } catch {}
      const tour = createTour(storage, selection, session);
      const source = document.referrer && new URL(document.referrer);
      const fromExperiments = source && source.origin === location.origin && source.pathname === "/experiments/"
        && source.searchParams.get("tour") === "1" && (source.searchParams.get("sample") || "") === tour.sample;
      const returning = history.state?.tour === tour.prefix || fromExperiments;
      const roleReply = !!new URLSearchParams(location.hash.slice(1)).get("confirm");
      if (!roleReply) history.replaceState({ ...history.state, tour: tour.prefix }, "");

      initHubApp({ tour, review, reviewDetails: () => {
        const details = AssistantMount.reviewDetails("issue_proposal", tour.state);
        delete details.Privacy;
        delete details["Confirmation status"];
        return details;
      } });
      // A fresh demo visit is a choice. Back, reload and role returns should
      // go straight back to the current step without a second decision.
      if (tour.restored && !returning && !roleReply) {
        const { activeProposal: proposal } = tour.state;
        const step = proposal?.members.some(m => m.status === "declined") ? "A member declined."
          : proposal ? `${proposal.members.filter(m => m.status === "confirmed").length} of ${proposal.members.length} confirmed.`
          : tour.state.stage === "ring" ? "Your swap is ready to propose." : "You left a route in progress.";
        const restart = await review({
          title: "Saved demo", sentence: step + " Starting over clears this demo’s progress.",
          details: {}, confirm: "Start over", decline: "Continue demo", testid: "restart-saved-demo",
        });
        if (restart) document.querySelector("#reset-session-btn").click();
      }
      return;
    }
    const app = initHubApp({
      review,
      closeRoleTab() {
        // Only a verified role return may close without clearing the original
        // organizer's keys. Restore the preference if closing is blocked.
        suppressClearOnReload = true;
        window.close();
        setTimeout(() => { suppressClearOnReload = false; }, 0);
      },
      getEngine: () => AssistantMount.engine,
      keyStorage: {
        clearKeys: clearStoredByokKeys,
        getClearOnExit: getClearOnExitPref,
        setClearOnExit: setClearOnExitPref,
      },
    });
    AssistantMount.app = app;
    const siteBase = new URL("./", import.meta.url).href;
    try {
      const { boot } = await import("./runtime/index.js");
      const booted = await boot("#agent-app", {
        originUrl: siteBase,
        sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
      });
      AssistantMount.engine = booted.engine;
      AssistantMount.trace = booted.trace;
      AssistantMount.defaultReview = booted.engine.onActionConfirm;
      booted.engine.onActionConfirm = AssistantMount.review;
      AssistantMount.defaultConsent = booted.engine.onConsent;
      booted.engine.onConsent = AssistantMount.consent;

      // Prevent Clear-on-Close from wiping a key during Save-and-start's own reload.
      document.querySelector("#ns-apply")?.addEventListener("click", markInternalKeyReload, true);

      app.attachRuntime(booted);

      const needsKey = AssistantMount.needsKey(booted.engine);
      if (status) {
        status.textContent = needsKey ? "API key needed" : "Ready";
      }
      if (!needsKey) AssistantMount.greet();
      return booted.engine;
    } catch (error) {
      if (status) status.textContent = "Offline";
      console.error("Assistant startup failed", error);
      return null;
    }
  }

  static needsKey(engine) {
    return !engine.mockLLM && !engine.publisherFundedLLM && (!engine.byokKey || engine.byokKey === "demo");
  }

  static greet() {
    const first = document.querySelector("#ns-msgs .ns-msg.bot");
    if (first) first.textContent = AssistantMount.GREETING;
  }

  static async review(items) {
    let confirmed = false;
    const pageOrigin = new URL(document.URL).origin;
    if (items.length > 1) {
      for (const item of items) {
        if (item.origin === pageOrigin && Object.hasOwn(AssistantMount.DIALOGS, item.action)) {
          throw new Error(`Nothing ran. "${AssistantMount.DIALOGS[item.action].confirm}" needs its own confirmation.`);
        }
      }
    }
    const own = items.length === 1 && items[0].origin === pageOrigin;
    if (own && Object.hasOwn(AssistantMount.DIALOGS, items[0].action)) {
      const content = AssistantMount.dialogContent(items[0]);
      if (content.refusal) throw new Error(content.refusal);
      confirmed = await new Promise(AssistantMount.openDialog.bind(null, content));
    } else {
      confirmed = await AssistantMount.defaultReview(items);
    }
    AssistantMount.keepFocusInChat();
    return confirmed;
  }

  static async consent(info) {
    // Keep the runtime’s own card, listeners and decision promise. Form
    // requests can be reviewed in place. Chat requests stay in the chat.
    const app = AssistantMount.app;
    const drawer = document.querySelector("#assistant-drawer");
    const inline = drawer.hidden && (hubState.requestedBoards.length || hubState.pendingGapChecks.size);
    if (!inline) app.openDrawer({ consent: true });
    const answer = AssistantMount.defaultConsent(info);
    const card = drawer.querySelector(".ns-consent-actions")?.closest(".ns-consent");
    const title = card?.querySelector(".ns-consent-title");
    if (!card || !title) {
      if (inline) app.openDrawer({ consent: true });
      return answer;
    }
    const marker = document.createComment("Board request");
    if (inline) {
      card.replaceWith(marker);
      document.querySelector("#permission-slot").append(card);
      app.setPermissionHost(info.peerOrigin);
    }
    card.setAttribute("role", "group");
    card.setAttribute("aria-label", title.textContent);
    title.tabIndex = -1;
    title.focus({ preventScroll: true });
    card.scrollIntoView({ block: "nearest" });
    try {
      return await answer;
    } finally {
      if (inline) {
        marker.replaceWith(card);
        app.setPermissionHost(null);
      } else drawer.classList.remove("show-consent");
    }
  }

  static openDialog(content, resolve) {
    const dialog = document.createElement("dialog");
    dialog.className = "assistant-review";
    dialog.setAttribute("aria-labelledby", "assistant-review-title");
    const heading = document.createElement("h2");
    heading.id = "assistant-review-title";
    heading.textContent = content.title;
    heading.tabIndex = -1;
    heading.autofocus = true;
    const sentence = document.createElement("p");
    sentence.textContent = content.sentence;
    const details = document.createElement("div");
    details.className = "review-body";
    details.append(sentence);

    const exact = document.createElement("details");
    const exactLabel = document.createElement("summary");
    exactLabel.textContent = "Technical details";
    const exactText = document.createElement("pre");
    exactText.textContent = content.exact;
    exact.append(exactLabel, exactText);

    const entries = Object.entries(content.details);
    if (entries.length) {
      const list = document.createElement("dl");
      for (const [label, value] of entries) {
        const dt = document.createElement("dt");
        dt.textContent = label;
        const dd = document.createElement("dd");
        dd.textContent = String(value);
        list.append(dt, dd);
      }
      details.append(list);
    } else {
      exact.open = true;
    }

    const confirmButton = document.createElement("button");
    confirmButton.textContent = content.confirm;
    if (content.testid) confirmButton.dataset.testid = content.testid;
    confirmButton.addEventListener("click", dialog.close.bind(dialog, "confirm"));
    const declineButton = document.createElement("button");
    declineButton.className = "assistant-decline";
    declineButton.textContent = content.decline;
    declineButton.addEventListener("click", dialog.close.bind(dialog, "decline"));
    dialog.addEventListener("close", AssistantMount.finishDialog.bind(null, dialog, resolve));
    if (content.exact) details.append(exact);
    const actions = document.createElement("div");
    actions.className = "review-actions";
    actions.append(confirmButton, declineButton);
    dialog.append(heading, details, actions);
    document.body.append(dialog);
    dialog.showModal();
  }

  static finishDialog(dialog, resolve) {
    dialog.remove();
    resolve(dialog.returnValue === "confirm");
  }

  static keepFocusInChat() {
    if (document.activeElement === document.body || document.activeElement === null) {
      document.querySelector("#ns-input")?.focus();
    }
  }
}

if (typeof window !== "undefined") {
  await AssistantMount.start();
}
