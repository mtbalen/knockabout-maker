const MB = 1024 * 1024

/** 06 section 5, except where marked. Reading and writing use the same ones, so what we save always opens. */
export const LIMITS = {
  zipBytes: 100 * MB,
  totalBytes: 250 * MB,
  fileBytes: 50 * MB,
  projectBytes: 20 * MB,
  assets: 900,
  /** Ours: 900 files, the three with fixed names, and room for what a newer version adds. */
  entries: 1000,
  /** Ours. knock.json. */
  labelBytes: 1 * MB,
  /** Picture pixels along one side. */
  side: 4096,
  seconds: 600,
  /**
   * Ours. Picture pixels in the whole project: 1 GB once decoded, as much as 16 pictures of the largest size.
   * A plain picture of 4096 x 4096 takes only 50 KB in a file, so without this a small file could ask for 60 GB.
   */
  pixels: 16 * 4096 * 4096,
} as const
