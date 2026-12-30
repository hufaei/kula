// Only the Hub may call these actions through the bridge. Listings remain public.
import { registerCommunityActions } from "../lib/community-actions.js";

const CALLERS = ["https://kula-hub.pages.dev"];

export function registerActions(actions) {
  registerCommunityActions(actions, {
    community: "community",
    listingsUrl: new URL("../listings.json", import.meta.url).href,
    availability: "bridge",
    callerOrigins: CALLERS,
  });
}
