// Zero-dependency SVG network map: Hub in center, 4 community boards orbiting with 60 listing dots,
// true quadratic Bezier midpoints, directional arrowheads, and active ring member labels.
import { COMMUNITY_KEYS, COMMUNITY_META } from "./lib/catalog.js";

const SVG_NS = "http://www.w3.org/2000/svg";

const NODE_POS = {
  hub: { x: 340, y: 226 },
  maple: { x: 150, y: 96 },
  riverside: { x: 530, y: 96 },
  fixit: { x: 150, y: 356 },
  tool_library: { x: 530, y: 356 },
};

const NODE_RADIUS = { hub: 39, community: 35 };

function svgEl(tag, attrs = {}, text) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== null) node.setAttribute(k, String(v));
  }
  if (text !== undefined) node.textContent = text;
  return node;
}

function displayHost(origin) {
  return String(origin || "").replace(/^https?:\/\//, "");
}

function controlPoint(a, b, bend) {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  return { x: mx - (dy / len) * bend, y: my + (dx / len) * bend };
}

// Clip straight/curved endpoint along tangent toward control point so arrowheads land cleanly on node rims.
function trimPoint(origin, toward, radius) {
  const dx = toward.x - origin.x;
  const dy = toward.y - origin.y;
  const len = Math.hypot(dx, dy) || 1;
  return { x: origin.x + (dx / len) * radius, y: origin.y + (dy / len) * radius };
}

function activeMembersByCommunity(state) {
  const map = new Map();
  const nodes = state.activeProposal?.members
    ? state.activeProposal.members.map(m => ({ community: m.community, member: m.member }))
    : (state.lastRingResult?.activeRing?.nodes || []);
  for (const n of nodes) {
    if (n.community && n.community !== "hub") map.set(n.community, n.member);
  }
  if (!map.size && state.lastRingResult?.gaps?.length) {
    for (const g of state.lastRingResult.gaps) {
      if (g.fromCommunity && g.fromCommunity !== "hub") {
        map.set(g.fromCommunity, state.memberNameForId(g.fromId));
      }
      if (g.toCommunity && g.toCommunity !== "hub") {
        map.set(g.toCommunity, state.memberNameForId(g.toId));
      }
    }
  }
  return map;
}

function buildDisplayEdges(state) {
  if (state.activeProposal && state.ringSnapshot?.edges?.length) {
    const memberStatus = new Map(state.activeProposal.members.map(m => [m.listingId, m.status]));
    const nodeComm = new Map(state.ringSnapshot.nodes.map(n => [n.id, n.community]));
    return state.ringSnapshot.edges.map(e => {
      const fromStatus = memberStatus.get(e.fromId);
      const toStatus = memberStatus.get(e.toId);
      const confirmed = (e.fromId === "you" || fromStatus === "confirmed") && (e.toId === "you" || toStatus === "confirmed");
      const declined = fromStatus === "declined" || toStatus === "declined";
      return {
        fromCommunity: nodeComm.get(e.fromId) || "hub",
        toCommunity: nodeComm.get(e.toId) || "hub",
        visualStatus: declined ? "gap" : confirmed ? "confirmed" : "prescreened",
        animateDraw: false,
        label: declined ? "Declined" : confirmed ? "Confirmed" : "Awaiting confirmation",
      };
    });
  }

  const ring = state.lastRingResult?.activeRing;
  if (ring) {
    return ring.edges.map(e => ({
      fromCommunity: e.fromCommunity,
      toCommunity: e.toCommunity,
      visualStatus: e.status === "prescreened_pass" ? "prescreened" : "exact",
      animateDraw: true,
      label: e.status === "prescreened_pass" ? "Pre-screen passed" : "Exact match",
    }));
  }

  const out = [];
  const seen = new Set();
  for (const item of state.failedGapAttempts.values()) {
    const key = `${item.gap.fromId}->${item.gap.toId}`;
    seen.add(key);
    out.push({
      fromCommunity: item.gap.fromCommunity,
      toCommunity: item.gap.toCommunity || "hub",
      visualStatus: "gap",
      animateDraw: false,
      label: item.reason,
    });
  }
  if (!out.length) {
    for (const g of state.lastRingResult?.gaps || []) {
      const key = `${g.fromId}->${g.toId}`;
      if (seen.has(key)) continue;
      out.push({
        fromCommunity: g.fromCommunity,
        toCommunity: g.toCommunity,
        visualStatus: "gap",
        animateDraw: false,
        label: g.reason,
      });
    }
  }
  return out;
}

export function renderNetworkMap(container, state) {
  const svg = svgEl("svg", {
    class: "kula-map-svg",
    viewBox: "0 0 680 468",
    role: "img",
    "aria-label": "Kula multi-community swap network map",
  });

  // Directional arrowhead markers per semantic status
  const defs = svgEl("defs");
  const markerColors = {
    gap: "#b91c1c",
    prescreened: "#b45309",
    confirmed: "#15803d",
    exact: "#1e3a5f",
  };
  for (const [status, color] of Object.entries(markerColors)) {
    const marker = svgEl("marker", {
      id: `kula-arrow-${status}`,
      viewBox: "0 0 10 10",
      refX: "8",
      refY: "5",
      markerWidth: "6",
      markerHeight: "6",
      orient: "auto",
    });
    marker.append(svgEl("path", { d: "M 1 1.5 L 9 5 L 1 8.5 z", fill: color }));
    defs.append(marker);
  }
  svg.append(defs);

  // Subtle ambient spoke guides connecting Hub to the 4 boards
  const guides = svgEl("g", { opacity: "0.4" });
  for (const key of COMMUNITY_KEYS) {
    const p = NODE_POS[key];
    guides.append(svgEl("line", {
      x1: NODE_POS.hub.x,
      y1: NODE_POS.hub.y,
      x2: p.x,
      y2: p.y,
      stroke: "#d6d0c4",
      "stroke-width": 1,
      "stroke-dasharray": "3 4",
    }));
  }
  svg.append(guides);

  // Orbiting listing dots around each loaded community board (with hover tooltips)
  const dotsLayer = svgEl("g");
  const activeNodeIds = new Set(
    (state.lastRingResult?.activeRing?.nodes || state.ringSnapshot?.nodes || []).map(n => n.id)
  );
  for (const key of COMMUNITY_KEYS) {
    const offers = state.offersByCommunity.get(key) || [];
    const center = NODE_POS[key];
    const meta = COMMUNITY_META[key];
    const n = offers.length;
    for (let i = 0; i < n; i++) {
      const angle = (i / Math.max(n, 1)) * Math.PI * 2 - Math.PI / 2;
      const r = 46 + (i % 2) * 8;
      const dx = center.x + Math.cos(angle) * r;
      const dy = center.y + Math.sin(angle) * r;
      const inRing = activeNodeIds.has(offers[i].id);
      const excluded = state.excludedIds.has(offers[i].id);
      const dot = svgEl("circle", {
        class: "kula-dot",
        cx: dx.toFixed(1),
        cy: dy.toFixed(1),
        r: inRing ? 4.8 : 3,
        fill: excluded ? "#d6d0c4" : inRing ? meta.color : "#b5aea2",
        opacity: excluded ? 0.35 : inRing ? 1 : 0.72,
        "data-listing-dot": offers[i].id,
      });
      dot.append(svgEl("title", {}, `${offers[i].member}: ${offers[i].offer?.text || ""}`));
      dotsLayer.append(dot);
    }
  }
  svg.append(dotsLayer);

  // Active edges with true quadratic Bezier midpoints and directional arrowheads
  const edgeLayer = svgEl("g");
  const edges = buildDisplayEdges(state);
  const styleFor = {
    gap: { stroke: "#b91c1c", width: 2.3, dash: "7 5", glyph: "x" },
    prescreened: { stroke: "#b45309", width: 2.5, dash: "", glyph: "o" },
    confirmed: { stroke: "#15803d", width: 2.9, dash: "", glyph: "check" },
    exact: { stroke: "#1e3a5f", width: 2.3, dash: "", glyph: "dot" },
  };

  edges.forEach((e, idx) => {
    const aCenter = NODE_POS[e.fromCommunity] || NODE_POS.hub;
    const bCenter = NODE_POS[e.toCommunity] || NODE_POS.hub;
    const isDiagonal =
      (e.fromCommunity === "fixit" && e.toCommunity === "riverside") ||
      (e.fromCommunity === "riverside" && e.toCommunity === "fixit") ||
      (e.fromCommunity === "maple" && e.toCommunity === "tool_library") ||
      (e.fromCommunity === "tool_library" && e.toCommunity === "maple");
    const bend = isDiagonal ? 115 : (idx % 2 === 0 ? 30 : -30);
    const ctrl = controlPoint(aCenter, bCenter, bend);
    const startR = e.fromCommunity === "hub" ? NODE_RADIUS.hub + 3 : NODE_RADIUS.community + 3;
    const endR = e.toCommunity === "hub" ? NODE_RADIUS.hub + 6 : NODE_RADIUS.community + 6;
    const a = trimPoint(aCenter, ctrl, startR);
    const b = trimPoint(bCenter, ctrl, endR);
    const st = styleFor[e.visualStatus] || styleFor.exact;

    const pathAttrs = {
      class: `kula-edge${e.animateDraw ? " kula-edge--draw" : ""}`,
      d: `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} Q ${ctrl.x.toFixed(1)} ${ctrl.y.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`,
      stroke: st.stroke,
      "stroke-width": st.width,
      "stroke-linecap": "round",
      "marker-end": `url(#kula-arrow-${e.visualStatus})`,
      "data-edge-status": e.visualStatus,
    };
    if (st.dash) pathAttrs["stroke-dasharray"] = st.dash;
    if (e.animateDraw && !st.dash) pathAttrs.pathLength = "1";

    const path = svgEl("path", pathAttrs);
    path.append(svgEl("title", {}, e.label));
    edgeLayer.append(path);

    // True point on quadratic Bezier at t = 0.5: B(0.5) = 0.25*A + 0.5*C + 0.25*B
    const bx = 0.25 * a.x + 0.5 * ctrl.x + 0.25 * b.x;
    const by = 0.25 * a.y + 0.5 * ctrl.y + 0.25 * b.y;
    const badge = svgEl("g", { transform: `translate(${bx.toFixed(1)}, ${by.toFixed(1)})` });
    badge.append(svgEl("circle", { r: 8.5, fill: "#ffffff", stroke: st.stroke, "stroke-width": 1.8 }));
    if (st.glyph === "x") {
      badge.append(svgEl("path", { d: "M -3 -3 L 3 3 M 3 -3 L -3 3", stroke: st.stroke, "stroke-width": 1.8, "stroke-linecap": "round" }));
    } else if (st.glyph === "check") {
      badge.append(svgEl("path", { d: "M -3.5 0.5 L -1 3 L 4 -3", fill: "none", stroke: st.stroke, "stroke-width": 1.9, "stroke-linecap": "round", "stroke-linejoin": "round" }));
    } else if (st.glyph === "o") {
      badge.append(svgEl("circle", { r: 3, fill: "none", stroke: st.stroke, "stroke-width": 1.8 }));
    } else {
      badge.append(svgEl("circle", { r: 2.5, fill: st.stroke }));
    }
    badge.append(svgEl("title", {}, e.label));
    edgeLayer.append(badge);
  });
  svg.append(edgeLayer);

  // 4 Community nodes (with active participant name badge when part of ring/gaps)
  const membersByComm = activeMembersByCommunity(state);
  for (const key of COMMUNITY_KEYS) {
    const meta = COMMUNITY_META[key];
    const p = NODE_POS[key];
    const count = (state.offersByCommunity.get(key) || []).length;
    const isBusy = state.activeCommunities.has(key);
    const activeMember = membersByComm.get(key);

    const g = svgEl("g", { "data-community-node": key });
    if (isBusy) {
      g.append(svgEl("circle", {
        class: "kula-node-pulse",
        cx: p.x,
        cy: p.y,
        r: 42,
        fill: meta.soft,
        stroke: meta.color,
        "stroke-width": 2,
      }));
    }
    g.append(svgEl("circle", {
      cx: p.x,
      cy: p.y,
      r: NODE_RADIUS.community,
      fill: count ? meta.paper : "#ffffff",
      stroke: count || isBusy ? meta.color : "#c8c0b4",
      "stroke-width": count || isBusy ? 2.4 : 1.5,
    }));
    g.append(svgEl("text", {
      x: p.x,
      y: activeMember ? p.y - 8 : p.y - 3,
      "text-anchor": "middle",
      "font-size": "11.5",
      "font-weight": "700",
      fill: "#1c1917",
    }, meta.shortName));
    if (activeMember) {
      g.append(svgEl("text", {
        x: p.x,
        y: p.y + 6,
        "text-anchor": "middle",
        "font-size": "11",
        "font-weight": "700",
        fill: meta.color,
      }, activeMember));
      g.append(svgEl("text", {
        x: p.x,
        y: p.y + 19,
        "text-anchor": "middle",
        "font-size": "9.5",
        fill: "#57534e",
      }, count ? `${count} offers` : "In ring"));
    } else {
      g.append(svgEl("text", {
        x: p.x,
        y: p.y + 13,
        "text-anchor": "middle",
        "font-size": "10.5",
        "font-weight": "600",
        fill: count ? meta.color : "#78716c",
      }, count ? `${count} offers` : "Not loaded"));
    }

    g.append(svgEl("text", {
      x: p.x,
      y: p.y + 72,
      "text-anchor": "middle",
      "font-size": "10",
      "font-family": "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
      fill: "#57534e",
    }, displayHost(meta.origin)));
    svg.append(g);
  }

  // Center Hub ("You") node
  const hubG = svgEl("g", { "data-community-node": "hub" });
  hubG.append(svgEl("circle", {
    cx: NODE_POS.hub.x,
    cy: NODE_POS.hub.y,
    r: NODE_RADIUS.hub,
    fill: "#1e3a5f",
  }));
  hubG.append(svgEl("text", {
    x: NODE_POS.hub.x,
    y: NODE_POS.hub.y - 4,
    "text-anchor": "middle",
    "font-size": "13",
    "font-weight": "700",
    fill: "#ffffff",
  }, "You"));
  hubG.append(svgEl("text", {
    x: NODE_POS.hub.x,
    y: NODE_POS.hub.y + 13,
    "text-anchor": "middle",
    "font-size": "10",
    fill: "#cbd8e8",
  }, "Kula Hub"));
  svg.append(hubG);

  container.replaceChildren(svg);
}
