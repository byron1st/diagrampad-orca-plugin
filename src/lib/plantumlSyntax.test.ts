import { expect, test } from "vitest";
import { syntaxById, syntaxForFence } from "./syntax";

test("PlantUML blocks are picked by the plantuml and puml fences, case-insensitively", () => {
  expect(syntaxForFence("plantuml")?.id).toBe("plantuml");
  expect(syntaxForFence("PUML")?.id).toBe("plantuml");
  expect(syntaxForFence("Mermaid")?.id).toBe("mermaid");
  expect(syntaxForFence("js")).toBeNull();
  expect(syntaxById("plantuml").label).toBe("PlantUML");
  expect(() => syntaxById("nope")).toThrow("Unknown diagram syntax: nope");
});
