import { drawItem } from "./lib/pixel-items.js";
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

export function itemLabel(item, recipient) {
  const tag = item?.tag || item?.itemId;
  if (tag === "soldering") {
    const request = recipient?.want?.tag || recipient?.wantTag;
    if (request === "cordless_drill_repair" || (item.itemId && /\bcordless drill\b/i.test(item.text))) return "Drill check";
    if (request === "stereo_amp_repair" || (item.itemId && /\bstereo amplifier\b/i.test(item.text))) return "Amp check";
  }
  return labels.get(tag) || catalog.get(tag)?.tagLabel || item?.text || "Swap item";
}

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
  drawItem(path, tag, category);
  svg.append(path);
  return svg;
}
