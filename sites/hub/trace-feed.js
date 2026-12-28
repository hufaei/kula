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

function timeStamp() {
  return new Date().toTimeString().slice(0, 8);
}

export class TraceFeed {
  constructor(listEl, state) {
    this.listEl = listEl;
    this.state = state;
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
    const { phase, kind, status, peerOrigin, name, tool, keys, decision } = ev;

    if (kind === "run" && phase === "start") {
      this.declinedOrigins = [];
      this.erroredOrigins = [];
      this.state.setTurnRunning(true);
      this.push("Started agent turn.");
      return;
    }

    if (kind === "run" && phase === "end") {
      this.state.onTurnEnd({
        declinedOrigins: this.declinedOrigins,
        erroredOrigins: this.erroredOrigins,
      });
      this.push(status === "error" ? "Turn ended with an error." : "Turn complete.");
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
      if (kind === "remote_call") this.push(`Asking ${label}...`);
      return;
    }

    if ((kind === "remote_fetch" || kind === "remote_call") && phase === "end") {
      const label = communityLabel(peerOrigin || name);
      this.state.setCommunityActive(peerOrigin || name, false);
      if (status === "error") {
        this.erroredOrigins.push(String(peerOrigin || ""));
        this.push(`Could not reach ${label}.`);
      } else if (kind === "remote_call") {
        this.push(`${label} replied.`);
      }
      return;
    }

    if (kind === "sly_data_accepted" && phase === "note") {
      const label = communityLabel(peerOrigin);
      const list = Array.isArray(keys) ? keys : [];
      if (list.some(k => k.startsWith("offers_"))) {
        this.push(`Received ${label} offers privately (not sent to AI model).`);
      }
      if (list.some(k => k.startsWith("prescreen_"))) {
        this.push(`Received validated pre-screen from ${label}.`);
      }
      return;
    }

    if (kind === "tool" && phase === "end") {
      const toolName = name || tool || "";
      if (toolName === "website_find_rings") {
        this.push("Ran deterministic ring finder.");
      } else if (toolName === "website_issue_proposal") {
        this.push(status === "ok" ? "Created swap proposal." : "Proposal not created.");
      }
    }
  }

  render() {
    if (!this.listEl) return;
    this.listEl.replaceChildren();
    if (!this.entries.length) {
      const li = document.createElement("li");
      li.className = "kula-feed-item";
      li.textContent = "No agent calls yet. Click Find swap rings to ask the four community boards.";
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
