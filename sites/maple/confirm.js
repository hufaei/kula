// Invited member confirmation flow on the community's own origin.
import { buildConfirmReturnLink, decodeProposalFragment } from "./lib/proposal.js";

const BOARD_NAMES = {
  hub: "Kula Hub",
  maple: "Maple Hall",
  riverside: "Riverside",
  fixit: "Fixit Cafe",
  tool_library: "Tool Library",
};

function resolveHubOrigin() {
  if (location.hostname === "localhost" || location.hostname === "127.0.0.1") {
    return "http://127.0.0.1:8080";
  }
  return "https://kula-hub.pages.dev";
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function partnerLabel(other) {
  if (!other) return "";
  if (other.listingId === "you") return "Organizer (Kula Hub)";
  const board = BOARD_NAMES[other.community] || other.community || "";
  return board ? `${other.member} · ${board}` : other.member;
}

function cleanTermsNote(raw) {
  const s = String(raw || "").trim();
  if (!s || /^standard public swap/i.test(s)) return "";
  return s
    .replace(/\bHandoff\/terms:\s*/gi, "")
    .replace(/\bIncoming terms:\s*/gi, "")
    .replace(/\s*\|\s*/g, " · ")
    .trim();
}

async function init() {
  const domainEl = document.querySelector("#board-domain");
  if (domainEl) domainEl.textContent = location.host || "community.pages.dev";

  const root = document.querySelector("#confirm-root");
  if (!root) return;

  const decoded = await decodeProposalFragment(location.hash);
  if (!decoded.ok) {
    root.replaceChildren(el("div", "kula-alert kula-alert--danger", decoded.reason));
    return;
  }

  const { payload, leg } = decoded;
  const n = payload.legs.length;
  const idx = payload.legs.findIndex(l => l.listingId === leg.listingId);
  const givesTo = idx >= 0 ? payload.legs[(idx + 1) % n] : null;
  const receivesFrom = idx >= 0 ? payload.legs[(idx - 1 + n) % n] : null;

  const card = el("div", "kula-card kula-confirm-card");

  const head = el("div", "kula-confirm-head");
  head.append(
    el("h2", "kula-confirm-title", `Hi ${leg.member}, confirm your spot?`),
    el("span", "kula-pill kula-pill--brand", `${n}-person ring`)
  );
  card.append(head);

  // Clear two-sided exchange cards with explicit partner attribution
  const exchange = el("div", "kula-exchange");

  const giveBox = el("div", "kula-exchange-box");
  giveBox.append(
    el("span", "kula-field-label", `You bring → ${partnerLabel(givesTo)}`),
    el("p", "kula-field-text", leg.givesText)
  );

  const arrow = el("div", "kula-exchange-arrow", "⇄");
  arrow.setAttribute("aria-hidden", "true");

  const getBox = el("div", "kula-exchange-box kula-exchange-box--receive");
  getBox.append(
    el("span", "kula-field-label", `You get ← ${partnerLabel(receivesFrom)}`),
    el("p", "kula-field-text", leg.receivesText)
  );

  exchange.append(giveBox, arrow, getBox);
  card.append(exchange);

  // Compact ring chain so the member sees how the loop closes
  const chain = el("div", "kula-ring-strip");
  chain.setAttribute("aria-label", "Swap ring order");
  for (let i = 0; i < n; i++) {
    const member = payload.legs[(idx + i) % n];
    const isMe = member.listingId === leg.listingId;
    const label = isMe
      ? `${member.member} (you)`
      : member.listingId === "you"
        ? "Organizer"
        : member.member;
    chain.append(el("span", isMe ? "kula-ring-chip kula-ring-chip--me" : "kula-ring-chip", label));
    chain.append(el("span", "kula-ring-sep", "→"));
  }
  chain.append(el("span", "kula-ring-chip kula-ring-chip--me", `${leg.member} (you)`));
  card.append(chain);

  // Meetup + optional pre-screened note
  const metaRows = el("div", "kula-confirm-rows");
  const meetupRow = el("div", "kula-confirm-row");
  meetupRow.append(
    el("span", "kula-field-label", "Meetup"),
    el("p", "kula-field-text", `${payload.meetingPlace} · ${payload.meetingTime}`)
  );
  metaRows.append(meetupRow);

  const noteText = cleanTermsNote(leg.termsSummary);
  if (noteText) {
    const noteRow = el("div", "kula-confirm-row");
    noteRow.append(
      el("span", "kula-field-label", "Agreed note"),
      el("p", "kula-field-text", noteText)
    );
    metaRows.append(noteRow);
  }
  card.append(metaRows);

  const resultBox = el("div");
  const actions = el("div", "kula-actions");
  const confirmBtn = el("button", "kula-btn kula-btn--primary", "Confirm swap");
  confirmBtn.type = "button";
  confirmBtn.dataset.testid = "confirm-swap-btn";

  const declineBtn = el("button", "kula-btn kula-btn--outline", "Decline");
  declineBtn.type = "button";
  declineBtn.dataset.testid = "decline-swap-btn";

  confirmBtn.addEventListener("click", () => {
    const hubOrigin = resolveHubOrigin();
    const { url, code } = buildConfirmReturnLink(hubOrigin, payload.id, leg.listingId, payload.termsHash);
    confirmBtn.disabled = true;
    declineBtn.disabled = true;

    const box = el("div", "kula-alert kula-alert--ok");
    box.append(
      el("strong", "", "You're confirmed — send this back to finish:"),
      el("p", "kula-note", "Open Kula Hub to record your confirmation automatically, or copy the code into your community chat.")
    );
    const btnRow = el("div", "kula-actions");
    const a = el("a", "kula-btn kula-btn--primary", "Send confirmation back to Kula Hub");
    a.href = url;
    a.dataset.testid = "confirm-return-link";

    const copyBtn = el("button", "kula-btn kula-btn--outline", "Copy backup code");
    copyBtn.type = "button";
    copyBtn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(code);
        copyBtn.textContent = "Copied";
        setTimeout(() => { copyBtn.textContent = "Copy backup code"; }, 1800);
      } catch {
        copyBtn.textContent = "Select code below";
      }
    });
    btnRow.append(a, copyBtn);
    box.append(btnRow);

    const codeEl = el("code", "kula-code", code);
    codeEl.dataset.testid = "confirm-return-code";
    box.append(codeEl);

    resultBox.replaceChildren(box);
  });

  declineBtn.addEventListener("click", () => {
    confirmBtn.disabled = true;
    declineBtn.disabled = true;
    const box = el("div", "kula-alert");
    box.append(
      el("strong", "", "Declined — nothing was confirmed."),
      el("p", "kula-note", "Let the organizer know in your community chat so Kula can reroute around this listing.")
    );
    resultBox.replaceChildren(box);
  });

  actions.append(confirmBtn, declineBtn);
  card.append(actions, resultBox);

  // Quiet verification footer (honest integrity hash without visual clutter)
  const foot = el("footer", "kula-confirm-foot");
  foot.append(
    el("span", "", `Only finalized once all ${n} confirm · Verify the sender in your board chat.`),
    el("span", "kula-confirm-ref", `${payload.id} · ref ${payload.termsHash}`)
  );
  card.append(foot);

  root.replaceChildren(card);
}

window.addEventListener("hashchange", init);
init();
