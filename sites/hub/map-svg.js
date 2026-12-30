import { islandArt, ferryArt } from "./islands.js";
import { COMMUNITY_KEYS, COMMUNITY_META, HUB_USER_ID } from "./lib/catalog.js";
import { itemIcon, itemLabel } from "./item-icons.js";

const INK = "#080bb5";
const MUTED = "#535582";
const ACCENT = "#080bb5";
const EDGE = { exact: INK, gap: "#b03634", prescreened: "#975000", confirmed: "#087052", pending: MUTED };
const TAU = Math.PI * 2;
const EASE = "cubic-bezier(.23, 1, .32, 1)";

function svgEl(tag, attributes = {}, content) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, value);
  if (content !== undefined) el.textContent = content;
  return el;
}

function text(y, content, size, weight, fill = INK) {
  return svgEl("text", { y, "font-weight": weight, "font-size": size, fill }, content);
}

function shorten(value, max) {
  const chars = Array.from(String(value || "").trim());
  return chars.length <= max ? chars.join("") : chars.slice(0, max - 1).join("") + "…";
}

function translate({ x, y }) {
  return `translate(${x.toFixed(1)} ${y.toFixed(1)})`;
}

function placeIcon(item, size, x, y) {
  const icon = itemIcon(item, size);
  icon.setAttribute("x", x - size / 2);
  icon.setAttribute("y", y - size / 2);
  return icon;
}

// The board marks mirror each site's masthead. New boards get their own initial.
function emblem(meta, y, size) {
  if (!["maple", "riverside", "fixit", "tool_library"].includes(meta.key)) {
    return text(y + size * .3, meta.shortName[0], size * .85, 650, meta.color || ACCENT);
  }
  return svgEl("image", {
    href: `lib/board-marks.svg#${meta.key}`, x: -size / 2, y: y - size / 2, width: size, height: size,
  });
}

function displayCycle(state, checks, manualMeetup) {
  const proposal = state.activeProposal;
  const result = state.lastRingResult;
  const cycle = proposal ? state.ringSnapshot : result?.activeRing || result?.candidateRing;
  if (!cycle?.nodes?.length || !cycle.edges?.length) return null;
  const members = new Map(proposal?.members.map(m => [m.listingId, m]));
  const nodes = cycle.nodes.map(n => ({
    ...n,
    status: members.get(n.id)?.status,
    offer: n.offer || members.get(n.id)?.gives || { text: n.offerText },
  }));
  const edges = cycle.edges.map((edge, i) => {
    const from = nodes[i];
    const to = nodes[(i + 1) % nodes.length];
    const declined = from.status === "declined" || to.status === "declined";
    let status = "exact";
    let label = "Exact match";
    if (declined) {
      status = "gap";
      label = "Declined";
    } else if (from.status === "confirmed" && to.status === "confirmed") {
      status = "confirmed";
      label = "Confirmed";
    } else if (proposal) {
      status = "pending";
      label = "Pending";
    } else if (edge.status === "open_gap") {
      const result = checks?.get(`${from.id}->${to.id}`) || edge.prescreen?.verdict;
      const labels = { pass: "Check passed", clarify: "Need details", fail: "Mismatch", checking: "Checking…",
        skipped: "Skipped", error: "No reply", replied: "Replied" };
      status = result === "pass" ? "prescreened" : "gap";
      label = labels[result] || (edge.kind === "policy_gap" ? "Public spot?" : "Needs check");
    } else if (edge.status === "prescreened_pass") {
      status = "prescreened";
      label = manualMeetup && edge.kind === "policy_gap" ? "You selected" : "Check passed";
    }
    return { from, to, status, label, declined };
  });
  // A direct candidate can need at most one check (the organizer's offer
  // must match exactly). It would rank ahead of every longer candidate.
  // A longer *active* ring, however, can outrank a direct candidate.
  const noDirect = !proposal && cycle === result?.candidateRing && nodes.length > 2;
  return { nodes, edges, noDirect };
}

function summary({ nodes, edges }, proposal, checksInProgress) {
  if (proposal) {
    const count = proposal.members.filter(m => m.status === "confirmed").length;
    const declined = proposal.members.filter(m => m.status === "declined").length;
    if (declined) return [`${declined} declined`, `${count} confirmed`, EDGE.gap];
    return [`${count} of ${proposal.members.length}`, "confirmed", count === proposal.members.length ? EDGE.confirmed : INK];
  }
  const checks = edges.filter(e => e.status === "gap").length;
  if (checks) return [`${nodes.length} people`, `${checks} ${checks === 1 ? "check" : "checks"} left`, EDGE.gap];
  if (checksInProgress) return [`${nodes.length} people`, "Matching…", MUTED];
  return [`${nodes.length} people`, "Ring found", INK];
}

function appendDots(parent, listings, point, state, selected) {
  listings.forEach((listing, i) => {
    const { x, y } = point(TAU * i / listings.length);
    const active = selected?.has(listing.id);
    const dot = svgEl("circle", {
      class: "kula-dot", "aria-hidden": true, "data-listing-dot": listing.id, cx: x, cy: y,
      r: active ? 3 : 1.45, fill: active ? COMMUNITY_META[listing.community]?.color || INK : "#aaaadc",
      opacity: state.excludedIds.has(listing.id) ? .3 : 1,
    });
    dot.append(svgEl("title", {}, `${listing.member} · ${itemLabel(listing.offer)}`));
    parent.append(dot);
  });
}

// Equal clearances around round member targets, including on a wide ellipse.
function trimAngle(point, start, direction, clearance) {
  const a = point(start);
  let low = 0, high = Math.PI / 2;
  for (let step = 0; step < 10; step++) {
    const mid = (low + high) / 2;
    const b = point(start + direction * mid);
    if (Math.hypot(a.x - b.x, a.y - b.y) < clearance) low = mid;
    else high = mid;
  }
  return start + direction * high;
}

