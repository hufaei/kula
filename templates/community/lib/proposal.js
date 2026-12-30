// Canonical swap proposal payload, short SHA-256 termsHash, UTF-8 fragment codec, and confirm parser.
import { HUB_USER_ID, offerCapability, repairNeed, supportsRepair } from "./catalog.js";
const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,48}$/;

const PHRASE_WORDS_A = ["amber", "cedar", "copper", "harbor", "linden", "maple", "meadow", "pebble", "river", "saffron", "silver", "willow", "clover", "cobalt", "acorn", "breeze"];
const PHRASE_WORDS_B = ["kettle", "lantern", "compass", "bench", "bridge", "basket", "journal", "ribbon", "ticket", "anchor", "feather", "satchel", "beacon", "mirror", "button", "sprout"];
const PHRASE_WORDS_C = ["plaza", "corner", "market", "garden", "courtyard", "library", "station", "terrace", "landing", "porch", "walkway", "commons", "arbor", "hollow", "overlook", "square"];

function canonicalStringify(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalStringify).join(",")}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map(k => `${JSON.stringify(k)}:${canonicalStringify(value[k])}`).join(",")}}`;
}

async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(text);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("");
}

function utf8ToBase64Url(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToUtf8(b64url) {
  const norm = String(b64url || "").replace(/-/g, "+").replace(/_/g, "/");
  const pad = norm.length % 4 ? "=".repeat(4 - (norm.length % 4)) : "";
  const bin = atob(norm + pad);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

function phraseFromHash(hex) {
  const a = parseInt(hex.slice(0, 2), 16) % PHRASE_WORDS_A.length;
  const b = parseInt(hex.slice(2, 4), 16) % PHRASE_WORDS_B.length;
  const c = parseInt(hex.slice(4, 6), 16) % PHRASE_WORDS_C.length;
  return `${PHRASE_WORDS_A[a]}-${PHRASE_WORDS_B[b]}-${PHRASE_WORDS_C[c]}`;
}

function publishedTerms(cycle, edge) {
  if (!edge || edge.kind === "exact") return "";
  const check = edge.prescreen;
  const listing = cycle.nodes.find(node => node.id === edge.fromId);
  const clause = listing?.concessions?.find(c => c.id === check?.clause_id);
  if (check?.verdict !== "pass" || check.offer_id !== edge.fromId || check.want_id !== edge.toId
      || typeof clause?.text !== "string" || !clause.text.trim()
      || (check.capability != null && check.capability !== offerCapability(listing.offer))
      || (check.clause_text != null && check.clause_text !== clause.text)) {
    throw new Error("The published condition is no longer available. Check this swap again.");
  }
  return clause.text;
}

function participant(node) {
  return node.id === HUB_USER_ID ? "the organizer" : node.member;
}

// One description for review, both participants and the terms reference.
// Keep the provider's original clause alongside it in termsSummary.
export function describeExchange(cycle, edge) {
  const from = cycle.nodes.find(node => node.id === edge.fromId);
  const to = cycle.nodes.find(node => node.id === edge.toId);
  const offer = from.offer;
  const description = offer?.text?.trim() || offer?.tag || from.id;
  if (offer?.category !== "repair" || edge.kind !== "semantic_gap" || edge.prescreen?.verdict !== "pass") {
    return description;
  }
  const need = repairNeed(to);
  if (!need) return description;
  const clause = publishedTerms(cycle, edge);
  if (!supportsRepair(offer, need, clause)) {
    throw new Error("The repair request no longer fits the published offer. Check this swap again.");
  }
  const provider = participant(from);
  const owner = participant(to);
  let subject = `${owner}’s ${need.item}`;
  if (need.skill === "amplifiers") subject = `${owner}’s humming ${need.item}`;
  if (need.skill === "wiring") subject = `the wiring on ${subject}`;
  if (need.skill === "switches") subject = `the trigger switch on ${subject}`;
  const solder = /\bsolder(?:s|ing)?\b/i.test(clause) ? " and solders as needed" : "";
  const task = `${provider} checks ${subject}${solder}.`;
  const costs = [];
  if (need.parts === "covers a switch if soldered") {
    const payer = need.libraryPays ? "The tool library" : owner;
    costs.push(`${payer} can cover a replacement switch if ${provider} inspects and solders it.`);
  } else if (need.parts === "covers small parts if fixed") {
    costs.push(`${owner} covers small parts if the fix works.`);
  } else if (/\b(?:cover|pay for|supply|bring)\b.{0,40}\b(?:parts|components)\b/i.test(clause)) {
    costs.push(`${owner} would need to cover replacement parts.`);
  }
  if (costs.length) costs.push("Agree on other costs first.");
  return [task, ...costs, "No fix guaranteed."].join(" ");
}

const DAY_AND_PERIOD = /\b(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)(?: (morning|afternoon|evening))?\b/i;

function proposedTime(terms) {
  const day = terms.match(DAY_AND_PERIOD)?.[1] || "Saturday";
  const clock = terms.match(/\b(1[0-2]|[1-9])(?::([0-5]\d))?\s*(am|pm)\b/i);
  const time = clock ? `${clock[1]}:${clock[2] || "00"} ${clock[3].toUpperCase()}`
    : /\bmorning\b/i.test(terms) ? "10:00 AM"
    : /\bevening\b/i.test(terms) ? "6:00 PM" : "2:00 PM";
  return `${day[0].toUpperCase()}${day.slice(1).toLowerCase()}, ${time}`;
}

function proposedPlace(terms) {
  if (/\b(?:front|library) steps\b/i.test(terms)) return "Library Front Steps";
  if (/\blibrary parking lot\b/i.test(terms)) return "Library Parking Lot";
  if (/\bfixit cafe\b/i.test(terms)) return "Fixit Cafe";
  if (/\bstudent union\b/i.test(terms)) return "Student Union";
  return "Campus Library Plaza";
}

export function deriveMeetingDefaults(cycle) {
  const repairs = (cycle?.nodes || []).filter(node => node.offer?.category === "repair");
  // A tag mismatch can also carry the organizer's public handoff requirement.
  // Repair windows belong to a separate appointment.
  const handoffs = (cycle?.edges || []).filter(edge =>
    edge.prescreen && !repairs.some(node => node.id === edge.fromId));
  const handoff = publishedTerms(cycle,
    handoffs.find(edge => edge.toId === HUB_USER_ID) || handoffs.find(edge => edge.kind === "policy_gap"));
  const serviceTime = repairs.map(node => {
    const edge = cycle.edges?.find(e => e.fromId === node.id);
    const recipient = cycle.nodes.find(n => n.id === edge?.toId);
    const people = recipient ? `${participant(node)} & ${participant(recipient)}` : participant(node);
    const clause = node.concessions?.find(c => c.id === edge?.prescreen?.clause_id);
    const day = clause?.text?.match(DAY_AND_PERIOD)?.[0] || node.offer.text?.match(DAY_AND_PERIOD)?.[0];
    return day ? `${people} · ${day} (arrange a time)` : `${people} · Arrange separately`;
  }).join(" / ");
  return {
    meetingPlace: proposedPlace(handoff),
    meetingTime: proposedTime(handoff),
    ...(serviceTime && { serviceTime }),
  };
}

async function computeTermsHash({ id, meetingPlace, meetingTime, serviceTime, legs }) {
  // Legacy proposals did not include a separate repair time.
  const canonical = canonicalStringify({ id, meetingPlace, meetingTime, ...(serviceTime && { serviceTime }), legs });
  return (await sha256Hex(canonical)).slice(0, 12);
}

export async function buildProposal({
  cycle,
  meetingPlace,
  meetingTime,
  createdAt = Date.now(),
  id,
}) {
  if (!cycle?.nodes?.length || !cycle?.edges?.length) {
    throw new Error("Cannot build proposal without an active cycle.");
  }
  const defaults = deriveMeetingDefaults(cycle);
  const place = meetingPlace?.trim() || defaults.meetingPlace;
  const time = meetingTime?.trim() || defaults.meetingTime;
  const proposalId = id || `kula-${globalThis.crypto.randomUUID().slice(0, 8)}`;

  const n = cycle.nodes.length;
  const canonicalLegs = [];
  const members = [];
  const exchanges = cycle.edges.map(edge => describeExchange(cycle, edge));

  for (let i = 0; i < n; i++) {
    const node = cycle.nodes[i];
    const outEdge = cycle.edges[i];
    const inEdge = cycle.edges[(i - 1 + n) % n];
    const giverNode = cycle.nodes[(i - 1 + n) % n];

    const givesItemId = node.offer?.tag || node.id;
    const receivesItemId = giverNode.offer?.tag || giverNode.id;
    const givesText = exchanges[i];
    const receivesText = exchanges[(i - 1 + n) % n];

    const termsSummary = [publishedTerms(cycle, outEdge), publishedTerms(cycle, inEdge)].filter(Boolean).join("\n");

    canonicalLegs.push({
      listingId: node.id,
      community: node.community,
      member: node.member,
      givesItemId,
      givesText,
      receivesItemId,
      receivesText,
      termsSummary,
    });

    members.push({
      listingId: node.id,
      community: node.community,
      communityOrigin: node.communityOrigin || "",
      member: node.member,
      contactChannel: node.contact_channel || node.contactChannel || (node.id === HUB_USER_ID ? "Organizer (You)" : ""),
      gives: { itemId: givesItemId, text: givesText },
      receives: { itemId: receivesItemId, text: receivesText },
      termsSummary,
      status: node.id === HUB_USER_ID ? "confirmed" : "pending",
      ...(node.id === HUB_USER_ID ? { confirmedAt: createdAt } : {}),
    });
  }

  const meeting = { ...defaults, meetingPlace: place, meetingTime: time };
  const termsHash = await computeTermsHash({ id: proposalId, ...meeting, legs: canonicalLegs });
  const pickupPhrase = phraseFromHash(termsHash);

  return {
    id: proposalId,
    createdAt,
    ...meeting,
    pickupPhrase,
    termsHash,
    canonicalLegs,
    members,
  };
}

export function encodeProposalFragment(proposal, forListingId) {
  if (!proposal?.canonicalLegs?.some(l => l.listingId === forListingId)) {
    throw new Error(`Member ${forListingId} is not part of proposal ${proposal?.id}`);
  }
  const payload = {
    id: proposal.id,
    forListingId,
    meetingPlace: proposal.meetingPlace,
    meetingTime: proposal.meetingTime,
    serviceTime: proposal.serviceTime,
    // Each member receives exactly what the previous member gives. Send it once.
    legs: proposal.canonicalLegs.map(({ receivesItemId, receivesText, ...leg }) => leg),
    termsHash: proposal.termsHash,
  };
  return utf8ToBase64Url(JSON.stringify(payload));
}

export async function decodeProposalFragment(hashOrFragment) {
  try {
    let raw = String(hashOrFragment || "").trim();
    const idx = raw.indexOf("proposal=");
    if (idx >= 0) raw = raw.slice(idx + "proposal=".length).split("&")[0];
    if (!raw) return { ok: false, reason: "Missing proposal data in link." };
    const parsed = JSON.parse(base64UrlToUtf8(raw));
    if (
      !parsed || typeof parsed !== "object"
      || typeof parsed.id !== "string" || !SAFE_ID_RE.test(parsed.id)
      || typeof parsed.forListingId !== "string" || !SAFE_ID_RE.test(parsed.forListingId)
      || typeof parsed.meetingPlace !== "string" || typeof parsed.meetingTime !== "string"
      || (parsed.serviceTime !== undefined && typeof parsed.serviceTime !== "string")
      || !Array.isArray(parsed.legs) || typeof parsed.termsHash !== "string"
    ) {
      return { ok: false, reason: "Proposal link is incomplete or malformed." };
    }
    const { legs } = parsed;
    for (const [i, item] of legs.entries()) {
      if (!item || typeof item.listingId !== "string" || !SAFE_ID_RE.test(item.listingId)
        || typeof item.member !== "string" || typeof item.community !== "string"
        || typeof item.givesText !== "string") {
        return { ok: false, reason: "The invitation is missing part of the swap." };
      }
      // Old links already contain both sides. Check either format against the same full terms.
      if (!("receivesItemId" in item) && !("receivesText" in item)) {
        const previous = legs[(i - 1 + legs.length) % legs.length];
        item.receivesItemId = previous.givesItemId;
        item.receivesText = previous.givesText;
      }
    }
    const leg = legs.find(l => l.listingId === parsed.forListingId);
    if (!leg || typeof leg.receivesText !== "string") {
      return { ok: false, reason: "Invited member was not found in this proposal." };
    }
    const expected = await computeTermsHash(parsed);
    if (expected !== parsed.termsHash) {
      return { ok: false, reason: "Proposal link failed integrity check (terms were modified)." };
    }
    return { ok: true, payload: parsed, leg };
  } catch {
    return { ok: false, reason: "Proposal link could not be decoded." };
  }
}

export function buildConfirmReturnLink(hubOrigin, proposalId, listingId, termsHash, decision = "confirmed") {
  if (decision !== "confirmed" && decision !== "declined") throw new Error("Unknown response.");
  const cleanOrigin = String(hubOrigin || "https://kula-hub.pages.dev").replace(/\/$/, "");
  const code = `${proposalId}.${listingId}.${termsHash}${decision === "declined" ? ".decline" : ""}`;
  return { url: `${cleanOrigin}/#confirm=${code}`, code };
}

