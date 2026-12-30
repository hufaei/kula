// node experiments/demo/one-decline.mjs > one-decline.csv
// Vary one invitee at a time on the first exact route. A query with three
// invitees counts three times per refusal and once per query.
import assert from "node:assert/strict";
import { asOf, items, all } from "./catalog.mjs";
import { findRings, makeYouListing } from "../../shared/ring-engine.js";

const perRefusal = { exact: 0, needsChecks: 0, none: 0 };
const perQuery = { allExact: 0, someExact: 0, noExact: 0, noRouteForAny: 0, allAtLeastProvisional: 0 };
let queries = 0, initialExact = 0;
const csv = row => console.log(row.map(value => '"' + String(value).replaceAll('"', '""') + '"').join(","));
const members = ring => ring?.nodes.slice(1).map(n => n.id) ?? [];
csv(["offer", "want", "initial_route_ids", "excluded_listing", "excluded_member",
  "alternative_status", "alternative_route_ids", "open_checks", "as_of", "public_meetup_only"]);

// Each fictional member has just one listing. A listing exclusion removes the member.
assert.equal(new Set(all.map(row => row.member)).size, all.length);
for (const offer of items) for (const want of items) {
  if (offer === want) continue;
  queries++;
  const youListing = makeYouListing({ offer, want, rules: { publicSpotOnly: true } });
  const search = excludedIds => findRings({ youListing, communityListings: all, today: asOf, excludedIds });
  const { activeRing, rings } = search([]);
  if (!activeRing) continue;
  initialExact++;
  const statuses = activeRing.nodes.slice(1).map(member => {
    const { activeRing: replacement, candidateRing, gaps } = search([member.id]);
    const alternative = replacement ?? candidateRing;
    assert(!members(alternative).includes(member.id));
    assert.equal(!!replacement, rings.some(r => !members(r).includes(member.id)));
    const status = replacement ? "exact" : candidateRing ? "needsChecks" : "none";
    perRefusal[status]++;
    csv([offer.text, want.text, members(activeRing).join(" -> "), member.id, member.member,
      status, members(alternative).join(" -> "), gaps.length, asOf, true]);
    return status;
  });
  if (statuses.every(s => s === "exact")) perQuery.allExact++;
  else if (statuses.includes("exact")) perQuery.someExact++;
  else perQuery.noExact++;
  if (statuses.every(s => s === "none")) perQuery.noRouteForAny++;
  if (!statuses.includes("none")) perQuery.allAtLeastProvisional++;
}
assert.equal(perQuery.allExact + perQuery.someExact + perQuery.noExact, initialExact);
console.error(JSON.stringify({ queries, initialExact, perQuery, perRefusal }, null, 2));
