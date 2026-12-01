import path from "node:path";

/** Persistent state lives on one mounted volume in production. */
export const DATA_DIR = path.resolve(
  /*turbopackIgnore: true*/ process.env.DATA_DIR ?? "data",
);
export const DB_PATH = path.join(DATA_DIR, "vactor.db");
export const MEDIA_DIR = path.join(DATA_DIR, "media");
