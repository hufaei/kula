// Organizer view. Real invitations and clearly marked role previews share one terms payload.
import { itemLabel, itemIcon } from "./item-icons.js";
import { clearDemoTickets, demoTicket } from "./demo-ticket.js";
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

function inviteActions(row, actions, proposal, member, confirmUrl) {
  const note = el("p", "share-note");
  note.setAttribute("role", "status");
  row.append(note);
  const invitation = formatInviteMessage({ member, proposal, confirmUrl });
  const copy = el("button", "kula-btn", "Copy invite");
  copy.type = "button";
  copy.setAttribute("aria-label", `Copy invite for ${member.member}`);
  let field;
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(invitation);
      field?.remove();
      note.textContent = `Copied. Send the invite to ${member.member} in your board chat.`;
    } catch {
      field ??= el("textarea", "kula-input");
      field.readOnly = true;
      field.value = invitation;
      field.setAttribute("aria-label", `Invitation for ${member.member}`);
      note.textContent = "Copy the selected invitation and send it in your board chat.";
      row.append(field);
      field.focus();
      field.select();
    }
  });
  actions.append(copy);

  if (typeof navigator.share !== "function") return;
  const data = {
    title: "Kula swap invitation",
    text: formatInviteMessage({ member, proposal }),
    url: confirmUrl,
  };
  if (navigator.canShare && !navigator.canShare(data)) return;
  const share = el("button", "kula-btn kula-btn--quiet", "Share");
  share.type = "button";
  share.setAttribute("aria-label", `Share invite for ${member.member}`);
  share.addEventListener("click", async () => {
    try {
      await navigator.share(data);
      field?.remove();
      note.textContent = `Check your board chat for ${member.member}’s reply.`;
    } catch (error) {
      if (error.name !== "AbortError") note.textContent = "Sharing is unavailable. Use Copy invite instead.";
    }
  });
  actions.append(share);
}

function memberActions(row, state, member, tour, sample) {
  const proposal = state.activeProposal;
  const actions = el("div", "kula-member-actions");
  row.append(actions);
  const path = `${resolveMemberOrigin(member)}/confirm.html`;
  const fragment = `#proposal=${encodeProposalFragment(proposal, member.listingId)}`;
  if (!tour) inviteActions(row, actions, proposal, member, path + fragment);

  const mode = new URLSearchParams({ demo: "1" });
  if (tour) mode.set("tour", "1");
  if (tour && sample) mode.set("sample", sample);
  const ticket = state.localOnly ? "" : demoTicket(proposal.id, member.listingId);
  if (!ticket) mode.set("manual", "1");
  const link = el("a", tour ? "kula-btn" : "kula-btn kula-btn--quiet", `Demo as ${member.member}`);
  link.href = `${path}?${mode}${fragment}${ticket ? "&ticket=" + ticket : ""}`;
  link.target = "_blank";
  link.rel = "noopener";
  link.title = `Open ${COMMUNITY_META[member.community]?.shortName || member.community} in a new tab`;
  link.dataset.testid = `confirm-link-${member.listingId}`;
  actions.append(link);
  if (tour) return;

  const exclude = el("button", "kula-btn kula-btn--quiet", "Exclude");
  exclude.type = "button";
  exclude.title = `Exclude ${member.member} and search for another ring`;
  exclude.setAttribute("aria-label", `Exclude ${member.member}`);
  exclude.dataset.testid = `exclude-member-${member.listingId}`;
  exclude.addEventListener("click", () => {
    clearDemoTickets(proposal);
    state.excludeMember(member.listingId);
  });
  actions.append(exclude);
}

