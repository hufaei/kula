// Domain-agnostic swap catalog, handoff enums, community metadata, and Hub presets.
export const HUB_USER_ID = "you";
export const PRESCREEN_VERDICTS = ["pass", "fail", "clarify"];

export const HANDOFF_MODES = {
  DOORSTEP: "doorstep_pickup",
  PUBLIC_SPOT: "public_spot",
};

export const COMMUNITY_META = {
  maple: {
    key: "maple",
    dir: "maple",
    name: "Maple Hall Move-Out Board",
    shortName: "Maple Hall",
    subtitle: "North Campus Move-Out Board",
    origin: "https://kula-maple-hall.pages.dev",
    networkName: "maple_swap_desk",
    networkUrl: "https://kula-maple-hall.pages.dev/maple_swap_desk",
    color: "#B45309",
    soft: "#FEF3C7",
    paper: "#FFFBF2",
  },
  riverside: {
    key: "riverside",
    dir: "riverside",
    name: "Riverside Exchange",
    shortName: "Riverside",
    subtitle: "Riverside Neighbors Mutual Aid",
    origin: "https://kula-riverside.pages.dev",
    networkName: "riverside_swap_desk",
    networkUrl: "https://kula-riverside.pages.dev/riverside_swap_desk",
    color: "#0369A1",
    soft: "#E0F2FE",
    paper: "#F4F9FC",
  },
  fixit: {
    key: "fixit",
    dir: "fixit",
    name: "Fixit Cafe Repair Volunteers",
    shortName: "Fixit Cafe",
    subtitle: "Saturday Repair Clinic",
    origin: "https://kula-fixit-cafe.pages.dev",
    networkName: "fixit_swap_desk",
    networkUrl: "https://kula-fixit-cafe.pages.dev/fixit_swap_desk",
    color: "#15803D",
    soft: "#DCFCE7",
    paper: "#F5F9F4",
  },
  tool_library: {
    key: "tool_library",
    dir: "tool-library",
    name: "Oak Street Tool Library",
    shortName: "Tool Library",
    subtitle: "Oak Street Lending Shelf",
    origin: "https://kula-tool-library.pages.dev",
    networkName: "tool_library_swap_desk",
    networkUrl: "https://kula-tool-library.pages.dev/tool_library_swap_desk",
    color: "#4338CA",
    soft: "#E0E7FF",
    paper: "#F6F6FB",
  },
};

export const COMMUNITY_KEYS = Object.keys(COMMUNITY_META);

export const CATEGORIES = [
  {
    id: "monitor",
    label: "Monitors & Displays",
    tags: [
      { id: "monitor_24", label: "24-inch desktop monitor" },
      { id: "monitor_ultrawide", label: "Ultrawide desk monitor" },
    ],
  },
  {
    id: "bike",
    label: "Bikes & Commuting",
    tags: [
      { id: "commuter_bike", label: "Commuter bike" },
      { id: "folding_bike", label: "Folding bike" },
      { id: "bike_rack", label: "Rear bike rack & panniers" },
    ],
  },
  {
    id: "camera",
    label: "Cameras & Photo",
    tags: [
      { id: "film_camera", label: "35mm film camera" },
      { id: "instant_camera", label: "Instant camera" },
      { id: "tripod", label: "Compact tripod" },
    ],
  },
  {
    id: "repair",
    label: "Repair & Skills",
    tags: [
      { id: "soldering", label: "Electronics soldering" },
      { id: "stereo_amp_repair", label: "Vintage stereo amp repair" },
      { id: "cordless_drill_repair", label: "Cordless drill fix" },
      { id: "bike_tuneup", label: "Bike brake & gear tune-up" },
    ],
  },
  {
    id: "tools",
    label: "Tools & Workshop",
    tags: [
      { id: "woodworking_router", label: "Compact woodworking router" },
      { id: "socket_set", label: "Metric socket wrench set" },
      { id: "pressure_washer", label: "Electric pressure washer" },
      { id: "stud_finder", label: "Digital stud finder & level" },
    ],
  },
  {
    id: "audio",
    label: "Audio & Hi-Fi",
    tags: [
      { id: "bookshelf_speakers", label: "Bookshelf speakers" },
      { id: "turntable", label: "Belt-drive turntable" },
      { id: "studio_headphones", label: "Wired studio headphones" },
    ],
  },
  {
    id: "kitchen",
    label: "Kitchen & Coffee",
    tags: [
      { id: "espresso_machine", label: "Manual espresso maker" },
      { id: "cast_iron", label: "12-inch cast iron skillet" },
      { id: "rice_cooker", label: "Small rice cooker" },
      { id: "stand_mixer", label: "Countertop stand mixer" },
    ],
  },
  {
    id: "furniture",
    label: "Dorm & Home",
    tags: [
      { id: "desk_lamp", label: "Articulated desk lamp" },
      { id: "standing_desk", label: "Standing desk converter" },
      { id: "bookshelf", label: "Narrow pine bookshelf" },
    ],
  },
  {
    id: "outdoors",
    label: "Camping & Outdoors",
    tags: [
      { id: "two_person_tent", label: "2-person backpacking tent" },
      { id: "camp_stove", label: "Two-burner camp stove" },
      { id: "sleeping_pad", label: "Insulated sleeping pad" },
    ],
  },
  {
    id: "books",
    label: "Books & Games",
    tags: [
      { id: "design_books", label: "Design book bundle" },
      { id: "cookbooks", label: "Cookbook stack" },
      { id: "board_games", label: "Strategy board games" },
    ],
  },
];

