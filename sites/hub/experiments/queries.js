// The CSV lists every ordered pair in catalog order, skipping identical items.
// Keep the same-item diagonal blank so both charts have identical coordinates.
export function queryMatrices(csv) {
  const rows = csv.trimEnd().split(/\r?\n/).slice(1);
  const size = 32;
  if (rows.length !== size * (size - 1)) throw new Error("Incomplete demo results.");
  const paths = [["", ""], ["", ""]];
  rows.forEach((line, i) => {
    const match = /^"(?:[^"]|"")*","(?:[^"]|"")*","[01]","([01])","([01])",/.exec(line);
    if (!match) throw new Error("Unexpected demo query format.");
    const y = Math.floor(i / (size - 1));
    const x = i % (size - 1);
    const square = `M${4 * (x >= y ? x + 1 : x)} ${4 * y}h3v3h-3z`;
    paths[0][match[1]] += square;
    paths[1][match[2]] += square;
  });
  return paths;
}

// The reference file has one quoted row per first-route invitee. Every
// alternative shown on the page is read straight from this experiment.
export function declineQueries(csv) {
  const groups = [];
  for (const line of csv.trimEnd().split(/\r?\n/).slice(1)) {
    const fields = [...line.matchAll(/"((?:[^"]|"")*)"(?:,|$)/g)].map(m => m[1].replaceAll('""', '"'));
    const [offer, want, initial, id, name, status, route, checks] = fields;
    if (fields.length !== 10 || !["exact", "needsChecks", "none"].includes(status)) {
      throw new Error("Unexpected decline data.");
    }
    if (groups.at(-1)?.offer !== offer || groups.at(-1)?.want !== want) {
      groups.push({ offer, want, initial: initial.split(" -> "), cases: [] });
    }
    const group = groups.at(-1);
    const alternative = route ? route.split(" -> ") : [];
    if (group.initial[group.cases.length] !== id || alternative.includes(id)) {
      throw new Error("Unexpected excluded listing.");
    }
    group.cases.push({ id, name, status, alternative, checks: Number(checks) });
  }
  if (groups.length !== 242 || groups.some(g => g.initial.length !== g.cases.length)) {
    throw new Error("Incomplete decline data.");
  }
  return groups;
}
