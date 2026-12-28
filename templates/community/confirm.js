// Invited member confirmation flow on the community's own origin.
import { buildConfirmReturnLink, decodeProposalFragment } from "./lib/proposal.js";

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

function kvRow(label, value, valueClass = "kula-field-text") {
  const row = el("div", "kula-kv-row");
  row.append(el("span", "kula-field-label", label), el("p", valueClass, value));
  return row;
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
  const card = el("div", "kula-card");
  card.append(
    el("h2", "kula-confirm-title", `Hi ${leg.member}, please review your swap`),
    el("p", "kula-confirm-meta", `Proposal ${payload.id} · ${payload.legs.length}-party swap ring`)
  );

  const pairGrid = el("div", "kula-confirm-grid");
  const giveCol = el("div", "kula-confirm-cell");
  giveCol.append(el("span", "kula-field-label", "You give"), el("p", "kula-field-text", leg.givesText));
  const getCol = el("div", "kula-confirm-cell");
  getCol.append(el("span", "kula-field-label", "You receive"), el("p", "kula-field-text", leg.receivesText));
  pairGrid.append(giveCol, getCol);
  card.append(pairGrid);

  const kv = el("div", "kula-kv");
  kv.append(
    kvRow("When & where", `${payload.meetingPlace} — ${payload.meetingTime}`),
    kvRow("Proposed terms", leg.termsSummary),
    kvRow("Terms verification code", payload.termsHash, "kula-field-text kula-mono-value")
  );
  card.append(kv);

  card.append(
    el("p", "kula-note", "Nothing is binding until every person in the ring confirms. This code only checks that the terms were not accidentally edited; confirm who you are talking to in your community channel.")
  );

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
      el("strong", "", "Confirmed on your end. Send this back to the organizer:"),
      el("p", "kula-note", "Click the button below to return directly to Kula Hub, or copy the backup code into your community chat.")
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
      el("p", "kula-note", "Let the organizer know in your community chat so Kula can exclude this listing and look for another ring.")
    );
    resultBox.replaceChildren(box);
  });

  actions.append(confirmBtn, declineBtn);
  card.append(actions, resultBox);
  root.replaceChildren(card);
}

window.addEventListener("hashchange", init);
init();