// Sparse sea marks use the same ink and paper as the landing page.
function drawSea(svg, width, height, ringSize = 0) {
  const sea = svgEl("g", { "aria-hidden": true, "pointer-events": "none", "shape-rendering": "crispEdges" });
  const wave = "M-13 0h7m3 0h6v-2h5v2h4m-18 4h10";
  for (const [i, [x, y]] of [[.09,.29],[.32,.3],[.07,.68],[.61,.72],[.91,.33],[.92,.7],[.36,.77],[.69,.26]].entries()) {
    const g = svgEl("g", { transform: translate({ x: x * width, y: y * height }) });
    g.append(svgEl("path", { d: wave, opacity: i % 3 ? .25 : .42, stroke: INK, "stroke-width": 1.5,
      fill: "none", class: i % 2 ? "wavelet" : "wavelet late" }));
    sea.append(g);
  }
  // Avoid the cargo labels in the corners of a four-person route.
  const gulls = ringSize === 4 ? [[.32, .04], [.38, .065]] : [[.29, .075], [.25, .11], [.76, .85]];
  for (const [x, y] of gulls) {
    sea.append(svgEl("path", { transform: translate({ x: width*x, y: height*y }),
      d: "M-7 0h4v2h6v-2h4", fill: "none", stroke: INK, "stroke-width": 2, class: "sea-gull" }));
  }
  svg.append(sea);
}

// Keep the islands and their animations mounted as each board responds.
function updateSearch(view, state, boards) {
  for (const [key, reply] of boards) {
    const route = view.routes.get(key);
    const { path, disc, dot, packet, frames } = route;
    const active = state.activeCommunities.has(key);
    if (active !== route.active) {
      path.classList.toggle("kula-spoke-streaming", active);
      route.active = active;
    }
    if (reply.issue !== route.issue) {
      disc.setAttribute("opacity", reply.issue ? .42 : 1);
      route.issue = reply.issue;
    }
    if (route.received === reply.received) continue;
    route.received = reply.received;
    path.setAttribute("stroke", reply.received ? INK : "#888aba");
    path.setAttribute("stroke-dasharray", reply.received ? "2 4" : "5 8");
    dot.setAttribute("display", reply.received ? "inline" : "none");
    route.trip?.cancel();
    if (reply.received && !view.reduced && packet.animate && !view.previous?.routes?.get(key)?.received) {
      route.trip = packet.animate(frames, { duration: 820, delay: 0, fill: "backwards", easing: "ease-in-out" });
    }
  }
}

function drawSearch(view) {
  const { svg, cx, cy, compact, previous, width, height, reduced, options } = view;
  const replies = options.progress.boards;
  const keys = [...replies.keys()];
  const keep = previous?.searching && previous.width === width;
  view.searching = true;
  view.routes = new Map();
  view.animations = new Map();
  drawSea(svg, width, height);
  const hub = { x: cx, y: cy };
  view.positions.set(HUB_USER_ID, hub);
  function move(key, el, frames, duration, delay, start) {
    if (reduced || !el.animate) return;
    const running = keep && previous.animations.get(key);
    if (running?.playState === "running") {
      running.effect.target = el;
      view.animations.set(key, running);
    } else if (start) {
      view.animations.set(key, el.animate(frames, { duration, delay, fill: "backwards", easing: "ease-in-out" }));
    }
  }
  const lines = svgEl("g", { fill: "none" });
  svg.append(lines);
  // Order the four familiar sites so people travel toward their final seats.
  const order = ["maple", "fixit", "riverside", "tool_library"];
  keys.sort((a,b) => order.indexOf(a) - order.indexOf(b));
  keys.forEach((key, i) => {
    const second = i > 1;
    const pos = {
      x: keys.length > 4 ? cx + (cx - 50) * Math.cos(i * TAU / keys.length)
        : keys.length === 1 || (keys.length === 3 && second) ? cx : i % 2 ? width * .8 : width * .2,
      y: keys.length > 4 ? cy + (cy - 45) * Math.sin(i * TAU / keys.length)
        : keys.length === 2 ? cy : second ? height * .79 : height * .21,
    };
    view.positions.set(key, pos);
    const dx = pos.x - cx, dy = pos.y - cy;
    const path = svgEl("path", { d: `M${pos.x} ${pos.y} Q${cx + dx*.5 - dy*.22} ${cy + dy*.5 + dx*.22} ${cx} ${cy}`,
      "stroke-width": 2 });
    lines.append(path);
    move("route-"+key, path, [{opacity:0},{opacity:1}], 320, 440 + 65*i, !keep);
    const island = svgEl("g", { transform: translate(pos) });
    const disc = svgEl("g");
    const size = compact ? 54 : 84;
    const art = islandArt(key);
    disc.append(svgEl("ellipse", { rx: size*.78, ry: size*.55, fill: "#fdfbf7" }),
      art ? sprite(art, 64, 40, size, -size*.55) : emblem(COMMUNITY_META[key], -10, size*.5),
      text(compact ? 17 : 24, COMMUNITY_META[key].shortName, compact ? 12 : 16, 650));
    const dot = svgEl("g", { transform: translate({x:size*.51,y:-size*.24}) });
    dot.append(svgEl("circle", {r:8, fill: EDGE.confirmed}),
      svgEl("path", { d:"M-4 0 -1 3 4-3", fill:"none", stroke:"white", "stroke-width":2 }));
    disc.append(dot);
    const packet = svgEl("g", { opacity: 0 });
    packet.append(sprite(ferryArt(), 32, 24, compact ? 25 : 34, -14));
    lines.append(packet);
    view.routes.set(key, { path, disc, dot, packet, frames: [
      { transform: `translate(${pos.x}px,${pos.y}px)`, opacity: 0 },
      { transform: `translate(${cx+dx*.5-dy*.11}px,${cy+dy*.5+dx*.11}px)`, opacity: 1 },
      { transform: `translate(${cx}px,${cy}px)`, opacity: 0 },
    ] });
    island.append(disc);
    svg.append(island);
    move("open-"+key, disc, [
      { transform: `translate(${-dx}px,${-dy}px) scale(.3)`, opacity: 0 },
      { transform: "translate(0,0) scale(1)", opacity: 1 },
    ], 510, 300 + i*65, !keep);
  });
  updateSearch(view, view.state, replies);
  const source = svgEl("g", { transform: translate(hub) });
  const logo = svgEl("g");
  const r = compact ? 30 : 47;
  logo.append(svgEl("ellipse", {rx:r, ry:r*.86, fill:"#fdfbf7"}), sprite(islandArt("self"),64,40,r*1.9,-r*.6));
  source.append(logo);
  svg.append(source);
  move("crab", logo, [{transform:"translateY(22px) scale(.6)",opacity:0},{transform:"none",opacity:1}], 320, 150, !keep);
}


