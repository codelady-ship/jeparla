import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import az from "../../../messages/az.json";
import en from "../../../messages/en.json";
import ru from "../../../messages/ru.json";
import { AiImageBadge } from "./ai-image-badge";

describe("AiImageBadge", () => {
  it.each([az, en, ru])("says nothing about an AI-made photo while the mark is off (#503)", (m) => {
    const { container } = render(
      <AiImageBadge image={{ aiGenerated: true }} label={m.Product.aiImage} />,
    );
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByText(m.Product.aiImage)).not.toBeInTheDocument();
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
