// Renders the Center-promoted Proposal Panel, member invite links, backup code paste, and Pickup Ticket.
import { COMMUNITY_META, HUB_USER_ID } from "./lib/catalog.js";
import { encodeProposalFragment, formatInviteMessage } from "./lib/proposal.js";

const FORTY_EIGHT_HOURS_MS = 48 * 3600 * 1000;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function resolveMemberOrigin(member) {
  const meta = COMMUNITY_META[member.community];
  if (location.hostname === "127.0.0.1" || location.hostname === "localhost") {
    const portMap = { maple: 8081, riverside: 8082, fixit: 8083, tool_library: 8084 };
    if (portMap[member.community]) return `http://localhost:${portMap[member.community]}`;
  }
  return member.communityOrigin || meta?.origin || "";
}

export function renderProposalPanel(container, state) {
  const proposal = state.activeProposal;
  if (!proposal) {
    container.hidden = true;
    container.replaceChildren();
    return;
  }

  container.hidden = false;
  const total = proposal.members.length;
  const confirmedCount = proposal.members.filter(m => m.status === "confirmed").length;
  const isComplete = confirmedCount === total;
  const isOver48h = Date.now() - proposal.createdAt > FORTY_EIGHT_HOURS_MS;

  const panel = el("section", "kula-panel");
  panel.dataset.testid = "proposal-panel";

  const head = el("div", "kula-panel-head");
  const titleWrap = el("div");
  titleWrap.append(
    el("h2", "", isComplete ? "All members confirmed" : "Swap proposal sent — waiting for confirmations"),
    el("p", "kula-muted", `${proposal.meetingPlace} · ${proposal.meetingTime} · termsHash ${proposal.termsHash}`)
  );
  const progressPill = el(
    "span",
    isComplete ? "kula-pill kula-pill--green" : "kula-pill kula-pill--amber",
    `${confirmedCount}/${total} confirmed`
  );
  progressPill.dataset.testid = "proposal-progress";
  head.append(titleWrap, progressPill);

  const track = el("div", "kula-progress-track");
  const fill = el("div", "kula-progress-fill");
  fill.style.width = `${Math.round((confirmedCount / total) * 100)}%`;
  track.append(fill);

  const list = el("ul", "kula-member-list");
  for (const member of proposal.members) {
    const row = el("li", "kula-member-row");
    row.dataset.memberId = member.listingId;

    const metaWrap = el("div", "kula-member-meta");
    const topLine = el("div");
    const nameEl = el("strong", "", member.member);
    const pillClass = member.status === "confirmed"
      ? "kula-pill kula-pill--green"
      : member.status === "declined"
        ? "kula-pill kula-pill--red"
        : "kula-pill kula-pill--amber";
    const statusText = member.status === "confirmed"
      ? "Confirmed"
      : member.status === "declined"
        ? "Declined"
        : isOver48h ? "Pending (over 48h)" : "Pending";
    topLine.append(nameEl, document.createTextNode(" "), el("span", pillClass, statusText));
    const sub = el("span", "kula-muted", `${member.contactChannel} · Gives ${member.gives.text}`);
    metaWrap.append(topLine, sub);

    const actions = el("div", "kula-member-actions");
    if (member.listingId !== HUB_USER_ID) {
      const origin = resolveMemberOrigin(member);
      const frag = encodeProposalFragment(proposal, member.listingId);
      const confirmUrl = `${origin}/confirm.html#proposal=${frag}`;
      const inviteText = formatInviteMessage({ member, confirmUrl, proposal });

      const openLink = el("a", "kula-btn", "Open confirm page");
      openLink.href = confirmUrl;
      openLink.target = "_blank";
      openLink.rel = "noopener";
      openLink.dataset.testid = `confirm-link-${member.listingId}`;

      const copyBtn = el("button", "kula-btn", "Copy message");
      copyBtn.type = "button";
      copyBtn.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(inviteText);
          copyBtn.textContent = "Copied";
          setTimeout(() => { copyBtn.textContent = "Copy message"; }, 1800);
        } catch {
          copyBtn.textContent = "Copy failed";
        }
      });

      const excludeBtn = el("button", "kula-btn kula-btn--danger", "Exclude & re-search");
      excludeBtn.type = "button";
      excludeBtn.dataset.testid = `exclude-member-${member.listingId}`;
      excludeBtn.addEventListener("click", () => state.excludeMember(member.listingId));

      actions.append(openLink, copyBtn, excludeBtn);
    }

    row.append(metaWrap, actions);
    list.append(row);
  }

  panel.append(head, track, list);

  if (isComplete) {
    const ticket = el("div", "kula-ticket");
    ticket.dataset.testid = "pickup-ticket";
    ticket.append(
      el("strong", "", "Swap pickup ticket ready"),
      el("p", "kula-ticket-phrase", proposal.pickupPhrase),
      el("p", "kula-muted", `Meet at ${proposal.meetingPlace} (${proposal.meetingTime}). Share this 3-word phrase when you meet in person to verify everyone is in the same ring.`)
    );
    panel.append(ticket);
  } else {
    // Backup paste box for confirmation codes sent via chat
    const pasteRow = el("div", "kula-paste-row");
    const input = el("input", "kula-input");
    input.type = "text";
    input.placeholder = "Paste confirmation link or code (proposal.member.hash)";
    input.setAttribute("aria-label", "Paste confirmation code");
    input.dataset.testid = "paste-confirm-input";

    const applyBtn = el("button", "kula-btn", "Record confirmation");
    applyBtn.type = "button";
    applyBtn.dataset.testid = "paste-confirm-btn";
    applyBtn.addEventListener("click", () => {
      if (!input.value.trim()) return;
      const res = state.handleReturnCode(input.value.trim());
      if (res.ok) input.value = "";
    });
    pasteRow.append(input, applyBtn);
    panel.append(pasteRow);
  }

  const dismissRow = el("div", "kula-paste-row");
  const dismissBtn = el("button", "kula-btn", "Dismiss proposal");
  dismissBtn.type = "button";
  dismissBtn.addEventListener("click", () => {
    state._clearActiveProposalOnly();
    state._recomputeStage();
    state._emit();
  });
  dismissRow.append(dismissBtn);
  panel.append(dismissRow);

  container.replaceChildren(panel);
}
