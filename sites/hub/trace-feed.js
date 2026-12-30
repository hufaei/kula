// Plain-English live agent activity feed driven by the official runtime's TraceBus.
import { COMMUNITY_META, PRESCREEN_VERDICTS } from "./lib/catalog.js";

function communityLabel(originOrName) {
  const s = String(originOrName || "");
  for (const meta of Object.values(COMMUNITY_META)) {
    if (s.includes(meta.networkName) || s.includes(meta.origin.replace(/^https?:\/\//, "")) || s.includes(meta.key)) {
      return meta.shortName;
    }
  }
  return s || "community board";
}

const boardTools = new Map(Object.values(COMMUNITY_META).map(meta => [meta.networkName, meta.key]));
const boardHosts = new Map(Object.values(COMMUNITY_META).map(meta => [new URL(meta.origin).host, meta.key]));

function newTurn(state, turnId) {
  return {
    turnId,
    requestedBoards: [...state.requestedBoards],
    requestedChecks: [...state.pendingGapChecks.values()],
    replies: new Map(),
    billingOrigins: new Set(),
    checkIssues: new Map(),
    hasBoardRequest: false,
    matchAttempted: false,
    matchSucceeded: false,
    matchRejected: false,
    proposalAttempted: false,
    proposalCreated: false,
  };
}

function timeStamp() {
  return new Date().toTimeString().slice(0, 8);
}

export class TraceFeed {
  constructor(listEl, state, { onUpdate = null, onTurnEnd = null, onProgress = null } = {}) {
    this.listEl = listEl;
    this.state = state;
    this.onUpdate = onUpdate;
    this.onTurnEnd = onTurnEnd;
    this.onProgress = onProgress;
    this.turn = newTurn(state, null);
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

  // Only the structured runner sees complete, validated private receipts.
  // A transport reply alone never supplies a listing count or a verdict.
  noteWorkflowReceipt(key, { count, checks = [] }) {
    if (!this.state.isTurnRunning) return;
    const reply = this.turn.replies.get(key);
    if (reply?.status !== "replied") return;
    if (this.turn.requestedBoards.includes(key) && Number.isSafeInteger(count) && count >= 0) {
      reply.count = count;
    }
    for (const { fromId, toId, status } of checks) {
      const requested = this.turn.requestedChecks.some(g =>
        g.fromCommunity === key && g.fromId === fromId && g.toId === toId);
      if (requested && PRESCREEN_VERDICTS.includes(status)) {
        reply.checks ??= new Map();
        reply.checks.set(`${fromId}->${toId}`, status);
      }
    }
    this.onProgress?.();
  }

  // Chat can ask for a board directly without pressing a workflow button.
  // Track the requested board even when the visitor declines the consent card.
  noteBoardRequest(key, request) {
    this.turn.hasBoardRequest = true;
    if (this.turn.requestedChecks.some(g => g.fromCommunity === key)) return;
    const gap = this.state.lastRingResult?.gaps.find(g =>
      g.fromCommunity === key && request?.trim() === g.prescreenPrompt);
    if (gap) {
      this.turn.requestedChecks.push(gap);
      this.state.pendingGapChecks.set(`${gap.fromId}->${gap.toId}`, gap);
    } else if (!this.turn.requestedBoards.includes(key)) {
      this.turn.requestedBoards.push(key);
      this.state.requestedBoards.push(key);
    }
  }

  finishTurn(status) {
    const turnError = status !== "ok";
    const turn = this.turn;
    // A check started in chat can populate these after the run started.
    if (this.state.pendingGapChecks.size) turn.requestedChecks = [...this.state.pendingGapChecks.values()];
    if (this.state.requestedBoards.length) turn.requestedBoards = [...this.state.requestedBoards];
    this.state.onTurnEnd({
      turnError,
      billingOrigins: turn.billingOrigins,
      checkIssues: turn.checkIssues,
      declinedOrigins: this.declinedOrigins,
      erroredOrigins: this.erroredOrigins,
    });
    turn.proposalCreated = !!this.createdProposalId && this.state.activeProposal?.id === this.createdProposalId;
    if (turn.billingOrigins.size) {
      this.push("AI credit required (HTTP 402). Check your balance or switch providers.");
    } else if (turnError) {
      this.push("Assistant stopped with an error.");
    } else if (turn.requestedChecks.length) {
      for (const gap of turn.requestedChecks) {
        const label = communityLabel(gap.fromCommunity);
        const key = `${gap.fromId}->${gap.toId}`;
        const failure = this.state.failedGapAttempts.get(key);
        const verdict = this.state.prescreens.get(key)?.verdict;
        if (verdict === "fail") this.push(`${label} conditions did not match.`);
        else if (verdict === "clarify") this.push(`${label} needs more detail.`);
        else if (failure && turn.checkIssues.has(new URL(COMMUNITY_META[gap.fromCommunity].origin).host)) this.push(failure.reason);
        else if (failure?.kind === "consent" || this.declinedOrigins.includes(new URL(COMMUNITY_META[gap.fromCommunity].origin).host)) {
          this.push(`${label} check skipped by request.`);
        } else if (verdict !== "pass" && !this.state.currentGap(gap)) {
          this.push(`${label} returned no check for the previous route.`);
        } else if (failure || !turn.matchSucceeded || verdict !== "pass") {
          this.push(`${label} check still open.`);
        } else this.push(`${label} pre-screen passed. Member confirmation pending.`);
      }
    } else if (turn.requestedBoards.some(key => this.state.boardIssues.has(key))) {
      this.push("Some boards were not updated.");
    } else if (turn.hasBoardRequest && !turn.matchSucceeded) {
      this.push("No new match verified.");
    } else if (!turn.matchAttempted && !turn.proposalAttempted) {
      this.push("Assistant replied.");
    }
    this.onTurnEnd?.({ ...turn, turnError });
  }

  noteProposal(id) {
    if (id) {
      this.createdProposalId = id;
      this.turn.proposalCreated = true;
    }
    this.push(id ? "Swap proposal ready." : "No new proposal created.");
  }

  handleEvent(ev) {
    const { phase, kind, status, peerOrigin, name, tool, keys, decision } = ev;

    if (kind === "kula_check_issue" && phase === "note") {
      this.turn.checkIssues.set(ev.origin, ev.code);
      return;
    }
    if (kind === "kula_check_correction" && phase === "note") {
      this.push(`${communityLabel(ev.origin)} is correcting its reply.`);
      return;
    }
    if (kind === "run" && phase === "start") {
      this.turn = newTurn(this.state, ev.id);
      this.beforeMatch = null;
      this.beforeProposal = null;
      this.createdProposalId = null;
      this.declinedOrigins = [];
      this.erroredOrigins = [];
      this.state.setTurnRunning(true);
      this.push("Assistant started.");
      return;
    }

    if (kind === "run" && phase === "end") {
      this.finishTurn(status);
      return;
    }

    // A board's model can fail even when the Hub finishes the turn. Only use
    // the runtime's HTTP status, never provider text or a board's response.
    if (kind === "model_call" && phase === "end" && status === "error" && ev.httpStatus === 402) {
      this.turn.billingOrigins.add(ev.origin);
      return;
    }

    if (kind === "consent" && phase === "note") {
      this.turn.hasBoardRequest = true;
      const label = communityLabel(peerOrigin);
      if (decision === "declined") {
        const key = boardHosts.get(peerOrigin);
        if (key) this.turn.replies.set(key, { status: "skipped" });
        this.onProgress?.();
        this.declinedOrigins.push(String(peerOrigin || ""));
        this.push(`Declined contacting ${label}.`);
      } else if (decision === "allowed") {
        this.push(`Allowed contacting ${label}.`);
      }
      return;
    }

    if ((kind === "remote_fetch" || kind === "remote_call") && phase === "start") {
      this.turn.hasBoardRequest = true;
      const label = communityLabel(peerOrigin || name);
      this.state.setCommunityActive(peerOrigin || name, true);
      if (kind === "remote_call") {
        this.push(`Asking ${label}…`);
      }
      return;
    }

    if ((kind === "remote_fetch" || kind === "remote_call") && phase === "end") {
      const label = communityLabel(peerOrigin || name);
      const key = boardHosts.get(peerOrigin);
      if (key && (kind === "remote_call" || status !== "ok")) {
        this.turn.replies.set(key, { status: status === "ok" ? "replied" : "error" });
      }
      this.state.setCommunityActive(peerOrigin || name, false);
      if (status !== "ok") {
        this.erroredOrigins.push(String(peerOrigin || ""));
        this.push(this.turn.billingOrigins.has(peerOrigin)
          ? `${label} needs AI credit to continue.` : `${label} request failed.`);
      } else if (kind === "remote_call") {
        this.push(`${label} replied.`);
      }
      return;
    }

    if (kind === "sly_data_accepted" && phase === "note") {
      const label = communityLabel(peerOrigin);
      const list = Array.isArray(keys) ? keys : [];
      // Any result computed before this delivery cannot include the new data.
      this.turn.hasBoardRequest = true;
      this.turn.matchSucceeded = false;
      if (list.some(k => k.startsWith("offers_"))) {
        this.push(`Received listing data from ${label}.`);
      }
      if (list.some(k => k.startsWith("prescreen_"))) {
        this.push(`Received check data from ${label}.`);
      }
      return;
    }

    if (kind === "sly_data_written" && phase === "note" && ev.action === "issue_proposal"
        && this.beforeProposal && this.beforeProposal.id === ev.parent && keys?.includes("proposal_id")) {
      // A proposal can also appear by syncing another tab while this dialog is open.
      this.beforeProposal.writtenId = this.state.activeProposal?.id;
      return;
    }

    if (kind !== "tool") return;
    const toolName = tool || name;
    // A tool span can end "ok" on a rejected action or cancelled dialog.
    // Its preview is truncated. Only report effects observed during this call.
    if (phase === "start") {
      if (boardTools.has(toolName)) this.noteBoardRequest(boardTools.get(toolName), String(ev.args?.request || ""));
      if (toolName === "website_find_rings") {
        this.turn.matchAttempted = true;
        this.turn.matchSucceeded = false;
        this.beforeMatch = { id: ev.id, result: this.state.lastRingResult };
      } else if (toolName === "website_issue_proposal") {
        this.turn.proposalAttempted = true;
        this.beforeProposal = { id: ev.id, proposalId: this.state.activeProposal?.id };
      }
      return;
    }

    if (phase === "end" && toolName === "website_find_rings") {
      const result = this.state.lastRingResult;
      this.turn.matchSucceeded = status === "ok" && !!result && !!this.beforeMatch && this.beforeMatch.id === ev.id
        && this.beforeMatch.result !== result;
      this.turn.matchRejected = !this.turn.matchSucceeded;
      this.beforeMatch = null;
      this.push(this.turn.matchSucceeded ? "Checked for swap rings." : "Could not check for swap rings.");
    } else if (phase === "end" && toolName === "website_issue_proposal") {
      const id = this.state.activeProposal?.id;
      const created = status === "ok" && !!id && this.beforeProposal?.writtenId === id
        && this.beforeProposal.id === ev.id && this.beforeProposal.proposalId !== id;
      this.beforeProposal = null;
      if (!this.state.proposalReview) this.noteProposal(created ? id : null);
    }
  }

  render() {
    this.onUpdate?.(this.entries);
    if (!this.listEl) return;
    this.listEl.replaceChildren();
    if (!this.entries.length) {
      const li = document.createElement("li");
      li.className = "kula-feed-item";
      li.textContent = "No activity yet. Start a search to see which boards respond.";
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
