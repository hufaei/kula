import { consumeDemoTicket } from "./demo-ticket.js";
import { parseConfirmReturnCode } from "./lib/proposal.js";
import { itemLabel } from "./item-icons.js";

// Serialize the read/modify/write across organizer and role tabs when the
// browser supports Web Locks. The callback always reads the latest proposal.
function withReplyLock(id, commit) {
  const locks = globalThis.navigator?.locks;
  if (!locks) return commit();
  return locks.request("kula:reply:" + id, commit);
}

// Incoming links are untrusted. Preview the local proposal's data, then
// revalidate the reply on Record. Role tabs get a one-use return shortcut.
export function bindReplyReview(state, review, tour, closeRoleTab = () => window.close()) {
  let reviewing = false;

  function previewReply(input, recorded) {
    if (reviewing) return false;
    const response = state.previewReturnCode(input);
    if (!response.ok) return false;
    const { member, proposal } = response;
    if (!response.changed) {
      recorded?.();
      state.setNotice("info", member.member + "’s reply is already recorded.");
      return true;
    }
    reviewing = true;
    review({
      title: member.member + (member.status === "declined" ? " declined" : " confirmed"),
      sentence: tour ? "Record this reply in the demo?" :
        "Check the sender in your original community chat. The code only checks the swap terms.",
      details: {
        "Community": member.contactChannel,
        "Gives": itemLabel(member.gives),
        "Gets": itemLabel(member.receives),
        "Handoff": proposal.meetingPlace + " · " + proposal.meetingTime,
        ...(proposal.serviceTime ? { "Separate visit": proposal.serviceTime } : {}),
      },
      confirm: "Record reply",
      decline: "Cancel",
      testid: "record-reply",
    }).then(ok => {
      reviewing = false;
      if (ok) return withReplyLock(proposal.id, () => {
        const result = state.handleReturnCode(input);
        if (result.ok) recorded?.();
      });
    });
    return true;
  }

  function processHash() {
    const hash = new URLSearchParams(location.hash.slice(1));
    const code = hash.get("confirm");
    if (!code) return;
    const url = new URL(location.href);
    const demo = url.searchParams.get("demo") === "1";
    url.searchParams.delete("demo");
    url.hash = "";
    history.replaceState(null, "", url);
    const parsed = parseConfirmReturnCode(code);
    if (!demo || !parsed.ok || state.localOnly || !hash.has("ticket")) {
      previewReply(code);
      return;
    }
    return withReplyLock(parsed.proposalId, () => {
      state.syncFromStorage();
      const proposal = state.activeProposal;
      if (proposal?.id !== parsed.proposalId || proposal.termsHash !== parsed.termsHash ||
          proposal.members.some(m => m.status === "declined") ||
          !proposal.members.some(m => m.listingId === parsed.listingId && m.status === "pending") ||
          !consumeDemoTicket(parsed.proposalId, parsed.listingId, hash.get("ticket"))) {
        previewReply(code);
        return;
      }
      if (state.handleReturnCode(code, Date.now(), { requireStorage: true }).ok) {
        state.setNotice("ok", "Reply recorded. You can continue in the original Hub tab.");
        closeRoleTab();
      }
    });
  }

  window.addEventListener("hashchange", processHash);
  processHash();
  return previewReply;
}
