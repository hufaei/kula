import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { clearDemoTickets, consumeDemoTicket, demoTicket } from "../sites/hub/demo-ticket.js";

describe("single-browser role replies", () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  beforeEach(() => {
    const saved = new Map();
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem: key => saved.get(key) ?? null,
        setItem: (key, value) => saved.set(key, value),
        removeItem: key => saved.delete(key),
      },
    });
  });
  afterEach(() => {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else delete globalThis.localStorage;
  });

  it("keeps the ticket through redraws and only consumes it once for the matching role and proposal", () => {
    const ticket = demoTicket("p1", "maya");
    assert.match(ticket, /^[a-f0-9]{32}$/);
    assert.equal(demoTicket("p1", "maya"), ticket);
    assert.equal(consumeDemoTicket("p1", "maya", ""), false);
    assert.equal(consumeDemoTicket("p1", "sam", ticket), false);
    assert.equal(consumeDemoTicket("p2", "maya", ticket), false);
    assert.equal(consumeDemoTicket("p1", "maya", ticket), true);
    assert.equal(consumeDemoTicket("p1", "maya", ticket), false);
  });

  it("clears all roles for just the discarded proposal", () => {
    const maya = demoTicket("p1", "maya");
    const sam = demoTicket("p1", "sam");
    const other = demoTicket("p2", "maya");
    clearDemoTickets({ id: "p1", members: [{ listingId: "maya" }, { listingId: "sam" }] });
    assert.equal(consumeDemoTicket("p1", "maya", maya), false);
    assert.equal(consumeDemoTicket("p1", "sam", sam), false);
    assert.equal(consumeDemoTicket("p2", "maya", other), true);
  });

  it("requires manual review when the browser blocks storage", () => {
    const ticket = demoTicket("p1", "maya");
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get() { throw new Error("Storage disabled"); },
    });
    assert.equal(demoTicket("p1", "maya"), "");
    assert.equal(consumeDemoTicket("p1", "maya", ticket), false);
    clearDemoTickets({ id: "p1", members: [{ listingId: "maya" }] });
  });
});
