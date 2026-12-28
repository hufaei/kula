// Living Modernist Folio Kula Ring SVG:
// - Idle: 60fps spring-physics + zero-overlap elastic collision + squash-and-stretch deformation + throw momentum
// - Searching: animated data-stream elastic threads flowing into You (browser-local sly_data)
// - Ring discovered: smooth unordered -> ordered convergence into true cyclic Kula Ring
// - Tufte inline arc pills + 60 compass ticks + clickable member nodes
import { COMMUNITY_KEYS, COMMUNITY_META, HUB_USER_ID, labelForTag } from "./lib/catalog.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const CX = 320;
const CY = 228;
const R = 132;

const PALETTE = {
  surface: "#ffffff",
  line: "#e4e1d6",
  ink: "#141413",
  muted: "#626059",
  subtle: "#858279",
  red: "#c92a2a",
  redSoft: "#fef2f2",
  amber: "#b85000",
  amberSoft: "#fff7ed",
  green: "#157a3e",
  greenSoft: "#effbf3",
};

// Persistent physical bodies for the unlinked idle network
const bodies = {
  hub:          { key: "hub",          x: CX,  y: CY,  vx: 0, vy: 0, hx: CX,  hy: CY,  hw: 35, hh: 35, sx: 1, sy: 1, vsx: 0, vsy: 0, rot: 0, phase: 0.0 },
  maple:        { key: "maple",        x: 146, y: 122, vx: 0, vy: 0, hx: 146, hy: 122, hw: 70, hh: 28, sx: 1, sy: 1, vsx: 0, vsy: 0, rot: 0, phase: 0.9 },
  riverside:    { key: "riverside",    x: 494, y: 122, vx: 0, vy: 0, hx: 494, hy: 122, hw: 70, hh: 28, sx: 1, sy: 1, vsx: 0, vsy: 0, rot: 0, phase: 2.1 },
  fixit:        { key: "fixit",        x: 146, y: 334, vx: 0, vy: 0, hx: 146, hy: 334, hw: 70, hh: 28, sx: 1, sy: 1, vsx: 0, vsy: 0, rot: 0, phase: 3.4 },
  tool_library: { key: "tool_library", x: 494, y: 334, vx: 0, vy: 0, hx: 494, hy: 334, hw: 70, hh: 28, sx: 1, sy: 1, vsx: 0, vsy: 0, rot: 0, phase: 4.7 },
};

const COMMUNITY_EMBLEMS = {
  maple:        { bg: "#f7e6c4", fg: "#9a4a06" },
  riverside:    { bg: "#e0f2fe", fg: "#0369a1" },
  fixit:        { bg: "#dcf0e3", fg: "#1b3b2b" },
  tool_library: { bg: "#e0e7ff", fg: "#3730a3" },
};

function appendCommunityBadge(parent, key, cx, cy, size = 24, { halo = false } = {}) {
  const style = COMMUNITY_EMBLEMS[key];
  if (!style) return;
  const g = svgEl("g");
  const half = size / 2;
  g.append(svgEl("rect", {
    x: (cx - half).toFixed(1),
    y: (cy - half).toFixed(1),
    width: size,
    height: size,
    rx: (size * 0.28).toFixed(1),
    fill: style.bg,
    ...(halo ? { stroke: "#ffffff", "stroke-width": 1.8 } : {}),
  }));
  const iconScale = (size * 0.62) / 24;
  const iconG = svgEl("g", {
    transform: `translate(${(cx - 12 * iconScale).toFixed(2)}, ${(cy - 12 * iconScale).toFixed(2)}) scale(${iconScale.toFixed(3)})`,
    fill: "none",
    stroke: style.fg,
    "stroke-width": 2.1,
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
  });
  if (key === "maple") {
    iconG.append(svgEl("path", { d: "M12 3v18M12 8l5-3-1.5 5L20 11l-4 3 1 3-5-2-5 2 1-3-4-3 4.5-1L7 5z" }));
  } else if (key === "riverside") {
    iconG.append(svgEl("path", { d: "M2 9.5c2-2 4-2 6 0s4 2 6 0 4-2 6 0" }));
    iconG.append(svgEl("path", { d: "M2 15.5c2-2 4-2 6 0s4 2 6 0 4-2 6 0" }));
  } else if (key === "fixit") {
    iconG.append(svgEl("path", { d: "M14.7 6.3a4.5 4.5 0 0 0-6.2 6.2L3 18l3 3 5.5-5.5a4.5 4.5 0 0 0 6.2-6.2l-2.6 2.6-2.2-2.2 1.8-3.4z" }));
  } else if (key === "tool_library") {
    iconG.append(svgEl("polygon", { points: "12 3 20 7.5 20 16.5 12 21 4 16.5 4 7.5 12 3" }));
    iconG.append(svgEl("circle", { cx: 12, cy: 12, r: 2.8 }));
  }
  g.append(iconG);
  parent.append(g);
}

const BODY_LIST = Object.values(bodies);
let prevMode = "idle";
let activeRafId = null;
let activeCleanup = null;
const lastRenderedPos = new Map(BODY_LIST.map(b => [b.key, { x: b.x, y: b.y }]));

function stopPhysicsLoop() {
  if (activeRafId !== null) {
    cancelAnimationFrame(activeRafId);
    activeRafId = null;
  }
  if (activeCleanup) {
    activeCleanup();
    activeCleanup = null;
  }
}

