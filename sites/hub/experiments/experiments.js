import { declineQueries, queryMatrices } from "./queries.js";

// Return only to catalog demos on this origin. Never accept a redirect URL.
const entry = new URLSearchParams(location.search);
if (entry.get("tour") === "1") {
  const params = new URLSearchParams({ tour: "1" });
  if (entry.has("sample")) params.set("sample", entry.get("sample"));
  for (const link of document.querySelectorAll('a[href="../"]')) {
    link.href = "../?" + params;
    if (link.classList.contains("back")) link.textContent = "Back to demo";
    else link.setAttribute("aria-label", "Back to demo");
  }
}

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
  // Use the same fictional names for the published rows and the separate simulation.
  const { recording } = await import("../tour-recording.js");
  const { drawItem } = await import("../lib/pixel-items.js");
  const { allCatalogOptions } = await import("../lib/catalog.js");
  const names = new Map(Object.values(recording.listings).flat().map(l => [l.id, l.member]));
  const tags = new Map(allCatalogOptions().map(item => [item.tagLabel, item.tag]));
  const invitees = document.querySelector("#invitees");
  const total = queries.length;
  const intro = document.querySelector("#declines > p");
  const general = intro.textContent;
  const { sampleSwap } = await import("../demo-selection.js?v=1dd3aad");
  const { swapQuery } = await import("./swap-query.js");
  const swap = entry.has("sample") ? sampleSwap(entry.get("sample"))
    : entry.get("tour") === "1" ? recording.swap : null;
  const selected = swapQuery(queries, swap, recording);
  if (selected?.simulated) queries.push(selected);
  let index = selected ? queries.indexOf(selected) : queries.findIndex(q =>
    q.cases.some(c => c.status === "exact") && q.cases.some(c => c.status === "needsChecks"));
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
    const row = queries[index];
    const { offer, want, cases } = row;
    const position = "Query " + (index + 1) + " of " + total;
    document.querySelector("#query-position").textContent = row.simulated ? "Separate simulation"
      : row === selected ? "Your items · " + position : position;
    intro.textContent = row.simulated
      ? "We tried your items on the sample boards before any checks. This simulation is separate from the 242 exact matches."
      : row === selected ? "Try removing one person from the first exact match for your items on the sample boards." : general;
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
    invitees.closest("fieldset").hidden = !cases.length;
    if (cases.length) showCase();
    else {
      document.querySelector("#alternative").textContent = "No route for these items";
      document.querySelector("#route").textContent = "No one to remove from the sample boards.";
    }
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

// Keep missing receipts in the denominator. Score decisions before any Hub veto.
function scoreChecks(rows, results) {
  const score = { correct: 0, exact: 0, falsePass: 0, falseFail: 0, unresolved: 0 };
  for (const row of rows) {
    const { verdict, verified } = results.get(row.id);
    if (verdict === "unresolved") {
      score.unresolved++;
      continue;
    }
    if (!verified || !["pass", "fail", "clarify"].includes(verdict)) throw new Error("Invalid board result.");
    if (verdict === row.expectedAction) score.exact++;
    const binary = verdict === "clarify" ? "fail" : verdict;
    if (binary === row.expected) score.correct++;
    else if (binary === "pass") score.falsePass++;
    else score.falseFail++;
  }
  return score;
}

function addScoreRow(body, method, values) {
  const tr = body.insertRow();
  const th = document.createElement("th");
  th.scope = "row";
  th.textContent = method;
  tr.append(th);
  for (const value of values) tr.insertCell().textContent = value;
}

