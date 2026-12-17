import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import Toolbar from "./Toolbar";

const slots = { picker: <span>picker</span>, exportBar: <span>bar</span>, layout: <span>layout</span>, exportMenu: <span>export</span> };

test("shows the syntax label, the type chip and every slot in order", () => {
  render(<Toolbar {...slots} syntaxLabel="Mermaid" chip="flowchart · TD" readOnly={false} />);
  const toolbar = screen.getByRole("toolbar", { name: "Diagram" });
  expect(toolbar.textContent).toBe("pickerMermaidflowchart · TDbarlayoutexport");
  expect(screen.queryByText("Read-only")).toBeNull();
});

test("shows the syntax label without a type chip", () => {
  render(<Toolbar {...slots} syntaxLabel="PlantUML" chip={null} readOnly={false} />);
  expect(screen.getByRole("toolbar").textContent).toBe("pickerPlantUMLbarlayoutexport");
});

test("shows a read-only chip, and no chips without a syntax", () => {
  render(<Toolbar {...slots} syntaxLabel={null} chip={null} readOnly />);
  expect(screen.getByRole("toolbar").textContent).toBe("pickerRead-onlybarlayoutexport");
});