export const HUB_PRESETS = [
  {
    id: "monitor-for-bike",
    label: "24-inch monitor → Commuter bike",
    story: "Moving out next week: nobody in your dorm wants a 24-inch monitor, and the student with a bike wants a film camera.",
    offer: {
      category: "monitor",
      tag: "monitor_24",
      text: "24-inch desktop monitor with HDMI cable, clean screen.",
    },
    want: {
      category: "bike",
      tag: "commuter_bike",
      text: "Reliable commuter bike for riding to work in my new city.",
    },
    rules: { publicSpotOnly: true },
  },
  {
    id: "tent-for-espresso",
    label: "2-person tent → Espresso maker",
    story: "Instant 3-party exact match across Maple Hall and Riverside with no extra pre-screen needed.",
    offer: {
      category: "outdoors",
      tag: "two_person_tent",
      text: "2-person backpacking tent, used twice, all stakes included.",
    },
    want: {
      category: "kitchen",
      tag: "espresso_machine",
      text: "Compact manual espresso maker for a small apartment kitchen.",
    },
    rules: { publicSpotOnly: true },
  },
  {
    id: "headphones-for-turntable",
    label: "Studio headphones → Turntable",
    story: "3-party ring across Oak Street Tool Library and Maple Hall with one meetup-location check.",
    offer: {
      category: "audio",
      tag: "studio_headphones",
      text: "Wired studio headphones with fresh ear pads.",
    },
    want: {
      category: "audio",
      tag: "turntable",
      text: "Working belt-drive turntable for a small vinyl stack.",
    },
    rules: { publicSpotOnly: true },
  },
];

const TAG_INDEX = new Map();
for (const cat of CATEGORIES) {
  for (const tag of cat.tags) {
    TAG_INDEX.set(`${cat.id}/${tag.id}`, { categoryLabel: cat.label, tagLabel: tag.label, category: cat.id, tag: tag.id });
  }
}

export function isValidCategoryTag(category, tag) {
  return TAG_INDEX.has(`${category}/${tag}`);
}

export function labelForTag(category, tag) {
  return TAG_INDEX.get(`${category}/${tag}`)?.tagLabel || `${category}/${tag}`;
}

export function allCatalogOptions() {
  return [...TAG_INDEX.values()];
}

const REPAIR_SKILLS = [
  [/\bsolder(?:ing)?\b/i, "soldering"],
  [/\btroubleshoot(?:ing)?\b/i, "troubleshooting"],
  [/\bsmall electronics\b/i, "small electronics"],
  [/\b(?:amps?|amplifiers?)\b/i, "amplifiers"],
  [/\bswitch(?:es)?\b/i, "switches"],
  [/\bwiring\b/i, "wiring"],
  [/\bcircuit boards?\b/i, "circuit boards"],
  [/\bbike tune-up\b/i, "bike tune-up"],
  [/\bbrakes?\b/i, "brakes"],
  [/\bcables?\b/i, "cables"],
  [/\bderailleurs?\b/i, "derailleurs"],
  [/\bwheel truing\b/i, "wheel truing"],
  [/\bflat[- ]tire\b/i, "flat tires"],
];