// Only static, authored art goes through this helper. Listing content is
// always assigned with textContent or setAttribute.
function sprite(markup, w, h, display, y) {
  const graphic = svgEl("g", {
    transform: `translate(${-display / 2} ${y}) scale(${display / w})`,
    "aria-hidden": true, "shape-rendering": "crispEdges",
  });
  graphic.innerHTML = markup;
  return graphic;
}

function makeBoat(view, { begin, end, point }) {
  if (view.reduced || !view.svg.animate) return null;
  const boat = svgEl("g", { "pointer-events": "none", "aria-hidden": true, opacity: 0 });
  const scale = view.compact ? 31 : 43;
  const hull = sprite(ferryArt(), 32, 24, scale, -scale * .62);
  if (point(end).x < point(begin).x) {
    const mirror = svgEl("g", { transform: "scale(-1 1)" });
    mirror.append(hull);
    boat.append(mirror);
  } else boat.append(hull);
  view.svg.append(boat);
  return boat;
}

// A preview can approach an unresolved check, but never sail through it.
function sail(view, i, changed) {
  const { boat, begin, end, point, stop } = view.legs[i];
  if (!boat) return;
  const key = "sail-" + i;
  const following = view.options.leg === i;
  const last = view.previous;
  const active = last?.animations?.get(key);
  if (!changed && last?.options.leg === view.options.leg && last?.width === view.width) {
    if (active?.playState === "running") {
      active.effect.target = boat;
      view.animations.set(key, active);
    }
    return;
  }
  if (!following && (!changed || view.options.leg >= 0)) return;
  const frames = Array.from({ length: 33 }, (_, j) => {
    const t = j / 32;
    const { x, y } = point(begin + ((stop ?? end) - begin) * t);
    const roll = Math.sin(t * Math.PI * 4);
    return { transform: `translate(${x}px,${y + 2 * roll}px) rotate(${roll * 5}deg)`,
      opacity: Math.min(1, t * 9, (1-t)*9) };
  });
  view.animations.set(key, boat.animate(frames, {
    duration: following ? (stop == null ? 1350 : 540) : 970,
    delay: following ? 0 : (last?.searching ? 995 : 460) + i * 930, easing: "ease-in-out",
  }));
}

// One short walk across the last repair. Keep it upright on both sides of
// the ellipse, and leave the whole route interactive while it plays.
function crossRepair(view, index) {
  if (view.reduced || !view.svg.animate) return;
  const active = view.previous?.animations?.get("cross");
  if (active?.playState === "running") {
    view.svg.append(active.effect.target);
    view.animations.set("cross", active);
    return;
  }
  if (index == null) return;
  const { begin, end, point, split } = view.legs[index];
  const crab = svgEl("g", {
    class: "kula-hermit", "pointer-events": "none", "aria-hidden": true, opacity: 0,
  });
  const scale = view.compact ? 1.3 : 1.7;
  const dir = point(end).x < point(begin).x ? -1 : 1;
  const body = svgEl("g", {
    transform: `scale(${dir * scale} ${scale}) translate(-12 -12)`,
    fill: INK, "shape-rendering": "crispEdges",
  });
  // Spiral shell, stalk eyes, raised pincer and two alternating pairs of feet.
  body.append(
    svgEl("path", { d: "M4 0h5v1h2v1h1v2h1v3h5v1h1v1h1V6h1V5h1v2h1V5h1v5h-2v1h-4v1H4v-1H2v-1H1V9H0V4h1V2h1V1h2Z M13 3h2v4h-1V5h-1Z M17 3h2v2h-1v2h-1Z",
      stroke: "#fdfbf7", "stroke-width": 2, "paint-order": "stroke" }),
    svgEl("path", { fill: "none", stroke: "#fdfbf7",
      d: "M2.5 9V4.5h1v-1h1v-1h4v1h1v1h1v3h-1v1h-4v-1h-1v-2h1v-1h2v1h1v1H7" }),
    svgEl("path", { class: "hermit-feet", d: "M5 11h2v2H6v2H4v-2h1Z M12 11h2v2h1v2h-2v-2h-1Z" }),
    svgEl("path", { class: "hermit-feet", d: "M9 11h2v2h-1v2H8v-2h1Z M16 11h2v2h1v2h-2v-2h-1Z" }),
  );
  crab.append(body);
  view.svg.append(crab);
  const mid = (begin + end) / 2;
  const stride = Math.min(split * 1.45, (end - begin) * .36);
  const frames = Array.from({ length: 25 }, (_, i) => {
    const t = i / 24;
    const { x, y } = point(mid + (2 * t - 1) * stride);
    const lift = Math.abs(Math.sin(t * Math.PI * 6)) * 2;
    return { transform: `translate(${x}px,${y - lift}px)`, opacity: Math.min(1, t * 8, (1-t) * 8) };
  });
  view.animations.set("cross", crab.animate(frames, { duration: 960, easing: "ease-in-out" }));
}

