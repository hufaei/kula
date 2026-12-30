// Optional shape check only. The Python step finds paths on the original multi-item lists.
// This test reconstructs one exact single-item ring at a time. It cannot test availability.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
const { findRings, makeYouListing } = await import(pathToFileURL(path.join(process.argv[2], 'shared/ring-engine.js')));
const routes = JSON.parse(readFileSync(0, 'utf8'));
const item = id => ({ category:'example', tag:String(id), text:String(id) });
for (const goods of routes) {
  const n = goods.length;
  const [organizer, ...others] = goods.map((value,i) => ({
    id:'node-' + i, member:'member-' + i, community:'sample',
    offer:item(value), want:item(goods[(i+n-1)%n]), concessions:[]
  }));
  const args = { youListing: makeYouListing(organizer), communityListings:others, today:'2026-12-30' };
  const result = findRings(args);
  assert.equal(result.activeRing.nodes.length,n);
  assert(result.activeRing.edges.every(e => e.status === 'exact'));
  if (n>2) assert.equal(findRings({...args,maxCycleLen:n-1}).activeRing, null);
}
console.error('Single-route structural checks passed:', routes.length);
