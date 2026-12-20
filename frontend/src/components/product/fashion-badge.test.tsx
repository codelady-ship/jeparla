import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { FashionBadge } from "./fashion-badge";

it("marks bijouterie and never a precious piece", () => {
  const { container, rerender } = render(
    <FashionBadge product={{ materialKind: "FASHION" }} label="Bijuteriya" />,
  );
  expect(screen.getByText("Bijuteriya")).toBeVisible();
  rerender(<FashionBadge product={{ materialKind: "PRECIOUS" }} label="Bijuteriya" />);
  expect(container).toBeEmptyDOMElement();
});
