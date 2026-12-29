import { allCatalogOptions } from "./lib/catalog.js";

// Saved proposals use itemId where the live catalog uses tag.
const catalog = new Map(allCatalogOptions().map(option => [option.tag, option]));
const labels = new Map(Object.entries({
  monitor_24: "24″ monitor", monitor_ultrawide: "Wide monitor", bike_rack: "Bike rack",
  film_camera: "Film camera", tripod: "Tripod", soldering: "Soldering",
  stereo_amp_repair: "Amp repair", cordless_drill_repair: "Drill repair", bike_tuneup: "Bike tune-up",
  woodworking_router: "Trim router", socket_set: "Socket set", pressure_washer: "Power washer",
  stud_finder: "Stud finder", bookshelf_speakers: "Speakers", turntable: "Turntable",
  studio_headphones: "Headphones", espresso_machine: "Espresso maker", cast_iron: "Iron skillet",
  rice_cooker: "Rice cooker", stand_mixer: "Stand mixer", desk_lamp: "Desk lamp",
  standing_desk: "Desk riser", bookshelf: "Bookshelf", two_person_tent: "2-person tent",
  camp_stove: "Camp stove", sleeping_pad: "Sleeping pad", design_books: "Design books",
  cookbooks: "Cookbooks", board_games: "Board games",
}));

export function itemLabel(item) {
  const tag = item?.tag || item?.itemId;
  return labels.get(tag) || catalog.get(tag)?.tagLabel || item?.text || "Swap item";
}

const paths = new Map(Object.entries({
  monitor: "M4 3.5h16q2 0 2 2v9q0 2-2 2H4q-2 0-2-2v-9q0-2 2-2Zm-2 10h20m-12 3-.8 4m4.8-4 .8 4M7 20.5h10M6 9l2-2",
  bike: "M9 15.5a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm14 0a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM5 15.5l4-7h7l-4.5 7H5Zm6.5 0L7.7 6M5.5 6h4M19 15.5 15 4.5h3.5a1.5 1.5 0 0 1 .5 2.9",
  bike_rack: "M2 5h20M6 5 3 18h7v-7m8-6 3 13h-7v-7M4.5 11h5.5m9.5 0H14",
  camera: "M3.5 7h4L9 4h6l1.5 3h4q1.5 0 1.5 1.5v10q0 1.5-1.5 1.5h-17Q2 20 2 18.5v-10Q2 7 3.5 7ZM4 4.5h1.5M17 13a5 5 0 1 1-10 0 5 5 0 0 1 10 0Zm-7 0a2 2 0 0 1 2-2m7-1h.2",
  tripod: "M7 3h10v4H7zM12 7v14M5 21l7-11 7 11M14 8l6 3",
  repair: "M13 5a5.5 5.5 0 0 1 6-2.5L15.5 6 18 8.5l3.5-3.4a5.5 5.5 0 0 1-7.3 6.5L6 20a2 2 0 0 1-3-3l8.8-8.2A5.5 5.5 0 0 1 13 5ZM5 3v4M3 5h4m11 11v5m-2.5-2.5h5",
  soldering: "M10 10 17 3l4 4-7 7zM9 9l6 6m-4.5-3.5L6 16v2h2l4.5-4.5M6 18l-3 3M19 5l3-3M7 21h14M5 12c-4-4 3-4 0-8",
  tools: "M4 8h16q2 0 2 2v9H2v-9q0-2 2-2Zm4 0V5h8v3M2 12h20m-15-1v3m10-3v3",
  woodworking_router: "M8 3h8l1 4v5H7V7l1-4ZM7 7h10m-7 2.5h4M6 12v6m12-6v6M4 18h16v2H4zM6 13H3v-3h2m13 3h3v-3h-2M12 12v4",
  socket_set: "M12 2 21 7v10l-9 5-9-5V7l9-5Zm4 10a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
  audio: "M3 15v-3a9 9 0 1 1 18 0v3M3 13l3-1h2v8H6l-3-1v-6Zm18 0-3-1h-2v8h2l3-1v-6Z",
  bookshelf_speakers: "M5 3h14v18H5zM16 14a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM11 6.5h2",
  turntable: "M2 4h20v16H2zM15 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0ZM10 12h.1M19 7v6l-2 3",
  kitchen: "M3 3h18v5H3zM5 8v12m14-12v12M3 20h18m-7-15h2M9 8v3h5V8m-2 6h-4v2a4 4 0 0 0 8 0v-2h-4",
  cast_iron: "M16 14a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2-5 6-6 2 2-6 6",
  rice_cooker: "M3 9h18v6q0 5-5 5H8q-5 0-5-5zM4 9q0-5 8-5t8 5M10 13h4M11 2h2",
  stand_mixer: "M3 21h18M4 21V8q0-5 5-5h9q3 0 3 5H8v13M16 8v5m-5 1h10a5 5 0 0 1-10 0Z",
  furniture: "M2 6h20v3H2zM5 9v10M19 9v10M5 13h14",
  desk_lamp: "M3 21h11M9 21l-5-9 7-7M10 4l2-2 6 3-5 5zM14 11l5-5 3 8z",
  bookshelf: "M4 3h16v18H4zM4 12h16M8 6v6m3-5v5m3.5-5 2 5M8 16h7m-7 2.5h7",
  outdoors: "M1.5 19 10 5h4l8.5 14h-21ZM10 5l7.5 14m-12 0 4-7 4 7M10 5 8.5 2.5",
  camp_stove: "M2 12h20v7H2zm2-3h6m4 0h6m-13 3V9m10 3V9M6 15.5h2m8 0h2M4 19v2m16-2v2M7 6l1-3m8 3 1-3",
  sleeping_pad: "M2 16a4 4 0 1 1 4 4h12a4 4 0 0 0 0-8H6m-4 4a4 4 0 0 0 4 4m0-4h.2M12 12v8",
  books: "M12 6c-4-2-6-2-10-2v14c4 0 6 0 10 2 4-2 6-2 10-2V4c-4 0-6 0-10 2Zm0 0v14",
  board_games: "M3 3h18v18H3zM8 8h.1M16 8h.1M8 16h.1M16 16h.1M12 12h.1",
  custom: "M12 2 22 7v10l-10 5-10-5V7l10-5ZM2 7l10 5 10-5M12 12v10M7 4.5l10 5",
}));

export function itemIcon(item, size = 24) {
  const tag = item?.tag || item?.itemId;
  const category = typeof item === "string" ? item : item?.category || catalog.get(tag)?.category;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const path = document.createElementNS(svg.namespaceURI, "path");
  svg.setAttribute("class", "kula-item-icon");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", size);
  svg.setAttribute("height", size);
  path.setAttribute("d", paths.get(tag) || paths.get(category) || paths.get("custom"));
  path.setAttribute("fill", "none");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", size > 28 ? 1.35 : 1.6);
  path.setAttribute("stroke-linecap", "round");
  path.setAttribute("stroke-linejoin", "round");
  svg.append(path);
  return svg;
}
