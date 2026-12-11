import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { Button, Chip, IconButton, Tooltip } from "./Controls";

test("buttons keep the icon and shortcut hint out of their accessible name", () => {
  render(
    <Button variant="primary" icon="plus" kbd="⌘S">
      Save
    </Button>,
  );
  const button = screen.getByRole("button", { name: "Save" });
  expect(button.getAttribute("type")).toBe("button");
  expect(button.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  expect(button.querySelector("kbd")?.textContent).toBe("⌘S");
});

test("icon buttons are labelled and pass through disabled", () => {
  render(<IconButton icon="close" label="Clear search" disabled />);
  expect((screen.getByRole("button", { name: "Clear search" }) as HTMLButtonElement).disabled).toBe(true);
});

test("tooltip and chip render their content", () => {
  render(
    <Tooltip content="Auth flow">
      <Chip>flowchart</Chip>
    </Tooltip>,
  );
  expect(screen.getByRole("tooltip", { hidden: true }).textContent).toBe("Auth flow");
  // getByText throws when the chip does not render its text.
  screen.getByText("flowchart");
});
