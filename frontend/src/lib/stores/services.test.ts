import { createFormatter, createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";
import az from "../../../messages/az.json";
import en from "../../../messages/en.json";
import ru from "../../../messages/ru.json";
import { STORES } from "@/lib/api/mock/fixtures";
import { mockApi } from "@/lib/api/mock";
import { profileSchema } from "@/lib/merchant/schemas";
import { jewelryStore } from "@/lib/seo/json-ld";
import type { JewelerServices } from "@/types/api";
import { goldMakers, offersService, parseService, serviceLines } from "./services";

const ALL: JewelerServices = {
  buys: ["GOLD", "SILVER", "DIAMOND"],
  repairs: ["GOLD", "SILVER", "DIAMOND"],
  makes: ["GOLD"],
  repairContact: { name: null, phone: "+994500000001" },
};

const lines = (locale: "az" | "en" | "ru", services?: JewelerServices) =>
  serviceLines(
    services,
    createTranslator({ locale, messages: { az, en, ru }[locale], namespace: "Stores.jeweler" }),
    createFormatter({ locale }),
  );

describe("jeweler services (#401)", () => {
  it("says what a store repairs and buys in plain words", () => {
    expect(lines("az", ALL)).toEqual({
      repairs: "Təmir edir: qızıl, gümüş və brilyantlı zərgərlik",
      buys: "Alır: qızıl, gümüş və brilyant",
      makes: "Sifarişlə hazırlayır: qızıl zərgərlik",
    });
    expect(lines("en", ALL).buys).toBe("Buys gold, silver, and diamonds");
    expect(lines("ru", ALL).repairs).toBe(
      "Ремонтирует украшения: золотые, серебряные и с бриллиантами",
    );
    expect(lines("en", { ...ALL, buys: [] }).buys).toBeUndefined();
    expect(lines("en", undefined)).toEqual({
      repairs: undefined,
      buys: undefined,
      makes: undefined,
    });
  });

  it("filters the store list", async () => {
    expect(parseService("repair")).toBe("repair");
    expect(parseService("REPAIR")).toBeUndefined();
    expect(offersService({}, "REPAIR")).toBe(false);
    const repair = await mockApi.listStores({ service: "REPAIR" });
    expect(repair.map((s) => s.slug)).toEqual(["lale-atelye", "semender-zerger"]);
  });

  it("offers gold makers of the same store, then of the same city (#464)", () => {
    const maker = (id: number, city: string, makes: JewelerServices["makes"]) => ({
      id,
      city,
      jewelerServices: { ...ALL, makes },
    });
    const stores = [
      maker(1, "Gəncə", ["GOLD"]),
      maker(2, "Bakı", ["SILVER"]),
      maker(3, "Bakı", ["GOLD"]),
      maker(4, "Bakı", ["GOLD", "SILVER"]),
      { id: 5, city: "Bakı" },
    ];
    const ids = (own: { id: number; city: string }) => goldMakers(stores, own, 3).map((s) => s.id);
    expect(ids({ id: 4, city: "Bakı" })).toEqual([4, 3, 1]);
    expect(ids({ id: 5, city: "Bakı" })).toEqual([3, 4, 1]);
    expect(goldMakers(stores.slice(1, 2), { id: 2, city: "Bakı" }, 3)).toEqual([]);
  });

  it("puts the services into the JSON-LD without a price or the jeweler's name", () => {
    const store = STORES.find((s) => s.slug === "semender-zerger")!;
    const ld = jewelryStore(store, "en", lines("en", store.jewelerServices));
    expect(ld.makesOffer).toHaveLength(3);
    expect(ld.contactPoint).toMatchObject({ telephone: "+994500000011" });
    expect(JSON.stringify(ld)).not.toMatch(/"price"|Nümunə Usta/);
    expect(jewelryStore(STORES[0], "en")).not.toHaveProperty("makesOffer");
  });

  it("checks the repair contact like the store's WhatsApp number", () => {
    const check = (contactName: string, contactPhone: string) =>
      profileSchema.shape.jewelerServices.safeParse({
        buys: [],
        repairs: ["GOLD"],
        contactName,
        contactPhone,
      }).success;
    expect(check("", "")).toBe(true);
    expect(check("Usta Elçin", "050 123 45 67")).toBe(true);
    expect(check("", "012 345 67 89")).toBe(false);
    expect(check("E", "")).toBe(false);
  });
});
