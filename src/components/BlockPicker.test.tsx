import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { extractBlocks } from "../doc/blocks";
import BlockPicker, { blockLabel } from "./BlockPicker";

const MD = ["# Doc", "```mermaid", "sequenceDiagram", "A->>B: hi", "```", "", "```plantuml", "@startuml", "@enduml", "```", "", "```mermaid", "%% nothing yet", "```"].join("\n");
const blocks = extractBlocks("markdown", MD);

test("labels a block with its position, type name and start line", () => {
  expect(blockLabel(blocks[0], 3)).toBe("1 / 3 · sequence · L3");
  // An unknown type falls back to the syntax label.
  expect(blockLabel(blocks[2], 3)).toBe("3 / 3 · Mermaid · L13");
  expect(blockLabel(blocks[2], 3, "flowchart TD")).toBe("3 / 3 · flowchart · L13");
});

test("lists every block, follows the open block's live text and reports the choice", () => {
  const onSelect = vi.fn();
  render(<BlockPicker blocks={blocks} current={2} currentContent="classDiagram" onSelect={onSelect} />);
  const picker = screen.getByRole("combobox", { name: "Diagram block" });
  expect([...picker.querySelectorAll("option")].map((o) => o.textContent)).toEqual([
    "1 / 3 · sequence · L3",
    "2 / 3 · PlantUML · L8",
    "3 / 3 · classDiagram · L13",
  ]);
  expect((picker as HTMLSelectElement).value).toBe("2");
  fireEvent.change(picker, { target: { value: "1" } });
  expect(onSelect).toHaveBeenCalledWith(1);
});

test("is hidden for a file with one block", () => {
  const { container } = render(<BlockPicker blocks={blocks.slice(0, 1)} current={0} currentContent="" onSelect={vi.fn()} />);
  expect(container.innerHTML).toBe("");
});
