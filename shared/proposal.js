// Canonical swap proposal payload, short SHA-256 termsHash, UTF-8 fragment codec, and confirm parser.
const HUB_USER_ID = "you";
const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,48}$/;

const PHRASE_WORDS_A = ["amber", "cedar", "copper", "harbor", "linden", "maple", "meadow", "pebble", "river", "saffron", "silver", "willow", "clover", "cobalt", "acorn", "breeze"];
const PHRASE_WORDS_B = ["kettle", "lantern", "compass", "bench", "bridge", "basket", "journal", "ribbon", "ticket", "anchor", "feather", "satchel", "beacon", "mirror", "button", "sprout"];
const PHRASE_WORDS_C = ["plaza", "corner", "market", "garden", "courtyard", "library", "station", "terrace", "landing", "porch", "walkway", "commons", "arbor", "hollow", "overlook", "square"];

function clampWords(str, max) {
  const clean = String(str || "").replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const slice = clean.slice(0, Math.max(0, max - 3));
  const lastSpace = slice.lastIndexOf(" ");
  const cut = lastSpace > max * 0.6 ? slice.slice(0, lastSpace) : slice;
  return cut.replace(/[,;:\s-]+$/, "") + "...";
}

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

export function deriveMeetingDefaults(cycle) {
  const policyEdge = (cycle?.edges || []).find(e => e.kind === "policy_gap" && e.prescreen);
  const combined = `${policyEdge?.prescreen?.terms || ""} ${policyEdge?.prescreen?.clause_text || ""}`;
  if (/sunday|front steps/i.test(combined)) {
    return { meetingPlace: "Library Front Steps", meetingTime: "Sunday Swap Meetup, 2:00 PM" };
  }
  return { meetingPlace: "Campus Library Plaza", meetingTime: "Saturday Swap Day, 2:00 PM" };
}

async function computeTermsHash({ id, meetingPlace, meetingTime, legs }) {
  const canonical = canonicalStringify({ id, meetingPlace, meetingTime, legs });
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
  const place = clampWords(meetingPlace || defaults.meetingPlace, 80);
  const time = clampWords(meetingTime || defaults.meetingTime, 80);
  const proposalId = id || `kula-${createdAt.toString(36).slice(-6)}`;

  const n = cycle.nodes.length;
  const canonicalLegs = [];
  const members = [];

  for (let i = 0; i < n; i++) {
    const node = cycle.nodes[i];
    const outEdge = cycle.edges[i];
    const inEdge = cycle.edges[(i - 1 + n) % n];
    const giverNode = cycle.nodes[(i - 1 + n) % n];

    const givesItemId = node.offer?.tag || node.id;
    const receivesItemId = giverNode.offer?.tag || giverNode.id;
    const givesText = clampWords(node.offer?.text || givesItemId, 110);
    const receivesText = clampWords(giverNode.offer?.text || receivesItemId, 110);

    const notes = [];
    if (outEdge?.prescreen?.terms) notes.push(`Handoff/terms: ${outEdge.prescreen.terms}`);
    if (inEdge?.prescreen?.terms) notes.push(`Incoming terms: ${inEdge.prescreen.terms}`);
    const termsSummary = clampWords(notes.join(" | ") || "Standard public swap, as-is.", 120);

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

  const termsHash = await computeTermsHash({ id: proposalId, meetingPlace: place, meetingTime: time, legs: canonicalLegs });
  const pickupPhrase = phraseFromHash(termsHash);

  return {
    id: proposalId,
    createdAt,
    meetingPlace: place,
    meetingTime: time,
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
    legs: proposal.canonicalLegs,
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
      || !Array.isArray(parsed.legs) || typeof parsed.termsHash !== "string"
    ) {
      return { ok: false, reason: "Proposal link is incomplete or malformed." };
    }
    const leg = parsed.legs.find(l => l && l.listingId === parsed.forListingId);
    if (!leg || typeof leg.givesText !== "string" || typeof leg.receivesText !== "string") {
      return { ok: false, reason: "Invited member was not found in this proposal." };
    }
    const expected = await computeTermsHash({
      id: parsed.id,
      meetingPlace: parsed.meetingPlace,
      meetingTime: parsed.meetingTime,
      legs: parsed.legs,
    });
    if (expected !== parsed.termsHash) {
      return { ok: false, reason: "Proposal link failed integrity check (terms were modified)." };
    }
    return { ok: true, payload: parsed, leg };
  } catch {
    return { ok: false, reason: "Proposal link could not be decoded." };
  }
}

