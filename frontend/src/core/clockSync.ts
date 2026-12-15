/**
 * NTP-style Clock Synchronization Engine for SyncVoice.
 * Calculates Round-Trip Time (RTT) and rolling median clock offset with outlier rejection.
 */

export interface ClockSample {
  rtt: number;
  offset: number;
  t3: number;
}

export class ClockSync {
  private samples: ClockSample[] = [];
  private readonly maxSamples: number;
  private currentOffset: number = 0;
  private latestRtt: number = 0;
  private readonly wallOrigin = Date.now();
  private readonly monotonicOrigin = performance.now();
  private authorityId: string | null = null;
  private localPeerId: string | null = null;
  private pending = new Map<string, number>();

  constructor(maxSamples: number = 20) {
    this.maxSamples = maxSamples;
  }

  /**
   * Generates a CLOCK_PING packet payload with local timestamp t0.
   */
  public localNow(): number {
    return this.wallOrigin + performance.now() - this.monotonicOrigin;
  }

  public setAuthority(peerId: string, localPeerId: string): boolean {
    if (this.authorityId === peerId && this.localPeerId === localPeerId) return false;
    this.reset();
    this.authorityId = peerId;
    this.localPeerId = localPeerId;
    return true;
  }

  public isReady(): boolean {
    return this.authorityId === this.localPeerId || this.samples.length > 0;
  }

  public createPing(): { type: "CLOCK_PING"; t0: number; pingId: string } {
    const ping = { type: "CLOCK_PING" as const, t0: this.localNow(), pingId: crypto.randomUUID() };
    this.pending.set(ping.pingId, ping.t0);
    if (this.pending.size > 32) this.pending.delete(this.pending.keys().next().value!);
    return ping;
  }

  /**
   * Generates a CLOCK_PONG packet in response to a CLOCK_PING.
   */
  public handlePing(ping: { t0: number; pingId?: string }): { type: "CLOCK_PONG"; t0: number; t1: number; t2: number; pingId?: string } {
    const t1 = this.localNow();
    const t2 = this.localNow();
    return {
      type: "CLOCK_PONG",
      t0: ping.t0,
      t1,
      t2,
      pingId: ping.pingId,
    };
  }

  /**
   * Processes a CLOCK_PONG packet received locally at t3.
   * RTT = (t3 - t0) - (t2 - t1)
   * Offset = ((t1 - t0) + (t2 - t3)) / 2
   */
  public handlePong(pong: { t0: number; t1: number; t2: number }, receiveTime?: number): {
    rtt: number;
    offset: number;
  } {
    const t3 = receiveTime ?? this.localNow();
    const rtt = Math.max(0, t3 - pong.t0 - (pong.t2 - pong.t1));
    const offset = (pong.t1 - pong.t0 + (pong.t2 - t3)) / 2;

    this.addSample({ rtt, offset, t3 });
    return { rtt, offset };
  }

  /**
   * Records a raw clock sample and triggers rolling offset recomputation with outlier filtering.
   */
  public addSample(sample: ClockSample): void {
    if (!Number.isFinite(sample.rtt) || !Number.isFinite(sample.offset) || sample.rtt < 0) return;
    this.latestRtt = sample.rtt;
    this.samples.push(sample);
    if (this.samples.length > this.maxSamples) {
      this.samples.shift();
    }
    this.recomputeMedianOffset();
  }

  /**
   * Recomputes the rolling median clock offset with outlier rejection.
   * Outliers with RTT significantly higher than the median RTT are filtered out.
   */
  public recomputeMedianOffset(): void {
    if (this.samples.length === 0) {
      this.currentOffset = 0;
      return;
    }

    if (this.samples.length === 1) {
      this.currentOffset = this.samples[0].offset;
      return;
    }

    let filtered = [...this.samples];

    // Outlier rejection: if 4 or more samples, filter out samples with excessive jitter (RTT > 2 * median RTT)
    if (filtered.length >= 4) {
      const sortedRtts = [...filtered].map((s) => s.rtt).sort((a, b) => a - b);
      const medianRtt = sortedRtts[Math.floor(sortedRtts.length / 2)];
      const threshold = Math.max(medianRtt * 2, 40); // Allow low latency without over-filtering
      const withinJitterLimit = filtered.filter((s) => s.rtt <= threshold);
      if (withinJitterLimit.length > 0) {
        filtered = withinJitterLimit;
      }
    }

    // Compute median offset from the valid filtered samples
    const sortedOffsets = filtered.map((s) => s.offset).sort((a, b) => a - b);
    const mid = Math.floor(sortedOffsets.length / 2);
    if (sortedOffsets.length % 2 === 1) {
      this.currentOffset = sortedOffsets[mid];
    } else {
      this.currentOffset = (sortedOffsets[mid - 1] + sortedOffsets[mid]) / 2;
    }
  }

  /**
   * Returns current synchronized wall-clock time in milliseconds.
   */
  public now(): number {
    return this.localNow() + this.currentOffset;
  }

  public handlePeerPong(peerId: string, pong: { t0: number; t1: number; t2: number; pingId?: string }): boolean {
    if (peerId !== this.authorityId || peerId === this.localPeerId || !pong.pingId || this.pending.get(pong.pingId) !== pong.t0) return false;
    this.pending.delete(pong.pingId);
    const elapsed = this.localNow() - pong.t0;
    if (elapsed < 0 || elapsed > 10_000 || pong.t2 < pong.t1 || pong.t2 - pong.t1 > elapsed) return false;
    this.handlePong(pong);
    return true;
  }

  public getOffset(): number {
    return this.currentOffset;
  }

  public getLatestRtt(): number {
    return this.latestRtt;
  }

  public getSampleCount(): number {
    return this.samples.length;
  }

  public reset(): void {
    this.samples = [];
    this.currentOffset = 0;
    this.latestRtt = 0;
    this.pending.clear();
  }
}
