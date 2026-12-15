import { describe, it, expect, beforeEach } from "vitest";
import { ClockSync } from "../src/core/clockSync.ts";

describe("NTP Clock Synchronization Engine", () => {
  let clock: ClockSync;

  beforeEach(() => {
    clock = new ClockSync(10);
  });

  it("calculates RTT and offset correctly for symmetric network transit", () => {
    // Local send: t0 = 1000
    // Remote receive: t1 = 1050 (offset +30ms, transit 20ms)
    // Remote send: t2 = 1050
    // Local receive: t3 = 1090 (transit 20ms, RTT = 40ms, offset = ((1050-1000) + (1050-1090)) / 2 = (50 - 40) / 2 = 5)
    // Actually:
    // t0 = 1000, t1 = 1070 (remote ahead by 50ms + 20ms delay), t2 = 1070, t3 = 1090 (20ms return delay)
    // RTT = 1090 - 1000 - 0 = 90ms (or with 20ms each way: t3 - t0 = 40ms, so if t3 = 1040:
    // t0 = 1000, t1 = 1070, t2 = 1070, t3 = 1040 -> RTT = 40, offset = (70 + (1070 - 1040)) / 2 = (70 + 30) / 2 = 50ms)
    const result = clock.handlePong(
      { t0: 1000, t1: 1070, t2: 1070 },
      1040 // t3
    );

    expect(result.rtt).toBe(40);
    expect(result.offset).toBe(50);
    expect(clock.getOffset()).toBe(50);
    expect(clock.getLatestRtt()).toBe(40);
  });

  it("computes rolling median across multiple stable pings", () => {
    // Feed 5 samples with slight jitter around an offset of +25ms
    clock.addSample({ rtt: 30, offset: 24, t3: 1000 });
    clock.addSample({ rtt: 32, offset: 26, t3: 2000 });
    clock.addSample({ rtt: 28, offset: 25, t3: 3000 });
    clock.addSample({ rtt: 35, offset: 23, t3: 4000 });
    clock.addSample({ rtt: 31, offset: 27, t3: 5000 });

    // Sorted offsets: [23, 24, 25, 26, 27] -> median is 25
    expect(clock.getOffset()).toBe(25);
  });

  it("rejects high-latency jitter outliers from skewing the median offset", () => {
    // Normal baseline samples around offset +15ms, RTT ~20ms
    clock.addSample({ rtt: 20, offset: 15, t3: 1000 });
    clock.addSample({ rtt: 22, offset: 16, t3: 2000 });
    clock.addSample({ rtt: 19, offset: 14, t3: 3000 });
    clock.addSample({ rtt: 21, offset: 15, t3: 4000 });

    // Inject severe network lag spike (RTT = 600ms, calculated skewed offset = 120ms)
    clock.addSample({ rtt: 600, offset: 120, t3: 5000 });

    // Outlier rejection filters the 600ms RTT sample out
    // The median should remain ~15ms, not jump towards 120ms
    expect(clock.getOffset()).toBeCloseTo(15, 0);
  });

  it("returns synchronized wall clock adjusted by the median offset", () => {
    clock.addSample({ rtt: 20, offset: 100, t3: 1000 });

    const localNow = Date.now();
    const syncedNow = clock.now();

    // syncedNow should be approximately localNow + 100ms
    expect(syncedNow).toBeGreaterThanOrEqual(localNow + 95);
    expect(syncedNow).toBeLessThanOrEqual(localNow + 115);
  });

  it("creates and responds to CLOCK_PING / CLOCK_PONG packets", () => {
    const ping = clock.createPing();
    expect(ping.type).toBe("CLOCK_PING");
    expect(ping.t0).toBeGreaterThan(0);

    const pong = clock.handlePing(ping);
    expect(pong.type).toBe("CLOCK_PONG");
    expect(pong.t0).toBe(ping.t0);
    expect(pong.t1).toBeGreaterThanOrEqual(ping.t0);
    expect(pong.t2).toBeGreaterThanOrEqual(pong.t1);
  });
});
