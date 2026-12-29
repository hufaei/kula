// Organizer view. Real invitations and clearly marked role previews share one terms payload.
import { itemLabel } from "./item-icons.js";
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
  const prevPasteValue = container.dataset.proposalId === proposal.id ? prevPasteEl?.value || "" : "";
  container.dataset.proposalId = proposal.id;
  const declined = proposal.members.filter(m => m.status === "declined");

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
    isComplete ? "Swap confirmed" : declined.length ? "Route interrupted" : "Invite your group"
  );
  const progressPill = el(
    "span",
    isComplete ? "kula-pill kula-pill--green" : "kula-pill kula-pill--amber",
    `${confirmedCount}/${total} confirmed`
  );
  progressPill.dataset.testid = "proposal-progress";
  head.append(heading, progressPill);

  const sub = el("p", "kula-rail-sub", `Proposed handoff · ${proposal.meetingPlace} · ${proposal.meetingTime}`);

  const track = el("div", "kula-progress-track");
  const fill = el("div", "kula-progress-fill");
  fill.style.transform = `scaleX(${confirmedCount / total})`;
  track.append(fill);

  panel.append(head, track);
  if (!isComplete) panel.append(sub);
  if (proposal.serviceTime) panel.append(el("p", "kula-rail-sub", `Separate service · ${proposal.serviceTime}`));
  if (declined.length) {
    const names = declined.map(m => m.member).join(", ");
    const reroute = el("button", "kula-cta", "Find another route");
    reroute.dataset.testid = "reroute";
    reroute.addEventListener("click", () => {
      for (const member of declined) state.excludeMember(member.listingId);
    });
    panel.append(el("p", "kula-story", `${names} declined. A new route needs fresh replies.`));
    if (!state.offersByCommunity.size) {
      panel.append(el("p", "kula-muted", "Return to your original Hub tab to use the listings there, or search the boards again here."));
    }
    panel.append(reroute);
  } else if (!isComplete) {
    panel.append(el("p", "kula-rail-sub", "Send each invite in the member’s board chat. To try both roles in one browser, open a demo link."));
  }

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

    const detail = el("p", "kula-muted", `${itemLabel(member.gives)} → ${itemLabel(member.receives)}`);
    nameWrap.append(detail);
    row.append(topLine);
    if (member.listingId !== HUB_USER_ID && member.contactChannel) {
      row.append(el("p", "kula-muted", member.contactChannel));
    }
    if (!isComplete && !declined.length && member.status === "pending") {
      const actions = el("div", "kula-member-actions");
      const origin = resolveMemberOrigin(member);
      const frag = encodeProposalFragment(proposal, member.listingId);
      const confirmUrl = `${origin}/confirm.html#proposal=${frag}`;
      const inviteText = formatInviteMessage({ member, confirmUrl, proposal });

      const openLink = el("a", "kula-btn kula-btn--quiet", `Demo as ${member.member}`);
      openLink.href = `${origin}/confirm.html?demo=1#proposal=${frag}`;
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
          const field = el("textarea", "kula-input");
          field.readOnly = true;
          field.value = inviteText;
          field.setAttribute("aria-label", "Copy this invitation");
          row.append(field);
          field.select();
        }
      });

      const excludeBtn = el("button", "kula-btn kula-btn--quiet", "Exclude");
      excludeBtn.type = "button";
      excludeBtn.title = `Exclude ${member.member} and search for another ring`;
      excludeBtn.dataset.testid = `exclude-member-${member.listingId}`;
      excludeBtn.addEventListener("click", () => state.excludeMember(member.listingId));

      copyBtn.setAttribute("aria-label", `Copy invite for ${member.contactChannel}`);
      excludeBtn.setAttribute("aria-label", `Exclude ${member.member}`);
      actions.append(copyBtn, openLink, excludeBtn);
      row.append(actions);
    }

    list.append(row);
  }
  panel.append(list);
  const terms = new Set(proposal.members.flatMap(m => (m.termsSummary || "").split("\n")).filter(Boolean));
  if (terms.size) {
    const details = el("details", "kula-disclosure kula-muted");
    details.open = Boolean(container.querySelector("details")?.open);
    details.append(el("summary", "", "Swap conditions"));
    for (const term of terms) details.append(el("p", "", term));
    panel.append(details);
  }

  if (!isComplete && !declined.length) {
    const pasteRow = el("form", "kula-paste-row");
    const input = el("input", "kula-input");
    input.type = "text";
    input.value = prevPasteValue;
    input.placeholder = "Paste a reply code or link";
    input.setAttribute("aria-label", "Paste confirmation or decline code");
    input.dataset.testid = "paste-confirm-input";

    const applyBtn = el("button", "kula-btn", "Record");
    applyBtn.type = "submit";
    applyBtn.dataset.testid = "paste-confirm-btn";
    pasteRow.addEventListener("submit", event => {
      event.preventDefault();
      const code = input.value.trim();
      if (!code) return input.focus();
      input.value = "";
      if (!state.handleReturnCode(code).ok) {
        const current = container.querySelector("input");
        if (current) { current.value = code; current.select(); }
      }
    });
    pasteRow.append(input, applyBtn);
    panel.append(pasteRow);
  }

  const dismissBar = el("div", "kula-rail-dismiss");
  dismissBar.append(
    el("span", "", isComplete ? `${new Set(proposal.members.filter(m => m.listingId !== HUB_USER_ID).map(m => m.community)).size} community boards` : "Verify replies in board chat")
  );
  const dismissBtn = el("button", "kula-btn kula-btn--quiet", isComplete ? "New search" : "Dismiss");
  dismissBtn.type = "button";
  dismissBtn.addEventListener("click", () => {
    document.querySelector("#reset-session-btn").click();
  });
  dismissBar.append(dismissBtn);
  panel.append(dismissBar);

  container.replaceChildren(panel);
}