function highlightLeg(edge, following, walking, selected) {
  const dim = walking ? !following : selected && selected !== edge.from && selected !== edge.to;
  edge.group.setAttribute("opacity", dim ? .74 : 1);
  if (edge.group.hasAttribute("tabindex")) edge.group.setAttribute("aria-pressed", following);
  edge.path.setAttribute("stroke-width", following ? 3.6 : selected && !dim ? 3 : 2.5);
  edge.underlay.setAttribute("stroke-width", following ? 10 : 7);
  edge.tag.setAttribute("fill", following ? "#edeeff" : "#fdfbf7");
}

// Inspection takes priority over any preview or celebratory walk.
export function updateRingSelection(container, leg, selectedNodeId) {
  const view = maps.get(container);
  if (!view?.legs) return;
  const previousLeg = view.options.leg;
  view.options = { ...view.options, leg, selectedNodeId };
  if (leg >= 0 || selectedNodeId) view.animations.get("cross")?.cancel();
  for (const [id, target] of view.members) target.setAttribute("aria-pressed", id === selectedNodeId);
  view.legs.forEach((edge, i) => {
    highlightLeg(edge, leg === i, leg >= 0, selectedNodeId);
    if (previousLeg !== leg || selectedNodeId) {
      const key = "sail-" + i;
      view.animations.get(key)?.cancel();
      view.animations.delete(key);
    }
  });
  if (leg >= 0 && previousLeg !== leg) sail(view, leg, false);
}

