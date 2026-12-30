import { COMMUNITY_META, HUB_USER_ID } from "./catalog.js";
import { buildConfirmReturnLink, decodeProposalFragment } from "./proposal.js";

const params = new URLSearchParams(location.search);
const demo = params.get("demo") === "1";
const manual = demo && params.get("manual") === "1";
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
  row("Item handoff", `${meetingPlace} · ${meetingTime}`);
  if (serviceTime) row("Repair visit", serviceTime);
  if (leg.termsSummary) {
    const details = el("details", "kula-reply-clauses");
    details.append(el("summary", "", "Read the published terms"), el("p", "", leg.termsSummary));
    const description = el("dd");
    description.append(details);
    terms.append(el("dt", "", "Board terms"), description);
  }
  return terms;
}

function demoReturn(url) {
  const target = new URL(url);
  if (params.get("tour") === "1") {
    target.searchParams.set("tour", "1");
    const sample = params.get("sample");
    if (/^[a-z0-9_-]{1,64}\.[a-z0-9_-]{1,64}\.[01]$/.test(sample || "")) target.searchParams.set("sample", sample);
  }
  target.searchParams.set("demo", "1");
  const ticket = new URLSearchParams(location.hash.slice(1)).get("ticket");
  if (/^[a-f0-9]{32}$/.test(ticket)) target.hash += `&ticket=${ticket}`;

  const back = el("a", "kula-btn kula-btn--primary", "Record & return to Kula");
  back.href = target.href;
  back.dataset.testid = "confirm-return-link";
  back.addEventListener("click", event => {
    if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    // Keep this role tab at one history entry so the Hub can close it after
    // recording the reply, without giving the board access to window.opener.
    event.preventDefault();
    location.replace(back.href);
  });
  return back;
}

function replyOptions(payload, leg) {
  const area = el("section", "kula-reply-decision");

  function choose() {
    const choices = el("div", "kula-reply-actions");
    const confirm = action("Confirm my part", "primary", "confirm-swap-btn", () => respond("confirmed"));
    const decline = action("Decline", "outline", "decline-swap-btn", () => respond("declined"));
    choices.append(confirm, decline);
    area.replaceChildren(
      el("p", "", demo ? "Choose a reply, then record it in Kula." : "Choose a reply to send back in your board chat."),
      choices,
    );
    return confirm;
  }

  function respond(decision) {
    const { url, code } = buildConfirmReturnLink(hub, payload.id, leg.listingId, payload.termsHash, decision);
    const title = el("h2", "", decision === "declined" ? "You chose to decline" : "You chose to confirm");
    title.tabIndex = -1;
    const message = el("p", "", demo
      ? `Record ${leg.member}’s reply in this browser to continue the demo.`
      : "Send the link or code to the organizer in your original board chat.");
    message.setAttribute("role", "status");
    const change = action("Change reply", "outline", "change-reply", () => choose().focus());
    const controls = el("div", "kula-reply-actions");
    const codeRow = el("div", "kula-reply-code-row");
    const receipt = el("code", "kula-reply-code", code);
    receipt.dataset.testid = "confirm-return-code";
    const destination = demo ? "your original Kula tab" : "your chat with the organizer";
    const copy = action("Copy code", manual ? "primary" : "outline", "copy-return-code", async () => {
      try {
        await navigator.clipboard.writeText(code);
        message.textContent = `Code copied. Paste it into ${destination}.`;
      } catch {
        window.getSelection()?.selectAllChildren(receipt);
        message.textContent = `Copy the selected code and paste it into ${destination}.`;
      }
    });
    codeRow.append(receipt, copy);
    area.replaceChildren(title, message, controls);

    if (manual) {
      message.textContent = "This browser can’t sync tabs. Copy the code and paste it into your original Kula tab.";
      controls.append(copy, change);
      area.append(codeRow);
    } else if (demo) {
      controls.append(demoReturn(url), change);
      const fallback = el("details", "kula-reply-demo");
      fallback.append(el("summary", "", "Copy a reply code instead"), codeRow);
      area.append(fallback);
    } else {
      const data = { title: `${leg.member}’s Kula reply`, url };
      const canShare = typeof navigator.share === "function" && (!navigator.canShare || navigator.canShare(data));
      if (canShare) {
        controls.append(action("Share reply", "primary", "share-return-link", async () => {
          try {
            await navigator.share(data);
            message.textContent = "Check that your reply appears in the original board chat.";
          } catch (error) {
            if (error.name !== "AbortError") message.textContent = "Sharing is unavailable. Copy the link or code instead.";
          }
        }));
      }
      const link = action("Copy link", canShare ? "outline" : "primary", "copy-return-link", async () => {
        try {
          await navigator.clipboard.writeText(url);
          message.textContent = `Link copied. Paste it into ${destination}.`;
        } catch {
          const field = el("textarea", "kula-reply-code");
          field.value = url;
          field.readOnly = true;
          field.setAttribute("aria-label", "Reply link");
          link.replaceWith(field);
          field.focus();
          field.select();
          message.textContent = `Copy the selected link and paste it into ${destination}.`;
        }
      });
      controls.append(link, change);
      area.append(codeRow);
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
      el("span", "", demo
        ? "This demo stays in your browser. No messages go to the board."
        : "Verify the sender in your board chat. This reference checks the terms only."),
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
