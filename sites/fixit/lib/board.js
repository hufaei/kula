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

const paths = {
  bike: "M10 16a4 4 0 1 1-8 0 4 4 0 1 1 8 0Zm12 0a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM6 16l4-8h6l-4 8H6Zm6 0L9 5M7 5h4m3-1h3l1 12",
  camera: "M2 9q0-2 2-2h3l2-3h6l2 3h3q2 0 2 2v9q0 2-2 2H4q-2 0-2-2ZM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0Zm2-3h1",
  repair: "M14 3a6 6 0 0 0-5 8l-6 6a2.83 2.83 0 1 0 4 4l6-6a6 6 0 0 0 8-7l-4 4-4-1-1-4 4-4ZM5 19h.1",
  tools: "M2 9q0-2 2-2h16q2 0 2 2v9q0 2-2 2H4q-2 0-2-2ZM8 7V4h8v3M2 12h20M7 11v3m10-3v3",
  audio: "M6 2.5h12q1 0 1 1v17q0 1-1 1H6q-1 0-1-1v-17q0-1 1-1Zm10 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM13.5 7a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0Z",
  kitchen: "M4 10h16v7q0 3-3 3H7q-3 0-3-3ZM2 10h20M5 7q7-4.5 14 0M11 3h2",
  furniture: "M3 20V10h18v10M2 10h20M6 10V5h12v5M3 15h7v-5M6 12.5h1",
  books: "M3 4h5v16H3ZM8 4h5v16H8ZM13 5l4-1 4 15-4 1zM3 8h5m0 9h5m4-1 3-1",
  outdoors: "M2 20 13 3M22 20 11 3M2 20h20M8 20l4-7 4 7M4 5h3M5.5 3.5v3",
  monitor: "M4 4h16q2 0 2 2v9q0 2-2 2H4q-2 0-2-2V6q0-2 2-2Zm8 13v4m-4 0h8M2 13h20",
  tripod: "M6 4h12v6H6zM12 10v11m0-11L5 21m7-11 7 11M8 2h3",
  desk_lamp: "M5 21h10M9 21 4 12l8-7m-1 4 5-5 4 4 1 6-10-5Zm5 5-2 3m6-1v3m-9-7-3 2",
  turntable: "M2 4h20v16H2ZM15 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0Zm-5 0h.1M19 8v6l-2 2",
  soldering: "m4 20 4-4m-1-1 5-5m-3 7 5-5M5 13l6 6m0-10 6-6a2.8 2.8 0 0 1 4 4l-6 6Zm7-1-2-2M2 8q-1-2 1-3t1-3m2 6q-1-2 1-3",
  woodworking_router: "M7 17V5q0-2 2-2h6q2 0 2 2v12M7 8h10M4 20v-3h16v3M10 20h4m-2-3v5M7 11H3q-2 2 0 3h4m10-3h4q2 2 0 3h-4",
  socket_set: "M4 8V6l4-2 4 2v4l-4 2-4-2Zm5 5v6a1 1 0 0 1-2 0v-6M15 10h6v9h-6Zm0 5h6m-3-5V7M8 8h.1",
  pressure_washer: "M5 17V8h8v9M7 8V3h5v5M7 19a2 2 0 1 1-4 0 2 2 0 1 1 4 0Zm8 0a2 2 0 1 1-4 0 2 2 0 1 1 4 0Zm-8 0h4m2-8q4 0 4 5v2q4 0 2-9m-2-2 4-4m-1 5-3-3M8 12h2",
  stud_finder: "M3 4h8v4l-1 2v9H4v-9L3 8ZM5 7h4m-2 5v2m8-11h6v18h-6ZM18 6v2m0 8v2m-3-6h6",
  bookshelf: "M4 21V3h16v18M4 11h16M4 19h16M8 7v4m3-6v6m4-5 2 5M8 15h6",
  board_games: "M3 3h12v12H3Zm4 4h.1M11 11h.1M15 8h6v13H8v-6m9 2h.1",
  cast_iron: "M15 15a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0Zm-2-5 7-8 2 2-8 7M5 15a3 3 0 0 0 3 3",
  other: "m3 7 9-5 9 5v10l-9 5-9-5ZM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5v4",
};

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
  const icon = Object.hasOwn(paths, offer.tag) ? offer.tag : offer.category;
  row.querySelector(".object-icon path").setAttribute("d", Object.hasOwn(paths, icon) ? paths[icon] : paths.other);
  const details = row.querySelector("details");
  if (details) details.open = index === 0;
  list.append(row);
  const text = Object.values(fields).join(" ").toLowerCase();
  return { row, text, category: offer.category };
}

async function load() {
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
  }
}

load();
