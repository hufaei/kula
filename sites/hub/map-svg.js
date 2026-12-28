// Living Modernist Folio Kula Ring SVG:
// - Idle: 4 unlinked community boards that gently float and can be dragged freely around You
// - Searching: animated data-stream spokes flowing into You (browser-local sly_data)
// - Ring discovered: smooth Web-Animations unordered -> ordered convergence into true cyclic ring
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

// Persistent session-level drag positions for the unlinked idle network
const idleNodePos = {
  hub: { x: CX, y: CY },
  maple: { x: 146, y: 122 },
  riverside: { x: 494, y: 122 },
  fixit: { x: 146, y: 334 },
  tool_library: { x: 494, y: 334 },
};

// Track last rendered layout mode & coordinates for smooth unordered -> ordered convergence
let prevMode = "idle";
const lastRenderedPos = new Map(Object.entries(idleNodePos).map(([k, v]) => [k, { ...v }]));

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
  // Preserve user's custom typed item name when concise; else use crisp catalog label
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

export function renderNetworkMap(container, state, { selectedNodeId = null, onSelectNode = null } = {}) {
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

  // 1. Browser-Local Privacy Membrane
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
  }
  svg.append(svgEl("text", {
    x: CX,
    y: cycle ? CY - privR - 12 : 34,
    "text-anchor": "middle",
    "font-size": "10.5",
    "font-family": "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
    fill: PALETTE.subtle,
  }, totalOffers
    ? `LOCAL ONLY · ${totalOffers} OFFERS · 0 TO LLM`
    : state.isTurnRunning
      ? "STREAMING INTO LOCAL BROWSER · 0 TO LLM"
      : "LOCAL SANDBOX · 0 TO LLM"));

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
    centerG.append(svgEl("text", {
      x: CX,
      y: CY - 4,
      "text-anchor": "middle",
      "font-size": "13",
      "font-weight": "600",
      fill: cColor,
    }, cTitle));
    centerG.append(svgEl("text", {
      x: CX,
      y: CY + 14,
      "text-anchor": "middle",
      "font-size": "11",
      "font-family": state.stage === "complete"
        ? "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
        : "inherit",
      fill: PALETTE.muted,
    }, cSub));
    svg.append(centerG);

    // Ordered cyclic member nodes — animate smoothly from previous unordered coordinates!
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
        g.append(svgEl("circle", {
          class: "kula-node-pulse",
          cx: pos.x.toFixed(1),
          cy: pos.y.toFixed(1),
          r: r + 7,
          fill: "#f1efe9",
          stroke: PALETTE.ink,
          "stroke-width": 1.4,
        }));
      }
      if (isSel) {
        g.append(svgEl("circle", {
          cx: pos.x.toFixed(1),
          cy: pos.y.toFixed(1),
          r: r + 6,
          fill: "none",
          stroke: PALETTE.red,
          "stroke-width": 1.5,
          "stroke-dasharray": "3 2",
        }));
      }

      g.append(svgEl("circle", {
        cx: pos.x.toFixed(1),
        cy: pos.y.toFixed(1),
        r,
        fill: isYou ? PALETTE.ink : PALETTE.surface,
        stroke: strokeCol,
        "stroke-width": 1.8,
      }));
      g.append(svgEl("text", {
        x: pos.x.toFixed(1),
        y: (pos.y - 2).toFixed(1),
        "text-anchor": "middle",
        "font-size": "12.5",
        "font-weight": "700",
        fill: isYou ? "#ffffff" : PALETTE.ink,
      }, clampText(pos.node.member, 12)));
      g.append(svgEl("text", {
        x: pos.x.toFixed(1),
        y: (pos.y + 13).toFixed(1),
        "text-anchor": "middle",
        "font-size": "10",
        fill: isYou ? "#b9b5ac" : PALETTE.muted,
      }, clampText(subText, 12)));

      if (!isYou && onSelectNode) {
        const trigger = () => onSelectNode(pos.node);
        g.addEventListener("click", trigger);
        g.addEventListener("keydown", evt => {
          if (evt.key === "Enter" || evt.key === " ") { evt.preventDefault(); trigger(); }
        });
      }

      // Unordered -> Ordered spring convergence from wherever the node previously sat!
      const prev = lastRenderedPos.get(commKey);
      if (justConverged && prev) {
        const dx = prev.x - pos.x;
        const dy = prev.y - pos.y;
        if (Math.hypot(dx, dy) > 2) {
          g.animate(
            [
              { transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)` },
              { transform: "translate(0px, 0px)" },
            ],
            { duration: 520, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
          );
        }
      }

      nextPositions.set(commKey, { x: pos.x, y: pos.y });
      nodesLayer.append(g);
    }
    svg.append(nodesLayer);

    // Standby backup spur pill
    const activeComms = new Set(cycle.nodes.map(nd => nd.community).filter(Boolean));
    const standbyComms = COMMUNITY_KEYS.filter(k => !activeComms.has(k));
    if (standbyComms.length) {
      const label = standbyComms.map(k => COMMUNITY_META[k]?.shortName || k).join(" · ");
      const count = standbyComms.reduce((acc, k) => acc + (state.offersByCommunity.get(k)?.length || 0), 0);
      const pillW = Math.min(230, Math.max(176, label.length * 7.5 + 78));
      const sx = 640 - pillW / 2 - 14;
      const sy = 442;
      const spurG = svgEl("g");
      spurG.append(svgEl("rect", {
        x: (sx - pillW / 2).toFixed(1),
        y: (sy - 16).toFixed(1),
        width: pillW,
        height: 32,
        rx: 16,
        fill: PALETTE.surface,
        stroke: PALETTE.line,
        "stroke-dasharray": "3 3",
      }));
      spurG.append(svgEl("text", {
        x: sx.toFixed(1),
        y: (sy - 2).toFixed(1),
        "text-anchor": "middle",
        "font-size": "10.5",
        "font-weight": "600",
        fill: PALETTE.muted,
      }, `${label} · Backup`));
      spurG.append(svgEl("text", {
        x: sx.toFixed(1),
        y: (sy + 10).toFixed(1),
        "text-anchor": "middle",
        "font-size": "9.5",
        "font-family": "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
        fill: PALETTE.subtle,
      }, count ? `${count} offers · standby` : "standby"));
      svg.append(spurG);
    }

    for (const [k, v] of nextPositions) lastRenderedPos.set(k, v);
    prevMode = "ring";
  } else {
    // 4. Living Unlinked Idle Layout — draggable boards + gentle bob + streaming search spokes!
    const boardMeta = [
      { key: "maple", title: "Maple Hall", accent: "#9a4a06", floatIdx: 0 },
      { key: "riverside", title: "Riverside", accent: "#0369a1", floatIdx: 1 },
      { key: "fixit", title: "Fixit Cafe", accent: "#1b3b2b", floatIdx: 2 },
      { key: "tool_library", title: "Tool Library", accent: "#3730a3", floatIdx: 3 },
    ];

    const spokeEls = new Map();
    const spokesLayer = svgEl("g");
    const hubPos = idleNodePos.hub;

    for (const b of boardMeta) {
      const p = idleNodePos[b.key];
      const streaming = state.isTurnRunning || state.activeCommunities.has(b.key);
      const line = svgEl("line", {
        class: streaming ? "kula-spoke-streaming" : "",
        x1: p.x.toFixed(1),
        y1: p.y.toFixed(1),
        x2: hubPos.x.toFixed(1),
        y2: hubPos.y.toFixed(1),
        stroke: streaming ? PALETTE.ink : PALETTE.line,
        "stroke-width": streaming ? 1.5 : 1,
        "stroke-dasharray": streaming ? "4 7" : "3 5",
      });
      spokeEls.set(b.key, line);
      spokesLayer.append(line);
    }
    svg.append(spokesLayer);

    // Failed prescreen edge highlight (Journey 2)
    if (state.failedGapAttempts.size > 0) {
      const failLayer = svgEl("g");
      for (const item of state.failedGapAttempts.values()) {
        const a = idleNodePos[item.gap.fromCommunity] || hubPos;
        const b = idleNodePos[item.gap.toCommunity || "hub"] || hubPos;
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        failLayer.append(svgEl("line", {
          class: "kula-edge",
          x1: a.x.toFixed(1),
          y1: a.y.toFixed(1),
          x2: b.x.toFixed(1),
          y2: b.y.toFixed(1),
          stroke: PALETTE.red,
          "stroke-width": 2.1,
          "stroke-dasharray": "6 4",
          "data-edge-status": "gap",
        }));
        failLayer.append(svgEl("circle", { cx: mx.toFixed(1), cy: my.toFixed(1), r: 7, fill: "#ffffff", stroke: PALETTE.red, "stroke-width": 1.6 }));
        failLayer.append(svgEl("path", { d: `M ${(mx - 2.5).toFixed(1)} ${(my - 2.5).toFixed(1)} L ${(mx + 2.5).toFixed(1)} ${(my + 2.5).toFixed(1)} M ${(mx + 2.5).toFixed(1)} ${(my - 2.5).toFixed(1)} L ${(mx - 2.5).toFixed(1)} ${(my + 2.5).toFixed(1)}`, stroke: PALETTE.red, "stroke-width": 1.6 }));
      }
      svg.append(failLayer);
    }

    svg.append(svgEl("text", {
      x: CX,
      y: 432,
      "text-anchor": "middle",
      "font-size": "11.5",
      fill: state.stage === "failed_prescreen" ? PALETTE.red : PALETTE.muted,
    }, state.isTurnRunning
      ? "Pulling open offers from 4 boards into your browser…"
      : state.stage === "failed_prescreen"
        ? "Pre-screen failed — exclude member to reroute"
        : totalOffers
          ? "No swap ring for this pair"
          : "4 separate boards · ring forms dynamically after search"));

    // Draggable Hub node ("You")
    const hubG = svgEl("g", {
      class: "kula-board-draggable",
      transform: `translate(${hubPos.x.toFixed(1)}, ${hubPos.y.toFixed(1)})`,
      "data-community-node": "hub",
    });
    if (state.isTurnRunning) {
      hubG.append(svgEl("circle", {
        class: "kula-node-pulse",
        cx: 0,
        cy: 0,
        r: 40,
        fill: "#f1efe9",
        stroke: PALETTE.ink,
        "stroke-width": 1.4,
      }));
    }
    hubG.append(svgEl("circle", { cx: 0, cy: 0, r: 32, fill: PALETTE.ink }));
    hubG.append(svgEl("text", { x: 0, y: -2, "text-anchor": "middle", "font-size": "12.5", "font-weight": "700", fill: "#ffffff" }, "You"));
    hubG.append(svgEl("text", { x: 0, y: 13, "text-anchor": "middle", "font-size": "10", fill: "#b9b5ac" }, "Browser"));

    // Wire drag for hub node
    hubG.addEventListener("pointerdown", evt => {
      evt.preventDefault();
      hubG.classList.add("is-dragging");
      hubG.setPointerCapture?.(evt.pointerId);
      const startPt = svgPointFromEvent(svg, evt);
      const origX = idleNodePos.hub.x;
      const origY = idleNodePos.hub.y;
      const onMove = e => {
        const pt = svgPointFromEvent(svg, e);
        const nx = Math.max(60, Math.min(580, origX + (pt.x - startPt.x)));
        const ny = Math.max(76, Math.min(392, origY + (pt.y - startPt.y)));
        idleNodePos.hub.x = nx;
        idleNodePos.hub.y = ny;
        lastRenderedPos.set("hub", { x: nx, y: ny });
        hubG.setAttribute("transform", `translate(${nx.toFixed(1)}, ${ny.toFixed(1)})`);
        for (const line of spokeEls.values()) {
          line.setAttribute("x2", nx.toFixed(1));
          line.setAttribute("y2", ny.toFixed(1));
        }
      };
      const onUp = () => {
        hubG.classList.remove("is-dragging");
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    });
    svg.append(hubG);

    // 4 Draggable + gently floating community board nodes
    for (const b of boardMeta) {
      const p = idleNodePos[b.key];
      const isBusy = state.activeCommunities.has(b.key);
      const count = state.offersByCommunity.get(b.key)?.length || 0;

      const outerG = svgEl("g", {
        class: "kula-board-draggable",
        transform: `translate(${p.x.toFixed(1)}, ${p.y.toFixed(1)})`,
        "data-community-node": b.key,
      });
      const innerG = svgEl("g", { class: `kula-float-inner kula-float-${b.floatIdx}` });

      if (isBusy) {
        innerG.append(svgEl("rect", {
          class: "kula-node-pulse",
          x: -66,
          y: -30,
          width: 132,
          height: 60,
          rx: 12,
          fill: "none",
          stroke: PALETTE.ink,
          "stroke-width": 1.4,
        }));
      }
      innerG.append(svgEl("rect", {
        x: -62,
        y: -26,
        width: 124,
        height: 52,
        rx: 10,
        fill: PALETTE.surface,
        stroke: isBusy ? PALETTE.ink : count ? "#7b7870" : PALETTE.line,
        "stroke-width": isBusy ? 1.8 : 1.25,
      }));
      innerG.append(svgEl("circle", { cx: -45, cy: -6, r: 3.5, fill: b.accent }));
      innerG.append(svgEl("text", { x: -36, y: -2, "text-anchor": "start", "font-size": "12", "font-weight": "700", fill: PALETTE.ink }, b.title));
      innerG.append(svgEl("text", {
        x: -36,
        y: 14,
        "text-anchor": "start",
        "font-size": "10",
        "font-family": "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
        fill: PALETTE.subtle,
      }, isBusy ? "querying…" : count ? `${count} offers` : "standby"));
      outerG.append(innerG);

      outerG.addEventListener("pointerdown", evt => {
        evt.preventDefault();
        outerG.classList.add("is-dragging");
        outerG.setPointerCapture?.(evt.pointerId);
        const startPt = svgPointFromEvent(svg, evt);
        const origX = idleNodePos[b.key].x;
        const origY = idleNodePos[b.key].y;
        const spoke = spokeEls.get(b.key);
        const onMove = e => {
          const pt = svgPointFromEvent(svg, e);
          const nx = Math.max(76, Math.min(564, origX + (pt.x - startPt.x)));
          const ny = Math.max(76, Math.min(392, origY + (pt.y - startPt.y)));
          idleNodePos[b.key].x = nx;
          idleNodePos[b.key].y = ny;
          lastRenderedPos.set(b.key, { x: nx, y: ny });
          outerG.setAttribute("transform", `translate(${nx.toFixed(1)}, ${ny.toFixed(1)})`);
          if (spoke) {
            spoke.setAttribute("x1", nx.toFixed(1));
            spoke.setAttribute("y1", ny.toFixed(1));
          }
        };
        const onUp = () => {
          outerG.classList.remove("is-dragging");
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
      });

      svg.append(outerG);
      lastRenderedPos.set(b.key, { x: p.x, y: p.y });
    }
    lastRenderedPos.set("hub", { x: hubPos.x, y: hubPos.y });
    prevMode = "idle";
  }

  container.replaceChildren(svg);
}
