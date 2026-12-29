import { COMMUNITY_KEYS, COMMUNITY_META, HUB_USER_ID } from "./lib/catalog.js";
import { itemIcon, itemLabel } from "./item-icons.js";

const INK = "#201f1b";
const MUTED = "#655f56";
const ACCENT = "#bd4b20";
const EDGE = { exact: INK, gap: "#af500d", prescreened: "#b85000", confirmed: "#157a3e", pending: MUTED };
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
  const mark = {
    maple: "M12 21V10M12 18l-6 1 1.5-3L2 11l4-.5-1-4 4 2L12 2l3 6.5 4-2-1 4 4 .5-5.5 5 1.5 3z",
    riverside: "M2 9q2.5-3 5 0t5 0 5 0 5 0M2 15q2.5-3 5 0t5 0 5 0 5 0",
    fixit: "M12 9a5.5 5.5 0 0 1 7-6l-4 4 2 2 4-4a5.5 5.5 0 0 1-6 7l-8 8a2.1 2.1 0 0 1-3-3z",
    tool_library: "M12 2 21 7v10l-9 5-9-5V7l9-5Zm3.5 10a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0Z",
  }[meta.key];
  const color = meta.color || ACCENT;
  if (!mark) return text(y + size * .3, meta.shortName[0], size * .85, 650, color);
  return svgEl("path", {
    d: mark, transform: `translate(0 ${y}) scale(${size / 24}) translate(-12 -12)`,
    fill: "none", stroke: color, "stroke-width": 1.8, "stroke-linecap": "round", "stroke-linejoin": "round",
  });
}

function displayCycle(state, checks) {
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
      const result = checks?.get(`${from.id}->${to.id}`);
      const labels = { pass: "✓ Pre-screened", fail: "Mismatch", checking: "Checking…",
        skipped: "Skipped", error: "No reply", replied: "Replied" };
      status = result === "pass" ? "prescreened" : "gap";
      label = labels[result] || (edge.kind === "policy_gap" ? "Public spot?" : "Needs check");
    } else if (edge.status === "prescreened_pass") {
      status = "prescreened";
      label = "✓ Pre-screened";
    }
    return { from, to, status, label };
  });
  return { nodes, edges };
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
      class: "kula-dot", "data-listing-dot": listing.id, cx: x, cy: y,
      r: active ? 2.8 : 1.55, fill: active ? COMMUNITY_META[listing.community]?.color || INK : "#d2cec5",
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

