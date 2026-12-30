import { labelForTag } from "../lib/catalog.js";
import { findRings, makeYouListing } from "../lib/ring-engine.js";

// The published decline CSV only covers exact public-meetup queries.
// For other samples, simulate one refusal at a time on a separate first
// candidate without borrowing any checks, previous replies or live data.
export function swapQuery(queries, swap, recording) {
  if (!swap) return null;
  const offer = labelForTag(swap.offer.category, swap.offer.tag);
  const want = labelForTag(swap.want.category, swap.want.tag);
  if (swap.rules.publicSpotOnly) {
    const exact = queries.find(q => q.offer === offer && q.want === want);
    if (exact) return exact;
  }
  const communityListings = Object.entries(recording.listings).flatMap(([key, listings]) =>
    listings.map(row => ({ ...row, community: key.slice("offers_".length) })));
  const youListing = makeYouListing(swap);
  const search = excludedIds => findRings({ youListing, communityListings, today: recording.asOf, excludedIds });
  const first = search([]);
  const route = first.activeRing || first.candidateRing;
  const cases = (route?.nodes.slice(1) || []).map(({ id, member }) => {
    const { activeRing, candidateRing, gaps } = search([id]);
    return { id, name: member, status: activeRing ? "exact" : candidateRing ? "needsChecks" : "none",
      checks: gaps.length, alternative: (activeRing || candidateRing)?.nodes.slice(1).map(n => n.id) || [] };
  });
  return { offer, want, cases, simulated: true };
}
