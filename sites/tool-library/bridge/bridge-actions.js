// Cross-origin bridge actions shared with Kula Hub and other open agentic sites.
// To restrict access to Kula Hub only, set CALLERS to ["https://kula-hub.pages.dev"].
import { registerCommunityActions } from "../lib/community-actions.js";

const CALLERS = ["*"];

export function registerActions(actions) {
  registerCommunityActions(actions, {
    community: "tool_library",
    listingsUrl: new URL("../listings.json", import.meta.url).href,
    availability: "bridge",
    callerOrigins: CALLERS,
  });
}
