// Mounts the official browser runtime on Fixit Cafe Repair Volunteers with 3-day BYOK TTL and key-guard controls.
const KEY_TTL_MS = 3 * 24 * 60 * 60 * 1000;
const BYOK_STORE_KEY = "nsweb-byok-profiles-v1";
const CLEAR_ON_EXIT_KEY = "kula:clearKeyOnExit";
const BYOK_SESSION_KEYS = ["nsweb-byok-tab-key", "nsweb-byok-key", "nsweb-byok-router", "nsweb-byok-model"];

let suppressClearOnReload = false;

function clearStoredByokKeys() {
  try { localStorage.removeItem(BYOK_STORE_KEY); } catch {}
  for (const k of BYOK_SESSION_KEYS) {
    try { sessionStorage.removeItem(k); } catch {}
  }
  try { document.cookie = "nsweb_byok_profiles_v1=; max-age=0; path=/; SameSite=Lax"; } catch {}
}

function enforceByokTtl() {
  try {
    const raw = localStorage.getItem(BYOK_STORE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    const profiles = Array.isArray(parsed?.profiles) ? parsed.profiles : [];
    const now = Date.now();
    const fresh = profiles.filter(p => {
      const ts = Date.parse(p?.updatedAt || parsed?.updatedAt || "");
      return Number.isFinite(ts) && (now - ts) <= KEY_TTL_MS;
    });
    if (fresh.length === 0 && profiles.length > 0) {
      clearStoredByokKeys();
    } else if (fresh.length !== profiles.length) {
      localStorage.setItem(BYOK_STORE_KEY, JSON.stringify({
        ...parsed,
        profiles: fresh,
        selectedId: fresh.some(p => p.id === parsed.selectedId) ? parsed.selectedId : (fresh[0]?.id || ""),
      }));
    }
  } catch {}
}

function getClearOnExitPref() {
  try { return localStorage.getItem(CLEAR_ON_EXIT_KEY) === "1"; } catch { return false; }
}

function setClearOnExitPref(enabled) {
  try { localStorage.setItem(CLEAR_ON_EXIT_KEY, enabled ? "1" : "0"); } catch {}
}

if (typeof window !== "undefined") {
  enforceByokTtl();
  window.addEventListener("pagehide", () => {
    if (!suppressClearOnReload && getClearOnExitPref()) clearStoredByokKeys();
  });
}

export class AssistantMount {
  static GREETING = "I can list Fixit Cafe Repair Volunteers's open swap offers and pre-screen requests against members' published flexibility.";

  static DIALOGS = {};

  static async start() {
    const status = document.querySelector("#assistant-status");
    const clearToggle = document.querySelector("#clear-on-exit-toggle");
    const forgetBtn = document.querySelector("#forget-key-btn");
    if (clearToggle) {
      clearToggle.checked = getClearOnExitPref();
      clearToggle.addEventListener("change", () => setClearOnExitPref(clearToggle.checked));
    }
    forgetBtn?.addEventListener("click", () => {
      clearStoredByokKeys();
      location.reload();
    });

    const siteBase = new URL("./", import.meta.url).href;
    try {
      const { boot } = await import("./runtime/index.js");
      const booted = await boot("#agent-app", {
        originUrl: siteBase,
        sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
      });
      AssistantMount.engine = booted.engine;
      AssistantMount.defaultReview = booted.engine.onActionConfirm;
      booted.engine.onActionConfirm = AssistantMount.review;
      AssistantMount.defaultConsent = booted.engine.onConsent;
      booted.engine.onConsent = AssistantMount.consent;

      document.querySelector("#ns-apply")?.addEventListener("click", () => { suppressClearOnReload = true; }, true);

      const needsKey = AssistantMount.needsKey(booted.engine);
      if (forgetBtn) forgetBtn.hidden = needsKey;
      if (status) {
        status.textContent = needsKey ? "API key needed" : "Ready";
        status.classList.toggle("kula-pill--ok", !needsKey);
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
    const confirmed = await AssistantMount.defaultReview(items);
    AssistantMount.keepFocusInChat();
    return confirmed;
  }

  static async consent(info) {
    const answer = AssistantMount.defaultConsent(info);
    AssistantMount.keepFocusInChat();
    return await answer;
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
