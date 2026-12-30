import { queryMatrices } from "./queries.js";

// Each spine is one reader in the four-person column of the yearlong sample.
const options = document.querySelector("fieldset");
const spines = document.querySelector("#spines");
const cells = [...document.querySelectorAll("#year td")];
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

// The counts and CSV download remain available even when the illustration cannot load.
drawQueries().catch(error => console.warn(error.message));