function repairSkills(offer) {
  if (offer?.category !== "repair" || !isValidCategoryTag(offer.category, offer.tag)) return [];
  const text = offer.text || "";
  // A list of keywords cannot faithfully describe a restriction.
  if (/\b(?:no|not|except|cannot|can['’]t|don['’]t|won['’]t)\b/i.test(text)) return [];
  return REPAIR_SKILLS.filter(([pattern]) => pattern.test(text)).map(([, label]) => label);
}

// A partner may see these fixed phrases. Never splice private listing prose,
// contact details or an unrecognized tag into a request or capability.
export function offerCapability(offer) {
  if (!isValidCategoryTag(offer?.category, offer?.tag)) return "Unspecified";
  if (offer.category !== "repair") return labelForTag(offer.category, offer.tag);
  return repairSkills(offer).join(", ") || "Unspecified";
}

// Separate the reported fault from both the catalog item and the owner's
// parts offer. A willingness to pay for a switch never diagnoses a drill.
export function repairNeed(listing) {
  const want = listing?.want;
  if (want?.category !== "repair") return null;
  const text = want.text || "";
  const terms = Array.isArray(listing.concessions) ? listing.concessions : [];
  const conditions = [text, ...terms.map(c => c.text)];
  let parts = "parts unspecified";
  const refusal = /\b(?:cannot|can['’]t|won['’]t|will not|unable to)\s+(?:pay|cover|buy|afford|supply)\b/i;
  const switchOffer = conditions.find(s => /\b(?:cover|pay(?:ing)? for)\b.{0,24}\breplacement switch\b/i.test(s)
    && /\bif\b.{0,32}\binspects?\b.{0,16}\bsolders?\b/i.test(s));
  const partsOffer = conditions.find(s => /\b(?:pay(?:ing)? for|cover)\b.{0,40}\bsmall parts\b/i.test(s)
    && /\bif\b.{0,64}\b(?:fix it|fixed|repair works)\b/i.test(s));
  if (conditions.some(s => refusal.test(s))) {
    parts = "won’t pay for parts";
  } else if (switchOffer) {
    parts = "covers a switch if soldered";
  } else if (partsOffer) {
    parts = "covers small parts if fixed";
  }

  const drill = want.tag === "cordless_drill_repair";
  const amp = want.tag === "stereo_amp_repair";
  const item = drill ? "cordless drill" : amp ? "stereo amplifier"
    : isValidCategoryTag(want.category, want.tag) ? labelForTag(want.category, want.tag) : "unknown repair";
  let fault = "fault unspecified";
  let skill = null;
  if (/\b(?:gearbox|gears)\b/i.test(text) || (drill && /\bgear\b/i.test(text))) {
    fault = "mechanical gears/gearbox";
  } else if (/\bmechanical\b/i.test(text)) {
    fault = "mechanical fault";
  } else if (drill && /\b(?:trigger|switch(?:es)?)\b/i.test(text) && /\bcuts? out\b/i.test(text)) {
    fault = /\bwiring\b/i.test(text) ? "trigger cuts out, switch or wiring" : "trigger cuts out";
    skill = "switches";
  } else if (drill && /\b(?:loose|broken|faulty|bad)\s+(?:trigger|switch|wire|wiring)\b/i.test(text)) {
    fault = /\bwir(?:e|ing)\b/i.test(text) ? "wiring fault" : "trigger switch fault";
    skill = fault === "wiring fault" ? "wiring" : "switches";
  } else if (amp && /\bhum(?:s|ming)?\b/i.test(text)) {
    fault = "hum";
    skill = "amplifiers";
  }
  const source = switchOffer || partsOffer;
  const partsClause = terms.find(c => c.text === source && source !== text);
  return { item, fault, parts, skill, partsClause, libraryPays: /\btool library\b/i.test(switchOffer || "") };
}

// Only a veto. The board must still judge the job against its published terms.
export function supportsRepair(offer, need, clause) {
  if (!need?.skill || !repairSkills(offer).includes(need.skill)) return false;
  if (/\b(?:no|not|cannot|can['’]t|won['’]t)\s+(?:solder|inspect|diagnose|repair)\b/i.test(clause)) return false;
  if (need.parts === "won’t pay for parts" && /\b(?:parts|components)\b/i.test(clause)) return false;
  return true;
}
