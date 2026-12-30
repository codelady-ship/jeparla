import { expect, it } from "vitest";
import { mockApi } from "@/lib/api/mock";
import { citiesOf } from "./cities";

it("lists main and branch cities once, and skips a store without one", () => {
  const stores = [
    { city: "Sumqayıt", branchCities: ["Bakı", "Gəncə"] },
    { city: "Bakı" },
    { city: null },
    { city: "" },
  ];
  expect(citiesOf(stores, "az")).toEqual(["Bakı", "Gəncə", "Sumqayıt"]);
});

it("finds a store and its products by the city of a branch (#485)", async () => {
  const stores = await mockApi.listStores({ city: "Gəncə" });
  const byBranch = stores.filter((s) => s.city !== "Gəncə");
  expect(byBranch.length).toBeGreaterThan(0);
  expect(byBranch[0].branchCities).toContain("Gəncə");
  const found = await mockApi.listProducts({ city: "Gəncə", size: 96 });
  expect(found.content.map((p) => p.store.id)).toContain(byBranch[0].id);
});