function drawRing(view, cycle) {
  const { svg, state, options, cx, cy, compact, reduced, previous } = view;
  const { nodes, edges } = cycle;
  const n = nodes.length;
  const radius = compact ? 39 : 51;
  const step = TAU / n;
  const start = n === 2 ? -Math.PI : -Math.PI / 2;
  const rx = cx - radius - (compact ? 9 : 40);
  const ry = cy - radius - (n === 4 ? 10 : 46);
  const point = a => ({ x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) });
  const ids = new Set(nodes.map(node => node.id));
  const selected = ids.has(options.selectedNodeId) ? options.selectedNodeId : null;
  const changed = previous && (previous.idle || edges.some(e => previous.successor.get(e.from.id) !== e.to.id));
  const canMove = previous && !reduced && previous.width === view.width;
  view.animations = new Map();

  // An assistant event can refresh the whole Hub while the ring is forming.
  function enter(key, el, duration, delay, frames = [{ opacity: 0 }, { opacity: 1 }]) {
    if (!canMove || !el.animate) return;
    const running = previous.animations?.get(key);
    if (!changed && running?.playState === "running") {
      running.effect.target = el;
      view.animations.set(key, running);
    } else if (changed && duration) {
      view.animations.set(key, el.animate(frames, { duration, delay, fill: "backwards", easing: EASE }));
    }
  }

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
  const dotsX = rx - radius - 10;
  const dotsY = ry - radius - 10;
  const listings = state.allCommunityListings();
  // Line up the colored offers with their owners, keeping every loaded listing.
  nodes.forEach((node, i) => {
    const at = listings.findIndex(l => l.id === node.id);
    if (at < 0) return;
    const slot = Math.floor(i * listings.length / n);
    [listings[slot], listings[at]] = [listings[at], listings[slot]];
  });
  appendDots(center, listings, a => ({
    x: dotsX * Math.cos(a + start), y: dotsY * Math.sin(a + start),
  }), state, ids);
  center.append(
    text(-2, main, compact ? 16 : 22, 650),
    text(compact ? 16 : 20, sub, compact ? 11.5 : 14, 550, color),
  );
  svg.append(center);
  enter("center", center, previous?.idle ? 240 : 0, 140);

  edges.forEach(({ from, to, status, label }, i) => {
    const a = start + i * step;
    const p = point(trimAngle(point, a, 1, radius + 6));
    const q = point(trimAngle(point, a + step, -1, radius + 9));
    const dim = selected && selected !== from.id && selected !== to.id;
    const group = svgEl("g", { class: "kula-leg" });
    const path = svgEl("path", {
      class: "kula-edge", "data-edge-status": status, "data-from": from.id, "data-to": to.id,
      d: `M${p.x} ${p.y} A${rx} ${ry} 0 0 1 ${q.x} ${q.y}`,
      stroke: EDGE[status], opacity: dim ? .36 : 1,
      "stroke-width": selected && !dim ? 2.8 : 2.2, "stroke-linecap": "round", fill: "none",
      "marker-end": `url(#kula-arrow-${status})`,
    });
    if (status === "gap") path.setAttribute("stroke-dasharray", "5 6");
    const name = itemLabel(from.offer);
    group.append(svgEl("title", {}, `${from.member} → ${to.member} · ${name} · ${label}`), path);

    const angle = a + step / 2;
    const side = Math.round(Math.cos(angle));
    const x = cx + side * (cx - (compact ? Math.max(48, cx * .32) : cx * .34));
    const top = Math.sin(angle) < 0;
    const y = top ? (compact ? 36 : 47) : cy * 2 - (compact ? 42 : 47);
    const caption = svgEl("g", { transform: translate({ x, y }), color: INK });
    caption.append(
      placeIcon(from.offer, compact ? 29 : 37, 0, -15),
      text(15, shorten(name, compact ? 14 : 18), compact ? 12 : 15, 630),
      text(compact ? 31 : 34, label, compact ? 11.5 : 13, 500, status === "exact" ? MUTED : EDGE[status]),
    );
    group.append(caption);
    svg.append(group);

    const fresh = previous?.successor.get(from.id) !== to.id;
    const delay = (previous?.idle ? 165 : 45) + i * 35;
    enter(`leg-${i}`, group, fresh ? 225 : 0, delay);
    if (status !== "gap") {
      path.setAttribute("pathLength", 1);
      enter(`line-${i}`, path, fresh ? 285 : 0, delay, [
        { strokeDasharray: "1", strokeDashoffset: 1 },
        { strokeDasharray: "1", strokeDashoffset: 0 },
      ]);
    }
    view.successor.set(from.id, to.id);
  });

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
        `Offers ${itemLabel(node.offer)}`, node.status].filter(Boolean).join(", "),
    });
    const disc = svgEl("g", { class: "kula-disc" });
    const fill = you ? INK : meta?.soft || "#f4eadf";
    disc.append(svgEl("circle", { class: "kula-outline", r: radius + 4, fill: "none" }));
    if (state.activeCommunities.has(node.community) &&
        (!options.progress?.checks || options.progress.checks.has(`${node.id}->${edges[i].to.id}`))) {
      disc.append(svgEl("circle", { class: "kula-node-pulse", r: radius + 2, fill: "none", stroke: meta?.color || INK }));
    }
    disc.append(svgEl("circle", { r: radius, fill }));
    if (you) {
      disc.append(text(7, "You", compact ? 18 : 22, 650, "#fff"));
    } else {
      if (meta) disc.append(emblem(meta, compact ? -20 : -26, compact ? 17 : 21));
      disc.append(
        text(6, shorten(node.member, 9), compact ? 16 : 19, 660),
        text(compact ? 21 : 25, shorten(board, 12), compact ? 11.25 : 12.5, 500),
      );
    }
    if (node.status === "confirmed" || node.status === "declined") {
      const check = node.status === "confirmed";
      const badge = svgEl("g", { transform: translate({ x: radius * .69, y: -radius * .69 }) });
      badge.append(
        svgEl("circle", { r: 11, fill: check ? EDGE.confirmed : EDGE.gap, stroke: "white", "stroke-width": 2 }),
        svgEl("path", { d: check ? "M-4 0 -1 3 4-3" : "M-3-3 3 3M-3 3 3-3", fill: "none", stroke: "white", "stroke-width": 2, "stroke-linecap": "round" }),
      );
      disc.append(badge);
    }
    if (interactive) {
      target.onclick = () => options.onSelectNode(node);
      target.onkeydown = event => {
        if (event.key === "Enter" || event.key === " " || (event.key === "Escape" && selected === node.id)) {
          event.preventDefault();
          options.onSelectNode(node);
        }
      };
    }

    target.append(disc);
    svg.append(target);
    view.positions.set(node.id, pos);
    if (!canMove) return;
    const origin = previous.positions.get(previous.idle ? node.community : node.id);
    if (changed && origin && Math.hypot(origin.x - pos.x, origin.y - pos.y) < 1) return;
    const dx = origin ? origin.x - pos.x : (pos.x - cx) * .18;
    const dy = origin ? origin.y - pos.y : (pos.y - cy) * .18;
    enter(`member-${node.id}`, disc, origin ? 475 : 325, origin ? 0 : i * 36, [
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
  const cycle = displayCycle(state, options.progress?.checks);
  const height = (compact ? 370 : 424) + (cycle ? 0 : Math.max(0, COMMUNITY_KEYS.length - 4) * 36);
  const motion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  const reduced = Boolean(motion?.matches);
  const svg = svgEl("svg", {
    class: "kula-map-svg", viewBox: `0 0 ${width} ${height}`,
    "text-anchor": "middle", role: "group", "aria-label": cycle ? "Swap ring, clockwise" : "Community network",
  });
  const view = {
    svg, width, height, cx: width / 2, cy: height / 2, compact, reduced, state, options,
    idle: !cycle, positions: new Map(), successor: new Map(), previous,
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
  if (cycle) drawRing(view, cycle);
  else drawBoards(view);
  view.previous = null;
  container.replaceChildren(svg);

  if (focus) {
    const targets = [...svg.querySelectorAll("[tabindex]")];
    const match = targets.find(el => focus.memberNode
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
    svgEl("path", { d: "M-8-9H8M3-14 8-9 3-4", stroke: "#f69764", "stroke-width": 2, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }),
    placeIcon(want, size, size, -9),
  );
  hub.inner.append(svgEl("circle", { r: hubRadius, fill: INK }), pair, text(compact ? 23 : 32, "You", compact ? 17 : 22, 650, "#fff"));

  COMMUNITY_KEYS.forEach((key, index) => {
    const meta = COMMUNITY_META[key];
    const busy = state.activeCommunities.has(key);
    const current = view.options.progress?.boards?.get(key);
    const issue = current?.issue ?? state.boardIssues?.get(key);
    const listings = current ? null : state.offersByCommunity.get(key);
    const loaded = current?.count !== undefined || Boolean(listings);
    const off = view.options.selectedBoards?.has(key) === false;
    const status = off ? "Off" : current?.label || (busy ? "Checking…" : issue === "consent" ? "Skipped" : issue ? "No reply"
      : listings ? `${listings.length} ${listings.length === 1 ? "offer" : "offers"}` : "");
    const x = cx + rx * Math.cos(angles[index]);
    const y = cy + ry * Math.sin(angles[index]);
    const board = body(key, [meta.shortName, status].filter(Boolean).join(", "), { x, y }, radius);
    board.spoke = svgEl("path", {
      class: busy ? "kula-spoke-streaming" : "kula-spoke",
      stroke: busy || loaded ? meta.color : "#b7afa3", "stroke-width": busy ? 2 : 1.6,
      "stroke-dasharray": busy ? "6 7" : loaded ? "none" : "3 5", "stroke-linecap": "round",
    });
    if (!off) links.append(board.spoke);
    const { inner } = board;
    if (busy && !off) inner.append(svgEl("circle", {
      class: "kula-node-pulse", r: radius + 2, fill: "none", stroke: meta.color,
    }));
    inner.append(svgEl("circle", { r: radius, fill: off ? "#ebe8e2" : meta.soft || "#f4eadf" }));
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
