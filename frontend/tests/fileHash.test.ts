import { describe, it, expect } from "vitest";
import { computePartialFileHash, SLICE_SIZE } from "../src/core/fileHash.ts";

// Deterministic mock Blob simulating large file slices without allocating gigabytes of RAM
class MockSliceBlob extends Blob {
  private _buffer: Uint8Array;

  constructor(buffer: Uint8Array) {
    super([buffer.buffer as ArrayBuffer]);
    this._buffer = buffer;
  }

  async arrayBuffer(): Promise<ArrayBuffer> {
    const copy = new ArrayBuffer(this._buffer.byteLength);
    new Uint8Array(copy).set(this._buffer);
    return copy;
  }
}

class MockLargeBlob extends Blob {
  private _size: number;
  private _seed: number;

  constructor(size: number, seed: number = 0) {
    super([]);
    this._size = size;
    this._seed = seed;
  }

  override get size(): number {
    return this._size;
  }

  override slice(start?: number, end?: number): Blob {
    const s = Math.max(0, start ?? 0);
    const e = Math.min(this._size, end ?? this._size);
    const len = Math.max(0, e - s);
    const ab = new ArrayBuffer(len);
    const buffer = new Uint8Array(ab);
    for (let i = 0; i < Math.min(len, 512); i++) {
      buffer[i] = (s + i + this._seed) & 0xff;
    }
    return new MockSliceBlob(buffer);
  }
}

describe("3-Slice SHA-256 File Hasher", () => {
  it("computes hash on a small blob (<64KB) deterministically", async () => {
    const content = new TextEncoder().encode("Hello SyncVoice 2026 Test Content");
    const blob = new Blob([content]);

    const hash1 = await computePartialFileHash(blob);
    const hash2 = await computePartialFileHash(blob);

    expect(hash1).toBeDefined();
    expect(hash1).toHaveLength(64);
    expect(hash1).toBe(hash2);
  });

  it("completes 3-slice hashing on a simulated 1GB file in < 10ms", async () => {
    const oneGigabyte = 1024 * 1024 * 1024;
    const blob1GB = new MockLargeBlob(oneGigabyte, 42);

    const startTime = performance.now();
    const hash = await computePartialFileHash(blob1GB);
    const duration = performance.now() - startTime;

    expect(hash).toHaveLength(64);
    expect(duration).toBeLessThan(10); // Must be sub-10ms
  });

  it("detects differences between two files of identical size but different content (collision detection)", async () => {
    const oneGigabyte = 1024 * 1024 * 1024;
    const fileA = new MockLargeBlob(oneGigabyte, 1);
    const fileB = new MockLargeBlob(oneGigabyte, 2);

    const hashA = await computePartialFileHash(fileA);
    const hashB = await computePartialFileHash(fileB);

    expect(hashA).not.toBe(hashB);
  });

  it("detects differences between files of different sizes even with same initial bytes", async () => {
    const fileA = new MockLargeBlob(1024 * 1024 * 1024, 99);
    const fileB = new MockLargeBlob(1024 * 1024 * 512, 99); // 512MB instead of 1GB

    const hashA = await computePartialFileHash(fileA);
    const hashB = await computePartialFileHash(fileB);

    expect(hashA).not.toBe(hashB);
  });

  it("hashes slice boundaries accurately for medium files", async () => {
    const size = SLICE_SIZE * 3; // 192KB
    const raw = new Uint8Array(size);
    for (let i = 0; i < size; i++) raw[i] = i & 0xff;
    const blob = new Blob([raw]);

    const hash = await computePartialFileHash(blob);
    expect(hash).toHaveLength(64);
    expect(typeof hash).toBe("string");
  });
});