export function parseConfirmReturnCode(input) {
  let raw = String(input || "").trim();
  const idx = raw.indexOf("confirm=");
  if (idx >= 0) raw = raw.slice(idx + "confirm=".length).split("&")[0];
  raw = raw.replace(/^#/, "").trim();
  const parts = raw.split(".");
  const declined = parts.length === 4 && parts[3] === "decline";
  if (parts.length !== 3 && !declined) {
    return { ok: false, reason: "Paste the complete response code or return link from the member." };
  }
  const [proposalId, listingId, termsHash] = parts;
  if (!SAFE_ID_RE.test(proposalId) || !SAFE_ID_RE.test(listingId)) {
    return { ok: false, reason: "Invalid proposal or member id in confirmation code." };
  }
  if (!/^[a-f0-9]{12}$/.test(termsHash)) {
    return { ok: false, reason: "Invalid terms verification code format." };
  }
  return { ok: true, proposalId, listingId, termsHash, decision: declined ? "declined" : "confirmed" };
}

export function applyConfirmation(proposal, { proposalId, listingId, termsHash, decision = "confirmed", now = Date.now() }) {
  if (!proposal || proposal.id !== proposalId) {
    return { ok: false, reason: "This response belongs to a different proposal." };
  }
  if (proposal.termsHash !== termsHash) {
    return { ok: false, reason: "Terms code mismatch — link may be stale or modified." };
  }
  if (listingId === HUB_USER_ID) {
    return { ok: false, reason: "Organizer is already counted as confirmed." };
  }
  if (decision !== "confirmed" && decision !== "declined") {
    return { ok: false, reason: "Unknown response." };
  }
  const idx = proposal.members.findIndex(m => m.listingId === listingId);
  if (idx < 0) {
    return { ok: false, reason: `Member ${listingId} is not part of this proposal.` };
  }
  const current = proposal.members[idx];
  if (current.status === decision) {
    return { ok: true, proposal, changed: false };
  }
  if (proposal.members.every(m => m.status === "confirmed")) {
    return { ok: false, reason: "This swap is complete. Contact the group directly about any changes." };
  }
  if (current.status === "declined") {
    return { ok: false, reason: "This member already declined. Start a new proposal to invite them again." };
  }
  const nextMembers = proposal.members.slice();
  const member = { ...current, status: decision };
  if (decision === "confirmed") member.confirmedAt = now;
  else delete member.confirmedAt;
  nextMembers[idx] = member;
  return { ok: true, proposal: { ...proposal, members: nextMembers }, changed: true };
}

export function applyDecline(proposal, listingId) {
  if (!proposal) return { ok: false, reason: "No active proposal." };
  return applyConfirmation(proposal, {
    proposalId: proposal.id, listingId, termsHash: proposal.termsHash, decision: "declined",
  });
}

export function formatInviteMessage({ member, confirmUrl, proposal }) {
  const index = proposal.members.findIndex(m => m.listingId === member.listingId);
  const partner = offset => {
    const n = proposal.members.length;
    const other = proposal.members[(index + offset + n) % n];
    return other.listingId === HUB_USER_ID ? "the organizer" : other.member;
  };
  return [
    `Hi ${member.member}, would you join this ${proposal.members.length}-person swap?`,
    `You give to ${partner(1)} — ${member.gives.text}`,
    `You receive from ${partner(-1)} — ${member.receives.text}`,
    `Proposed item handoff — ${proposal.meetingPlace} · ${proposal.meetingTime}`,
    ...(proposal.serviceTime ? [`Separate repair visit — ${proposal.serviceTime}`] : []),
    "Review the terms, confirm or decline, then send your reply link or code here. Everyone needs to confirm.",
    ...(confirmUrl ? [confirmUrl] : []),
  ].join("\n");
}