async function showDecisions() {
  const files = ["semantic", "comparison", "board-run", "gemini-run", "prior-openrouter", "prior-gemini"];
  const [original, comparison, ...runs] = await Promise.all(files.map(async file => {
    const response = await fetch(`data/${file}.json`);
    if (!response.ok) throw new Error("Cannot load case results.");
    return response.json();
  }));
  const { drawItem } = await import("../lib/pixel-items.js");
  const groups = [original, original.contrast];
  const cases = groups.flatMap(group => group.rows);
  const picker = document.querySelector("#case-picker");
  if (cases.length !== picker.options.length || cases.some((row, i) => row.id !== picker.options[i].value)) {
    throw new Error("Case list changed.");
  }
  const [nemotron, gemini, oldNemotron, oldGemini] = runs.map(({ results }, i) => {
    const expected = i < 2 ? cases : original.rows;
    if (expected.length !== results.length || results.some((r, j) => r.id !== expected[j].id)) {
      throw new Error("Recorded decisions do not match the case list.");
    }
    return new Map(results.map(r => [r.id, r]));
  });
  const models = { Nemotron: nemotron, Gemini: gemini };
  const methods = {
    "Tags only": groups.map(group => group.tagOnly),
    "Keyword rules": groups.map(group => group.rules),
    Nemotron: groups.map(group => scoreChecks(group.rows, nemotron)),
    Gemini: groups.map(group => scoreChecks(group.rows, gemini)),
  };
  const scores = document.querySelector("#scores tbody");
  const errors = document.querySelectorAll("#errors tbody");
  for (const [method, results] of Object.entries(methods)) {
    addScoreRow(scores, method, results.flatMap(({ correct, exact }, i) => [
      correct + "/" + groups[i].cases, exact === undefined ? "—" : exact + "/" + groups[i].cases,
    ]));
    results.forEach(({ falsePass, falseFail, unresolved }, i) =>
      addScoreRow(errors[i], method, [falsePass, falseFail, unresolved]));
  }
  const before = [oldNemotron, oldGemini];
  document.querySelector("#prior-scores").textContent = "Binary scores · " + Object.keys(models).map((name, i) => {
    const old = scoreChecks(original.rows, before[i]);
    const now = methods[name][0];
    const open = old.unresolved || now.unresolved ? ` (${old.unresolved} → ${now.unresolved} open)` : "";
    return `${name} scored ${old.correct}/10 before and ${now.correct}/10 now${open}.`;
  }).join(" ");

  const labels = { pass: "Pass", fail: "Fail", clarify: "Clarify", unresolved: "Open" };
  function inspect() {
    const row = cases[picker.selectedIndex];
    const { offer_tag, capability, handoff, concessions } = row.terms;
    drawItem(document.querySelector(".case-facts path"), offer_tag);
    document.querySelector("#case-request").textContent = row.request.split(": ")[1];
    document.querySelector("#case-offer").textContent = capability + " · " + handoff.replaceAll("_", " ") + " by default";
    document.querySelector("#case-clause").textContent = concessions.map(c => "“" + c.text + "”").join(" ");
    document.querySelector("#expected").textContent = "Expected “" + row.expectedAction + "”";
    document.querySelector("#case-reason").textContent = row.reason;
    document.querySelector("#tag-result").textContent = labels[row.tagOnly];
    document.querySelector("#rules-result").textContent = labels[row.rules];
    const checks = [];
    for (const [name, results] of Object.entries(models)) {
      const { verdict, hubAccepted } = results.get(row.id);
      document.getElementById(name.toLowerCase() + "-result").textContent = labels[verdict];
      if (verdict === "pass" && (!hubAccepted || row.expected !== "pass")) {
        const decision = row.expected === "pass" ? "pass" : "false pass";
        checks.push(`In this run the Hub ${hubAccepted ? "accepted" : "blocked"} ${name}’s ${decision}.`);
      }
    }
    for (const { originalAfter, contrast } of comparison) {
      const change = [...originalAfter.replayChanges, ...contrast.replayChanges].find(r => r.id === row.id);
      if (change && !change.replayAccepted) checks.push("In offline replay, the updated Hub blocked it. The score above is unchanged.");
    }
    const veto = document.querySelector("#case-veto");
    veto.hidden = !checks.length;
    veto.textContent = checks.join(" ");
  }
  picker.addEventListener("change", inspect);
  inspect();
  document.querySelector("#check-status").hidden = true;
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
