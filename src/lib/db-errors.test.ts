import { describe, expect, it } from "vitest";
import { isHandleConflict } from "./db-errors";

function wrapped(cause: unknown): Error {
  const error = new Error('Failed query: insert into "profiles" ...');
  (error as Error & { cause?: unknown }).cause = cause;
  return error;
}

describe("isHandleConflict", () => {
  it("finds a SQLite handle conflict on the cause chain", () => {
    expect(
      isHandleConflict(
        wrapped(
          new Error(
            "SqliteError: UNIQUE constraint failed: profiles.handle",
          ),
        ),
      ),
    ).toBe(true);
  });

  it("walks nested causes", () => {
    expect(
      isHandleConflict(
        wrapped(
          wrapped(
            new Error("UNIQUE constraint failed: profiles.handle"),
          ),
        ),
      ),
    ).toBe(true);
  });

  it("ignores other errors and other unique constraints", () => {
    expect(isHandleConflict(wrapped(new Error("SqliteError: network")))).toBe(
      false,
    );
    expect(
      isHandleConflict(
        wrapped(new Error("UNIQUE constraint failed: profiles.user_id")),
      ),
    ).toBe(false);
    expect(isHandleConflict("boom")).toBe(false);
    expect(isHandleConflict(undefined)).toBe(false);
  });
});
