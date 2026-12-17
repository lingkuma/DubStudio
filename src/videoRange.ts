import type { IClip } from "@webav/av-cliper";

// WebAV includes maxTime and advances by a rounded number of microseconds.
// Exclude both the project end and the first unwanted frame (e.g. 30 fps).
export function exportTiming(seconds: number, fps: number) {
  const durationUs = Math.round(seconds * 1e6);
  if (!Number.isFinite(durationUs) || durationUs <= 0)
    throw new Error("请检查时间轴，工程时长必须大于零");
  const frames = Math.ceil((durationUs * fps) / 1e6);
  const stepUs = Math.round(1e6 / fps);
  return {
    maxTime: Math.min(durationUs, frames * stepUs) - 1,
    singleFrame: durationUs <= stepUs,
  };
}

// WebAV's split needs another sample after the cut, even inside the last
// frame. Read the requested half-open range directly on the source instead.
export class VideoRange implements IClip {
  readonly ready;
  readonly meta;
  private readonly startUs: number;

  constructor(
    private readonly source: IClip,
    private readonly inSeconds: number,
    private readonly outSeconds: number,
  ) {
    this.startUs = Math.round(inSeconds * 1e6);
    const duration = Math.round(outSeconds * 1e6) - this.startUs;
    this.meta = { width: 0, height: 0, duration };
    this.ready = source.ready.then(({ width, height, duration: sourceUs }) => {
      if (this.startUs < 0 || this.startUs >= sourceUs || duration <= 0)
        throw new Error("视频片段超出素材范围，请检查素材入点和出点");
      this.meta.width = width;
      this.meta.height = height;
      return this.meta;
    });
  }

  async tick(timeUs: number) {
    if (timeUs >= this.meta.duration) return { state: "done" as const };
    return this.source.tick(this.startUs + timeUs);
  }

  async clone() {
    return new VideoRange(
      await this.source.clone(),
      this.inSeconds,
      this.outSeconds,
    ) as this;
  }

  destroy() {
    this.source.destroy();
  }
}
