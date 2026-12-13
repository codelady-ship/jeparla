import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";
import az from "../../../messages/az.json";
import en from "../../../messages/en.json";
import ru from "../../../messages/ru.json";
import { whatsappLink } from "@/lib/whatsapp";
import { cartMessage, groupByStore, MAX_MESSAGE_ITEMS } from "./message";

const store = (id: number) => ({ id, slug: `s${id}`, name: `Store ${id}` });

describe("groupByStore", () => {
  it("keeps the store order of first appearance and the item order inside", () => {
    const groups = groupByStore([
      { id: 1, store: store(2) },
      { id: 2, store: store(1) },
      { id: 3, store: store(2) },
    ]);
    expect(groups.map((g) => [g.store.id, g.items.map((i) => i.id)])).toEqual([
      [2, [1, 3]],
      [1, [2]],
    ]);
  });
});

describe("cartMessage", () => {
  it("numbers the lines between the greeting and the question", () => {
    expect(
      cartMessage({ intro: "Hi", lines: ["A", "B"], more: (n) => `+${n}`, outro: "OK?" }),
    ).toBe("Hi\n\n1. A\n2. B\n\nOK?");
  });

  it("names the rest by count past the limit", () => {
    const lines = Array.from({ length: MAX_MESSAGE_ITEMS + 3 }, (_, i) => `P${i}`);
    const text = cartMessage({ intro: "Hi", lines, more: (n) => `+${n}`, outro: "OK?" });
    expect(text).toContain(`${MAX_MESSAGE_ITEMS}. P${MAX_MESSAGE_ITEMS - 1}`);
    expect(text).not.toContain(`P${MAX_MESSAGE_ITEMS}\n`);
    expect(text).toContain("\n+3\n");
  });

  for (const [locale, messages] of [
    ["az", az],
    ["en", en],
    ["ru", ru],
  ] as const) {
    it(`builds the ${locale} message with names, prices and links intact`, () => {
      const t = createTranslator({ locale, messages, namespace: "Cart" });
      const url = "https://jeparla.az/az/products/nisan-uzuyu?a=1&b=2";
      const text = cartMessage({
        intro: t("message.intro", { store: "Şəms Zərgər" }),
        lines: [t("message.line", { name: "Üzük Şəms", price: "120,00 ₼", url })],
        more: (count) => t("message.more", { count }),
        outro: t("message.outro"),
      });
      const back = new URL(whatsappLink("+994500000001", text)).searchParams.get("text");
      expect(back).toBe(text);
      expect(back).toContain("Üzük Şəms");
      expect(back).toContain("120,00 ₼");
      expect(back).toContain(url);
    });
  }
});
