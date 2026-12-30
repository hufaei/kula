import { declineQueries, queryMatrices } from "./queries.js";

// Each spine is one reader in the four-person column of the yearlong sample.
const options = document.querySelector(".books fieldset");
const spines = document.querySelector("#spines");
const cells = [...document.querySelectorAll("#year td")];
const roundLimits = document.querySelectorAll("#rounds b");
const counts = cells.map(cell => Number(cell.firstChild.data));
const covers = ["novel", "folio", "poems", "atlas", "pocket"];
const svg = "http://www.w3.org/2000/svg";

for (let i = 0; i < counts[2]; i++) {
  const shelf = Math.floor(i / 39);
  const book = document.createElementNS(svg, "use");
  book.setAttribute("href", "#" + covers[(i * 3 + Math.floor(i / 7) + shelf) % covers.length]);
  book.setAttribute("x", 13 + (i % 39) * 8);
  book.setAttribute("y", 82 + shelf * 42);
  spines.append(book);
}

let previous;
function showReaders() {
  const column = Number(options.querySelector(":checked").value) - 2;
  const total = counts[column];
  document.querySelector("#matched").textContent = total;
  document.querySelector("#reader-share").value = total;
  document.querySelector("#one-round").textContent = roundLimits[column].textContent;
  document.querySelector("#pair-limit").hidden = column === 0;
  document.querySelector("#share").textContent = "(" + cells[column].querySelector("span").textContent + ")";
  document.querySelector("#difference").textContent = column === 0
    ? "Each reader must want a book the other offers."
    : (total - counts[0]) + " more than the " + counts[0] + " who could swap in pairs.";

  [...spines.children].forEach((book, i) => {
    const delay = previous === undefined ? 0 : Math.abs(i - previous) * 1.8;
    book.style.setProperty("--delay", delay + "ms");
    book.classList.toggle("matched", i < total);
  });
  previous = total;
}

options.addEventListener("change", showReaders);
showReaders();
options.hidden = false;
document.querySelector(".library").hidden = false;

// Plot the actual query rows in catalog order, leaving the same-item diagonal empty.
async function drawQueries() {
  const response = await fetch("data/coverage.csv");
  if (!response.ok) throw new Error("Cannot load demo query results.");
  const paths = queryMatrices(await response.text());
  const charts = document.querySelectorAll(".comparison svg");
  charts.forEach((chart, i) => {
    for (const shapes of paths[i]) {
      const layer = document.createElementNS(svg, "path");
      layer.setAttribute("d", shapes);
      chart.append(layer);
    }
    chart.removeAttribute("hidden");
  });
  document.querySelector(".queries figcaption").hidden = false;
}

async function showDeclines() {
  const response = await fetch("data/one-decline.csv");
  if (!response.ok) throw new Error("Cannot load decline results.");
  const queries = declineQueries(await response.text());
  // Use only names from the frozen fictional catalog. All outcomes come from the CSV.
  const { recording } = await import("../tour-recording.js");
  const { drawItem } = await import("../lib/pixel-items.js");
  const { allCatalogOptions } = await import("../lib/catalog.js");
  const names = new Map(Object.values(recording.listings).flat().map(l => [l.id, l.member]));
  const tags = new Map(allCatalogOptions().map(item => [item.tagLabel, item.tag]));
  const invitees = document.querySelector("#invitees");
  // Start on a query whose invitees have different outcomes.
  let index = queries.findIndex(q => q.cases.some(c => c.status === "exact") &&
    q.cases.some(c => c.status === "needsChecks"));
  if (index < 0) index = 0;

  function showCase() {
    const row = queries[index].cases[invitees.querySelector(":checked").value];
    document.querySelector("#alternative").textContent = row.status === "none" ? "No route left"
      : row.status === "exact" ? "Another exact route" : "Needs " + row.checks + (row.checks === 1 ? " check" : " checks");
    document.querySelector("#route").textContent = row.status === "none"
      ? "No other route fits the four-person limit."
      : ["You", ...row.alternative.map(id => names.get(id) ?? id), "You"].join(" → ");
  }

  function showQuery() {
    const { offer, want, cases } = queries[index];
    document.querySelector("#query-position").textContent = "Query " + (index + 1) + " of " + queries.length;
    for (const [key, item] of Object.entries({ offer, want })) {
      const label = document.getElementById(key);
      label.textContent = item;
      drawItem(label.parentElement.querySelector("path"), tags.get(item));
    }
    invitees.replaceChildren(...cases.map((row, i) => {
      const label = document.createElement("label");
      const radio = document.createElement("input");
      Object.assign(radio, { type: "radio", name: "decline", value: i, checked: i === 0 });
      const name = document.createElement("span");
      name.textContent = row.name;
      label.append(radio, name);
      return label;
    }));
    showCase();
  }

  invitees.addEventListener("change", showCase);
  document.querySelector("#previous").addEventListener("click", () => {
    index = (index + queries.length - 1) % queries.length;
    showQuery();
  });
  document.querySelector("#next").addEventListener("click", () => {
    index = (index + 1) % queries.length;
    showQuery();
  });
  showQuery();
  document.querySelector(".replay").hidden = false;
}

// Compare the board's recorded decision with both baselines before any Hub veto.
async function showDecisions() {
  const [{ rows }, { results }] = await Promise.all(["semantic", "board-run"].map(async file => {
    const response = await fetch(`data/${file}.json`);
    if (!response.ok) throw new Error("Cannot load case results.");
    return response.json();
  }));
  const picker = document.querySelector("#case-picker");
  const cases = new Map(rows.map(row => [row.id, row]));
  const decisions = new Map(results.map(row => [row.id, row]));
  if ([...picker.options].some(o => !cases.has(o.value) || !decisions.has(o.value))) return;
  const labels = { pass: "Pass", fail: "Fail", unresolved: "Open" };
  function inspect() {
    const row = cases.get(picker.value);
    const board = decisions.get(picker.value);
    document.querySelector("#expected").textContent = labels[row.expected];
    document.querySelector("#tag-result").textContent = labels[row.tagOnly];
    document.querySelector("#rules-result").textContent = labels[row.rules];
    document.querySelector("#agent-result").textContent = labels[board.verdict];
    document.querySelector("#case-reason").textContent = row.reason;
    document.querySelector("#case-veto").hidden = board.verdict !== "pass" || board.hubAccepted !== false;
    document.querySelector("#case-open").hidden = board.verdict !== "unresolved";
  }
  picker.addEventListener("change", inspect);
  inspect();
  document.querySelector("#decisions").hidden = false;
}

// A deep link can land above its section when earlier figures load late.
// Leave the reader in control as soon as they start interacting.
const anchor = location.hash;
const section = document.getElementById(anchor.slice(1));
const interaction = new AbortController();
if (section) {
  for (const event of ["wheel", "keydown", "pointerdown", "touchstart"]) {
    window.addEventListener(event, () => interaction.abort(), { passive: true, signal: interaction.signal });
  }
}
Promise.all([drawQueries(), showDeclines(), showDecisions()].map(task =>
  task.catch(error => console.warn(error.message))
)).then(() => {
  requestAnimationFrame(() => {
    if (section?.matches("section") && location.hash === anchor && !interaction.signal.aborted &&
        performance.getEntriesByType("navigation")[0]?.type === "navigate") {
      section.scrollIntoView({ block: "start", behavior: "instant" });
    }
    interaction.abort();
  });
});