function prefersReducedMotion() {
  try { return window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches; } catch { return false; }
}

function svgEl(tag, attrs = {}, text) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== null) node.setAttribute(k, String(v));
  }
  if (text !== undefined) node.textContent = text;
  return node;
}

function clampText(str, max = 21) {
  const s = String(str || "").trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function shortOfferLabel(node) {
  if (!node?.offer) return "Swap item";
  if (node.id === HUB_USER_ID && node.offer.text && node.offer.text.length <= 28 && !node.offer.text.includes(".")) {
    return clampText(node.offer.text, 20);
  }
  const tagged = node.offer.category && node.offer.tag && node.offer.category !== "custom"
    ? labelForTag(node.offer.category, node.offer.tag)
    : "";
  const raw = tagged || node.offer.text || "Swap item";
  return clampText(
    raw
      .replace(/24-inch desktop monitor/i, '24" monitor')
      .replace(/35mm film camera/i, "Film camera")
      .replace(/Electronics soldering/i, "Circuit soldering"),
    20
  );
}

function shortEdgeAnnotations(edge, fromNode, visualStatus) {
  const item = shortOfferLabel(fromNode);
  if (visualStatus === "confirmed") return { title: item, sub: "✓ Confirmed" };
  if (visualStatus === "prescreened") {
    const terms = edge.prescreen?.terms || "Pre-screened";
    return { title: item, sub: clampText(terms.includes("Plaza") ? "Public meetup ok" : "Pre-screened", 20) };
  }
  if (visualStatus === "gap") {
    if (edge.kind === "policy_gap") return { title: item, sub: "Public spot?" };
    return { title: clampText(`${item} ?`, 20), sub: "Needs check" };
  }
  return { title: item, sub: "Exact match" };
}

function edgeVisualStyle(status) {
  if (status === "gap") return { stroke: PALETTE.red, width: 2.2, dash: "6 4", bg: PALETTE.redSoft, fg: PALETTE.red, border: PALETTE.red };
  if (status === "prescreened") return { stroke: PALETTE.amber, width: 2.4, dash: "", bg: PALETTE.amberSoft, fg: PALETTE.amber, border: PALETTE.amber };
  if (status === "confirmed") return { stroke: PALETTE.green, width: 2.6, dash: "", bg: PALETTE.greenSoft, fg: PALETTE.green, border: PALETTE.green };
  return { stroke: PALETTE.ink, width: 2.0, dash: "", bg: "#ffffff", fg: PALETTE.ink, border: PALETTE.line };
}

function resolveDisplayCycle(state) {
  if (state.activeProposal && state.ringSnapshot?.nodes?.length && state.ringSnapshot?.edges?.length) {
    const memberById = new Map(state.activeProposal.members.map(m => [m.listingId, m]));
    const statusMap = new Map(state.activeProposal.members.map(m => [m.listingId, m.status]));
    const nodes = state.ringSnapshot.nodes.map(n => ({
      ...n,
      offer: n.offer || memberById.get(n.id)?.gives || null,
    }));
    const edges = state.ringSnapshot.edges.map((e, i) => {
      const fromStatus = statusMap.get(e.fromId);
      const toStatus = statusMap.get(e.toId);
      const confirmed = (e.fromId === HUB_USER_ID || fromStatus === "confirmed") && (e.toId === HUB_USER_ID || toStatus === "confirmed");
      const declined = fromStatus === "declined" || toStatus === "declined";
      return {
        ...e,
        fromNode: nodes[i],
        visualStatus: declined ? "gap" : confirmed ? "confirmed" : "prescreened",
        animateDraw: false,
      };
    });
    return { nodes, edges, mode: "proposal" };
  }

  const ring = state.lastRingResult?.activeRing;
  if (ring?.nodes?.length) {
    return {
      nodes: ring.nodes,
      edges: ring.edges.map((e, i) => ({
        ...e,
        fromNode: ring.nodes[i],
        visualStatus: e.status === "prescreened_pass" ? "prescreened" : "exact",
        animateDraw: true,
      })),
      mode: "ring",
    };
  }

  const cand = state.lastRingResult?.candidateRing;
  if (cand?.nodes?.length) {
    return {
      nodes: cand.nodes,
      edges: cand.edges.map((e, i) => ({
        ...e,
        fromNode: cand.nodes[i],
        visualStatus: e.status === "open_gap"
          ? "gap"
          : e.status === "prescreened_pass"
            ? "prescreened"
            : "exact",
        animateDraw: false,
      })),
      mode: "gaps",
    };
  }

  return null;
}

function pillCenterForArc(n, idx, midRad) {
  if (n === 4) {
    const corners = [
      { x: CX + 178, y: CY - 102 },
      { x: CX + 178, y: CY + 102 },
      { x: CX - 178, y: CY + 102 },
      { x: CX - 178, y: CY - 102 },
    ];
    return corners[idx];
  }
  if (n === 2) {
    return idx === 0 ? { x: CX + R + 72, y: CY } : { x: CX - R - 72, y: CY };
  }
  const dist = R + 66;
  return {
    x: Math.max(76, Math.min(564, CX + Math.cos(midRad) * dist)),
    y: Math.max(74, Math.min(392, CY + Math.sin(midRad) * dist)),
  };
}

function svgPointFromEvent(svg, evt) {
  const rect = svg.getBoundingClientRect();
  if (!rect.width || !rect.height) return { x: CX, y: CY };
  return {
    x: ((evt.clientX - rect.left) / rect.width) * 640,
    y: ((evt.clientY - rect.top) / rect.height) * 468,
  };
}

function applySquash(body, nx, ny, intensity) {
  const mag = Math.min(0.085, Math.max(0.014, intensity));
  // Subtle, critically-damped tactile compression along impact axis (crisp, not jelly)
  if (Math.abs(nx) >= Math.abs(ny)) {
    body.vsx -= mag * 0.45;
    body.vsy += mag * 0.36;
  } else {
    body.vsy -= mag * 0.45;
    body.vsx += mag * 0.36;
  }
}

function clampBodyToBounds(b) {
  const minX = b.hw + 12;
  const maxX = 640 - b.hw - 12;
  const minY = b.hh + 14;
  const maxY = 454 - b.hh;
  if (b.x < minX) { b.x = minX; if (b.vx < 0) b.vx = -b.vx * 0.25; }
  else if (b.x > maxX) { b.x = maxX; if (b.vx > 0) b.vx = -b.vx * 0.25; }
  if (b.y < minY) { b.y = minY; if (b.vy < 0) b.vy = -b.vy * 0.25; }
  else if (b.y > maxY) { b.y = maxY; if (b.vy > 0) b.vy = -b.vy * 0.25; }
}

function elasticSpokePath(a, b) {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const lagX = mx - (a.vx - b.vx) * 1.15;
  const lagY = my - (a.vy - b.vy) * 1.15;
  return `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} Q ${lagX.toFixed(1)} ${lagY.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
}

export function renderNetworkMap(container, state, { selectedNodeId = null, onSelectNode = null } = {}) {
  stopPhysicsLoop();

  const svg = svgEl("svg", {
    class: "kula-map-svg",
    viewBox: "0 0 640 468",
    role: "img",
    "aria-label": "Kula swap network diagram",
  });

  const defs = svgEl("defs");
  for (const [status, color] of [
    ["exact", PALETTE.ink],
    ["gap", PALETTE.red],
    ["prescreened", PALETTE.amber],
    ["confirmed", PALETTE.green],
  ]) {
    const marker = svgEl("marker", {
      id: `kula-arrow-${status}`,
      viewBox: "0 0 10 10",
      refX: "7.5",
      refY: "5",
      markerWidth: "5.5",
      markerHeight: "5.5",
      orient: "auto",
    });
    marker.append(svgEl("path", { d: "M 1 1.5 L 8.5 5 L 1 8.5 z", fill: color }));
    defs.append(marker);
  }
  svg.append(defs);

  const totalOffers = state.allCommunityListings().length;
  const cycle = resolveDisplayCycle(state);
  const justConverged = Boolean(cycle) && prevMode === "idle" && !prefersReducedMotion();

  // 1. Browser-Local Privacy Membrane (shown when ring/candidate cycle is active)
  const privR = R + 42;
  if (cycle) {
    const privCircle = svgEl("circle", {
      cx: CX,
      cy: CY,
      r: privR,
      fill: "none",
      stroke: PALETTE.line,
      "stroke-width": 1,
      "stroke-dasharray": "3 4",
    });
    svg.append(privCircle);
    if (justConverged) {
      privCircle.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: "ease-out" });
    }
    svg.append(svgEl("text", {
      x: CX,
      y: CY - privR - 12,
      "text-anchor": "middle",
      "font-size": "10.5",
      "font-family": "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
      fill: PALETTE.subtle,
    }, `LOCAL ONLY · ${totalOffers} OFFERS · 0 TO LLM`));
  }

  // 2. 60 Radial Compass Listing Ticks
  const ticksLayer = svgEl("g");
  const activeNodeIds = new Set((cycle?.nodes || []).map(n => n.id));
  const tickR1 = R + 22;
  const tickR2 = R + 29;
  const quadStartDeg = { maple: 196, riverside: 16, fixit: 286, tool_library: 106 };
  for (const key of COMMUNITY_KEYS) {
    const offers = state.offersByCommunity.get(key) || [];
    const n = offers.length;
    const startDeg = quadStartDeg[key] ?? 16;
    const spanDeg = 58;
    for (let i = 0; i < n; i++) {
      const deg = startDeg + (n > 1 ? (i / (n - 1)) * spanDeg : spanDeg / 2);
      const rad = (deg * Math.PI) / 180;
      const x1 = CX + Math.cos(rad) * tickR1;
      const y1 = CY + Math.sin(rad) * tickR1;
      const x2 = CX + Math.cos(rad) * tickR2;
      const y2 = CY + Math.sin(rad) * tickR2;
      const inRing = activeNodeIds.has(offers[i].id);
      const excluded = state.excludedIds.has(offers[i].id);
      const tick = svgEl("line", {
        class: "kula-dot",
        x1: x1.toFixed(1),
        y1: y1.toFixed(1),
        x2: x2.toFixed(1),
        y2: y2.toFixed(1),
        stroke: excluded ? "#e4e1d6" : inRing ? PALETTE.ink : "#beb9ac",
        "stroke-width": inRing ? 2.2 : 1.25,
        "stroke-linecap": "round",
        opacity: excluded ? 0.35 : inRing ? 1 : 0.85,
        "data-listing-dot": offers[i].id,
      });
      tick.append(svgEl("title", {}, `${offers[i].member} (${COMMUNITY_META[key]?.shortName || key}): ${offers[i].offer?.text || ""}`));
      ticksLayer.append(tick);
    }
  }
  svg.append(ticksLayer);
  if (justConverged && totalOffers > 0) {
    ticksLayer.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 480, delay: 140, fill: "both", easing: "ease-out" });
  }

  // 3. Ordered Cyclic Ring Mode
  if (cycle) {
    const baseTrack = svgEl("circle", {
      cx: CX,
      cy: CY,
      r: R,
      fill: "none",
      stroke: PALETTE.line,
      "stroke-width": 1.2,
    });
    svg.append(baseTrack);
    if (justConverged) {
      baseTrack.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 380, delay: 120, fill: "both" });
    }

    const n = cycle.nodes.length;
    const positions = cycle.nodes.map((node, i) => {
      const deg = -90 + (i * 360) / n;
      const rad = (deg * Math.PI) / 180;
      return {
        node,
        deg,
        rad,
        x: CX + Math.cos(rad) * R,
        y: CY + Math.sin(rad) * R,
      };
    });

    const edgeLayer = svgEl("g");
    const trimDeg = n === 4 ? 19 : n === 3 ? 18 : 20;
    cycle.edges.forEach((edge, i) => {
      const aPos = positions[i];
      const bPos = positions[(i + 1) % n];
      const startDeg = aPos.deg + trimDeg;
      const endDeg = aPos.deg + (360 / n) - trimDeg;
      const rad1 = (startDeg * Math.PI) / 180;
      const rad2 = (endDeg * Math.PI) / 180;
      const midRad = (((startDeg + endDeg) / 2) * Math.PI) / 180;

      const sx = CX + Math.cos(rad1) * R;
      const sy = CY + Math.sin(rad1) * R;
      const ex = CX + Math.cos(rad2) * R;
      const ey = CY + Math.sin(rad2) * R;
      const largeArc = (endDeg - startDeg) > 180 ? 1 : 0;

      const st = edgeVisualStyle(edge.visualStatus);
      const dimmed = selectedNodeId && selectedNodeId !== edge.fromId && selectedNodeId !== edge.toId;
      const group = svgEl("g", { opacity: dimmed ? 0.25 : 1 });

      const pathAttrs = {
        class: `kula-edge${edge.animateDraw ? " kula-edge--draw" : ""}`,
        d: `M ${sx.toFixed(1)} ${sy.toFixed(1)} A ${R} ${R} 0 ${largeArc} 1 ${ex.toFixed(1)} ${ey.toFixed(1)}`,
        stroke: st.stroke,
        "stroke-width": st.width,
        "stroke-linecap": "round",
        "marker-end": `url(#kula-arrow-${edge.visualStatus})`,
        "data-edge-status": edge.visualStatus,
      };
      if (st.dash) pathAttrs["stroke-dasharray"] = st.dash;
      if (edge.animateDraw && !st.dash) pathAttrs.pathLength = "1";

      const path = svgEl("path", pathAttrs);
      const label = shortEdgeAnnotations(edge, aPos.node, edge.visualStatus);
      path.append(svgEl("title", {}, `${aPos.node.member} → ${bPos.node.member}: ${label.title} (${label.sub})`));
      group.append(path);

      const pc = pillCenterForArc(n, i, midRad);
      const pw = 128;
      const ph = 36;
      const pillG = svgEl("g");
      pillG.append(svgEl("rect", {
        x: (pc.x - pw / 2).toFixed(1),
        y: (pc.y - ph / 2).toFixed(1),
        width: pw,
        height: ph,
        rx: 8,
        fill: st.bg,
        stroke: st.border,
        "stroke-width": 1,
      }));
      pillG.append(svgEl("text", {
        x: pc.x.toFixed(1),
        y: (pc.y - 3).toFixed(1),
        "text-anchor": "middle",
        "font-size": "11.5",
        "font-weight": "600",
        fill: st.fg,
      }, label.title));
      pillG.append(svgEl("text", {
        x: pc.x.toFixed(1),
        y: (pc.y + 11).toFixed(1),
        "text-anchor": "middle",
        "font-size": "10.5",
        fill: PALETTE.muted,
      }, label.sub));
      group.append(pillG);
      edgeLayer.append(group);

      if (justConverged) {
        group.animate(
          [{ opacity: 0 }, { opacity: dimmed ? 0.25 : 1 }],
          { duration: 320, delay: 220 + i * 70, fill: "both", easing: "ease-out" }
        );
      }
    });
    svg.append(edgeLayer);

    // Center telemetry
    const centerG = svgEl("g");
    const matchedCount = cycle.edges.filter(e => e.visualStatus !== "gap").length;
    const confirmedCount = state.activeProposal
      ? state.activeProposal.members.filter(m => m.status === "confirmed").length
      : 0;
    let cTitle = "";
    let cSub = "";
    let cColor = PALETTE.muted;
    if (state.stage === "complete" && state.activeProposal) {
      cTitle = `${confirmedCount} / ${state.activeProposal.members.length} confirmed`;
      cSub = state.activeProposal.pickupPhrase;
      cColor = PALETTE.green;
    } else if (state.stage === "proposed" && state.activeProposal) {
      cTitle = `${confirmedCount} / ${state.activeProposal.members.length} confirmed`;
      cSub = "Awaiting confirmations";
      cColor = PALETTE.amber;
    } else if (cycle.mode === "ring") {
      cTitle = `${n}-party ring ready`;
      cSub = state.lastRingResult?.activeRing?.isRepaired ? "Pre-screened · Not confirmed" : "Exact match";
      cColor = state.lastRingResult?.activeRing?.isRepaired ? PALETTE.amber : PALETTE.ink;
    } else {
      const gapCount = cycle.edges.filter(e => e.visualStatus === "gap").length;
      cTitle = `${matchedCount} / ${n} matched`;
      cSub = `${gapCount} ${gapCount === 1 ? "gap" : "gaps"} to check`;
      cColor = PALETTE.red;
    }
    centerG.append(svgEl("text", { x: CX, y: CY - 4, "text-anchor": "middle", "font-size": "13", "font-weight": "600", fill: cColor }, cTitle));
    centerG.append(svgEl("text", {
      x: CX,
      y: CY + 14,
      "text-anchor": "middle",
      "font-size": "11",
      "font-family": state.stage === "complete" ? "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" : "inherit",
      fill: PALETTE.muted,
    }, cSub));
    svg.append(centerG);

    // Ordered cyclic member nodes — fly smoothly from live physics coordinates!
    const nodesLayer = svgEl("g");
    const nextPositions = new Map();
    for (const pos of positions) {
      const isYou = pos.node.id === HUB_USER_ID;
      const commKey = isYou ? "hub" : pos.node.community;
      const isSel = selectedNodeId === pos.node.id;
      const isBusy = !isYou && state.activeCommunities.has(pos.node.community);
      const r = isYou ? 30 : 32;
      const meta = COMMUNITY_META[pos.node.community];
      const subText = isYou ? "Kula Hub" : (meta?.shortName || pos.node.community || "");
      const strokeCol = isSel ? PALETTE.red : state.stage === "complete" ? PALETTE.green : PALETTE.ink;

      const g = svgEl("g", {
        class: isYou ? "" : "kula-node-clickable",
        "data-community-node": commKey,
        "data-member-node": pos.node.id,
        ...(isYou ? {} : { tabindex: "0", role: "button", "aria-label": `Inspect ${pos.node.member}` }),
      });

      if (isBusy) {
        g.append(svgEl("circle", { class: "kula-node-pulse", cx: pos.x.toFixed(1), cy: pos.y.toFixed(1), r: r + 7, fill: "#f1efe9", stroke: PALETTE.ink, "stroke-width": 1.4 }));
      }
      if (isSel) {
        g.append(svgEl("circle", { cx: pos.x.toFixed(1), cy: pos.y.toFixed(1), r: r + 6, fill: "none", stroke: PALETTE.red, "stroke-width": 1.5, "stroke-dasharray": "3 2" }));
      }

      g.append(svgEl("circle", { cx: pos.x.toFixed(1), cy: pos.y.toFixed(1), r, fill: isYou ? PALETTE.ink : PALETTE.surface, stroke: strokeCol, "stroke-width": 1.8 }));
      g.append(svgEl("text", { x: pos.x.toFixed(1), y: (pos.y - 2).toFixed(1), "text-anchor": "middle", "font-size": "12.5", "font-weight": "700", fill: isYou ? "#ffffff" : PALETTE.ink }, clampText(pos.node.member, 12)));
      g.append(svgEl("text", { x: pos.x.toFixed(1), y: (pos.y + 13).toFixed(1), "text-anchor": "middle", "font-size": "10", fill: isYou ? "#b9b5ac" : PALETTE.muted }, clampText(subText, 12)));
      if (!isYou && pos.node.community) {
        appendCommunityBadge(g, pos.node.community, pos.x + 23, pos.y - 22, 20, { halo: true });
      }

      if (!isYou && onSelectNode) {
        const trigger = () => onSelectNode(pos.node);
        g.addEventListener("click", trigger);
        g.addEventListener("keydown", evt => {
          if (evt.key === "Enter" || evt.key === " ") { evt.preventDefault(); trigger(); }
        });
      }

      const prev = lastRenderedPos.get(commKey);
      if (justConverged && prev) {
        const dx = prev.x - pos.x;
        const dy = prev.y - pos.y;
        if (Math.hypot(dx, dy) > 2) {
          g.animate(
            [
              { transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(0.92)` },
              { transform: "translate(0px, 0px) scale(1.04)", offset: 0.72 },
              { transform: "translate(0px, 0px) scale(1)" },
            ],
            { duration: 560, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
          );
        }
      }

      nextPositions.set(commKey, { x: pos.x, y: pos.y });
      nodesLayer.append(g);
    }
    svg.append(nodesLayer);

    const activeComms = new Set(cycle.nodes.map(nd => nd.community).filter(Boolean));
    const standbyComms = COMMUNITY_KEYS.filter(k => !activeComms.has(k));
    if (standbyComms.length) {
      const label = standbyComms.map(k => COMMUNITY_META[k]?.shortName || k).join(" · ");
      const count = standbyComms.reduce((acc, k) => acc + (state.offersByCommunity.get(k)?.length || 0), 0);
      const pillW = Math.min(244, Math.max(192, label.length * 7.5 + 94));
      const sx = 640 - pillW / 2 - 14;
      const sy = 442;
      const spurG = svgEl("g");
      spurG.append(svgEl("rect", { x: (sx - pillW / 2).toFixed(1), y: (sy - 16).toFixed(1), width: pillW, height: 32, rx: 16, fill: PALETTE.surface, stroke: PALETTE.line, "stroke-dasharray": "3 3" }));
      if (standbyComms.length === 1) {
        appendCommunityBadge(spurG, standbyComms[0], sx - pillW / 2 + 18, sy, 20);
      }
      const textCx = standbyComms.length === 1 ? sx + 10 : sx;
      spurG.append(svgEl("text", { x: textCx.toFixed(1), y: (sy - 2).toFixed(1), "text-anchor": "middle", "font-size": "10.5", "font-weight": "600", fill: PALETTE.muted }, `${label} · Backup`));
      spurG.append(svgEl("text", { x: textCx.toFixed(1), y: (sy + 10).toFixed(1), "text-anchor": "middle", "font-size": "9.5", "font-family": "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace", fill: PALETTE.subtle }, count ? `${count} offers · standby` : "standby"));
      svg.append(spurG);
    }

    for (const [k, v] of nextPositions) lastRenderedPos.set(k, v);
    prevMode = "ring";
    container.replaceChildren(svg);
    return;
  }

  // 4. Living Physics Idle Network — zero-overlap elastic collision + squash/stretch + throw inertia!
  const boardMeta = [
    { key: "maple", title: "Maple Hall", accent: "#9a4a06" },
    { key: "riverside", title: "Riverside", accent: "#0369a1" },
    { key: "fixit", title: "Fixit Cafe", accent: "#1b3b2b" },
    { key: "tool_library", title: "Tool Library", accent: "#3730a3" },
  ];

  const spokeEls = new Map();
  const spokesLayer = svgEl("g");
  for (const b of boardMeta) {
    const streaming = state.isTurnRunning || state.activeCommunities.has(b.key);
    const path = svgEl("path", {
      class: streaming ? "kula-spoke-streaming" : "",
      d: elasticSpokePath(bodies[b.key], bodies.hub),
      fill: "none",
      stroke: streaming ? PALETTE.ink : PALETTE.line,
      "stroke-width": streaming ? 1.5 : 1,
      "stroke-dasharray": streaming ? "4 7" : "3 5",
    });
    spokeEls.set(b.key, path);
    spokesLayer.append(path);
  }
  svg.append(spokesLayer);

  if (state.failedGapAttempts.size > 0) {
    const failLayer = svgEl("g");
    for (const item of state.failedGapAttempts.values()) {
      const a = bodies[item.gap.fromCommunity] || bodies.hub;
      const b = bodies[item.gap.toCommunity || "hub"] || bodies.hub;
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      failLayer.append(svgEl("line", { class: "kula-edge", x1: a.x.toFixed(1), y1: a.y.toFixed(1), x2: b.x.toFixed(1), y2: b.y.toFixed(1), stroke: PALETTE.red, "stroke-width": 2.1, "stroke-dasharray": "6 4", "data-edge-status": "gap" }));
      failLayer.append(svgEl("circle", { cx: mx.toFixed(1), cy: my.toFixed(1), r: 7, fill: "#ffffff", stroke: PALETTE.red, "stroke-width": 1.6 }));
      failLayer.append(svgEl("path", { d: `M ${(mx - 2.5).toFixed(1)} ${(my - 2.5).toFixed(1)} L ${(mx + 2.5).toFixed(1)} ${(my + 2.5).toFixed(1)} M ${(mx + 2.5).toFixed(1)} ${(my - 2.5).toFixed(1)} L ${(mx - 2.5).toFixed(1)} ${(my + 2.5).toFixed(1)}`, stroke: PALETTE.red, "stroke-width": 1.6 }));
    }
    svg.append(failLayer);
  }

  const nodeEls = new Map();
  let draggedKey = null;
  let dragOffset = { x: 0, y: 0 };
  let dragTarget = { x: CX, y: CY };

  const releaseDrag = () => {
    if (!draggedKey) return;
    const prevEl = nodeEls.get(draggedKey)?.outer;
    prevEl?.classList.remove("is-dragging");
    const body = bodies[draggedKey];
    body.vx = Math.max(-9, Math.min(9, body.vx));
    body.vy = Math.max(-9, Math.min(9, body.vy));
    draggedKey = null;
  };

  function wireDrag(key, el) {
    el.addEventListener("pointerdown", evt => {
      if (evt.button !== 0 && evt.pointerType === "mouse") return;
      evt.preventDefault();
      if (draggedKey) releaseDrag();
      // Move visually on top first so we never disrupt active pointer tracking
      el.parentNode?.append(el);
      draggedKey = key;
      el.classList.add("is-dragging");
      const pt = svgPointFromEvent(svg, evt);
      const body = bodies[key];
      dragOffset = { x: body.x - pt.x, y: body.y - pt.y };
      dragTarget = { x: body.x, y: body.y };
      body.vsx += 0.018;
      body.vsy += 0.018;
    });
  }

  const onPointerMove = evt => {
    if (!draggedKey) return;
    // If pointer button was released outside viewport/window, release cleanly right away
    if (evt.pointerType === "mouse" && evt.buttons === 0) {
      releaseDrag();
      return;
    }
    const pt = svgPointFromEvent(svg, evt);
    const body = bodies[draggedKey];
    dragTarget.x = Math.max(body.hw + 12, Math.min(640 - body.hw - 12, pt.x + dragOffset.x));
    dragTarget.y = Math.max(body.hh + 14, Math.min(454 - body.hh, pt.y + dragOffset.y));
  };

  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", releaseDrag);
  window.addEventListener("pointercancel", releaseDrag);
  window.addEventListener("blur", releaseDrag);
  activeCleanup = () => {
    releaseDrag();
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", releaseDrag);
    window.removeEventListener("pointercancel", releaseDrag);
    window.removeEventListener("blur", releaseDrag);
  };

  // Hub node ("You")
  const hubOuter = svgEl("g", { class: "kula-board-draggable", "data-community-node": "hub" });
  const hubInner = svgEl("g");
  if (state.isTurnRunning) {
    hubInner.append(svgEl("circle", { class: "kula-node-pulse", cx: 0, cy: 0, r: 40, fill: "#f1efe9", stroke: PALETTE.ink, "stroke-width": 1.4 }));
  }
  hubInner.append(svgEl("circle", { cx: 0, cy: 0, r: 32, fill: PALETTE.ink }));
  hubInner.append(svgEl("text", { x: 0, y: -2, "text-anchor": "middle", "font-size": "12.5", "font-weight": "700", fill: "#ffffff" }, "You"));
  hubInner.append(svgEl("text", { x: 0, y: 13, "text-anchor": "middle", "font-size": "10", fill: "#b9b5ac" }, "Browser"));
  hubOuter.append(hubInner);
  wireDrag("hub", hubOuter);
  nodeEls.set("hub", { outer: hubOuter, inner: hubInner });
  svg.append(hubOuter);

  // 4 Community board nodes
  for (const b of boardMeta) {
    const isBusy = state.activeCommunities.has(b.key);
    const count = state.offersByCommunity.get(b.key)?.length || 0;
    const outer = svgEl("g", { class: "kula-board-draggable", "data-community-node": b.key });
    const inner = svgEl("g");

    if (isBusy) {
      inner.append(svgEl("rect", { class: "kula-node-pulse", x: -72, y: -30, width: 144, height: 60, rx: 12, fill: "none", stroke: PALETTE.ink, "stroke-width": 1.4 }));
    }
    inner.append(svgEl("rect", {
      x: -68,
      y: -26,
      width: 136,
      height: 52,
      rx: 10,
      fill: PALETTE.surface,
      stroke: isBusy ? PALETTE.ink : count ? "#7b7870" : PALETTE.line,
      "stroke-width": isBusy ? 1.8 : 1.25,
    }));
    appendCommunityBadge(inner, b.key, -44, 0, 26);
    inner.append(svgEl("text", { x: -24, y: -2, "text-anchor": "start", "font-size": "12", "font-weight": "700", fill: PALETTE.ink }, b.title));
    inner.append(svgEl("text", {
      x: -24,
      y: 14,
      "text-anchor": "start",
      "font-size": "10",
      "font-family": "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
      fill: PALETTE.subtle,
    }, isBusy ? "querying…" : count ? `${count} offers` : "standby"));
    outer.append(inner);
    wireDrag(b.key, outer);
    nodeEls.set(b.key, { outer, inner });
    svg.append(outer);
  }

  function applyTransforms() {
    for (const b of BODY_LIST) {
      const pair = nodeEls.get(b.key);
      if (!pair) continue;
      pair.outer.setAttribute("transform", `translate(${b.x.toFixed(1)}, ${b.y.toFixed(1)})`);
      pair.inner.setAttribute("transform", `rotate(${b.rot.toFixed(2)}) scale(${b.sx.toFixed(3)}, ${b.sy.toFixed(3)})`);
      lastRenderedPos.set(b.key, { x: b.x, y: b.y });
    }
    for (const b of boardMeta) {
      const path = spokeEls.get(b.key);
      if (path) path.setAttribute("d", elasticSpokePath(bodies[b.key], bodies.hub));
    }
  }

  applyTransforms();
  prevMode = "idle";
  container.replaceChildren(svg);

  if (prefersReducedMotion()) return;

  // 60fps Soft-Body Spring + Zero-Overlap Elastic Collision Simulation
  let t = performance.now() * 0.001;
  function tick(nowMs) {
    if (!svg.isConnected) {
      activeRafId = null;
      return;
    }
    const now = nowMs * 0.001;
    const dt = Math.min(0.032, Math.max(0.008, now - t));
    t = now;
    const step = dt * 60;

    // 1. Update forces & velocities (weighted, critically damped feel)
    for (const b of BODY_LIST) {
      if (draggedKey === b.key) {
        const prevX = b.x;
        const prevY = b.y;
        b.x += (dragTarget.x - b.x) * 0.52;
        b.y += (dragTarget.y - b.y) * 0.52;
        b.vx = (b.x - prevX) * 0.62;
        b.vy = (b.y - prevY) * 0.62;
        const targetRot = Math.max(-2.2, Math.min(2.2, b.vx * 0.14));
        b.rot += (targetRot - b.rot) * 0.28;
      } else {
        // Subtle ambient drift (keeps boards alive without feeling floaty or jittery)
        const driftX = Math.cos(now * 0.85 + b.phase) * 0.018;
        const driftY = Math.sin(now * 1.05 + b.phase) * 0.022;
        if (state.isTurnRunning && b.key !== "hub") {
          b.vx += (bodies.hub.x - b.x) * 0.0005 * step;
          b.vy += (bodies.hub.y - b.y) * 0.0005 * step;
        } else {
          b.vx += driftX * step;
          b.vy += driftY * step;
        }
        b.vx *= Math.pow(0.84, step);
        b.vy *= Math.pow(0.84, step);
        b.x += b.vx * step;
        b.y += b.vy * step;
        b.rot += (Math.max(-2.0, Math.min(2.0, b.vx * 0.14)) - b.rot) * 0.22;
      }

      // Soft wall cushion
      const minX = b.hw + 12;
      const maxX = 640 - b.hw - 12;
      const minY = b.hh + 14;
      const maxY = 454 - b.hh;
      if (b.x < minX) {
        const impact = Math.abs(b.vx);
        b.x = minX;
        b.vx = Math.abs(b.vx) * 0.28;
        if (impact > 1.8) applySquash(b, 1, 0, impact * 0.01);
      } else if (b.x > maxX) {
        const impact = Math.abs(b.vx);
        b.x = maxX;
        b.vx = -Math.abs(b.vx) * 0.28;
        if (impact > 1.8) applySquash(b, -1, 0, impact * 0.01);
      }
      if (b.y < minY) {
        const impact = Math.abs(b.vy);
        b.y = minY;
        b.vy = Math.abs(b.vy) * 0.28;
        if (impact > 1.8) applySquash(b, 0, 1, impact * 0.01);
      } else if (b.y > maxY) {
        const impact = Math.abs(b.vy);
        b.y = maxY;
        b.vy = -Math.abs(b.vy) * 0.28;
        if (impact > 1.8) applySquash(b, 0, -1, impact * 0.01);
      }
    }

    // 2. Multi-pass zero-overlap collision solver + strict boundary re-clamp
    const PAD = 10;
    for (let iter = 0; iter < 4; iter++) {
      for (let i = 0; i < BODY_LIST.length; i++) {
        for (let j = i + 1; j < BODY_LIST.length; j++) {
          const a = BODY_LIST[i];
          const b = BODY_LIST[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const minX = a.hw + b.hw + PAD;
          const minY = a.hh + b.hh + PAD;
          const penX = minX - Math.abs(dx);
          const penY = minY - Math.abs(dy);
          if (penX > 0 && penY > 0) {
            let nx = 0, ny = 0, pen = 0;
            if (penX < penY) {
              nx = dx >= 0 ? 1 : -1;
              pen = penX;
            } else {
              ny = dy >= 0 ? 1 : -1;
              pen = penY;
            }

            const aDrag = draggedKey === a.key;
            const bDrag = draggedKey === b.key;
            const wA = aDrag ? 0.12 : bDrag ? 0.88 : 0.5;
            const wB = 1 - wA;

            a.x -= nx * pen * wA;
            a.y -= ny * pen * wA;
            b.x += nx * pen * wB;
            b.y += ny * pen * wB;

            // Weighted push + crisp subtle compression on first pass only
            if (iter === 0) {
              const rvx = b.vx - a.vx;
              const rvy = b.vy - a.vy;
              const velAlongNormal = rvx * nx + rvy * ny;
              if (velAlongNormal < -0.25 || ((aDrag || bDrag) && pen > 1.5)) {
                const push = Math.min(5.2, Math.max(0.35, -velAlongNormal * 0.42 + pen * 0.08));
                if (!aDrag) { a.vx -= nx * push * wA; a.vy -= ny * push * wA; }
                if (!bDrag) { b.vx += nx * push * wB; b.vy += ny * push * wB; }
                const sq = Math.min(0.065, push * 0.009 + pen * 0.002);
                if (sq > 0.012) {
                  applySquash(a, nx, ny, aDrag ? sq * 0.35 : sq);
                  applySquash(b, nx, ny, bDrag ? sq * 0.35 : sq);
                }
              }
            }
          }
        }
      }
      // Keep every pushed body strictly above the footer caption & inside frame
      for (const b of BODY_LIST) clampBodyToBounds(b);
    }

    // 3. Critically-damped scale recovery (settles cleanly in one beat, no jelly wobble)
    for (const b of BODY_LIST) {
      const targetScale = draggedKey === b.key ? 1.015 : 1.0;
      b.vsx += (targetScale - b.sx) * 0.28 * step;
      b.vsy += (targetScale - b.sy) * 0.28 * step;
      b.vsx *= Math.pow(0.60, step);
      b.vsy *= Math.pow(0.60, step);
      b.sx = Math.max(0.93, Math.min(1.07, b.sx + b.vsx * step));
      b.sy = Math.max(0.93, Math.min(1.07, b.sy + b.vsy * step));
    }

    applyTransforms();
    activeRafId = requestAnimationFrame(tick);
  }

  activeRafId = requestAnimationFrame(tick);
}
