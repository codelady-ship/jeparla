import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import az from "../../../messages/az.json";
import en from "../../../messages/en.json";
import ru from "../../../messages/ru.json";
import { AiImageBadge } from "./ai-image-badge";

describe("AiImageBadge", () => {
  it.each([az, en, ru])("names an AI-made photo", (m) => {
    render(<AiImageBadge image={{ aiGenerated: true }} label={m.Product.aiImage} />);
    expect(screen.getByText(m.Product.aiImage)).toBeVisible();
  });

  it("says nothing about a real photo or without a photo", () => {
    const { container, rerender } = render(
      <AiImageBadge image={{ aiGenerated: false }} label="AI" />,
    );
    expect(container).toBeEmptyDOMElement();
    rerender(<AiImageBadge image={undefined} label="AI" />);
    expect(container).toBeEmptyDOMElement();
  });
});