function drawRing(view, cycle) {
  const { svg, state, options, cx, cy, compact, reduced, previous } = view;
  const { nodes, edges, noDirect } = cycle;
  const n = nodes.length;
  const radius = compact ? 39 : 55;
  const step = TAU / n;
  const start = n === 2 ? -Math.PI : -Math.PI / 2;
  const rx = cx - radius - (compact ? 12 : 26);
  const ry = cy - radius - (n === 4 ? 14 : 54);
  const point = a => ({ x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) });
  const ids = new Set(nodes.map(node => node.id));
  const selected = ids.has(options.selectedNodeId) ? options.selectedNodeId : null;
  const changed = !previous || previous.idle || edges.some(e => previous.successor.get(e.from.id) !== e.to.id);
  const canMove = !reduced && (!previous || previous.width === view.width || previous.searching);
  view.animations = new Map();

  // An assistant event can refresh the whole Hub while the ring is forming.
  function enter(key, el, duration, delay, frames = [{ opacity: 0 }, { opacity: 1 }], start = changed) {
    if (!canMove || !el.animate) return;
    const running = previous?.animations?.get(key);
    if (!start && running?.playState === "running") {
      running.effect.target = el;
      view.animations.set(key, running);
    } else if (start && duration) {
      view.animations.set(key, el.animate(frames, { duration, delay, fill: "backwards", easing: EASE }));
    }
  }

  drawSea(svg, view.width, view.height, n);
  const defs = svgEl("defs");
  for (const [status, color] of Object.entries(EDGE)) {
    const arrow = svgEl("marker", {
      id: `kula-arrow-${status}`, refX: 8, refY: 5, markerWidth: 6, markerHeight: 6,
      viewBox: "0 0 10 10", orient: "auto",
    });
    arrow.append(svgEl("path", { d: "M1 1 9 5 1 9l2-4Z", fill: color }));
    defs.append(arrow);
  }
  svg.append(defs);

  const center = svgEl("g", { transform: translate({ x: cx, y: cy }) });
  const [main, sub, color] = summary(cycle, state.activeProposal, options.progress?.checks);
  const dotsX = Math.min(121, rx - radius - 4);
  const dotsY = Math.min(compact ? 45 : 54, ry - radius - 4);
  const listings = state.allCommunityListings();
  // Line up the colored offers with their owners, keeping every loaded listing.
  nodes.forEach((node, i) => {
    const at = listings.findIndex(l => l.id === node.id);
    if (at < 0) return;
    const slot = Math.floor(i * listings.length / n);
    [listings[slot], listings[at]] = [listings[at], listings[slot]];
  });
  if (noDirect) {
    const matched = state.lastRingResult.stats?.nodeCount ?? listings.length;
    center.append(svgEl("title", {}, `No two-person swap found among ${matched} eligible listings.`));
  }
  center.append(svgEl("ellipse", { rx: dotsX + 4, ry: dotsY + 4, fill: "#fdfbf7" }));
  appendDots(center, listings, a => ({
    x: dotsX * Math.cos(a + start), y: dotsY * Math.sin(a + start),
  }), state, ids);
  if (noDirect) {
    center.append(text(compact ? -16 : -21, dotsX < 66 ? "No direct swap" : "No direct swap here", compact ? 11.5 : 15, 400, MUTED));
  }
  center.append(
    text(noDirect ? (compact ? 5 : 7) : -2, main, compact ? 16 : 22, 650),
    text((compact ? 16 : 20) + (noDirect ? 7 : 0), sub, compact ? 11.5 : 14, 550, color),
  );
  svg.append(center);
  enter("center", center, previous?.idle ? 230 : 0, 0);

  view.legs = [];
  view.members = new Map();
  const broken = edges.some(e => e.declined);
  const open = edges.some(e => e.status === "gap");
  // A validated receipt can precede the fresh matching result by a render.
  // Remember the repair only while the same pairs stay on screen.
  let repair;
  edges.forEach(({ from, to, status, label, declined }, i) => {
    const a = start + i * step;
    const begin = trimAngle(point, a, 1, radius + 2);
    const end = trimAngle(point, a + step, -1, radius + 5);
    const mid = (begin + end) / 2;
    const split = Math.min(trimAngle(point, mid, 1, compact ? 20 : 25) - mid, (end - begin) * .23);
    function arc(start, finish) {
      const p = point(start), q = point(finish);
      return `M${p.x} ${p.y} A${rx} ${ry} 0 0 1 ${q.x} ${q.y}`;
    }
    const following = options.leg === i;
    const group = svgEl("g", { class: "kula-leg" });
    const route = arc(begin, end);
    const gap = status === "gap";
    const d = gap ? arc(begin, mid - split) + arc(mid + split, end) : route;
    const path = svgEl("path", {
      class: "kula-edge", "data-edge-status": status, "data-from": from.id, "data-to": to.id,
      d, stroke: EDGE[status],
      "stroke-linecap": "round", fill: "none",
      "marker-end": `url(#kula-arrow-${status})`,
    });
    if (gap || status === "pending") path.setAttribute("stroke-dasharray", "5 7");
    const name = itemLabel(from.offer, to);
    const title = `${from.member} → ${to.member} · ${name} · ${label}`;
    const underlay = svgEl("path", { d, stroke: "white", opacity: .85, fill: "none" });
    group.append(svgEl("title", {}, title), underlay, path);
    if (gap) {
      const mark = svgEl("g", { class: "kula-break", "aria-hidden": true });
      for (const angle of [mid - split, mid + split]) {
        const { x, y } = point(angle);
        mark.append(svgEl("circle", { cx: x, cy: y, r: 3, stroke: EDGE.gap, "stroke-width": 2, fill: "#fdfbf7" }));
      }
      const blocked = declined || label === "Mismatch";
      mark.append(svgEl("path", {
        transform: translate(point(mid)), fill: EDGE.gap, "shape-rendering": "crispEdges",
        d: blocked ? "M-6 -2h12v4H-6Z" : "M-6 -6h2v-2h8v2h2v6H4v2H2v2h-4V0h4v-5h-4v2h-4Z M-2 6h4v3h-4Z",
      }));
      group.append(mark);
    }
    // Keep the entire crossing clickable, including its open water.
    group.append(svgEl("path", { d: route, stroke: "transparent", "stroke-width": 26, fill: "none" }));

    const angle = a + step / 2;
    const side = Math.round(Math.cos(angle));
    const top = Math.sin(angle) < 0;
    const dx = compact ? Math.max(54, cx * .31) : cx * .29;
    const x = cx + side * (cx - dx);
    // Leave room for both ends of the upper crossing and its moving crab.
    const margin = n === 4 && top ? (compact ? 34 : 46) : (compact ? 49 : 60);
    const y = top ? margin : cy * 2 - margin;
    const caption = svgEl("g", { class: "chart-tag", transform: translate({ x, y }), color: INK });
    const half = compact ? Math.min(dx - 6, 52) : 65;
    const size = compact ? 31 : 39;
    const tag = svgEl("path", {
      d: `M${4-half} -7H${half-4}v4h4v${compact ? 34 : 38}h-4v4H${4-half}v-4h-4V-3h4Z`,
      class: "cargo-tag",
    });
    caption.append(tag, placeIcon(from.offer, size, 0, -15),
      text(compact ? 11 : 13, shorten(name, compact ? 14 : 18), compact ? 12 : 15, 670),
      text(compact ? 26 : 30, label, compact ? 11.5 : 13, 500, status === "exact" ? MUTED : EDGE[status]));
    group.append(caption);
    if (options.onFollow) {
      group.setAttribute("tabindex", "0");
      group.setAttribute("data-follow-leg", i);
      group.setAttribute("role", "button");
      group.setAttribute("aria-label", "Follow " + title);
      group.onclick = () => options.onFollow(i);
      group.onkeydown = e => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          options.onFollow(i);
        }
      };
    }
    svg.append(group);
    const edge = { from: from.id, to: to.id, group, path, tag, underlay, begin, end, point, split,
      stop: gap ? mid - split : null, needsCheck: gap && !declined };
    view.legs.push(edge);
    highlightLeg(edge, following, options.leg >= 0, selected);
    const fresh = previous?.successor.get(from.id) !== to.id;
    const delay = (previous?.idle ? 160 : 0) + i * 45;
    enter(`leg-${i}`, group, fresh ? 230 : 0, delay);
    if (!gap && status !== "pending") {
      path.setAttribute("pathLength", 1);
      const joined = !changed && status === "prescreened" && previous.legs[i].needsCheck;
      if (joined) {
        repair ??= i;
        const half = split / (end - begin);
        enter(`line-${i}`, path, 310, 0, [
          { strokeDasharray: `${.5 - half} ${2 * half} ${.5 - half} 1` },
          { strokeDasharray: ".5 0 .5 1" },
        ], true);
      } else {
        enter(`line-${i}`, path, fresh ? 425 : 0, delay, [
          { strokeDasharray: "1", strokeDashoffset: 1 },
          { strokeDasharray: "1", strokeDashoffset: 0 },
        ]);
      }
    }
    view.successor.set(from.id, to.id);
  });
  if (!broken) {
    view.legs.forEach((edge, i) => {
      edge.boat = makeBoat(view, edge);
      if ((!open && selected === null) || options.leg === i) sail(view, i, changed);
    });
    if (!changed && !open && !state.activeProposal && selected === null && !(options.leg >= 0)) {
      if (!state.lastRingResult?.activeRing) view.repair = repair ?? previous.repair;
      else if (canMove) crossRepair(view, repair ?? previous.repair);
    }
  }

  nodes.forEach((node, i) => {
    const pos = point(start + step * i);
    const you = node.id === HUB_USER_ID;
    const meta = COMMUNITY_META[node.community];
    const interactive = !you && options.onSelectNode;
    const board = meta?.shortName || node.community;
    const target = svgEl("g", {
      class: interactive ? "kula-node-clickable" : "",
      transform: translate(pos), "data-community-node": node.community, "data-member-node": node.id,
      ...(interactive ? { role: "button", tabindex: 0, "aria-pressed": selected === node.id } : { role: "group" }),
      "aria-label": [interactive ? `Inspect ${node.member}` : node.member, !you && board,
        `Offers ${itemLabel(node.offer, edges[i].to)}`, node.status].filter(Boolean).join(", "),
    });
    const disc = svgEl("g", { class: "kula-disc" });
    const size = compact ? 65 : 88;
    const top = compact ? -32 : -44;
    const nameY = compact ? 20 : 27;
    const siteKey = you ? "self" : node.community;
    disc.append(svgEl("circle", { class: "kula-outline", r: radius + 5, fill: "transparent" }));
    if (state.activeCommunities.has(node.community) &&
        (!options.progress?.checks || options.progress.checks.has(`${node.id}->${edges[i].to.id}`))) {
      disc.append(svgEl("circle", { class: "kula-node-pulse", r: radius + 2, fill: "none", stroke: meta?.color || INK }));
    }
    const art = islandArt(siteKey);
    if (art) disc.append(sprite(art, 64, 40, size, top));
    else if (meta) disc.append(emblem(meta, -15, size * .48));
    disc.append(text(nameY, you ? "You" : shorten(node.member, 9), compact ? 16 : 20, 700));
    if (!you) disc.append(text(nameY + (compact ? 13 : 16), shorten(board, 12), compact ? 11.5 : 13.5, 520, "#30395d"));
    if (node.status === "confirmed" || node.status === "declined") {
      const check = node.status === "confirmed";
      const badge = svgEl("g", { transform: translate({ x: radius * .69, y: -radius * .69 }) });
      badge.append(
        svgEl("circle", { r: 11, fill: check ? EDGE.confirmed : EDGE.gap, stroke: "white", "stroke-width": 2 }),
        svgEl("path", { d: check ? "M-4 0 -1 3 4-3" : "M-3-3 3 3M-3 3 3-3", fill: "none", stroke: "white", "stroke-width": 2, "stroke-linecap": "round" }),
      );
      const prior = previous?.decisions?.get(node.id);
      if (prior === "pending" && !reduced) {
        badge.classList.add("decision-stamp");
      }
      disc.append(badge);
    }
    if (interactive) {
      view.members.set(node.id, target);
      target.onclick = () => options.onSelectNode(node);
      target.onkeydown = event => {
        if (event.key === "Enter" || event.key === " " || (event.key === "Escape" && view.options.selectedNodeId === node.id)) {
          event.preventDefault();
          options.onSelectNode(node);
        }
      };
    }

    target.append(disc);
    svg.append(target);
    view.positions.set(node.id, pos);
    if (!canMove) return;
    const origin = previous?.positions.get(previous.idle && !you ? node.community : node.id);
    if (changed && origin && Math.hypot(origin.x - pos.x, origin.y - pos.y) < 1) return;
    const dx = origin ? origin.x - pos.x : (pos.x - cx) * .18;
    const dy = origin ? origin.y - pos.y + (previous.searching ? previous.top - view.top : 0) : (pos.y - cy) * .18;
    enter(`member-${node.id}`, disc, origin ? 730 : 390, origin ? 0 : i * 36, [
      { transform: `translate(${dx}px, ${dy}px) scale(.95)`, opacity: origin ? .85 : 0 },
      { transform: "translate(0, 0) scale(1)", opacity: 1 },
    ]);
  });
}

