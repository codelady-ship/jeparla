import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sellerDraft } from "@/lib/seller/draft";
import az from "../../../messages/az.json";
import type { ModelChoice } from "@/types/ai";
import { SellerWizard } from "./seller-wizard";

// The real site, not the sample data: only there documents are sent.
vi.mock("@/lib/api/mode", () => ({ USING_MOCK: false }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("step=2") }));
vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, children, ...rest }: React.ComponentProps<"a">) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const t = az.Sell;
const docsT = az.Merchant.documents;
const DECLARATION = { version: "v1", language: "az", text: "Beyanat metni", draft: false };

type Answer = { status?: number; body: unknown };
const sent: { url: string; body: unknown }[] = [];
let answers: Record<string, Answer[]>;

beforeEach(() => {
  sent.length = 0;
  answers = {};
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const body = typeof init?.body === "string" ? JSON.parse(init.body) : init?.body;
      sent.push({ url, body });
      const answer = answers[url]?.shift() ?? { body: {} };
      return Response.json(answer.body, { status: answer.status ?? 200 });
    }),
  );
  localStorage.clear();
  sellerDraft.clear();
  sellerDraft.update((d) => ({
    ...d,
    account: { name: "Leyla", phone: "+994501234567" },
    store: {
      ...d.store,
      storeName: "Ayzer",
      whatsapp: "0501234567",
      city: "Bakı",
      address: "Nizami küç. 10",
      legalType: "SOLE_TRADER",
      taxId: "1234567802",
      codeAccepted: true,
    },
  }));
});
afterEach(() => vi.unstubAllGlobals());

const wizard = (cabinet = false, models: ModelChoice[] = []) =>
  render(
    <NextIntlClientProvider locale="az" messages={az} timeZone="Asia/Baku">
      <SellerWizard cabinet={cabinet} models={models} />
    </NextIntlClientProvider>,
  );

const congratulations = () => screen.queryByRole("heading", { name: t.done.title });
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

