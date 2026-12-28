// Renders this community's public listings.json into #board-list using safe DOM APIs.
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

async function renderBoard() {
  const listEl = document.querySelector("#board-list");
  const countEl = document.querySelector("#board-count");
  const domainEl = document.querySelector("#board-domain");
  if (domainEl) domainEl.textContent = location.host || "community.pages.dev";
  if (!listEl) return;

  try {
    const res = await fetch(new URL("./listings.json", import.meta.url));
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const items = data.listings || [];
    if (countEl) countEl.textContent = `${items.length} open listings`;
    listEl.replaceChildren();

    for (const item of items) {
      const li = el("li", "kula-listing");
      const head = el("div", "kula-listing-head");
      const left = el("div");
      left.append(el("span", "kula-member", item.member), el("span", "kula-id", item.id));
      const handoffText = item.handoff === "doorstep_pickup" ? "Doorstep pickup" : "Public spot";
      const right = el("div");
      right.append(
        el("span", item.handoff === "doorstep_pickup" ? "kula-pill kula-pill--brand" : "kula-pill", handoffText),
        document.createTextNode(" "),
        el("span", "kula-pill", item.contact_channel || "")
      );
      head.append(left, right);

      const offerBox = el("div");
      offerBox.append(el("span", "kula-field-label", "Offering"), el("p", "kula-field-text", item.offer?.text || ""));

      const wantBox = el("div");
      wantBox.append(el("span", "kula-field-label", "Looking for"), el("p", "kula-field-text", item.want?.text || ""));

      li.append(head, offerBox, wantBox);

      if (item.concessions?.length) {
        const notes = item.concessions.map(c => `[${c.id}] ${c.text}`).join(" ");
        li.append(el("p", "kula-concession", `Published flexibility: ${notes}`));
      }
      listEl.append(li);
    }
  } catch (err) {
    if (countEl) countEl.textContent = "Could not load listings";
    listEl.replaceChildren(el("li", "kula-listing", `Unable to load listings.json (${err.message}).`));
  }
}

renderBoard();
