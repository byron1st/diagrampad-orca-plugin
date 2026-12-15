import { expect, test, vi } from "vitest";

// A failed import is dropped, so the next render tries again (and does not keep a rejected Promise forever).
const state = vi.hoisted(() => ({ failures: 1, constructed: 0 }));
vi.mock("elkjs/lib/elk.bundled.js", () => {
  if (state.failures > 0) {
    state.failures--;
    throw new Error("chunk failed to load");
  }
  return {
    default: class {
      constructor() {
        state.constructed++;
      }
    },
  };
});

test("loadElk rejects once, forgets the failure, and succeeds on the next call", async () => {
  const { loadElk } = await import("./elkLoader");
  await expect(loadElk()).rejects.toThrow();
  expect(state.failures).toBe(0);
  const retried = loadElk();
  await expect(retried).resolves.toBeDefined();
  expect(state.constructed).toBe(1);
  // From here on the instance is reused, as in the happy path.
  expect(loadElk()).toBe(retried);
});
