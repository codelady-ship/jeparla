import { describe, expect, it } from "vitest";
import { parseContactClick } from "./contact-click";
import { guidedLink } from "./guided-message";
import { whatsappLink } from "./whatsapp";

const prompts = [
  { id: 1, title: "Barmaq ölçüsü", sizeGuide: true, options: [{ id: 3, label: "17" }] },
  { id: 2, title: "Nə vaxt lazımdır?", sizeGuide: false, options: [{ id: 5, label: "Bu ay" }] },
];

describe("the guided WhatsApp message (#361)", () => {
  const href = whatsappLink("+994501234567", "Salam! 5% & üzük https://jeparla.az/az/p");

  it("adds the chosen answers under the product's own message", () => {
    const url = new URL(guidedLink(href, prompts, { 1: 3, 2: 5 }));
    expect(url.pathname).toBe("/994501234567");
    expect(url.searchParams.get("text")).toBe(
      "Salam! 5% & üzük https://jeparla.az/az/p\n- Barmaq ölçüsü: 17\n- Nə vaxt lazımdır: Bu ay",
    );
  });

  it("is the plain message when nothing is chosen", () => {
    expect(guidedLink(href, prompts, {})).toBe(href);
    expect(guidedLink(href, prompts, { 1: 99 })).toBe(href);
  });

  it("reports the answers without anything about the buyer", () => {
    const click = { productId: 7, question: "GENERAL", answers: [3, "5", -1, 5] };
    expect(parseContactClick(JSON.stringify(click))).toEqual({
      productId: 7,
      question: "GENERAL",
      answers: [3, 5],
    });
  });
});
