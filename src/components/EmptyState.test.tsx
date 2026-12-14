import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import EmptyState from "./EmptyState";

test("tells a .puml file it has no @startuml block", () => {
  render(<EmptyState kind="plantuml" />);
  expect(screen.getByRole("status").textContent).toBe("This file has no @startuml block.");
});

test("tells a markdown file to add a diagram fence in the Source view", () => {
  render(<EmptyState kind="markdown" />);
  expect(screen.getByRole("status").textContent).toBe("This file has no diagram code block. Add a block fenced with ```mermaid, ```plantuml, ```puml or ```cnc in the Source view.");
});
