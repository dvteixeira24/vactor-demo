import path from "node:path";
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "sqlite",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dbCredentials: {
    url: path.join(process.env.DATA_DIR ?? "data", "vactor.db"),
  },
  strict: true,
  verbose: true,
});
