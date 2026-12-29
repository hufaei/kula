import { COMMUNITY_META, HUB_USER_ID } from "./catalog.js";
import { buildConfirmReturnLink, decodeProposalFragment } from "./proposal.js";

const demo = new URLSearchParams(location.search).get("demo") === "1";
const hub = "https://kula-hub.pages.dev";

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function action(label, style, testid, handle) {
  const button = el("button", `kula-btn kula-btn--${style}`, label);
  button.type = "button";
  button.dataset.testid = testid;
  button.addEventListener("click", handle);
  return button;
}

function partner(member) {
  if (member.listingId === HUB_USER_ID) return "the organizer";
  const board = COMMUNITY_META[member.community];
  return `${member.member} · ${board?.name || member.community}`;
}

function exchange(payload, leg) {
  const { legs, meetingPlace, meetingTime, serviceTime } = payload;
  const index = legs.indexOf(leg);
  const next = legs[(index + 1) % legs.length];
  const previous = legs[(index - 1 + legs.length) % legs.length];
  const terms = el("dl", "kula-reply-terms");

  function row(name, value, who) {
    const description = el("dd", "", value);
    if (who) description.append(el("span", "kula-reply-partner", who));
    terms.append(el("dt", "", name), description);
  }

  row("You give", leg.givesText, `To ${partner(next)}`);
  row("You receive", leg.receivesText, `From ${partner(previous)}`);
  row("Proposed handoff", `${meetingPlace} · ${meetingTime}`);
  if (serviceTime) row("Repair visit", serviceTime);
  if (leg.termsSummary) row("Proposed terms", leg.termsSummary);
  return terms;
}

function replyOptions(payload, leg) {
  const area = el("section", "kula-reply-decision");

  function choose() {
    const choices = el("div", "kula-reply-actions");
    const confirm = action("Confirm my part", "primary", "confirm-swap-btn", () => respond("confirmed"));
    const decline = action("Decline", "outline", "decline-swap-btn", () => respond("declined"));
    choices.append(confirm, decline);
    area.replaceChildren(
      el("p", "", demo ? "Choose a reply, then record it in Kula Hub." : "Choose a reply to get a code you can send to the organizer."),
      choices,
    );
    return confirm;
  }

  function respond(decision) {
    const { url, code } = buildConfirmReturnLink(hub, payload.id, leg.listingId, payload.termsHash, decision);
    const title = el("h2", "", decision === "declined" ? "Decline code ready" : "Confirmation code ready");
    title.tabIndex = -1;

    const receipt = el("code", "kula-reply-code", code);
    receipt.dataset.testid = "confirm-return-code";
    const message = el("p", "", "Nothing has been sent. Copy this code and reply to the organizer in your original chat.");
    message.setAttribute("role", "status");
    const copy = action("Copy code", "primary", "copy-return-code", async () => {
      try {
        await navigator.clipboard.writeText(code);
        copy.textContent = "Copied";
        message.textContent = "Code copied. Paste it into your chat with the organizer and send it there.";
      } catch {
        window.getSelection()?.selectAllChildren(receipt);
        message.textContent = "Automatic copy is unavailable. Copy the selected code and send it to the organizer in your chat.";
      }
    });
    const controls = el("div", "kula-reply-actions");
    controls.append(copy, action("Change reply", "outline", "change-reply", () => choose().focus()));

    const back = el("a", "kula-reply-link", "Record this reply in Kula Hub");
    back.href = url;
    back.dataset.testid = "confirm-return-link";
    const shortcut = el(demo ? "div" : "details", "kula-reply-demo");
    if (!demo) shortcut.append(el("summary", "", "Trying the demo in one browser?"));
    shortcut.append(back, el("span", "", "Only works in the browser that created this proposal."));

    if (demo) {
      message.textContent = "Your decision is still on this board. Record it, then return to the original Hub tab.";
      copy.className = "kula-btn kula-btn--outline";
      area.replaceChildren(title, message, shortcut, receipt, controls);
    } else {
      area.replaceChildren(title, message, receipt, controls, shortcut);
    }
    title.focus({ preventScroll: true });
    area.scrollIntoView({ block: "nearest" });
  }

  choose();
  return area;
}

export function startConfirmation(community) {
  const root = document.querySelector("#confirm-root");
  document.querySelector("#board-domain").textContent = location.host;

  async function render() {
    const hash = location.hash;
    root.textContent = "Checking the invitation…";
    const { ok, reason, payload, leg } = await decodeProposalFragment(hash);
    if (location.hash !== hash) return;
    if (!ok || leg.community !== community || leg.listingId === HUB_USER_ID) {
      const board = el("a", "kula-reply-link", "View the community board");
      board.href = "./";
      root.replaceChildren(
        el("h1", "", "We couldn’t open this invitation"),
        el("p", "", reason || "This invitation belongs to another board."),
        el("p", "", "Ask the organizer for your full invitation link in your usual chat."),
        board,
      );
      return;
    }

    const title = demo ? `Demo · Reply as ${leg.member}` : `${leg.member}, would you join this swap?`;
    const order = el("ol", "kula-reply-order");
    order.setAttribute("aria-label", "Handoff order");
    const index = payload.legs.indexOf(leg);
    for (let i = 0; i <= payload.legs.length; i++) {
      const member = payload.legs[(index + i) % payload.legs.length];
      order.append(el("li", "", member.listingId === HUB_USER_ID ? "Organizer" : member.member));
    }
    const foot = el("footer", "kula-reply-foot");
    foot.append(
      el("span", "", "Verify the sender in your board chat. This reference checks the terms only."),
      el("code", "", `${payload.id} · ${payload.termsHash}`),
    );
    root.replaceChildren(
      el("h1", "", title),
      el("p", "kula-reply-lead", `All ${payload.legs.length} people need to confirm before the swap can go ahead.`),
      order,
      exchange(payload, leg),
      replyOptions(payload, leg),
      foot,
    );
  }

  window.addEventListener("hashchange", render);
  render();
}
