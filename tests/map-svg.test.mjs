import { it } from "node:test";
import assert from "node:assert/strict";
import { renderNetworkMap, updateRingSelection } from "../sites/hub/map-svg.js";

// Record the renderer's SVG and animation calls without a clock or browser driver.
function mount(t, reduced = false) {
  const animations = [];
  const container = {
    clientWidth: 620,
    getBoundingClientRect: () => ({ top: 0 }),
    contains: () => false,
    replaceChildren(svg) { this.svg = svg; },
  };
  globalThis.window = { scrollY: 0, matchMedia: () => ({ matches: reduced }) };
  globalThis.document = {
    createElementNS() {
      const attrs = {};
      return {
        attrs, children: [],
        setAttribute(k, v) { attrs[k] = String(v); },
        hasAttribute(k) { return Object.hasOwn(attrs, k); },
        classList: { toggle(k, on) { attrs[k] = on; } },
        append(...nodes) { this.children.push(...nodes); },
        animate(frames, options) {
          const animation = { frames, ...options, effect: { target: this }, playState: "running",
            cancel() { this.cancelled = true; this.playState = "idle"; } };
          animations.push(animation);
          return animation;
        },
      };
    },
  };
  t.after(() => { delete globalThis.document; delete globalThis.window; });
  const nodes = ["you", "maple", "fixit"].map(id => ({ id, community: id, member: id, offer: { text: id } }));
  const ring = { nodes, edges: nodes.map(() => ({ status: "exact" })) };
  const state = { activeCommunities: new Set(), allCommunityListings: () => [], lastRingResult: { activeRing: ring } };
  const byDuration = ms => animations.filter(a => a.duration === ms);
  const draw = (boards, checks) => renderNetworkMap(container, state, {
    leg: -1, progress: boards ? { boards } : checks && { checks }, onSelectNode() {}, onFollow() {},
  });
  return { state, container, draw, animations, byDuration };
}

it("keeps islands mounted and sends exactly one return boat per new reply", t => {
  const { draw, container, state, byDuration } = mount(t);
  const boards = new Map([["maple", { received: false }], ["fixit", { received: false }]]);
  draw(boards);
  const sea = container.svg;
  state.activeCommunities.add("maple");
  draw(boards);
  boards.set("fixit", { received: false, issue: true });
  draw(boards);
  assert.equal(byDuration(820).length, 0);
  boards.set("maple", { received: true });
  draw(boards);
  draw(new Map(boards));
  assert.equal(container.svg, sea);
  assert.equal(byDuration(510).length, 2);
  assert.equal(byDuration(820).length, 1);
  assert.ok(!byDuration(820)[0].cancelled);

  draw();
  assert.notEqual(container.svg, sea);
  assert.deepEqual(byDuration(970).map(a => a.delay), [995, 1925, 2855]);
  assert.equal(byDuration(730).length, 3);
});

function candidate(state, count = 3) {
  const nodes = state.lastRingResult.activeRing.nodes.slice(0, count);
  const ring = { nodes, edges: nodes.map((_, i) => ({ status: i ? "open_gap" : "exact" })) };
  state.lastRingResult = { candidateRing: ring, stats: { nodeCount: 18 } };
  return ring;
}

function activate(state, ring) {
  state.lastRingResult = { activeRing: { ...ring, edges: ring.edges.map(edge =>
    edge.status === "open_gap" ? { status: "prescreened_pass" } : edge) } };
}

function contents(element) {
  return [element, ...element.children.flatMap(contents)];
}

it("explains indirect candidates, breaks the visible path, and keeps the full hit target", t => {
  const { draw, container, state, byDuration } = mount(t);
  const ring = candidate(state);
  container.clientWidth = 320;
  draw();
  const elements = contents(container.svg);
  assert.ok(elements.some(e => e.textContent === "No direct swap here"));
  assert.ok(elements.some(e => e.textContent?.includes("18 eligible listings")));
  assert.ok(elements.some(e => e.textContent === "2 checks left"));
  assert.equal(elements.filter(e => e.attrs.class === "kula-break").length, 2);
  const leg = elements.find(e => e.attrs["data-follow-leg"] === "1");
  const gap = leg.children.find(e => e.attrs["data-edge-status"] === "gap");
  const target = leg.children.find(e => e.attrs.stroke === "transparent");
  assert.equal(gap.attrs.d.match(/M/g).length, 2);
  assert.equal(target.attrs.d.match(/M/g).length, 1);
  assert.equal(byDuration(970).length, 0);
  updateRingSelection(container, 1, null);
  assert.equal(leg.attrs["aria-pressed"], "true");
  assert.equal(byDuration(540).length, 1);
  assert.equal(byDuration(1350).length, 0);
  activate(state, ring);
  draw();
  assert.ok(!contents(container.svg).some(e => e.textContent === "No direct swap here"));
  candidate(state, 2);
  draw();
  assert.ok(!contents(container.svg).some(e => e.textContent === "No direct swap here"));
});