export function renderProposalPanel(container, state, { previewReply, tour = false, sample = "" } = {}) {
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
  const freshPass = isComplete && !container.querySelector('[data-testid="pickup-ticket"]');
  const isOver48h = Date.now() - proposal.createdAt > FORTY_EIGHT_HOURS_MS;

  const panel = el("section", "kula-proposal-rail");
  panel.dataset.testid = "proposal-panel";

  const head = el("div", "kula-rail-head");
  const heading = el(
    "h2",
    isComplete ? "kula-serif-title kula-serif-title--green" : "kula-serif-title",
    isComplete ? "Swap confirmed" : declined.length ? "Route interrupted" : tour ? "Reply as each member" : "Invite your group"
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
  if (!isComplete && !declined.length) panel.append(sub);
  if (proposal.serviceTime && !declined.length && !isComplete) panel.append(el("p", "kula-rail-sub", `Separate service · ${proposal.serviceTime}`));
  if (declined.length) {
    const reroute = el("button", "kula-cta", "Find another route");
    reroute.dataset.testid = "reroute";
    reroute.addEventListener("click", () => {
      clearDemoTickets(proposal);
      for (const member of declined) state.excludeMember(member.listingId);
    });
    panel.append(el("p", "kula-story", "Everyone on the new route will need to reply again."));
    if (!state.offersByCommunity.size) {
      panel.append(el("p", "kula-muted", "Return to your original Hub tab to use the listings there, or search the boards again here."));
    }
    panel.append(reroute);
  } else if (!isComplete) {
    panel.append(el("p", "kula-story", tour
      ? "Open a role to confirm or decline on that person’s board."
      : "Send each invite in the member’s board chat. To try a role yourself, open a demo in this browser."));
    if (tour && !state.excludedIds.size && proposal.members.some(m => m.listingId === "maple-01" && m.status === "pending")) {
      panel.append(el("p", "kula-muted", "Try declining as Maya to see another route."));
    }
  }

  if (isComplete) {
    const ticket = el("div", "kula-ticket");
    ticket.dataset.testid = "pickup-ticket";
    if (freshPass) ticket.classList.add("new-pass");
    const top = el("div", "kula-ticket-top");
    const brand = el("strong");
    brand.append(itemIcon("shell", 24), tour ? "Demo handoff pass" : "Kula Handoff Pass");
    top.append(brand, el("span", "", proposal.termsHash));
    ticket.append(
      top,
      el("p", "kula-ticket-phrase", proposal.pickupPhrase),
      el("p", "kula-ticket-note", `${proposal.meetingPlace} · ${proposal.meetingTime}`)
    );
    const you = proposal.members[0];
    const slip = el("div", "pass-items");
    for (const [verb, item, name] of [
      ["Give", you.gives, "to " + proposal.members[1].member],
      ["Get", you.receives, "from " + proposal.members.at(-1).member],
    ]) {
      const row = el("div");
      row.append(itemIcon(item, 30), el("span", "", verb), el("strong", "", itemLabel(item)), el("span", "", name));
      slip.append(row);
    }
    ticket.append(slip);
    if (proposal.serviceTime) ticket.append(el("p", "pass-service", "Separate visit · " + proposal.serviceTime));
    const print = el("button", "kula-btn", "Print / save PDF");
    print.addEventListener("click", () => window.print());
    const evidence = el("a", "swap-evidence", "How many more people could swap? ↗");
    const entry = new URLSearchParams({ tour: "1" });
    if (sample) entry.set("sample", sample);
    evidence.href = tour ? "experiments/?" + entry : "experiments/";
    evidence.target = "_blank";
    evidence.rel = "noopener";
    panel.append(ticket, print, evidence);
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
    if (tour && member.listingId !== HUB_USER_ID) {
      nameWrap.append(el("span", "kula-muted", COMMUNITY_META[member.community]?.shortName || member.community));
    }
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

    const detail = el("p", "kula-muted", `Gives ${itemLabel(member.gives)} · Gets ${itemLabel(member.receives)}`);
    row.append(topLine, detail);
    if (!tour && !declined.length && member.listingId !== HUB_USER_ID && member.contactChannel) {
      row.append(el("p", "kula-muted", member.contactChannel));
    }
    if (!isComplete && !declined.length && member.status === "pending") {
      memberActions(row, state, member, tour, sample);
    }

    list.append(row);
  }
  if (isComplete || declined.length) {
    const previous = el("details", "kula-disclosure");
    previous.open = Boolean(container.querySelector(".previous-invites")?.open);
    previous.classList.add("previous-invites");
    previous.append(el("summary", "", isComplete ? "Everyone who confirmed" : "Previous invitations"), list);
    panel.append(previous);
  } else panel.append(list);
  // The signed-off item text travels with the actual proposal. Relate
  // published conditions to the giver and recipient, even after a reload.
  const terms = el("details", "kula-disclosure kula-muted");
  terms.open = Boolean(container.querySelector("details.kula-muted")?.open);
  terms.append(el("summary", "", "Swap conditions"));
  proposal.members.forEach((giver, i, members) => {
    const receiver = members[(i + 1) % members.length];
    const edge = state.ringSnapshot?.edges?.[i];
    if (edge?.status !== "prescreened_pass") return;
    const block = el("div", "member-terms");
    const board = COMMUNITY_META[giver.community]?.shortName;
    const label = [`${giver.member} → ${receiver.member}`, board, edge.clauseId].filter(Boolean).join(" · ");
    block.append(el("strong", "", label));
    if (edge.kind === "semantic_gap") block.append(el("p", "", giver.gives.text));
    // Older snapshots only saved the outgoing term in the first line.
    const source = edge.publishedTerm || giver.termsSummary?.split("\n")[0];
    if (source) block.append(el("p", "", source));
    terms.append(block);
  });
  if (terms.children.length === 1) {
    const legacyTerms = new Set(proposal.members.flatMap(m => (m.termsSummary || "").split("\n")).filter(Boolean));
    for (const term of legacyTerms) terms.append(el("p", "", term));
  }
  if (terms.children.length > 1) panel.append(terms);

  if (!isComplete && !declined.length) {
    const pasteRow = el("form", "kula-paste-row");
    const input = el("input", "kula-input");
    input.type = "text";
    input.value = prevPasteValue;
    input.placeholder = "Paste reply code or link";
    input.setAttribute("aria-label", "Paste reply code or link");
    input.autocomplete = "off";
    input.spellcheck = false;
    input.autocapitalize = "off";
    input.dataset.testid = "paste-confirm-input";

    const applyBtn = el("button", "kula-btn", "Review");
    applyBtn.type = "submit";
    applyBtn.dataset.testid = "paste-confirm-btn";
    pasteRow.addEventListener("submit", event => {
      event.preventDefault();
      const code = input.value.trim();
      if (!code) return input.focus();
      const currentInput = () => container.querySelector('[data-testid="paste-confirm-input"]');
      if (previewReply(code, () => {
        const current = currentInput();
        if (current?.value.trim() === code) current.value = "";
      }) === false) {
        const current = currentInput();
        if (current) { current.focus(); current.select(); }
      }
    });
    pasteRow.append(input, applyBtn);
    if (tour && !state.localOnly) {
      const fallback = el("details", "kula-disclosure paste-fallback");
      fallback.open = Boolean(container.querySelector(".paste-fallback")?.open);
      fallback.append(el("summary", "", "Enter a reply code manually"), pasteRow);
      panel.append(fallback);
    } else panel.append(pasteRow);
  }

  const dismissBar = el("div", "kula-rail-dismiss");
  const communities = new Set(proposal.members.filter(m => m.listingId !== HUB_USER_ID).map(m => m.community));
  dismissBar.append(el("span", "", isComplete
    ? `${communities.size} community ${communities.size === 1 ? "board" : "boards"}`
    : tour ? "Demo replies stay in this browser" : "Verify replies in board chat"));
  const dismissBtn = el("button", "kula-btn kula-btn--quiet", tour ? "Restart demo" : isComplete ? "New search" : "Dismiss");
  dismissBtn.type = "button";
  dismissBtn.addEventListener("click", () => {
    document.querySelector("#reset-session-btn").click();
  });
  dismissBar.append(dismissBtn);
  panel.append(dismissBar);

  container.replaceChildren(panel);
}
