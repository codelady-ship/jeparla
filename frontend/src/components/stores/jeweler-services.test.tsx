import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { expect, it } from "vitest";
import az from "../../../messages/az.json";
import type { JewelerServices } from "@/types/api";
import { StoreJewelerServices } from "./jeweler-services";

const services: JewelerServices = {
  buys: ["GOLD"],
  repairs: ["GOLD"],
  makes: [],
  repairContact: { name: "Usta", phone: "+994501111111" },
};
const show = (props: { sellTo?: string | null; services?: JewelerServices }) =>
  render(
    <NextIntlClientProvider locale="az" messages={az} timeZone="Asia/Baku">
      <StoreJewelerServices storeName="Test" services={services} {...props} />
    </NextIntlClientProvider>,
  );
const links = () =>
  screen.queryAllByRole("link").map((a) => decodeURIComponent(a.getAttribute("href") ?? ""));

it("sends a repair question to the jeweler", () => {
  show({});
  expect(links()[0]).toBe("tel:+994501111111");
  expect(links()[1]).toContain("Zərgərə sualım var");
});

it("asks a store that buys by its own number, also when it repairs nothing (#443)", () => {
  show({ sellTo: "+994502222222", services: { ...services, repairs: [], repairContact: null } });
  expect(links()[0]).toBe("tel:+994502222222");
  expect(links()[1]).toContain("994502222222");
  expect(links()[1]).toContain("satmaq istəyirəm");
});

it("never sends a seller of gold to the jeweler when the number is not known", () => {
  show({ sellTo: null });
  expect(links()).toEqual([]);
});