describe("two-step sign-up (#562)", () => {
  /** Step 1 is filled in, only the password is typed. */
  function toStore() {
    wizard();
    fireEvent.change(screen.getByLabelText(t.fields.password, { exact: true }), {
      target: { value: "parol12345" },
    });
    click(t.next);
  }

  it("fills in the account number as WhatsApp and takes the legal form from the VOEN", async () => {
    sellerDraft.update((d) => ({
      ...d,
      store: { ...d.store, whatsapp: "", legalType: "COMPANY" },
    }));
    answers["/api/auth/seller"] = [
      {
        status: 201,
        body: {
          session: { name: "Leyla", email: "+994501234567", role: "MERCHANT" },
          storeSaved: true,
        },
      },
    ];
    toStore();
    expect(screen.getByLabelText(t.fields.whatsapp)).toHaveValue("+994501234567");
    expect(screen.queryByRole("radio", { name: t.legal.COMPANY })).toBeNull();
    click(t.finish);
    await waitFor(() => expect(congratulations()).toBeInTheDocument());
    expect(sent[0]).toMatchObject({
      url: "/api/auth/seller",
      body: { store: { whatsapp: "+994501234567", legalType: "SOLE_TRADER" } },
    });
    expect(screen.getByRole("link", { name: t.done.addProduct })).toHaveAttribute(
      "href",
      "/merchant/products/new",
    );
  });

  describe("a corrected account number (#568)", () => {
    const correct = (whatsapp: string) => {
      sellerDraft.update((d) => ({ ...d, store: { ...d.store, whatsapp } }));
      wizard();
      for (const value of ["", "05", "0502222222"])
        fireEvent.change(screen.getByLabelText(t.fields.phone), { target: { value } });
      fireEvent.change(screen.getByLabelText(t.fields.password, { exact: true }), {
        target: { value: "parol12345" },
      });
      click(t.next);
    };

    it("also corrects the WhatsApp number that was filled in from it", () => {
      correct("+994501234567");
      expect(screen.getByLabelText(t.fields.whatsapp)).toHaveValue("+994502222222");
    });

    it("leaves a WhatsApp number the seller chose", () => {
      correct("+994553334455");
      expect(screen.getByLabelText(t.fields.whatsapp)).toHaveValue("+994553334455");
    });
  });

  it("moves to the reason when no field is wrong (#569)", async () => {
    answers["/api/auth/seller"] = [{ status: 409, body: { errors: { form: "Hesab artıq var." } } }];
    toStore();
    // Step 2 first takes the focus to its own heading, a moment after it opens.
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: t.steps["2"].title })).toHaveFocus(),
    );
    click(t.finish);
    const reason = await screen.findByRole("alert");
    await waitFor(() => expect(reason).toHaveFocus());
  });

  it.each(["PRECIOUS", "MIXED", "FASHION"] as const)(
    "asks a %s store without a VOEN for its legal form and sends the application (#638)",
    async (sellerKind) => {
      sellerDraft.update((d) => ({ ...d, store: { ...d.store, sellerKind, taxId: "" } }));
      wizard(true);
      expect(screen.getByRole("radio", { name: t.legal.SOLE_TRADER })).toBeInTheDocument();
      const field = screen.getByLabelText(new RegExp(t.fields.taxId));
      fireEvent.change(field, { target: { value: "1234567802" } });
      expect(screen.queryByRole("radio", { name: t.legal.SOLE_TRADER })).toBeNull();
      fireEvent.change(field, { target: { value: "" } });
      fireEvent.click(screen.getByRole("radio", { name: t.legal.COMPANY }));
      click(t.finish);
      expect(screen.queryByText(t.errors.taxIdInvalid)).toBeNull();
      await waitFor(() => expect(sent).toHaveLength(1));
    },
  );

  it("shows what sign-up did not save instead of congratulations, then sends it again (#533)", async () => {
    answers["/api/auth/seller"] = [
      {
        status: 201,
        body: {
          session: { name: "Leyla", email: "+994501234567", role: "MERCHANT" },
          storeSaved: false,
          errors: { form: "Server cavab vermir.", storeName: "Ad tutulub." },
        },
      },
    ];
    answers["/api/merchant/store"] = [{ body: { storeSaved: true } }];
    toStore();
    click(t.finish);
    expect(await screen.findByText("Server cavab vermir.")).toBeInTheDocument();
    expect(screen.getByText(t.partial.store)).toBeInTheDocument();
    expect(screen.getByLabelText(t.fields.storeName)).toHaveAttribute("aria-invalid", "true");
    expect(congratulations()).toBeNull();

    click(t.finish);
    await waitFor(() => expect(congratulations()).toBeInTheDocument());
    expect(sent.map((x) => x.url)).toContain("/api/merchant/store");
    const again = sent.find((x) => x.url === "/api/merchant/store");
    expect(JSON.stringify(again?.body)).not.toContain("parol12345");
  });

  it("keeps what is typed in the cabinet when an older finished draft is there (#577)", async () => {
    sellerDraft.update((d) => ({
      ...d,
      accountCreated: true,
      done: [1, 2],
      docsSent: 1,
      submitted: true,
    }));
    answers["/api/merchant/store"] = [{ body: { storeSaved: true } }];
    wizard(true);
    // The other store's name is not offered to this seller (#579).
    expect(screen.getByLabelText(t.fields.storeName)).toHaveValue("");
    const type = (label: string | RegExp, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    type(t.fields.storeName, "Ikinci");
    type(t.fields.address, "Nizami küç. 5");
    type(t.fields.whatsapp, "0552223344");
    type(t.fields.city, "Bakı");
    type(new RegExp(t.fields.taxId), "1234567802");
    fireEvent.click(screen.getByRole("checkbox"));
    expect(screen.getByLabelText(t.fields.address)).toHaveValue("Nizami küç. 5");
    click(t.finish);
    await waitFor(() => expect(congratulations()).toBeInTheDocument());
    expect(sent[0]).toMatchObject({
      body: { store: { storeName: "Ikinci", address: "Nizami küç. 5" } },
    });
    // Its documents are not this seller's either: sending them is still a next step.
    expect(sellerDraft.get().docsSent).toBe(0);
    expect(screen.getByText(t.done.docs.add)).toBeInTheDocument();
    // Once saved, the personal data leaves the browser again (#575).
    expect(localStorage.getItem("jeparla-seller-draft")).not.toMatch(
      /Nizami|0552223344|1234567802/,
    );
  });

  it("asks a bijouterie store for no documents", async () => {
    sellerDraft.update((d) => ({ ...d, store: { ...d.store, sellerKind: "FASHION" } }));
    answers["/api/merchant/store"] = [{ body: { storeSaved: true } }];
    const { container } = wizard(true);
    click(t.finish);
    await waitFor(() => expect(congratulations()).toBeInTheDocument());
    expect(container.querySelector('input[type="file"]')).toBeNull();
    expect(screen.queryByText(t.done.rows.documents)).toBeNull();
  });
});