const maps = new WeakMap();

function mapWidth(container) {
  return Math.min(700, Math.max(300, container.clientWidth || 640));
}

export function renderNetworkMap(container, state, options = {}) {
  const previous = maps.get(container);
  const width = mapWidth(container);
  const compact = width < 510;
  const cycle = options.progress?.boards ? null : displayCycle(state, options.progress?.checks, options.manualMeetup);
  const height = options.progress?.boards && compact ? 200 : (compact ? 370 : 428) + (cycle ? 0 : Math.max(0, COMMUNITY_KEYS.length - 4) * 36);
  const motion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  const reduced = Boolean(motion?.matches);
  const boards = options.progress?.boards;
  if (boards && previous?.routes?.size === boards.size && width === previous.width &&
      reduced === previous.reduced && [...boards.keys()].every(key => previous.routes.has(key))) {
    previous.state = state;
    previous.options = options;
    previous.top = container.getBoundingClientRect().top + window.scrollY;
    updateSearch(previous, state, boards);
    return;
  }
  const svg = svgEl("svg", {
    class: "kula-map-svg", viewBox: `0 0 ${width} ${height}`,
    "text-anchor": "middle", role: "group", "aria-label": cycle ? "Swap ring, clockwise" : "Community network",
  });
  const view = {
    svg, width, height, top: container.getBoundingClientRect().top + window.scrollY, cx: width / 2, cy: height / 2, compact, reduced, state, options,
    idle: !cycle, positions: new Map(), successor: new Map(), previous,
    decisions: new Map(cycle?.nodes.map(node => [node.id, node.status])),
  };
  if (!previous) {
    const refresh = () => {
      const current = maps.get(container);
      if (container.isConnected) renderNetworkMap(container, current.state, current.options);
    };
    if (window.ResizeObserver) {
      const watcher = new ResizeObserver(() => {
        if (maps.get(container)?.width !== mapWidth(container)) refresh();
      });
      watcher.observe(container);
    }
    motion?.addEventListener?.("change", refresh);
  }
  const focus = container.contains(document.activeElement) && document.activeElement.dataset;
  previous?.stop?.();
  maps.set(container, view);
  if (options.progress?.boards) drawSearch(view);
  else if (cycle) drawRing(view, cycle);
  else drawBoards(view);
  view.previous = null;
  container.replaceChildren(svg);

  if (focus) {
    const targets = [...svg.querySelectorAll("[tabindex]")];
    const match = targets.find(el => focus.followLeg !== undefined ? el.dataset.followLeg === focus.followLeg
      : focus.memberNode
      ? el.dataset.memberNode === focus.memberNode
      : el.dataset.communityNode === focus.communityNode);
    match?.focus({ preventScroll: true });
  }
}

