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
