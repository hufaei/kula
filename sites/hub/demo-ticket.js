// Only a role opened from this browser can return directly to its proposal.
// Shared invitation and reply links never include this one-use value.
const keyFor = (proposalId, listingId) => `kula:demoTicket:${proposalId}:${listingId}`;
const TICKET = /^[a-f0-9]{32}$/;

export function demoTicket(proposalId, listingId) {
  try {
    const key = keyFor(proposalId, listingId);
    const existing = localStorage.getItem(key);
    if (TICKET.test(existing)) return existing;
    const ticket = crypto.randomUUID().replaceAll("-", "");
    localStorage.setItem(key, ticket);
    return ticket;
  } catch {
    // Without shared storage the original tab can still review a pasted code.
    return "";
  }
}

export function consumeDemoTicket(proposalId, listingId, ticket) {
  if (!TICKET.test(ticket)) return false;
  try {
    const key = keyFor(proposalId, listingId);
    if (localStorage.getItem(key) !== ticket) return false;
    localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export function clearDemoTickets(proposal) {
  if (!proposal) return;
  try {
    for (const member of proposal.members) {
      localStorage.removeItem(keyFor(proposal.id, member.listingId));
    }
  } catch {}
}