function drawBoards(view) {
  const { svg, state, compact, cx, cy, width, height, positions, previous } = view;
  const count = COMMUNITY_KEYS.length;
  const dense = compact && count > 4;
  const radius = dense ? 41 : compact ? 46 : 61;
  const hubRadius = dense ? 49 : compact ? 55 : 75;
  const angles = COMMUNITY_KEYS.map((_, i) => -Math.PI / 2 - TAU * (i + (count % 2 ? 0 : .5)) / count);
  const rx = Math.min(width * .4, cx - radius - 10);
  const ry = (cy - radius - 15) / Math.max(.1, ...angles.map(a => Math.abs(Math.sin(a))));
  const keep = previous?.idle && previous.width === width && previous.height === height;
  const links = svgEl("g", { fill: "none", "aria-hidden": "true" });
  svg.append(links);

  function body(key, name, home, r) {
    const pos = keep && previous.positions.get(key);
    const outer = svgEl("g", {
      class: "kula-board-draggable", "data-community-node": key, tabindex: 0,
      role: "group", "aria-label": name, "aria-description": "Drag or use the arrow keys to move. Home restores the position.",
    });
    const inner = svgEl("g", { class: "kula-disc" });
    inner.append(svgEl("circle", { class: "kula-outline", r: r + 4, fill: "none" }));
    outer.append(inner);
    svg.append(outer);
    const b = { x: pos?.x ?? home.x, y: pos?.y ?? home.y, vx: 0, vy: 0, r, home, inner, outer };
    positions.set(key, b);
    return b;
  }

  const { offer, want } = state.youConfig;
  const hub = body("hub", `You offer ${itemLabel(offer)} and want ${itemLabel(want)}`, { x: cx, y: cy }, hubRadius);
  if (state.isTurnRunning) {
    hub.inner.append(svgEl("circle", { class: "kula-node-pulse", r: hubRadius + 2, stroke: ACCENT, fill: "none" }));
  }
  const size = compact ? 28 : 39;
  const pair = svgEl("g", { color: "#fff" });
  pair.append(
    placeIcon(offer, size, -size, -9),
    svgEl("path", { d: "M-8-9H8M3-14 8-9 3-4", stroke: "#fdfbf7", "stroke-width": 2, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }),
    placeIcon(want, size, size, -9),
  );
  hub.inner.append(svgEl("circle", { r: hubRadius, fill: INK }), pair, text(compact ? 23 : 32, "You", compact ? 17 : 22, 650, "#fff"));

  const today = state.getToday?.();
  COMMUNITY_KEYS.forEach((key, index) => {
    const meta = COMMUNITY_META[key];
    const busy = state.activeCommunities.has(key);
    const issue = state.boardIssues?.get(key);
    const listings = state.offersByCommunity.get(key)?.filter(listing =>
      !state.excludedIds?.has(listing.id) && (!listing.expiresAt || !today || listing.expiresAt >= today));
    const loaded = Boolean(listings);
    const off = view.options.selectedBoards?.has(key) === false;
    const status = off ? "Off" : (busy ? "Checking…" : issue === "consent" ? "Skipped" : issue ? "No reply"
      : listings ? `${listings.length} ${listings.length === 1 ? "offer" : "offers"}` : "");
    const x = cx + rx * Math.cos(angles[index]);
    const y = cy + ry * Math.sin(angles[index]);
    const board = body(key, [meta.shortName, status].filter(Boolean).join(", "), { x, y }, radius);
    board.spoke = svgEl("path", {
      class: busy ? "kula-spoke-streaming" : "kula-spoke",
      stroke: busy || loaded ? meta.color : "#9091c2", "stroke-width": busy ? 2 : 1.6,
      "stroke-dasharray": busy ? "6 7" : loaded ? "none" : "3 5", "stroke-linecap": "round",
    });
    if (!off) links.append(board.spoke);
    const { inner } = board;
    if (busy && !off) inner.append(svgEl("circle", {
      class: "kula-node-pulse", r: radius + 2, fill: "none", stroke: meta.color,
    }));
    inner.append(svgEl("circle", { r: radius, fill: off ? "#eeedf7" : "#fdfbf7", stroke: meta.color, "stroke-dasharray": loaded ? "none" : "2 4" }));
    if (!off && listings?.length) {
      appendDots(inner, listings, a => ({
        x: (radius + 6) * Math.cos(a), y: (radius + 6) * Math.sin(a),
      }), state);
    }
    const shift = status ? (compact ? -7 : -10) : 0;
    inner.append(
      emblem(meta, (compact ? -11 : -13) + shift, compact ? 26 : 35),
      text((compact ? 17 : 23) + shift, shorten(meta.shortName, 12), dense ? 12 : compact ? 13 : 17, 650),
    );
    if (status) inner.append(text(compact ? 27 : 33, status, compact ? 11.5 : 14, 450, issue ? EDGE.gap : INK));
  });

  const failed = [];
  const community = id => id === HUB_USER_ID ? "hub" : state.allCommunityListings().find(l => l.id === id)?.community;
  for (const { gap, reason } of state.failedGapAttempts.values()) {
    const a = positions.get(gap.fromCommunity || community(gap.fromId));
    const b = positions.get(gap.toCommunity || community(gap.toId));
    if (!a || !b || a === b) continue;
    const line = svgEl("path", {
      class: "kula-edge", stroke: EDGE.gap, "stroke-width": 2.3, "stroke-dasharray": "6 5", "data-edge-status": "gap",
    });
    line.append(svgEl("title", {}, reason));
    links.append(line);
    failed.push({ a, b, line });
  }
  enableDrag(view, hub, failed);
}

