import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ClockSync } from "../src/core/clockSync.ts";

describe("one monotonic room clock authority", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(100_000); });
  afterEach(() => vi.useRealTimers());
  it("accepts correlated samples only from the authority, not an unrelated peer", () => {
    const clock = new ClockSync(); clock.setAuthority("host", "me");
    const ping = clock.createPing(); vi.advanceTimersByTime(40);
    const pong = { ...ping, t1: ping.t0 + 70, t2: ping.t0 + 70 };
    expect(clock.handlePeerPong("other", pong)).toBe(false);
    expect(clock.getSampleCount()).toBe(0);
    expect(clock.handlePeerPong("host", pong)).toBe(true);
    expect(clock.getOffset()).toBe(50);
    expect(clock.handlePeerPong("host", pong)).toBe(false);
  });
  it("resets samples and rejects old outstanding pings on authority changes", () => {
    const clock = new ClockSync(); clock.setAuthority("a", "me");
    const ping = clock.createPing(); clock.addSample({ rtt: 20, offset: 200, t3: 1 });
    clock.setAuthority("b", "me");
    expect(clock.getOffset()).toBe(0); expect(clock.isReady()).toBe(false);
    expect(clock.handlePeerPong("b", { ...ping, t1: ping.t0, t2: ping.t0 })).toBe(false);
    clock.setAuthority("me", "me"); expect(clock.isReady()).toBe(true);
  });
  it("does not jump when the OS wall clock is changed mid-session", () => {
    const clock = new ClockSync(); const before = clock.now();
    vi.setSystemTime(500_000); vi.advanceTimersByTime(75);
    expect(clock.now() - before).toBeCloseTo(75, 4);
  });
  it("rejects impossible and expired clock responses", () => {
    const clock = new ClockSync(); clock.setAuthority("host", "me");
    const ping = clock.createPing(); vi.advanceTimersByTime(10);
    expect(clock.handlePeerPong("host", { ...ping, t1: 1, t2: 100 })).toBe(false);
    const next = clock.createPing(); vi.advanceTimersByTime(10_001);
    expect(clock.handlePeerPong("host", { ...next, t1: next.t0, t2: next.t0 })).toBe(false);
    expect(clock.getSampleCount()).toBe(0);
  });
});
