// Renders the borderless Right-Rail Proposal Inspector, member invite links, paste-code fallback, and Perforated Kula Handoff Pass.
import { COMMUNITY_META, HUB_USER_ID } from "./lib/catalog.js";
import { encodeProposalFragment, formatInviteMessage } from "./lib/proposal.js";

const FORTY_EIGHT_HOURS_MS = 48 * 3600 * 1000;
const LOCAL_PORTS = { maple: 8081, riverside: 8082, fixit: 8083, tool_library: 8084 };

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function resolveMemberOrigin(member) {
  if (location.hostname === "127.0.0.1" || location.hostname === "localhost") {
    const port = LOCAL_PORTS[member.community];
    if (port) return `http://localhost:${port}`;
  }
  const authoritative = COMMUNITY_META[member.community]?.origin || "";
  try {
    const parsed = new URL(authoritative);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") return parsed.origin;
  } catch {}
  return "";
}

export function renderProposalPanel(container, state) {
  const proposal = state.activeProposal;
  if (!proposal) {
    container.hidden = true;
    container.replaceChildren();
    return;
  }

  const prevPasteEl = container.querySelector('[data-testid="paste-confirm-input"]');
  const prevPasteValue = prevPasteEl ? prevPasteEl.value : "";

  container.hidden = false;
  const total = proposal.members.length;
  const confirmedCount = proposal.members.filter(m => m.status === "confirmed").length;
  const isComplete = confirmedCount === total;
  const isOver48h = Date.now() - proposal.createdAt > FORTY_EIGHT_HOURS_MS;

  const panel = el("section", "kula-proposal-rail");
  panel.dataset.testid = "proposal-panel";

  const head = el("div", "kula-rail-head");
  const heading = el(
    "h2",
    isComplete ? "kula-serif-title kula-serif-title--green" : "kula-serif-title",
    isComplete ? "Swap confirmed" : "Proposal ready"
  );
  const progressPill = el(
    "span",
    isComplete ? "kula-pill kula-pill--green" : "kula-pill kula-pill--amber",
    `${confirmedCount}/${total} confirmed`
  );
  progressPill.dataset.testid = "proposal-progress";
  head.append(heading, progressPill);

  const sub = el("p", "kula-rail-sub", `${proposal.meetingPlace} · ${proposal.meetingTime}`);

  const track = el("div", "kula-progress-track");
  const fill = el("div", "kula-progress-fill");
  fill.style.transform = `scaleX(${confirmedCount / total})`;
  track.append(fill);

  panel.append(head, sub, track);

  if (isComplete) {
    const ticket = el("div", "kula-ticket");
    ticket.dataset.testid = "pickup-ticket";
    const top = el("div", "kula-ticket-top");
    top.append(el("span", "", "Kula Handoff Pass"), el("span", "", proposal.termsHash));
    ticket.append(
      top,
      el("p", "kula-ticket-phrase", proposal.pickupPhrase),
      el("p", "kula-ticket-note", `${proposal.meetingPlace} · ${proposal.meetingTime}`)
    );
    panel.append(ticket);
  }

  const list = el("ul", "kula-member-list");
  for (const member of proposal.members) {
    const row = el("li", "kula-member-row");
    row.dataset.memberId = member.listingId;

    const topLine = el("div", "kula-member-top");
    const nameWrap = el("span", "kula-member-ident");
    const badgeKey = member.listingId === HUB_USER_ID ? "hub" : member.community;
    const badge = el("span", `kula-comm-badge kula-comm-badge--${badgeKey}`);
    badge.setAttribute("aria-hidden", "true");
    nameWrap.append(badge, el("strong", "", member.member));
    const pillClass = member.status === "confirmed"
      ? "kula-pill kula-pill--green"
      : member.status === "declined"
        ? "kula-pill kula-pill--red"
        : "kula-pill kula-pill--amber";
    const statusText = member.status === "confirmed"
      ? "Confirmed"
      : member.status === "declined"
        ? "Declined"
        : isOver48h ? "Pending (48h+)" : "Pending";
    topLine.append(nameWrap, el("span", pillClass, statusText));

    const detail = el("p", "kula-muted", `${member.contactChannel} · Bringing: ${member.gives.text}`);
    row.append(topLine, detail);

    if (!isComplete && member.listingId !== HUB_USER_ID) {
      const actions = el("div", "kula-member-actions");
      const origin = resolveMemberOrigin(member);
      const frag = encodeProposalFragment(proposal, member.listingId);
      const confirmUrl = `${origin}/confirm.html#proposal=${frag}`;
      const inviteText = formatInviteMessage({ member, confirmUrl, proposal });

      const openLink = el("a", "kula-btn", "Open confirm page");
      openLink.href = confirmUrl;
      openLink.target = "_blank";
      openLink.rel = "noopener";
      openLink.dataset.testid = `confirm-link-${member.listingId}`;

      const copyBtn = el("button", "kula-btn", "Copy invite");
      copyBtn.type = "button";
      copyBtn.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(inviteText);
          copyBtn.textContent = "Copied";
          setTimeout(() => { copyBtn.textContent = "Copy invite"; }, 1800);
        } catch {
          copyBtn.textContent = "Copy failed";
        }
      });

      const excludeBtn = el("button", "kula-btn kula-btn--quiet", "Exclude");
      excludeBtn.type = "button";
      excludeBtn.title = `Exclude ${member.member} and search for another ring`;
      excludeBtn.dataset.testid = `exclude-member-${member.listingId}`;
      excludeBtn.addEventListener("click", () => state.excludeMember(member.listingId));

      actions.append(openLink, copyBtn, excludeBtn);
      row.append(actions);
    }

    list.append(row);
  }
  panel.append(list);

  if (!isComplete) {
    const pasteRow = el("div", "kula-paste-row");
    const input = el("input", "kula-input");
    input.type = "text";
    input.value = prevPasteValue;
    input.placeholder = "Paste return link or code (id.member.hash)";
    input.setAttribute("aria-label", "Paste confirmation code");
    input.dataset.testid = "paste-confirm-input";

    const applyBtn = el("button", "kula-btn", "Record");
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

  const dismissBar = el("div", "kula-rail-dismiss");
  dismissBar.append(
    el("span", "", isComplete ? "4 boards verified" : "Confirm on each board")
  );
  const dismissBtn = el("button", "kula-btn kula-btn--quiet", isComplete ? "New search" : "Dismiss");
  dismissBtn.type = "button";
  dismissBtn.addEventListener("click", () => {
    state._clearActiveProposalOnly();
    state._recomputeStage();
    state._emit();
  });
  dismissBar.append(dismissBtn);
  panel.append(dismissBar);

  container.replaceChildren(panel);
}
