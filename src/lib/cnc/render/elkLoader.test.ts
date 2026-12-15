import { expect, test, vi } from "vitest";

// AC-5: the loader imports elkjs once and hands every caller the same instance.
const constructed = vi.fn();
vi.mock("elkjs/lib/elk.bundled.js", () => ({
  default: class {
    constructor() {
      constructed();
    }
  },
}));

test("loadElk imports and constructs elkjs once and reuses the Promise", async () => {
  const { loadElk } = await import("./elkLoader");
  const first = loadElk();
  expect(loadElk()).toBe(first);
  const [a, b] = await Promise.all([first, loadElk()]);
  expect(a).toBe(b);
  expect(constructed).toHaveBeenCalledTimes(1);
});
