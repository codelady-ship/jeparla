import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sellerDraft } from "@/lib/seller/draft";
import az from "../../../messages/az.json";
import { SellerWizard } from "./seller-wizard";

// The real site, not the sample data: only there documents are sent.
vi.mock("@/lib/api/mode", () => ({ USING_MOCK: false }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("step=4") }));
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
    product: {
      productName: "Qızıl üzük",
      category: "uzukler",
      fineness: "1",
      weight: "3,25",
      price: "450",
    },
  }));
});
afterEach(() => vi.unstubAllGlobals());

const wizard = (cabinet = false) =>
  render(
    <NextIntlClientProvider locale="az" messages={az} timeZone="Asia/Baku">
      <SellerWizard
        cabinet={cabinet}
        categories={[{ value: "uzukler", label: "Üzüklər" }]}
        finenesses={[{ value: "1", label: "585" }]}
      />
    </NextIntlClientProvider>,
  );

/** The account exists already; what is left goes to /api/merchant/store. */
const waiting = (storeSaved: boolean) =>
  sellerDraft.update((d) => ({ ...d, done: [1, 2, 3], accountCreated: true, storeSaved }));

const congratulations = () => screen.queryByRole("heading", { name: t.done.title });
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

describe("seller wizard after a partial save (#533)", () => {
  it("shows what sign-up did not save instead of congratulations, then sends it again", async () => {
    answers["/api/auth/seller"] = [
      {
        status: 201,
        body: {
          session: { name: "Leyla", email: "+994501234567", role: "MERCHANT" },
          storeSaved: false,
          productSaved: false,
          photosSaved: 0,
          errors: { form: "Server cavab vermir." },
        },
      },
    ];
    answers["/api/merchant/store"] = [
      { body: { storeSaved: true, productSaved: true, productId: 42, photosSaved: 0 } },
    ];
    // Only step 1 is open, so the password can be typed; steps 2 and 3 were filled in before.
    wizard();
    fireEvent.change(screen.getByLabelText(t.fields.password, { exact: true }), {
      target: { value: "parol12345" },
    });
    click(t.next);
    act(() => sellerDraft.update((d) => ({ ...d, done: [1, 2, 3] })));
    click(t.finish);

    expect(await screen.findByText("Server cavab vermir.")).toBeInTheDocument();
    expect(screen.getByText(t.partial.store)).toBeInTheDocument();
    expect(congratulations()).toBeNull();
    expect(screen.getByLabelText(t.fields.productName)).toHaveValue("Qızıl üzük");

    click(t.finish);
    await waitFor(() => expect(congratulations()).toBeInTheDocument());
    const [first, again] = sent.filter((s) => s.url.includes("/api/"));
    expect(again.url).toBe("/api/merchant/store");
    expect((again.body as { productKey: string }).productKey).toBe(
      (first.body as { productKey: string }).productKey,
    );
    expect(JSON.stringify(again.body)).not.toContain("parol12345");
  });

  it("keeps a refused product open and says the store was received", async () => {
    waiting(false);
    answers["/api/merchant/store"] = [
      {
        body: {
          storeSaved: true,
          productSaved: false,
          photosSaved: 0,
          errors: { form: "Yoxlayın.", price: "Qiymət düzgün deyil." },
        },
      },
      { body: { storeSaved: true, productSaved: false, photosSaved: 0 } },
    ];
    wizard();
    click(t.finish);
    expect(await screen.findByText(t.partial.product)).toBeInTheDocument();
    expect(screen.getByLabelText(t.fields.price)).toHaveAttribute("aria-invalid", "true");
    expect(congratulations()).toBeNull();
    // "Finish without a product" is honest about it.
    click(t.skipProduct);
    await waitFor(() => expect(congratulations()).toBeInTheDocument());
    expect(screen.queryByText(t.done.status.draft)).toBeNull();
    expect(screen.getByText(t.done.status.none)).toBeInTheDocument();
  });

  it("refuses 1.250 in the step and sends nothing", () => {
    waiting(true);
    sellerDraft.update((d) => ({ ...d, product: { ...d.product, price: "1.250" } }));
    wizard();
    click(t.finish);
    expect(screen.getByText(t.errors.priceInvalid)).toBeInTheDocument();
    expect(sent).toEqual([]);
  });

  it("opens at the store step in the cabinet, whatever an old draft says", () => {
    sellerDraft.update((d) => ({ ...d, submitted: true, storeSaved: true, done: [1, 2, 3, 4] }));
    wizard(true);
    expect(congratulations()).toBeNull();
    expect(screen.getByLabelText(t.fields.storeName)).toHaveValue("Ayzer");
  });
});

describe("documents of the wizard (#535)", () => {
  const FILE = new File(["%PDF-1.4"], "voen.pdf", { type: "application/pdf" });

  /** Cabinet form: store step, a chosen document, finish without a product. */
  async function finishWithDocument() {
    answers["/api/merchant/store"] = [
      { body: { storeSaved: true, productSaved: false, photosSaved: 0 } },
    ];
    const { container } = wizard(true);
    click(t.next);
    fireEvent.change(container.querySelector('input[type="file"]')!, {
      target: { files: [FILE] },
    });
    expect(screen.getByText("voen.pdf")).toBeInTheDocument();
    click(t.next);
    click(t.skipProduct);
    await waitFor(() => expect(congratulations()).toBeInTheDocument());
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
    expect(screen.getByText("voen.pdf")).toBeInTheDocument();
  });

  it("does not mention the demo mode on the real site", () => {
    waiting(false);
    sellerDraft.update((d) => ({ ...d, done: [1, 2] }));
    wizard();
    expect(screen.getByText(t.docs.later)).toBeInTheDocument();
    expect(screen.queryByText(t.docs.demo)).toBeNull();
  });
});
