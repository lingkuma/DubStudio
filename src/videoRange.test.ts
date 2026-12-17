import type { IClip } from "@webav/av-cliper";
import { describe, expect, it, vi } from "vitest";
import { exportTiming, VideoRange } from "./videoRange";

function videoSource(): IClip {
  const meta = { width: 320, height: 180, duration: 2_000_000 };
  return {
    meta,
    ready: Promise.resolve(meta),
    tick: vi.fn(async () => ({ state: "success" as const })),
    clone: async () => videoSource(),
    destroy: vi.fn(),
  };
}

describe("VideoRange", () => {
  it("reads through a cut inside the last frame without splitting", async () => {
    const source = videoSource();
    const clip = new VideoRange(source, 0.49, 1.99);
    expect(await clip.ready).toEqual({ ...source.meta, duration: 1_500_000 });
    await clip.tick(0);
    await clip.tick(1_499_999);
    expect(await clip.tick(1_500_000)).toEqual({ state: "done" });
    expect(await clip.tick(1_510_000)).toEqual({ state: "done" });
    expect(vi.mocked(source.tick).mock.calls).toEqual([[490_000], [1_989_999]]);
  });

  it("preserves a final frame on the compositor's independent clone", async () => {
    const source = videoSource();
    const copy = videoSource();
    source.clone = async () => copy;
    const clip = new VideoRange(source, 1.96, 2);
    const clone = await clip.clone();
    expect((await clone.ready).duration).toBe(40_000);
    await clone.tick(0);
    expect(copy.tick).toHaveBeenCalledWith(1_960_000);
    clone.destroy();
    expect(copy.destroy).toHaveBeenCalledOnce();
    expect(source.destroy).not.toHaveBeenCalled();
  });

  it("rejects a start outside the source", async () => {
    await expect(new VideoRange(videoSource(), 2, 2.1).ready).rejects.toThrow(
      "素材入点",
    );
  });
});

describe("exportTiming", () => {
  it.each([24, 25, 30])("ends before the extra tick at %i fps", (fps) => {
    const { maxTime } = exportTiming(2, fps);
    const step = Math.round(1e6 / fps);
    expect(Math.floor(maxTime / step) + 1).toBe(2 * fps);
  });

  it("keeps the last partial frame and handles one-tick audio", () => {
    expect(exportTiming(1.99, 24).maxTime).toBeGreaterThan(47 * 41_667);
    expect(exportTiming(0.04, 24).singleFrame).toBe(true);
    expect(exportTiming(0.04, 30).singleFrame).toBe(false);
    expect(() => exportTiming(0, 24)).toThrow("工程时长");
  });
});
