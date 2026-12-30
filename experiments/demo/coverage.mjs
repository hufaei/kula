// Run at the root of the Kula checkout or downloaded experiment package with Node 22+.
// node experiments/demo/coverage.mjs > coverage.csv
// This measures route availability on the fictional boards. No model calls or approvals.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
const { allCatalogOptions } = await import(pathToFileURL('shared/catalog.js'));
const { findRings, makeYouListing } = await import(pathToFileURL('shared/ring-engine.js'));
const boards = ['maple', 'riverside', 'fixit', 'tool-library'].map(dir => {
  const board = JSON.parse(fs.readFileSync('sites/' + dir + '/listings.json', 'utf8'));
  return board.listings.map(row => ({ ...row, community:board.community, communityOrigin:board.origin }));
});
const all = boards.flat();
const asOf = '2026-12-30';
const items = allCatalogOptions().map(({category,tag,tagLabel}) => ({category,tag,text:tagLabel}));
const stats = {catalog: items.length, listings: all.length, pairs:0, direct:0, anySingleBoard:0, allBoards:0, needsChecksOnly:0, noRoute:0};
const csv = row => console.log(row.map(value => '"' + String(value).replaceAll('"','""') + '"').join(','));
csv(['Offer','Want','Direct across all boards (2 people)','Any single board (2 to 4 people)','All boards (2 to 4 people)','Best route status','People in best or provisional route','Listings in order after organizer','Checks needed','As of UTC','Public meetup only']);
for (const offer of items) for (const want of items) {
  if (offer === want) continue;
  const youListing = makeYouListing({offer,want,rules:{publicSpotOnly:true}});
  const search = (communityListings, maxCycleLen=4) => findRings({youListing, communityListings, maxCycleLen, today:asOf});
  const direct = Boolean(search(all,2).activeRing);
  const single = boards.some(board => search(board).activeRing);
  const result = search(all);
  const available = Boolean(result.activeRing);
  const provisional = Boolean(result.candidateRing);
  const route = result.activeRing ?? result.candidateRing;
  assert(!direct || single);
  assert(!single || available);
  assert(!available || result.activeRing.edges.every(edge=>edge.status==='exact'));
  assert(!available || (result.rings.some(r=>r.nodes.length===2) === direct));
  assert(!available || (result.rings.some(r=>r.communityKeys.length===1) === single));
  stats.pairs++;
  stats.direct += Number(direct);
  stats.anySingleBoard += Number(single);
  if(available) stats.allBoards++;
  else if(provisional) stats.needsChecksOnly++;
  else stats.noRoute++;
  csv([offer.text,want.text,+direct,+single,+available,available?'exact':provisional?'pending checks':'no route',route?.nodes.length??'',route?.nodes.slice(1).map(n=>n.id).join(' -> ')??'',route?result.gaps.length:'',asOf,1]);
}
console.error(JSON.stringify(stats));
