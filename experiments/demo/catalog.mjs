// Fixed inputs for all the fictional board experiments.
import { readFileSync } from "node:fs";
import { allCatalogOptions, COMMUNITY_META } from "../../shared/catalog.js";

export const asOf = "2026-12-30";
export const items = allCatalogOptions().map(({ category, tag, tagLabel }) => ({ category, tag, text: tagLabel }));
export const boards = Object.values(COMMUNITY_META).map(({ dir }) => {
  const board = JSON.parse(readFileSync(new URL("../../sites/" + dir + "/listings.json", import.meta.url)));
  return board.listings.map(row => ({ ...row, community: board.community, communityOrigin: board.origin }));
});
export const all = boards.flat();
