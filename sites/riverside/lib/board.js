import { drawItem } from "./pixel-items.js";
import { CATEGORIES, HANDOFF_MODES, isValidCategoryTag, labelForTag } from "./catalog.js";
import { createCommunityHandlers } from "./community-actions.js";

// Some catalog labels describe a specific model or bundle. Members' actual terms vary.
const shortNames = {
  bike_rack: "Rear bike rack", bike_tuneup: "Bike tune-up", board_games: "Board games",
  bookshelf: "Bookshelf", bookshelf_speakers: "Speakers", camp_stove: "Camp stove",
  cast_iron: "Cast iron skillet", cookbooks: "Cookbooks", design_books: "Design books",
  desk_lamp: "Desk lamp", rice_cooker: "Rice cooker", sleeping_pad: "Sleeping pad",
  stand_mixer: "Stand mixer", stud_finder: "Stud finder & level", tripod: "Tripod",
  two_person_tent: "Two-person tent", woodworking_router: "Woodworking router",
};

const offerTypes = {
  bike: "Bikes", books: "Books, games", camera: "Cameras", kitchen: "Kitchen",
  audio: "Audio", outdoors: "Outdoors", furniture: "Furniture", monitor: "Monitors",
  tools: "Tools", repair: "Repairs",
};

function title({ tag, category }) {
  if (Object.hasOwn(shortNames, tag)) return shortNames[tag];
  if (isValidCategoryTag(category, tag)) return labelForTag(category, tag);
  return String(tag || category || "Other").replaceAll("_", " ");
}

const list = document.querySelector("#board-list");
const count = document.querySelector("#board-count");
const query = document.querySelector("#board-search");
const category = document.querySelector("#board-category");
const empty = document.querySelector("#board-empty");
const template = document.querySelector("#listing");

function makeListing(item, index) {
  const row = template.content.firstElementChild.cloneNode(true);
  const { member, id, offer, want, handoff, concessions, contact_channel } = item;
  const fields = {
    id, member, title: title(offer), request: title(want),
    offer: offer.text, want: want.text, contact: contact_channel,
    handoff: handoff === HANDOFF_MODES.DOORSTEP ? "Doorstep pickup"
      : handoff === HANDOFF_MODES.PUBLIC_SPOT ? "Public spot" : "Ask about pickup",
    note: concessions?.map(c => c.text).join(" "),
  };
  for (const el of row.querySelectorAll("[data-field]")) {
    const value = fields[el.dataset.field];
    if (value) el.textContent = value;
    else el.hidden = true;
  }
  drawItem(row.querySelector(".object-icon path"), offer.tag, offer.category);
  const details = row.querySelector("details");
  if (details) details.open = index === 0 && !list.hasAttribute("data-tiles");
  list.append(row);
  const text = Object.values(fields).join(" ").toLowerCase();
  return { row, text, category: offer.category };
}

async function load() {
  list.setAttribute("aria-busy", "true");
  count.textContent = "Loading…";
  try {
    const board = createCommunityHandlers({
      community: list.dataset.community,
      listingsUrl: new URL("../listings.json", import.meta.url),
    });
    const response = await board.listOpenOffers();
    const rows = response.sly_data[board.offersKey].map(makeListing);
    if (!rows.length) {
      count.textContent = "No open listings";
      return;
    }
    for (const { id, label } of CATEGORIES) {
      if (rows.some(row => row.category === id)) category.add(new Option(offerTypes[id] || label, id));
    }
    function filter() {
      const words = query.value.toLowerCase().trim().split(/\s+/);
      let found = 0;
      for (const entry of rows) {
        const match = (!category.value || category.value === entry.category)
          && words.every(word => entry.text.includes(word));
        entry.row.hidden = !match;
        if (match) found++;
      }
      count.textContent = found === rows.length ? `${found} open` : `${found} of ${rows.length}`;
      empty.hidden = found > 0;
      if (found === 1) {
        const detail = list.querySelector("li:not([hidden]) details");
        if (detail) detail.open = true;
      }
    }
    query.disabled = false;
    category.disabled = false;
    query.addEventListener("input", filter);
    category.addEventListener("change", filter);
    empty.querySelector("button").addEventListener("click", () => {
      query.value = category.value = "";
      filter();
      query.focus();
    });
    filter();
  } catch {
    list.replaceChildren();
    count.textContent = "Listings unavailable. ";
    const retry = document.createElement("button");
    retry.type = "button";
    retry.textContent = "Try again";
    retry.addEventListener("click", load);
    count.append(retry);
  } finally {
    list.removeAttribute("aria-busy");
  }
}

load();
