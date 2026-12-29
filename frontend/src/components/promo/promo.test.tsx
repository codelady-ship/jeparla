import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import messages from "../../../messages/en.json";
import type { MerchantPromo, MyPromo } from "@/types/promo";
import { MyPromoCard } from "./my-promo";
import { StorePromoForms } from "./store-promo";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, href }: { children: ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

const show = (children: ReactNode) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ Promo: messages.Promo }} timeZone="Asia/Baku">
      {children}
    </NextIntlClientProvider>,
  );
const answer = (status: number, body: unknown) => {
  const fetchMock = vi.fn(async (_path: string, _init?: RequestInit) =>
    Response.json(body, { status }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
};
const sent = (fetchMock: ReturnType<typeof answer>) => {
  const [path, init] = fetchMock.mock.calls[0];
  return [init?.method, path, JSON.parse(String(init?.body))];
};

const mine = messages.Promo.mine;
const noCode: MyPromo = { code: null, use: null, stores: [] };
const withCode: MyPromo = {
  code: "JP-TEST2345",
  use: null,
  stores: [{ id: 7, name: "Test Store", slug: "test-store", percent: 10 }],
};

beforeEach(() => refresh.mockClear());
afterEach(() => vi.unstubAllGlobals());

it("asks for a code with the name and number", async () => {
  const fetchMock = answer(200, {});
  const user = userEvent.setup();
  show(<MyPromoCard promo={noCode} name="Test Buyer" />);
  await user.type(screen.getByLabelText(mine.phone), "0501234567");
  await user.click(screen.getByRole("button", { name: mine.get }));
  expect(sent(fetchMock)).toEqual([
    "POST",
    "/api/promo",
    { name: "Test Buyer", phone: "0501234567" },
  ]);
  await waitFor(() => expect(refresh).toHaveBeenCalled());
});

it("says why a number gets no code", async () => {
  answer(409, { errors: { form: "This number already has a code." } });
  const user = userEvent.setup();
  show(<MyPromoCard promo={noCode} name="Test Buyer" />);
  await user.type(screen.getByLabelText(mine.phone), "0501234567");
  await user.click(screen.getByRole("button", { name: mine.get }));
  expect((await screen.findByRole("alert")).textContent).toBe("This number already has a code.");
  expect(refresh).not.toHaveBeenCalled();
});

it("confirms a purchase only after a second question", async () => {
  const fetchMock = answer(200, {});
  const user = userEvent.setup();
  show(<MyPromoCard promo={withCode} name="Test Buyer" />);
  const used = screen.getByRole("button", { name: mine.used });
  expect(used).toHaveProperty("disabled", true);
  await user.selectOptions(screen.getByLabelText(mine.store), "7");
  await user.click(used);
  expect(fetchMock).not.toHaveBeenCalled();
  await user.click(await screen.findByRole("button", { name: mine.confirm }));
  expect(sent(fetchMock)).toEqual(["POST", "/api/promo/confirm", { storeId: 7 }]);
});

it("shows both confirmations of a used code and no way to use it again", () => {
  show(
    <MyPromoCard
      name="Test Buyer"
      promo={{
        code: "JP-TEST2345",
        stores: [],
        use: {
          storeId: 7,
          storeName: "Test Store",
          storeSlug: "test-store",
          percent: 10,
          customerConfirmedAt: "2026-12-01T10:00:00Z",
          storeConfirmedAt: null,
        },
      }}
    />,
  );
  expect(screen.getByText(mine.customerConfirmedAt.yes)).toBeTruthy();
  expect(screen.getByText(mine.storeConfirmedAt.no)).toBeTruthy();
  expect(screen.queryByRole("button", { name: mine.used })).toBeNull();
});

const store = messages.Promo.store;
const promo: MerchantPromo = { percent: 10, enabled: false, uses: [] };

it("saves the store's discount", async () => {
  const fetchMock = answer(200, {});
  const user = userEvent.setup();
  show(<StorePromoForms promo={promo} />);
  await user.click(screen.getByRole("switch"));
  await user.clear(screen.getByLabelText(store.percent));
  await user.type(screen.getByLabelText(store.percent), "15");
  await user.click(screen.getByRole("button", { name: store.save }));
  expect(sent(fetchMock)).toEqual(["PUT", "/api/merchant/promo", { percent: 15, enabled: true }]);
  expect(await screen.findByText(store.saved)).toBeTruthy();
});

it("keeps a refused customer's code in the field and says why", async () => {
  const fetchMock = answer(404, { errors: { form: "There is no such code." } });
  const user = userEvent.setup();
  show(<StorePromoForms promo={promo} />);
  await user.type(screen.getByLabelText(store.code), "JP-22222222");
  await user.click(screen.getByRole("button", { name: store.enter }));
  expect(sent(fetchMock)).toEqual([
    "POST",
    "/api/merchant/promo/uses",
    { code: "JP-22222222", influencerCode: null },
  ]);
  expect((await screen.findByRole("alert")).textContent).toBe("There is no such code.");
  expect(screen.getByLabelText(store.code)).toHaveProperty("value", "JP-22222222");
});
