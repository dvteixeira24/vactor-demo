import { expect, test } from "vitest";
import { withUploadSlot } from "./upload-concurrency";

test("holds two uploads per member, refuses a third and frees the slots", async () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const held = () =>
    withUploadSlot("member", () => gate.then(() => Response.json({ ok: true })));

  const first = held();
  const second = held();

  // The check is synchronous, so the third request sees both slots taken.
  const third = await withUploadSlot("member", async () => Response.json({ ok: true }));
  expect(third.status).toBe(429);

  // Another member has their own slots.
  const other = await withUploadSlot("other", async () => Response.json({ ok: true }));
  expect(other.status).toBe(200);

  release();
  expect((await first).status).toBe(200);
  expect((await second).status).toBe(200);

  const again = await withUploadSlot("member", async () => Response.json({ ok: true }));
  expect(again.status).toBe(200);
});
