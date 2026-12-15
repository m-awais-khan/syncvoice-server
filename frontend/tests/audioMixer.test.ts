import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { AudioMixer, computeRms } from "../src/core/audioMixer.ts";

describe("Web Audio Auto-Ducking Mixer", () => {
  let mixer: AudioMixer;

  beforeEach(() => {
    mixer = new AudioMixer();
  });

  afterEach(() => {
    mixer.destroy();
  });

  describe("Time-Domain RMS Calculation", () => {
    it("computes 0 RMS for pure silence (all 128 baseline)", () => {
      const silence = new Uint8Array(256).fill(128);
      const rms = computeRms(silence);
      expect(rms).toBe(0);
    });

    it("computes maximum ~1.0 RMS for full amplitude square wave", () => {
      const squareWave = new Uint8Array(256);
      for (let i = 0; i < 256; i++) {
        squareWave[i] = i % 2 === 0 ? 0 : 255;
      }
      const rms = computeRms(squareWave);
      // Normalized: (255-128)/128 ~ 0.992, (0-128)/128 = -1.0
      expect(rms).toBeGreaterThan(0.95);
      expect(rms).toBeLessThanOrEqual(1.0);
    });

    it("correctly identifies speech above voice threshold (0.035)", () => {
      // Create moderate speech signal
      const speech = new Uint8Array(256);
      for (let i = 0; i < 256; i++) {
        speech[i] = 128 + Math.round(15 * Math.sin((i / 256) * Math.PI * 8));
      }
      const rms = computeRms(speech);
      expect(rms).toBeGreaterThan(0.035);
    });
  });

  describe("Auto-Ducking State Machine & 400ms Release Ramp", () => {
    it("ducks immediately when a peer speaks, holds for 400ms, and then releases", () => {
      // Attach mock peer track
      mixer.attachPeerStream("peer-alice", {} as MediaStream);

      expect(mixer.getIsDucked()).toBe(false);

      const t0 = 1000;

      // 1. Peer starts speaking (RMS = 0.080 > 0.035 threshold)
      mixer.injectPeerRms("peer-alice", 0.08);
      mixer.evaluateDuckingStep(t0);

      expect(mixer.getPeerSpeaking("peer-alice")).toBe(true);
      expect(mixer.getIsDucked()).toBe(true);

      // 2. Peer goes silent at t0 + 100ms
      mixer.injectPeerRms("peer-alice", 0.01);

      // At t0 + 200ms (100ms silence elapsed < 400ms hold time): Must STAY DUCKED
      mixer.evaluateDuckingStep(t0 + 200);
      expect(mixer.getPeerSpeaking("peer-alice")).toBe(false);
      expect(mixer.getIsDucked()).toBe(true);

      // At t0 + 350ms (250ms silence elapsed < 400ms hold time): Must STILL STAY DUCKED
      mixer.evaluateDuckingStep(t0 + 350);
      expect(mixer.getIsDucked()).toBe(true);

      // At t0 + 500ms (400ms silence elapsed): 400ms hold timer reached, ducking releases!
      mixer.evaluateDuckingStep(t0 + 501);
      expect(mixer.getIsDucked()).toBe(false);
    });

    it("resets 400ms hold timer if peer speaks again before hold expires", () => {
      mixer.attachPeerStream("peer-bob", {} as MediaStream);

      const t0 = 1000;
      mixer.injectPeerRms("peer-bob", 0.09);
      mixer.evaluateDuckingStep(t0);
      expect(mixer.getIsDucked()).toBe(true);

      // Brief pause
      mixer.injectPeerRms("peer-bob", 0.01);
      mixer.evaluateDuckingStep(t0 + 300); // 300ms elapsed
      expect(mixer.getIsDucked()).toBe(true);

      // Bob speaks again at 350ms!
      mixer.injectPeerRms("peer-bob", 0.08);
      mixer.evaluateDuckingStep(t0 + 350);

      // Bob silent again at 360ms
      mixer.injectPeerRms("peer-bob", 0.01);

      // At t0 + 700ms (only 340ms since last speech at 350ms): Must still be ducked
      mixer.evaluateDuckingStep(t0 + 700);
      expect(mixer.getIsDucked()).toBe(true);

      // At t0 + 760ms (410ms since last speech): releases
      mixer.evaluateDuckingStep(t0 + 760);
      expect(mixer.getIsDucked()).toBe(false);
    });

    it("instantly restores volume if auto-ducking is toggled off", () => {
      mixer.attachPeerStream("peer-carol", {} as MediaStream);
      mixer.injectPeerRms("peer-carol", 0.1);
      mixer.evaluateDuckingStep(1000);
      expect(mixer.getIsDucked()).toBe(true);

      mixer.setAutoDuckEnabled(false);
      expect(mixer.getIsDucked()).toBe(false);
      expect(mixer.isAutoDuckEnabled()).toBe(false);
    });

    it("supports resumeContext for Android WebView / user gesture unlock", async () => {
      await expect(mixer.resumeContext()).resolves.not.toThrow();
    });
  });

  it("routes native movie volume and duck/release without retaining a detached sink", () => {
    const sink = vi.fn(); mixer.setMasterVideoVolume(0.4); mixer.setNativeVideoOutput(sink);
    mixer.attachPeerStream("speaker", {} as MediaStream);
    mixer.injectPeerRms("speaker", 0.1); mixer.evaluateDuckingStep(1000);
    expect(sink).toHaveBeenLastCalledWith(0.1);
    mixer.injectPeerRms("speaker", 0); mixer.evaluateDuckingStep(1501);
    expect(sink).toHaveBeenLastCalledWith(0.4);
    mixer.setNativeVideoOutput(null); sink.mockClear(); mixer.setMasterVideoVolume(0.7);
    expect(sink).not.toHaveBeenCalled();
  });

  it("rebinds a replacement video, reuses a source for the same element, and resets room timers", async () => {
    vi.useFakeTimers();
    const sources: { connect: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn> }[] = [];
    const context = {
      state: "running", currentTime: 0, destination: {},
      createGain: () => ({ gain: { setValueAtTime: vi.fn(), setTargetAtTime: vi.fn() }, connect: vi.fn(), disconnect: vi.fn() }),
      createMediaElementSource: vi.fn(() => { const source = { connect: vi.fn(), disconnect: vi.fn() }; sources.push(source); return source; }),
      close: vi.fn(),
    };
    const audio = new AudioMixer(context as unknown as AudioContext);
    const first = document.createElement("video"), second = document.createElement("video");
    audio.attachVideoElement(first); audio.attachVideoElement(second);
    expect(sources[0].disconnect).toHaveBeenCalledTimes(1);
    expect(context.createMediaElementSource).toHaveBeenCalledTimes(2);
    audio.attachVideoElement(first);
    expect(context.createMediaElementSource).toHaveBeenCalledTimes(2);
    await audio.resumeContext(); expect(vi.getTimerCount()).toBe(1);
    audio.resetSession(); expect(vi.getTimerCount()).toBe(0);
    expect(sources[0].disconnect).toHaveBeenCalledTimes(2);
    audio.destroy(); vi.useRealTimers();
  });
});
