import { expect, test } from "vitest";
import { withUploadSlot } from "./upload-concurrency";

test("holds one upload per member, refuses a second and frees the slot", async () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const held = () =>
    withUploadSlot("member", () => gate.then(() => Response.json({ ok: true })));

  const first = held();

  // The check is synchronous, so the second request sees the slot taken.
  const second = await withUploadSlot("member", async () => Response.json({ ok: true }));
  expect(second.status).toBe(429);

  // Another member has their own slot.
  const other = await withUploadSlot("other", async () => Response.json({ ok: true }));
  expect(other.status).toBe(200);

  release();
  expect((await first).status).toBe(200);

  const again = await withUploadSlot("member", async () => Response.json({ ok: true }));
  expect(again.status).toBe(200);
});
