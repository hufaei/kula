import { allCatalogOptions, HUB_PRESETS } from "./lib/catalog.js";

// Only public catalog tags travel between role tabs. Never copy a typed description.
const options = new Map(allCatalogOptions().map(item => [item.tag, item]));

export function sampleId(config) {
  const { offer, want, rules } = config;
  if (![offer, want].every(item => options.has(item?.tag) && options.get(item.tag).category === item.category)) return "";
  return [offer.tag, want.tag, Number(Boolean(rules?.publicSpotOnly))].join(".");
}

export function sampleSwap(id) {
  const [give, get, flag, ...extra] = String(id || "").split(".");
  if (extra.length || !["0", "1"].includes(flag) || !options.has(give) || !options.has(get)) return null;
  const preset = HUB_PRESETS.find(p => p.offer.tag === give && p.want.tag === get);
  function item(tag) {
    const { category, tagLabel } = options.get(tag);
    return { category, tag, text: tagLabel };
  }
  return {
    id: preset?.id || "catalog",
    offer: preset?.offer || item(give),
    want: preset?.want || item(get),
    rules: { publicSpotOnly: flag === "1" },
  };
}

export function demoUrl(config) {
  const id = sampleId(config);
  return id && id !== sampleId(HUB_PRESETS[0]) ? "?tour=1&sample=" + id : "?tour=1";
}

// Only catalog IDs can reach the experiments page. Keep the live return
// separate from the demo even when both use the same pair of items.
export function experimentUrl(config, tour) {
  const sample = sampleId(config);
  if (!sample) return "experiments/";
  return "experiments/" + (tour ? demoUrl(config) : "?sample=" + sample) + "#declines";
}
