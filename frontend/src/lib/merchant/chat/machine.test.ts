import { describe, expect, it } from "vitest";
import {
  emptyChat,
  isComplete,
  missingFields,
  openItems,
  step,
  type ChatEnv,
  type ChatEvent,
  type ChatState,
} from "./machine";
import { catalogNews, toDraftText, toProductInput } from "./product";
import { productSubmit } from "@/lib/merchant/schemas";
import { forStorage } from "./store";
import { TEST_OPTIONS } from "./test-options";
import type { ChatOptions } from "./understand";

/** A chat to drive in a few words; photos upload at once. */
function chat(options: ChatOptions = TEST_OPTIONS) {
  let n = 0;
  const env: ChatEnv = {
    options,
    now: () => "2026-12-27T10:00:00.000Z",
    // Real keys are UUIDs, which the save route asks for.
    newId: () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`,
  };
  let state = emptyChat();
  let photo = 0;
  const run = (e: ChatEvent) => (state = step(state, e, env));
  return {
    get state(): ChatState {
      return state;
    },
    run,
    text: (text: string) => run({ type: "send", text, photos: [] }),
    photos(count: number, text = "", fault: "blurry" | null = null) {
      const photos = Array.from({ length: count }, () => ({ key: `p${++photo}`, fault }));
      run({ type: "send", text, photos });
      photos.forEach((p) => run({ type: "uploaded", key: p.key, draftId: Number(p.key.slice(1)) }));
      return photos.map((p) => p.key);
    },
    pick: (value: string) => run({ type: "pick", value, label: value }),
    /** The last bot line's key. */
    said: () => state.messages.flatMap((m) => ("say" in m ? [m.say] : [])).at(-1),
    item: (i = 0) => state.items[i],
    values: (i = 0) => state.items[i].values,
    complete: () => openItems(state).filter((i) => isComplete(state, i, options)).length,
  };
}

const FULL = "Qızıl sırğa 585, 3,2 q, 450 azn";

describe("one product", () => {
  it("a photo with a full caption needs no question", () => {
    const c = chat();
    c.run({ type: "start", name: "Test" });
    c.photos(1, FULL);
    expect(c.complete()).toBe(1);
    expect(c.said()).toBe("nextTip");
    expect(c.state.question).toBeNull();
  });

  it("asks only what is missing, one question at a time", () => {
    const c = chat();
    c.photos(1, "Qızıl üzük 585");
    expect(c.said()).toBe("ask.category");
    c.pick("nisan-uzukleri");
    expect(c.said()).toBe("ask.weight");
    c.text("3,2");
    expect(c.said()).toBe("ask.price");
    c.text("450");
    expect(c.values()).toMatchObject({ weight: "3.2", price: "450", category: "nisan-uzukleri" });
    expect(c.complete()).toBe(1);
  });

  it("the text may come after the photo", () => {
    const c = chat();
    c.photos(1);
    expect(c.said()).toBe("ask.category");
    c.text(FULL);
    expect(c.complete()).toBe(1);
  });

  it("the text may come before the photo", () => {
    const c = chat();
    c.text(FULL);
    expect(c.said()).toBe("ask.photo");
    c.photos(1);
    expect(c.state.items).toHaveLength(1);
    expect(c.complete()).toBe(1);
  });

  it("says when it did not understand and changes nothing", () => {
    const c = chat();
    c.photos(1, "Qızıl sırğa 585");
    const before = c.values();
    c.text("çox da ağır deyil");
    expect(c.said()).toBe("again.weight");
    expect(c.values()).toEqual(before);
    c.text("3,2 ya da 4,1");
    expect(c.state.question).toMatchObject({ field: "weight", numbers: ["3.2", "4.1"] });
    expect(c.values().weight).toBe("");
  });

  it("an answer to another question is taken too, then the question comes again", () => {
    const c = chat();
    c.photos(1, "Qızıl sırğa 585");
    c.text("qiyməti 450 azn");
    expect(c.values().price).toBe("450");
    expect(c.said()).toBe("ask.weight");
  });

  it("bilmirəm leaves the value empty and the product unfinished", () => {
    const c = chat();
    c.photos(1, "Qızıl sırğa 585, 450 azn");
    c.text("bilmirəm");
    expect(c.values().weight).toBe("");
    expect(missingFields(c.item(), TEST_OPTIONS)).toEqual(["weight"]);
    expect(c.said()).toBe("next");
    c.text("bitdi");
    expect(c.state.messages.at(-1)).toHaveProperty("summary");
    c.pick("fill");
    expect(c.said()).toBe("ask.weight");
    c.text("3,2 q");
    expect(c.state.messages.at(-1)).toHaveProperty("summary");
    expect(c.complete()).toBe(1);
  });

  it("corrects the last product", () => {
    const c = chat();
    c.photos(1, FULL);
    c.text("yox, qiymət 480");
    expect(c.values().price).toBe("480");
    expect(c.values().name).toBe("Qızıl sırğa");
    c.text("çəki 3,5 q");
    expect(c.values().weight).toBe("3.5");
    c.run({ type: "edit", item: c.item().id, field: "price" });
    expect(c.said()).toBe("ask.price");
    c.text("500");
    expect(c.values().price).toBe("500");
    c.run({ type: "edit", item: c.item().id, field: "name" });
    c.text("Leyla");
    expect(c.values().name).toBe("Leyla");
  });

  it("another metal clears the fineness of the first one", () => {
    const c = chat();
    c.photos(1, FULL);
    c.run({ type: "edit", item: c.item().id, field: "metal" });
    c.pick("SILVER");
    expect(c.values()).toMatchObject({ metal: "SILVER", fineness: "" });
    expect(c.said()).toBe("ask.fineness");
  });

  it("asks whether a second full description is a correction or a new product", () => {
    const c = chat();
    c.photos(1, FULL);
    c.text("Gümüş zəncir 925, 8 q, 160 azn");
    expect(c.said()).toBe("ask.conflict");
    expect(c.values().metal).toBe("GOLD");
    c.pick("new");
    expect(c.state.items).toHaveLength(2);
    expect(c.said()).toBe("ask.photo");
    c.text("Gümüş zəncir 925, 8 q, 170 azn");
    c.pick("fix");
    expect(c.values(1).price).toBe("170");
  });

  it("removes a product only after a yes", () => {
    const c = chat();
    c.photos(1, FULL);
    c.run({ type: "remove", item: c.item().id });
    c.pick("no");
    expect(c.state.items).toHaveLength(1);
    c.run({ type: "remove", item: c.item().id });
    c.text("bəli");
    expect(c.state.items).toHaveLength(0);
  });

  it("steel in a store of precious metals is explained, not filled in", () => {
    const c = chat();
    c.photos(1, "Polad qolbaq 40 azn");
    expect(c.state.messages.some((m) => "say" in m && m.say === "onlyPrecious")).toBe(true);
    expect(c.values()).toMatchObject({ metal: "", material: "" });
  });
});

describe("several photos", () => {
  it("one caption makes one product", () => {
    const c = chat();
    c.photos(3, FULL);
    expect(c.state.items).toHaveLength(1);
    expect(c.item().photos).toHaveLength(3);
  });

  it("without a caption it asks: one product or several", () => {
    const c = chat();
    c.photos(3);
    expect(c.said()).toBe("ask.group");
    c.text("ayrı");
    expect(c.state.items).toHaveLength(3);
    const d = chat();
    d.photos(2);
    d.pick("same");
    expect(d.item().photos).toHaveLength(2);
    const e = chat();
    e.photos(2);
    e.text(FULL);
    expect(e.state.items).toHaveLength(1);
    expect(e.complete()).toBe(1);
  });

  it("a line per photo is matched only after a yes", () => {
    const c = chat();
    c.photos(2, "Qızıl sırğa 585, 3 q, 400 azn\nGümüş zəncir 925, 8 q, 160 azn");
    expect(c.said()).toBe("ask.pair");
    expect(c.state.items).toHaveLength(0);
    c.pick("yes");
    expect(c.values(0)).toMatchObject({ metal: "GOLD", price: "400" });
    expect(c.values(1)).toMatchObject({ metal: "SILVER", price: "160" });
    expect(c.complete()).toBe(2);
  });

  it("after a no the lines are not used", () => {
    const c = chat();
    c.photos(2, "Qızıl sırğa 585, 3 q, 400 azn\nGümüş zəncir 925, 8 q, 160 azn");
    c.text("xeyr");
    expect(c.said()).toBe("ask.group");
    c.pick("separate");
    expect(c.state.items.every((i) => i.values.price === "")).toBe(true);
  });

  it("other counts are not guessed", () => {
    const c = chat();
    c.photos(3, "Qızıl sırğa 585, 3 q, 400 azn\nGümüş zəncir 925, 8 q, 160 azn");
    expect(c.state.messages.some((m) => "say" in m && m.say === "linesMismatch")).toBe(true);
    c.pick("separate");
    expect(c.state.items.every((i) => i.values.price === "")).toBe(true);
  });

  it("the photo button on a card adds to that product, at most 8", () => {
    const c = chat();
    c.photos(1, FULL);
    c.run({ type: "morePhotos", item: c.item().id });
    c.photos(9);
    expect(c.state.items).toHaveLength(1);
    expect(c.item().photos).toHaveLength(8);
    expect(c.complete()).toBe(1);
  });
});

describe("photo quality", () => {
  it("asks for a new photo at once; keeping it never blocks", () => {
    const c = chat();
    c.photos(1, FULL, "blurry");
    expect(c.said()).toBe("photo.blurry");
    expect(c.complete()).toBe(0);
    c.pick("keep");
    expect(c.complete()).toBe(1);
  });

  it("a new photo takes the place of the old one", () => {
    const c = chat();
    const [key] = c.photos(1, FULL, "blurry");
    c.run({ type: "retake", key, photo: { key: "new", fault: null } });
    expect(c.item().photos).toEqual(["new"]);
    expect(c.complete()).toBe(0);
    c.run({ type: "uploaded", key: "new", draftId: 77 });
    expect(c.complete()).toBe(1);
  });
});

describe("sending", () => {
  it("what is sent passes the product form's own rules", () => {
    const c = chat();
    c.photos(1, "Qızıl sırğa 585, 3,2 q, 450 azn, ölçü 17");
    const product = toProductInput(c.item(), c.state.photos, false, TEST_OPTIONS);
    const parsed = productSubmit.safeParse({
      intent: "REVIEW",
      product,
      idempotencyKey: c.item().createKey,
    });
    expect(parsed.error?.issues ?? []).toEqual([]);
    expect(product.images[0].id).toBe("draft1");
    expect(product.variants[0]).toMatchObject({ weightGrams: "3.2", price: "450", size: "17" });
  });

  it("bijouterie needs the seller's own tick", () => {
    const options: ChatOptions = { ...TEST_OPTIONS, sellerKind: "FASHION" };
    const c = chat(options);
    c.photos(1, "Paslanmayan polad qolbaq 40 azn");
    if (c.state.question?.kind === "field") c.pick("qolbaqlar");
    expect(missingFields(c.item(), options)).toEqual([]);
    const body = (tick: boolean) => ({
      intent: "REVIEW",
      product: toProductInput(c.item(), c.state.photos, tick, options),
    });
    expect(productSubmit.safeParse(body(false)).success).toBe(false);
    expect(productSubmit.safeParse(body(true)).error?.issues ?? []).toEqual([]);
  });

  it("a mixed store says the kind first", () => {
    const options: ChatOptions = { ...TEST_OPTIONS, sellerKind: "MIXED" };
    const c = chat(options);
    c.photos(1, "Zəncir 40 azn");
    expect(c.said()).toBe("ask.metal");
    c.pick("FASHION");
    expect(c.said()).toBe("ask.material");
    c.pick("LEATHER");
    expect(c.said()).toBe("ask.name");
    c.text("Dəri zəncir");
    expect(missingFields(c.item(), options)).toEqual([]);
  });

  it("a refused photo is asked for again and the product is changed, not made twice", () => {
    const c = chat();
    c.photos(2, FULL);
    c.text("bitdi");
    c.run({ type: "tried", item: c.item().id });
    c.run({
      type: "notSaved",
      item: c.item().id,
      error: "x",
      productId: 5,
      attached: { draft1: 91 },
      refused: { draft2: "Bulanıqdır" },
    });
    c.run({ type: "sentAll", count: 0, documents: false });
    expect(c.said()).toBe("photo.refused");
    expect(c.state.messages.some((m) => "closing" in m)).toBe(false);
    c.run({ type: "retake", key: "p2", photo: { key: "p3", fault: null } });
    c.run({ type: "uploaded", key: "p3", draftId: 3 });
    const input = toProductInput(c.item(), c.state.photos, false, TEST_OPTIONS);
    expect(input.images.map((i) => i.id)).toEqual(["img91", "draft3"]);
    expect(c.item().productId).toBe(5);
    expect(c.state.messages.at(-1)).toHaveProperty("summary");
  });

  it("the closing text comes only after something was sent", () => {
    const c = chat();
    c.text("bitdi");
    expect(c.said()).toBe("nothingYet");
    c.photos(1, FULL);
    c.text("bitdi");
    c.run({ type: "saved", item: c.item().id, productId: 7 });
    c.run({ type: "sentAll", count: 1, documents: true });
    expect(c.state.messages.at(-1)).toMatchObject({ closing: { count: 1, documents: true } });
    // The next photo starts a new product.
    c.photos(1, FULL);
    expect(openItems(c.state)).toHaveLength(1);
  });
});

describe("what the store tests left over (#619)", () => {
  it("a fineness after the metal was left for later brings the metal back", () => {
    const c = chat();
    c.photos(1, "Sırğa, 3,2 q, 450 azn");
    expect(c.said()).toBe("ask.metal");
    c.text("sonra");
    c.text("585");
    expect(c.said()).toBe("ask.metal");
    c.pick("GOLD");
    expect(c.values().fineness).toBe(
      TEST_OPTIONS.finenesses.find((f) => f.metal === "GOLD" && f.fineness === 585)!.value,
    );
    expect(c.said()).toBe("ask.name");
  });

  it("the metal and the fineness alone go on on another phone", () => {
    const first = chat();
    first.photos(1, "585 qızıl");
    const text = toDraftText(first.values(), TEST_OPTIONS);
    const c = chat();
    c.run({
      type: "start",
      name: "Test",
      restore: [{ key: "d1", draftId: 1, text, name: null }],
    });
    expect(c.values()).toMatchObject({
      metal: "GOLD",
      fineness: first.values().fineness,
      name: "",
    });
    expect(c.values().fineness).not.toBe("");
  });
});

describe("coming back", () => {
  it("goes on from the server's drafts on another phone", () => {
    const first = chat();
    first.photos(1, "Qızıl sırğa 585, 3,2 q");
    const text = toDraftText(first.values(), TEST_OPTIONS);
    const c = chat();
    c.run({
      type: "start",
      name: "Test",
      restore: [
        { key: "d1", draftId: 1, text, name: "Qızıl sırğa" },
        { key: "d2", draftId: 2, text: null, name: null },
      ],
    });
    expect(c.values()).toMatchObject({ name: "Qızıl sırğa", weight: "3.2", metal: "GOLD" });
    expect(c.said()).toBe("ask.price");
  });

  it("asks by name for the photo of a piece that came with its values only (#646)", () => {
    const c = chat();
    const text = "Kulonlu sep\nQızıl 585\nÇəki: 3.5 q\nQiymət: 185 AZN";
    const restore = [
      { key: "d1", draftId: 1, text, name: "Kulonlu sep", noPhoto: true },
      { key: "d2", draftId: 2, text, name: "Zəncir", noPhoto: true },
    ];
    c.run({ type: "start", name: "Test", restore });
    expect(c.state.photos).toEqual({});
    expect(c.state.items.map((i) => i.noteId)).toEqual([1, 2]);
    expect(c.values()).toMatchObject({ metal: "GOLD", weight: "3.5", price: "185" });
    expect(c.said()).toBe("ask.photoOf");
    expect(c.state.messages.at(-1)).toMatchObject({ params: { name: "Kulonlu sep" } });
    c.photos(1);
    expect(c.item(0).photos).toHaveLength(1);
    c.run({ type: "noteMoved", item: c.item(0).id });
    expect(c.item(0).noteId).toBeUndefined();
  });

  it("photos without text are only used after a yes", () => {
    const c = chat();
    const restore = [{ key: "d2", draftId: 2, text: null, name: null }];
    c.run({ type: "start", name: "Test", restore });
    expect(c.said()).toBe("ask.restore");
    c.pick("no");
    expect(c.state.items).toHaveLength(0);
  });

  it("keeps no long number in the browser", () => {
    const c = chat();
    c.photos(1, `${FULL} tel 050 123 45 67`);
    expect(JSON.stringify(forStorage(c.state))).not.toMatch(/123 45 67/);
  });
});

describe("the catalog's state", () => {
  const row = (status: string, reviewRequestedAt: string | null = null) =>
    ({ status, reviewRequestedAt }) as never;
  it("is ready only after the approval of the store and its products", () => {
    const approved = { status: "APPROVED" as const };
    expect(catalogNews(approved, [])).toBeNull();
    expect(catalogNews(approved, [row("DRAFT")])).toBeNull();
    expect(catalogNews(approved, [row("IN_REVIEW")])?.state).toBe("waiting");
    expect(catalogNews({ status: "PENDING" }, [row("DRAFT", "2026-12-27")])?.state).toBe("waiting");
    expect(catalogNews({ status: "PENDING" }, [row("APPROVED")])).toBeNull();
    expect(catalogNews(approved, [row("APPROVED"), row("IN_REVIEW")])?.state).toBe("partly");
    expect(catalogNews(approved, [row("APPROVED"), row("RETURNED")])?.state).toBe("returned");
    expect(catalogNews(approved, [row("APPROVED")])?.state).toBe("ready");
    expect(catalogNews({ status: "REJECTED" }, [])?.state).toBe("rejected");
  });
});

describe("what the store tests of #611 found", () => {
  it("the closing text is the last thing said while other pieces are unfinished", () => {
    const c = chat();
    c.photos(1, FULL);
    c.photos(1, "Gümüş sırğa, 60 azn");
    c.text("bitdi");
    c.run({ type: "saved", item: c.item().id, productId: 7 });
    c.run({ type: "sentAll", count: 1, documents: false });
    expect(c.state.messages.at(-1)).toMatchObject({ closing: { count: 1, left: 1 } });
    c.text("bitdi");
    expect(c.state.messages.at(-1)).toHaveProperty("summary");
  });

  it("a fineness said before the metal is used once the metal is known", () => {
    const c = chat();
    c.photos(1, "Alyans 585, 450 azn");
    expect(c.said()).toBe("ask.metal");
    c.pick("GOLD");
    expect(c.values()).toMatchObject({ metal: "GOLD", fineness: "2" });
  });

  it("a skipped metal does not lead to a fineness without choices", () => {
    const c = chat();
    c.photos(1, "Sırğa, 450 azn");
    expect(c.said()).toBe("ask.metal");
    c.text("bilmirəm");
    expect(c.said()).toBe("ask.weight");
  });

  it("one answer for all pieces", () => {
    const c = chat();
    const [a, b, d] = c.photos(3);
    expect([a, b, d]).toHaveLength(3);
    c.pick("separate");
    c.state.items.forEach((i, n) =>
      Object.assign(i.values, { metal: n === 2 ? "GOLD" : "SILVER" }),
    );
    c.run({ type: "edit", item: c.item().id, field: "fineness" });
    c.text("hamısı 925 əyardır");
    expect(c.state.items.map((i) => i.values.fineness)).toEqual(["5", "5", ""]);
  });
});

describe("a finished piece never changes unasked (#620)", () => {
  const start = () => {
    const c = chat();
    c.photos(1, FULL);
    return c;
  };
  const before = { metal: "GOLD", fineness: "2", weight: "3.2", price: "450" };

  it.each(["Gümüş zəncir, 925 əyar", "Qızıl sırğa 750", "Gümüş üzük", "qutu 10 azn"])(
    "%s",
    (text) => {
      const c = start();
      c.text(text);
      expect(c.said()).toBe("ask.conflict");
      expect(c.values()).toMatchObject(before);
      c.pick("new");
      expect(c.values()).toMatchObject(before);
      expect(c.state.items).toHaveLength(2);
    },
  );

  it("a monthly payment is no price", () => {
    const c = start();
    c.text("Ayda 45 azn ödənişlə");
    expect(c.values().price).toBe("450");
  });

  it("a plain correction still takes one step", () => {
    for (const [text, value] of [
      ["yox, qiymət 480", { price: "480" }],
      ["qiymət 480", { price: "480" }],
      ["480 azn", { price: "480" }],
      ["əyar 750", { fineness: "3" }],
    ] as const) {
      const c = start();
      c.text(text);
      expect(c.said(), text).not.toBe("ask.conflict");
      expect(c.values(), text).toMatchObject(value);
    }
  });

  it("asks about the number of a correction it could not place", () => {
    const c = start();
    c.text("yox, 750, 5 q");
    expect(c.values()).toMatchObject({ weight: "5", fineness: "2" });
    expect(c.said()).toBe("ask.fineness");
  });

  it("asks about another fineness said without a word of correction", () => {
    const c = start();
    c.text("750, 5 q");
    expect(c.values()).toMatchObject({ weight: "5", fineness: "2" });
    expect(c.said()).toBe("ask.fineness");
    c.text("750");
    expect(c.values()).toMatchObject({ weight: "5", fineness: "3" });
    // Any other number is no reason to ask.
    const d = start();
    d.text("5 q, 2 ədəd");
    expect(d.said()).not.toBe("ask.fineness");
  });

  it("a photo of another piece does not land on the one that waits for its photo", () => {
    const c = chat();
    c.text("Qızıl zəncir 585, 3,2 q, 450 azn");
    expect(c.said()).toBe("ask.photo");
    c.photos(1, "Gümüş sırğa 925, 5 q, 100 azn");
    expect(c.said()).toBe("ask.conflict");
    c.pick("new");
    expect(c.values(0)).toMatchObject({ metal: "GOLD", price: "450" });
    expect(c.item(0).photos).toEqual([]);
    expect(c.values(1)).toMatchObject({ metal: "SILVER", price: "100" });
    expect(c.item(1).photos).toEqual(["p1"]);
  });
});

describe("nothing is lost without a word (#642)", () => {
  const silver = "Gümüş zəncir 925, 5 q, 100 azn";

  it("the summary's fill button keeps the piece that waits for an answer", () => {
    const c = chat();
    c.photos(1, "Qızıl sırğa 585, 3 q");
    c.run({ type: "done" });
    c.text(silver);
    expect(c.said()).toBe("ask.conflict");
    c.pick("fill");
    expect(c.state.items).toHaveLength(2);
    expect(c.values(1)).toMatchObject({ metal: "SILVER", weight: "5", price: "100" });
  });

  it("sending the finished products keeps it too", () => {
    const c = chat();
    c.photos(1, FULL);
    c.run({ type: "done" });
    c.text(silver);
    expect(c.said()).toBe("ask.conflict");
    c.run({ type: "saved", item: c.item(0).id, productId: 1 });
    c.run({ type: "sentAll", count: 1, documents: false });
    expect(openItems(c.state)).toHaveLength(1);
    expect(c.values(1)).toMatchObject({ metal: "SILVER", price: "100" });
    expect(c.state.messages.at(-1)).toMatchObject({ closing: { count: 1, left: 1 } });
  });

  it.each(["750, 5 q", "yox, 750, 5 q"])("asks the fineness of a caption: %s", (caption) => {
    const c = chat();
    c.text(FULL);
    c.photos(1, caption);
    expect(c.state.items).toHaveLength(1);
    expect(c.values()).toMatchObject({ weight: "5", fineness: "2" });
    expect(c.item(0).photos).toEqual(["p1"]);
    expect(c.said()).toBe("ask.fineness");
  });

  it("asks the fineness after the answer that it is a correction", () => {
    const c = chat();
    c.photos(1, FULL);
    c.text("sırğa, 750, 5 q");
    expect(c.said()).toBe("ask.conflict");
    c.pick("fix");
    expect(c.values()).toMatchObject({ weight: "5", fineness: "2" });
    expect(c.said()).toBe("ask.fineness");
  });

  it.each(["750, 5 q", "yox, 750, 5 q"])("asks the fineness, then the photo again: %s", (text) => {
    const c = chat();
    c.photos(1, FULL, "blurry");
    expect(c.said()).toBe("photo.blurry");
    c.text(text);
    expect(c.values()).toMatchObject({ weight: "5", fineness: "2" });
    expect(c.said()).toBe("ask.fineness");
    c.text("750");
    expect(c.values().fineness).toBe("3");
    expect(c.said()).toBe("photo.blurry");
  });
});

describe("an open question loses no text (#623)", () => {
  const second = "Qızıl sırğa 750, 5 q, 900 azn";
  it("a photo sent instead of an answer belongs to the text", () => {
    const c = chat();
    c.photos(1, FULL);
    c.text(second);
    c.photos(1);
    expect(c.state.items).toHaveLength(2);
    expect(c.values(1)).toMatchObject({ price: "900", weight: "5" });
    expect(c.item(1).photos).toEqual(["p2"]);
  });
  it.each(["edit", "remove"] as const)("%s on a card keeps the text and its photo", (type) => {
    const c = chat();
    c.text("Qızıl zəncir 585, 3,2 q, 450 azn");
    c.photos(1, "Gümüş sırğa 925, 5 q, 100 azn");
    expect(c.said()).toBe("ask.conflict");
    const first = c.item(0).id;
    c.run(type === "edit" ? { type, item: first, field: "price" } : { type, item: first });
    expect(c.said()).toBe(type === "edit" ? "ask.price" : "ask.remove");
    expect(c.values(0)).toMatchObject({ metal: "GOLD", price: "450" });
    expect(c.values(1)).toMatchObject({ metal: "SILVER", price: "100" });
    expect(c.item(1).photos).toEqual(["p1"]);
  });
  it("done instead of an answer keeps the piece", () => {
    const c = chat();
    c.photos(1, FULL);
    c.text(second);
    c.text("bitdi");
    expect(c.values(1)).toMatchObject({ price: "900" });
    expect(c.state.messages.at(-1)).toHaveProperty("summary");
  });
});

it("no phone number stays in the browser (#624)", () => {
  const c = chat();
  c.photos(1, FULL);
  c.text("Qızıl sırğa 750, 5 q, 900 azn 050 123 45 67");
  expect(c.said()).toBe("ask.conflict");
  expect(JSON.stringify(forStorage(c.state))).not.toContain("123 45 67");
  const d = chat();
  d.photos(1, "Qızıl sırğa 585, 5 q, 900 azn\nAd: Leyla 050 123 45 67");
  expect(d.values().name).toBe("Leyla");
  expect(JSON.stringify(forStorage(d.state))).not.toContain("123 45 67");
});

describe("where the chat stopped (#632)", () => {
  it("goes on with the open question", () => {
    const c = chat();
    c.text("Qızıl zəncir 585, 3,2 q");
    const asked = c.said();
    c.run({ type: "resume" });
    c.run({ type: "goOn", label: "Davam et" });
    expect(c.said()).toBe(asked);
  });

  it("asks again for what was put off", () => {
    const c = chat();
    c.photos(1, "Qızıl zəncir 585, 3,2 q");
    expect(c.said()).toBe("ask.price");
    c.pick("later");
    c.run({ type: "resume" });
    c.run({ type: "goOn", label: "Davam et" });
    expect(c.said()).toBe("ask.price");
  });
});
