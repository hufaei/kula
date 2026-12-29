// Each island is a single-ink sketch at the scale of the shoreline.
// The same marks move from the search constellation into the swap ring.
const sketches = {
  maple: "M10 27h4v-7h2v-5h-2v-4h4V7h6v3h4v7h-3v3h-5v7h9V15h5v-4h4V6h4v4h5v4h4v13H29 M34 26v-6h4v6 M43 18h3v3h-3z M17 15h4 M41 6V2h7",
  riverside: "M13 27h14v-4h-2v-4h-3v-6h-3v10h-7z M31 27h18v-4H32v-7h3V9h12v7h2 M33 9h-2V7h4V5h3V3h5v2h4v2h4v2h-5 M39 13h3v3h-3z M36 26v-5h5v5",
  fixit: "M12 27h4V15h-3v-4h3V7h26v3h3v5H16 M19 12v3 M26 10v5 M33 10v5 M40 11v4 M19 18h9v8h-9z M32 27v-8h6v8h5V16 M47 20h7v5h-7z M54 21h3v2h-3 M49 16v-3h2v-3h-2V6",
  tool_library: "M12 26h29V12h3V9h-5V6h-6V3h-8v3h-6v3h-6v3h3v14 M23 25V14h12v11 M24 18h9 M24 22h9 M47 26v-6h-3v-6h2v-2h1v5h5v-5h1v2h2v6h-4v6",
};

export function islandArt(key) {
  if (key !== "self" && !Object.hasOwn(sketches, key)) return null;
  const still = '<path d="M4 29h12v2h25v-2h18M9 34h14m14 0h15" />';
  const drawing = key === "self"
    ? '<image href="assets/shell-a.svg" width="36" height="36" x="14" y="-3"/>'
    : '<path d="' + sketches[key] + '"/>';
  return '<g fill="none" stroke="#080bb5" stroke-width="2.25">' + still + drawing
    + '<path class="isle-surf" d="M1 32h5m48 0h8M26 37h10"/></g>';
}

export function ferryArt() {
  return '<g stroke="#080bb5" fill="#fdfbf7" stroke-width="2"><path d="M3 17h26v2h-3v2H7v-2H3z M15 3v11H5v-2h3V9h3V6h2V3zM18 7v7h7v-2h-2V9h-2V7z"/><path d="M16 0v17"/></g>';
}
