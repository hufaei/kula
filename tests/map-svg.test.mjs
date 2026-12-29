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
          const animation = { frames, ...options, cancel() { this.cancelled = true; } };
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
  const draw = boards => renderNetworkMap(container, state, {
    leg: -1, progress: boards && { boards }, onSelectNode() {}, onFollow() {},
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