it("joins only validated pairs and walks once when matching confirms the repaired ring", t => {
  const { draw, state, container, byDuration } = mount(t);
  const ring = candidate(state);
  draw();
  const checks = new Map([["maple->you", "pass"], ["fixit->you", "checking"]]);
  for (const status of ["replied", "skipped", "error", "fail"]) {
    checks.set("maple->fixit", status);
    draw(null, checks);
    assert.equal(contents(container.svg).filter(e => e.attrs.class === "kula-break").length, 2);
    assert.equal(byDuration(310).length, 0);
  }
  checks.set("maple->fixit", "pass");
  draw(null, checks);
  assert.equal(contents(container.svg).filter(e => e.attrs.class === "kula-break").length, 1);
  assert.equal(byDuration(310).length, 1);
  checks.set("fixit->you", "pass");
  draw(null, checks);
  assert.equal(byDuration(310).length, 2);
  assert.equal(byDuration(960).length, 0);
  activate(state, ring);
  draw();
  draw();
  assert.equal(byDuration(310).length, 2);
  assert.equal(byDuration(960).length, 1);
  const walk = byDuration(960)[0];
  assert.equal(walk.effect.target.attrs.class, "kula-hermit");
  assert.ok(container.svg.children.includes(walk.effect.target));
  assert.notEqual(walk.frames[0].transform, walk.frames.at(-1).transform);
  updateRingSelection(container, 2, null);
  assert.ok(walk.cancelled);
});

it("handles simultaneous repairs, rejects stale route changes and respects reduced motion", t => {
  const { draw, state, container, byDuration } = mount(t, true);
  const ring = candidate(state);
  draw();
  activate(state, ring);
  draw();
  assert.equal(contents(container.svg).filter(e => e.textContent === "Check passed").length, 2);
  assert.ok(!contents(container.svg).some(e => e.attrs.class === "kula-break"));
  assert.equal(byDuration(310).length + byDuration(960).length, 0);

  globalThis.window.matchMedia = () => ({ matches: false });
  const next = candidate(state);
  draw();
  activate(state, { ...next, nodes: [...next.nodes].reverse() });
  draw();
  assert.equal(byDuration(310).length + byDuration(960).length, 0);
  state.lastRingResult = { candidateRing: next };
  draw();
  activate(state, next);
  draw();
  assert.equal(byDuration(310).length, 2);
  assert.equal(byDuration(960).length, 1);
});

it("walks and inspects in place without restarting the ring or leaving boats running", t => {
  const { draw, container, byDuration } = mount(t);
  draw();
  const ring = container.svg;
  const legs = ring.children.filter(el => el.hasAttribute("data-follow-leg"));
  const member = ring.children.find(el => el.attrs["data-member-node"] === "maple");
  updateRingSelection(container, 0, null);
  assert.ok(byDuration(970).every(a => a.cancelled));
  updateRingSelection(container, 1, null);
  assert.deepEqual(legs.map(el => el.attrs["aria-pressed"]), ["false", "true", "false"]);
  assert.deepEqual(byDuration(1350).map(a => !!a.cancelled), [true, false]);
  updateRingSelection(container, -1, "maple");
  assert.equal(member.attrs["aria-pressed"], "true");
  assert.ok(byDuration(1350).every(a => a.cancelled));
  updateRingSelection(container, -1, null);
  assert.equal(member.attrs["aria-pressed"], "false");
  assert.equal(container.svg, ring);
  assert.equal(byDuration(970).length, 3);
  assert.ok(byDuration(230).every(a => !a.cancelled));
});

it("keeps handoff selection available without sailing in reduced motion or on a declined route", t => {
  const { draw, state, container, animations } = mount(t, true);
  draw(new Map([["maple", { received: true }]]));
  draw();
  updateRingSelection(container, 1, null);
  assert.equal(animations.length, 0);
  assert.ok(container.svg.children.some(el => el.attrs["data-follow-leg"] === "1" && el.attrs["aria-pressed"] === "true"));

  globalThis.window.matchMedia = () => ({ matches: false });
  state.ringSnapshot = state.lastRingResult.activeRing;
  state.activeProposal = { members: state.ringSnapshot.nodes.map(({ id }) =>
    ({ listingId: id, status: id === "fixit" ? "declined" : "pending" })) };
  draw();
  updateRingSelection(container, 0, null);
  assert.ok(!animations.some(a => [970, 1350].includes(a.duration)));
});