function enableDrag(view, hub, failed) {
  const { width, height, positions, svg, reduced } = view;
  const bodies = [...positions.values()];
  let drag = null;
  let frame;
  let lastTime;

  function paint() {
    for (const b of bodies) {
      b.outer.setAttribute("transform", translate(b));
      if (b.spoke) {
        const cx = (b.x + hub.x) / 2 - (b.y - hub.y) * .17 - (b.vx - hub.vx);
        const cy = (b.y + hub.y) / 2 + (b.x - hub.x) * .17 - (b.vy - hub.vy);
        b.spoke.setAttribute("d", `M${b.x} ${b.y} Q${cx} ${cy} ${hub.x} ${hub.y}`);
      }
    }
    for (const { a, b, line } of failed) line.setAttribute("d", `M${a.x} ${a.y} L${b.x} ${b.y}`);
  }

  function constrain() {
    // Resolve multiple contacts when the user pushes a neighbor up against the frame.
    for (let pass = 0; pass < 20; pass++) {
      let contact = false;
      for (let i = 0; i < bodies.length; i++) {
        const a = bodies[i];
        for (let j = i + 1; j < bodies.length; j++) {
          const b = bodies[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const distance = Math.hypot(dx, dy);
          const depth = a.r + b.r + 14 - distance;
          if (depth < .05) continue;
          contact = true;
          const nx = distance ? dx / distance : 1;
          const ny = distance ? dy / distance : 0;
          const weight = drag?.body === a ? .28 : drag?.body === b ? .72 : .5;
          a.x -= nx * depth * weight;
          a.y -= ny * depth * weight;
          b.x += nx * depth * (1 - weight);
          b.y += ny * depth * (1 - weight);
          if (!pass && !reduced) {
            const impulse = Math.max(0, (a.vx - b.vx) * nx + (a.vy - b.vy) * ny) * .7;
            a.vx -= nx * impulse;
            a.vy -= ny * impulse;
            b.vx += nx * impulse;
            b.vy += ny * impulse;
          }
        }
      }
      for (const b of bodies) {
        const min = b.r + 10;
        if (b.x < min || b.x > width - min) b.vx *= -.28;
        if (b.y < min || b.y > height - min) b.vy *= -.28;
        b.x = Math.max(min, Math.min(width - min, b.x));
        b.y = Math.max(min, Math.min(height - min, b.y));
      }
      if (pass && !contact) break;
    }
  }

  function tick(now) {
    if (!svg.isConnected) return;
    const step = Math.min(1.6, (now - lastTime) / 16.67);
    lastTime = now;
    let moving = false;
    for (const b of bodies) {
      if (drag?.body === b) continue;
      b.vx *= Math.pow(.85, step);
      b.vy *= Math.pow(.85, step);
      b.x += b.vx * step;
      b.y += b.vy * step;
      if (Math.hypot(b.vx, b.vy) > .05) moving = true;
    }
    constrain();
    paint();
    if (moving) frame = requestAnimationFrame(tick);
  }

  function move(event) {
    if (!drag || drag.pointer !== event.pointerId) return;
    const b = drag.body;
    const bounds = svg.getBoundingClientRect();
    const x = drag.x + (event.clientX - drag.clientX) * width / bounds.width;
    const y = drag.y + (event.clientY - drag.clientY) * height / bounds.height;
    const dt = Math.max(8, event.timeStamp - drag.time);
    drag.time = event.timeStamp;
    const velocity = d => reduced ? 0 : Math.max(-9, Math.min(9, d * 10 / dt));
    b.vx = velocity(x - b.x);
    b.vy = velocity(y - b.y);
    b.x = x;
    b.y = y;
    constrain();
    paint();
  }

  function release(event) {
    if (!drag || (event.pointerId !== undefined && event.pointerId !== drag.pointer)) return;
    const { body, time } = drag;
    drag = null;
    body.outer.classList.remove("is-dragging");
    if (event.type !== "pointerup" || event.timeStamp - time > 80) body.vx = body.vy = 0;
    if (reduced) {
      constrain();
      paint();
    } else {
      lastTime = performance.now();
      frame = requestAnimationFrame(tick);
    }
  }

  for (const b of bodies) {
    b.outer.onpointerdown = event => {
      if (drag || event.button !== 0 || event.isPrimary === false) return;
      event.preventDefault();
      if (frame) cancelAnimationFrame(frame);
      const { pointerId, clientX, clientY, timeStamp } = event;
      drag = { body: b, pointer: pointerId, clientX, clientY, x: b.x, y: b.y, time: timeStamp };
      b.vx = b.vy = 0;
      b.outer.classList.add("is-dragging");
      b.outer.setPointerCapture(pointerId);
    };
    b.outer.onpointermove = move;
    b.outer.onpointerup = release;
    b.outer.onpointercancel = release;
    b.outer.onlostpointercapture = release;
    b.outer.onkeydown = event => {
      if (drag) return;
      const amount = event.shiftKey ? 32 : 12;
      if (event.key === "ArrowRight") b.x += amount;
      else if (event.key === "ArrowLeft") b.x -= amount;
      else if (event.key === "ArrowDown") b.y += amount;
      else if (event.key === "ArrowUp") b.y -= amount;
      else if (event.key === "Home") Object.assign(b, b.home);
      else return;
      event.preventDefault();
      b.vx = b.vy = 0;
      constrain();
      paint();
    };
  }
  paint();
  window.addEventListener("blur", release);
  view.stop = () => {
    if (frame) cancelAnimationFrame(frame);
    window.removeEventListener("blur", release);
  };
}