export function buildConfirmReturnLink(hubOrigin, proposalId, listingId, termsHash) {
  const cleanOrigin = String(hubOrigin || "https://kula-hub.pages.dev").replace(/\/$/, "");
  const code = `${proposalId}.${listingId}.${termsHash}`;
  return { url: `${cleanOrigin}/#confirm=${code}`, code };
}

export function parseConfirmReturnCode(input) {
  let raw = String(input || "").trim();
  const idx = raw.indexOf("confirm=");
  if (idx >= 0) raw = raw.slice(idx + "confirm=".length).split("&")[0];
  raw = raw.replace(/^#/, "").trim();
  const parts = raw.split(".");
  if (parts.length !== 3 || parts.some(p => !p)) {
    return { ok: false, reason: "Confirmation code must have format <proposalId>.<listingId>.<termsHash>." };
  }
  const [proposalId, listingId, termsHash] = parts;
  if (!SAFE_ID_RE.test(proposalId) || !SAFE_ID_RE.test(listingId)) {
    return { ok: false, reason: "Invalid proposal or member id in confirmation code." };
  }
  if (!/^[a-f0-9]{12}$/.test(termsHash)) {
    return { ok: false, reason: "Invalid terms verification code format." };
  }
  return { ok: true, proposalId, listingId, termsHash };
}

export function applyConfirmation(proposal, { proposalId, listingId, termsHash, now = Date.now() }) {
  if (!proposal || proposal.id !== proposalId) {
    return { ok: false, reason: "Confirmation does not match this proposal." };
  }
  if (proposal.termsHash !== termsHash) {
    return { ok: false, reason: "Terms code mismatch — link may be stale or modified." };
  }
  if (listingId === HUB_USER_ID) {
    return { ok: false, reason: "Organizer is already counted as confirmed." };
  }
  const idx = proposal.members.findIndex(m => m.listingId === listingId);
  if (idx < 0) {
    return { ok: false, reason: `Member ${listingId} is not part of this proposal.` };
  }
  const current = proposal.members[idx];
  if (current.status === "confirmed") {
    return { ok: true, proposal, changed: false };
  }
  const nextMembers = proposal.members.map((m, i) =>
    i === idx ? { ...m, status: "confirmed", confirmedAt: now } : m
  );
  return { ok: true, proposal: { ...proposal, members: nextMembers }, changed: true };
}

export function applyDecline(proposal, listingId) {
  if (!proposal) return { ok: false, reason: "No active proposal." };
  if (listingId === HUB_USER_ID) return { ok: false, reason: "Cannot decline organizer." };
  const idx = proposal.members.findIndex(m => m.listingId === listingId);
  if (idx < 0) return { ok: false, reason: `Member ${listingId} is not part of this proposal.` };
  const nextMembers = proposal.members.map((m, i) =>
    i === idx ? { ...m, status: "declined" } : m
  );
  return { ok: true, proposal: { ...proposal, members: nextMembers } };
}

export function formatInviteMessage({ member, confirmUrl, proposal }) {
  return [
    `Hi ${member.member} — a multi-party swap ring matched your listing.`,
    `You give: ${member.gives.text}`,
    `You receive: ${member.receives.text}`,
    `Proposed meetup: ${proposal.meetingPlace} (${proposal.meetingTime}).`,
    `Pre-screen passed only — nothing is final until everyone confirms here: ${confirmUrl}`,
  ].join("\n");
}