describe("AI models beside the form (#582)", () => {
  const MODELS = [1, 2, 3].map((id) => ({ id, name: `Model ${id}`, imageUrl: null }));
  const card = az.Merchant.profile.storeModels;
  const STORE_MODELS = "/api/merchant/ai/store-models";
  const saves = () => sent.filter((s) => s.url === STORE_MODELS).map((s) => s.body);
  const inBrowser = () => JSON.parse(localStorage.getItem("jeparla-seller-draft")!).models;

  /** Picks models 2 and 1, then finishes the store step. */
  async function finishWithPicks() {
    answers["/api/merchant/store"] = [{ body: { storeSaved: true } }];
    wizard(true, MODELS);
    fireEvent.click(await screen.findByRole("checkbox", { name: "Model 2" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Model 1" }));
    expect(inBrowser()).toEqual([2, 1]);
    click(t.finish);
    await waitFor(() => expect(congratulations()).toBeInTheDocument());
  }

  it("shows the models in the first step too", async () => {
    sellerDraft.update((d) => ({ ...d, done: [] }));
    wizard(false, MODELS);
    expect(await screen.findByRole("checkbox", { name: "Model 1" })).toBeInTheDocument();
    expect(screen.getByLabelText(t.fields.phone)).toBeInTheDocument();
  });

  it("saves the picks after the store and shows no picker again", async () => {
    answers[STORE_MODELS] = [{ body: [] }];
    await finishWithPicks();
    await waitFor(() => expect(saves()).toEqual([{ modelIds: [2, 1] }]));
    expect(sent[0].url).toBe("/api/merchant/store");
    expect(inBrowser()).toEqual([]);
    expect(screen.queryByText(card.errors.unsaved)).toBeNull();
  });

  it("finishes the sign-up when the picks are not saved and offers them again", async () => {
    answers[STORE_MODELS] = [
      { status: 503, body: {} },
      { body: [2, 1].map((id) => ({ id, name: `Model ${id}`, images: [] })) },
    ];
    await finishWithPicks();
    expect(await screen.findByText(card.errors.unsaved)).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Model 2" })).toBeChecked();
    click(card.save);
    await waitFor(() => expect(saves()).toHaveLength(2));
    await waitFor(() => expect(screen.queryByRole("checkbox", { name: "Model 2" })).toBeNull());
    expect(congratulations()).toBeInTheDocument();
  });

  it("sends nothing without a pick, or for a model that left the library", async () => {
    sellerDraft.update((d) => ({ ...d, models: [99] }));
    answers["/api/merchant/store"] = [{ body: { storeSaved: true } }];
    wizard(true, MODELS);
    click(t.finish);
    await waitFor(() => expect(congratulations()).toBeInTheDocument());
    expect(saves()).toEqual([]);
  });

  it("looks as before without a library", () => {
    wizard(true);
    expect(screen.queryByText(t.models.title)).toBeNull();
  });
});

describe("documents on the last screen (#535)", () => {
  const FILE = new File(["%PDF-1.4"], "voen.pdf", { type: "application/pdf" });

  /** Cabinet form: the store is sent, then a document is chosen on the last screen. */
  async function finishWithDocument() {
    answers["/api/merchant/store"] = [{ body: { storeSaved: true } }];
    const { container } = wizard(true);
    click(t.finish);
    await waitFor(() => expect(congratulations()).toBeInTheDocument());
    expect(screen.getByText(t.docs.later)).toBeInTheDocument();
    expect(screen.queryByText(t.docs.demo)).toBeNull();
    fireEvent.change(container.querySelector('input[type="file"]')!, {
      target: { files: [FILE] },
    });
  }

  it("says a chosen document is waiting until it is really sent, then sends it privately", async () => {
    answers["/api/merchant/documents/declaration"] = [{ body: DECLARATION }];
    answers["/api/merchant/documents/uploads"] = [
      {
        body: {
          key: "staging/k.pdf",
          url: "https://private.example/k",
          method: "PUT",
          headers: {},
        },
      },
    ];
    answers["/api/merchant/documents"] = [{ status: 201, body: { id: "1" } }];
    await finishWithDocument();

    const row = () => screen.getByText(t.done.rows.documents).closest("li")!;
    expect(row()).toHaveTextContent(t.done.status.waiting);
    expect(
      screen.getByRole("link", { name: "Kabinetdən təsdiq sənədlərini yükləyin" }),
    ).toHaveAttribute("href", "/merchant/documents");

    // Nothing leaves before the seller confirms the declaration.
    expect(await screen.findByText(DECLARATION.text)).toBeInTheDocument();
    click(t.done.docs.send);
    expect(screen.getByText(docsT.errors.declaration)).toBeInTheDocument();
    expect(sent.some((s) => s.url === "/api/merchant/documents/uploads")).toBe(false);

    fireEvent.click(screen.getByLabelText(docsT.accept));
    click(t.done.docs.send);
    await waitFor(() => expect(row()).toHaveTextContent(t.done.status.pending));
    expect(sent.find((s) => s.url === "https://private.example/k")?.body).toBe(FILE);
    expect(sent.at(-1)).toEqual({
      url: "/api/merchant/documents",
      body: {
        key: "staging/k.pdf",
        declarationAccepted: true,
        declarationVersion: "v1",
        declarationLanguage: "az",
      },
    });
    expect(localStorage.getItem("jeparla-seller-draft")).not.toContain("voen.pdf");
  });

  it("keeps the document waiting when the upload fails", async () => {
    answers["/api/merchant/documents/declaration"] = [{ body: DECLARATION }];
    answers["/api/merchant/documents/uploads"] = [{ status: 503, body: {} }];
    await finishWithDocument();
    fireEvent.click(await screen.findByLabelText(docsT.accept));
    click(t.done.docs.send);
    expect(await screen.findByText(az.Auth.errors.unavailable)).toBeInTheDocument();
    expect(screen.getByText(t.done.rows.documents).closest("li")).toHaveTextContent(
      t.done.status.waiting,
    );
    expect(screen.getAllByText("voen.pdf").length).toBeGreaterThan(0);
  });
});
