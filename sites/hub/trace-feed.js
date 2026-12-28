// Plain-English live agent activity feed driven by the official runtime's TraceBus.
import { COMMUNITY_META } from "./lib/catalog.js";

function communityLabel(originOrName) {
  const s = String(originOrName || "");
  for (const meta of Object.values(COMMUNITY_META)) {
    if (s.includes(meta.networkName) || s.includes(meta.origin.replace(/^https?:\/\//, "")) || s.includes(meta.key)) {
      return meta.shortName;
    }
  }
  return s || "community board";
}

function snippet(text, max = 72) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (!clean) return "";
  return clean.length <= max ? clean : `${clean.slice(0, max - 3).trimEnd()}...`;
}

function timeStamp() {
  return new Date().toTimeString().slice(0, 8);
}

export class TraceFeed {
  constructor(listEl, state, { onUpdate = null } = {}) {
    this.listEl = listEl;
    this.state = state;
    this.onUpdate = onUpdate;
    this.entries = [];
    this.declinedOrigins = [];
    this.erroredOrigins = [];
    this.render();
  }

  push(text) {
    this.entries.unshift({ time: timeStamp(), text });
    if (this.entries.length > 40) this.entries.length = 40;
    this.render();
  }

  clear() {
    this.entries = [];
    this.render();
  }

  attach(trace) {
    if (!trace) return;
    trace.addEventListener("event", evt => this.handleEvent(evt.detail || {}));
  }

  handleEvent(ev) {
    const { phase, kind, status, peerOrigin, name, tool, keys, decision, requestPayload, responsePreview } = ev;

    if (kind === "run" && phase === "start") {
      this.declinedOrigins = [];
      this.erroredOrigins = [];
      this.state.setTurnRunning(true);
      this.push("Starting check...");
      return;
    }

    if (kind === "run" && phase === "end") {
      this.state.onTurnEnd({
        declinedOrigins: this.declinedOrigins,
        erroredOrigins: this.erroredOrigins,
      });
      this.push(status === "error" ? "Check ended with an error." : "Done.");
      return;
    }

    if (kind === "consent" && phase === "note") {
      const label = communityLabel(peerOrigin);
      if (decision === "declined") {
        this.declinedOrigins.push(String(peerOrigin || ""));
        this.push(`Declined contacting ${label}.`);
      } else {
        this.push(`Allowed contacting ${label}.`);
      }
      return;
    }

    if ((kind === "remote_fetch" || kind === "remote_call") && phase === "start") {
      const label = communityLabel(peerOrigin || name);
      this.state.setCommunityActive(peerOrigin || name, true);
      if (kind === "remote_call") {
        const reqText = snippet(requestPayload?.user_message?.text || "");
        this.push(reqText ? `Asking ${label}: "${reqText}"` : `Asking ${label}...`);
      }
      return;
    }

    if ((kind === "remote_fetch" || kind === "remote_call") && phase === "end") {
      const label = communityLabel(peerOrigin || name);
      this.state.setCommunityActive(peerOrigin || name, false);
      if (status === "error") {
        this.erroredOrigins.push(String(peerOrigin || ""));
        this.push(`Could not reach ${label}.`);
      } else if (kind === "remote_call") {
        const reply = snippet(responsePreview || "");
        this.push(reply ? `${label} replied: "${reply}"` : `${label} replied.`);
      }
      return;
    }

    if (kind === "sly_data_accepted" && phase === "note") {
      const label = communityLabel(peerOrigin);
      const list = Array.isArray(keys) ? keys : [];
      if (list.some(k => k.startsWith("offers_"))) {
        this.push(`Loaded ${label} offers privately (not sent to AI model).`);
      }
      if (list.some(k => k.startsWith("prescreen_"))) {
        this.push(`Received validated pre-screen from ${label}.`);
      }
      return;
    }

    if (kind === "tool" && phase === "end") {
      const toolName = name || tool || "";
      if (toolName === "website_find_rings") {
        this.push("Ran swap ring matcher in code.");
      } else if (toolName === "website_issue_proposal") {
        const created = status === "ok" && Boolean(this.state.activeProposal);
        this.push(created ? "Swap proposal ready." : "Proposal not created.");
      }
    }
  }

  render() {
    this.onUpdate?.(this.entries);
    if (!this.listEl) return;
    this.listEl.replaceChildren();
    if (!this.entries.length) {
      const li = document.createElement("li");
      li.className = "kula-feed-item";
      li.textContent = "No board requests yet. Click Find swap rings to ask the four community boards.";
      this.listEl.append(li);
      return;
    }
    for (const item of this.entries) {
      const li = document.createElement("li");
      li.className = "kula-feed-item";
      const txt = document.createElement("span");
      txt.textContent = item.text;
      const ts = document.createElement("span");
      ts.className = "kula-feed-time";
      ts.textContent = item.time;
      li.append(txt, ts);
      this.listEl.append(li);
    }
  }
}
