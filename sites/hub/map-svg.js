// Zero-dependency SVG network map: Hub in center, 4 community boards orbiting with 60 listing dots,
// red dashed gaps, amber pre-screened edges, green confirmed edges.
import { COMMUNITY_KEYS, COMMUNITY_META } from "./lib/catalog.js";

const SVG_NS = "http://www.w3.org/2000/svg";

const NODE_POS = {
  hub: { x: 340, y: 226 },
  maple: { x: 150, y: 96 },
  riverside: { x: 530, y: 96 },
  fixit: { x: 150, y: 356 },
  tool_library: { x: 530, y: 356 },
};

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

function edgeMidpoint(a, b, bend = 24) {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  return { x: mx - (dy / len) * bend, y: my + (dx / len) * bend };
}

function buildDisplayEdges(state) {
  // Active proposal (works even in cold Tab B via ringSnapshot)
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

  // Gaps + failed attempts
  const out = [];
  const failedMap = state.failedGapAttempts;
  for (const g of state.lastRingResult?.gaps || []) {
    const failed = failedMap.get(`${g.fromId}->${g.toId}`);
    out.push({
      fromCommunity: g.fromCommunity,
      toCommunity: g.toCommunity,
      visualStatus: "gap",
      animateDraw: false,
      label: failed ? failed.reason : g.reason,
    });
  }
  for (const fg of state.lastRingResult?.failedGaps || []) {
    out.push({
      fromCommunity: fg.fromCommunity,
      toCommunity: fg.toCommunity,
      visualStatus: "gap",
      animateDraw: false,
      label: fg.reason,
    });
  }
  return out;
}

export function renderNetworkMap(container, state) {
  const svg = svgEl("svg", {
    class: "kula-map-svg",
    viewBox: "0 0 680 462",
    role: "img",
    "aria-label": "Kula multi-community swap network map",
  });

  // Subtle ambient spoke guides connecting Hub to the 4 boards
  const guides = svgEl("g", { opacity: "0.45" });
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

  // Orbiting listing dots around each loaded community board (60 dots total)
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
      dotsLayer.append(svgEl("circle", {
        cx: dx.toFixed(1),
        cy: dy.toFixed(1),
        r: inRing ? 4.8 : 3,
        fill: excluded ? "#d6d0c4" : inRing ? meta.color : "#b5aea2",
        opacity: excluded ? 0.35 : inRing ? 1 : 0.72,
        "data-listing-dot": offers[i].id,
      }));
    }
  }
  svg.append(dotsLayer);

  // Active edges (red dashed gap, amber pre-screened, green confirmed, navy exact)
  const edgeLayer = svgEl("g");
  const edges = buildDisplayEdges(state);
  const styleFor = {
    gap: { stroke: "#b91c1c", width: 2.4, dash: "7 5", glyph: "x" },
    prescreened: { stroke: "#b45309", width: 2.6, dash: "", glyph: "o" },
    confirmed: { stroke: "#15803d", width: 3.1, dash: "", glyph: "check" },
    exact: { stroke: "#1e3a5f", width: 2.4, dash: "", glyph: "dot" },
  };

  edges.forEach((e, idx) => {
    const a = NODE_POS[e.fromCommunity] || NODE_POS.hub;
    const b = NODE_POS[e.toCommunity] || NODE_POS.hub;
    const isDiagonal =
      (e.fromCommunity === "fixit" && e.toCommunity === "riverside") ||
      (e.fromCommunity === "riverside" && e.toCommunity === "fixit") ||
      (e.fromCommunity === "maple" && e.toCommunity === "tool_library") ||
      (e.fromCommunity === "tool_library" && e.toCommunity === "maple");
    const bend = isDiagonal ? 105 : (idx % 2 === 0 ? 28 : -28);
    const mid = edgeMidpoint(a, b, bend);
    const st = styleFor[e.visualStatus] || styleFor.exact;

    const path = svgEl("path", {
      class: `kula-edge${e.animateDraw ? " kula-edge--draw" : ""}`,
      d: `M ${a.x} ${a.y} Q ${mid.x.toFixed(1)} ${mid.y.toFixed(1)} ${b.x} ${b.y}`,
      stroke: st.stroke,
      "stroke-width": st.width,
      "stroke-dasharray": st.dash || undefined,
      "stroke-linecap": "round",
      "data-edge-status": e.visualStatus,
    });
    path.append(svgEl("title", {}, e.label));
    edgeLayer.append(path);

    // Non-color midpoint badge
    const badge = svgEl("g", { transform: `translate(${mid.x.toFixed(1)}, ${mid.y.toFixed(1)})` });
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
    edgeLayer.append(badge);
  });
  svg.append(edgeLayer);

  // 4 Community nodes
  for (const key of COMMUNITY_KEYS) {
    const meta = COMMUNITY_META[key];
    const p = NODE_POS[key];
    const count = (state.offersByCommunity.get(key) || []).length;
    const isBusy = state.activeCommunities.has(key);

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
      r: 34,
      fill: count ? meta.paper : "#ffffff",
      stroke: count || isBusy ? meta.color : "#c8c0b4",
      "stroke-width": count || isBusy ? 2.4 : 1.5,
    }));
    g.append(svgEl("text", {
      x: p.x,
      y: p.y - 3,
      "text-anchor": "middle",
      "font-size": "12",
      "font-weight": "700",
      fill: "#1c1917",
    }, meta.shortName));
    g.append(svgEl("text", {
      x: p.x,
      y: p.y + 13,
      "text-anchor": "middle",
      "font-size": "10.5",
      "font-weight": "600",
      fill: count ? meta.color : "#78716c",
    }, count ? `${count} offers` : "Not loaded"));

    // Domain pill label clearly below orbiting dots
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
    r: 38,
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
