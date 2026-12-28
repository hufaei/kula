// Page-local community actions (availability: "local-only").
import { registerCommunityActions } from "./lib/community-actions.js";

export function registerActions(actions) {
  registerCommunityActions(actions, {
    community: "tool_library",
    listingsUrl: new URL("./listings.json", import.meta.url).href,
    availability: "local-only",
  });
}
