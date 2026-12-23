import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FilterForm } from "./filter-form";
import { StoreOptions } from "./store-options";

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock("@/i18n/navigation", () => ({ useRouter: () => router }));

const STORES = Array.from({ length: 7 }, (_, i) => ({ slug: `s${i}`, name: `Store ${i}` }));

/** The sidebar as the server renders it for a query. */
function ui(applied: string) {
  const q = new URLSearchParams(applied);
  return (
    <FilterForm action="/products" applied={applied} auto>
      {["", "GOLD", "SILVER"].map((m) => (
        <input
          key={m}
          type="radio"
          name="metal"
          aria-label={m || "any"}
          value={m}
          defaultChecked={(q.get("metal") ?? "") === m}
        />
      ))}
      <input
        name="minPrice"
        aria-label="min"
        pattern="\d+([.,]\d+)?"
        defaultValue={q.get("minPrice") ?? undefined}
      />
      <input
        name="maxPrice"
        aria-label="max"
        pattern="\d+([.,]\d+)?"
        defaultValue={q.get("maxPrice") ?? undefined}
      />
      <select name="city" aria-label="city" defaultValue={q.get("city") ?? ""}>
        <option value="">any</option>
        <option value="Baku">Baku</option>
      </select>
      <StoreOptions
        idPrefix="f"
        stores={STORES}
        selected={q.getAll("store")}
        searchLabel="find store"
      />
    </FilterForm>
  );
}

const field = (name: string) => screen.getByLabelText<HTMLInputElement>(name);
/** Types letter by letter, 100 ms apart. */
function type(name: string, text: string) {
  const el = field(name);
  act(() => el.focus());
  for (const ch of text) {
    fireEvent.change(el, { target: { value: el.value + ch } });
    vi.advanceTimersByTime(100);
  }
}
const pause = () => vi.advanceTimersByTime(2000);
const urls = () => [...router.push.mock.calls, ...router.replace.mock.calls].map(([url]) => url);

beforeEach(() => {
  vi.useFakeTimers();
  router.push.mockClear();
  router.replace.mockClear();
  window.history.replaceState(null, "", "/products");
});
afterEach(() => vi.useRealTimers());

describe("typed filters (#542)", () => {
  it("apply once the typing pauses, without a history entry each", () => {
    render(ui(""));
    type("min", "200");
    expect(urls()).toEqual([]);
    pause();
    expect(router.replace.mock.calls).toEqual([["/products?minPrice=200", { scroll: false }]]);
    expect(router.push).not.toHaveBeenCalled();
  });

  it("wait while a range is still the wrong way round", () => {
    render(ui("minPrice=200"));
    type("max", "5");
    pause();
    expect(urls()).toEqual([]);
    type("max", "00");
    pause();
    expect(urls()).toEqual(["/products?minPrice=200&maxPrice=500"]);
  });

  it("wait for the other end when the buyer moves on to it, and apply when they leave", () => {
    render(ui("minPrice=100&maxPrice=500"));
    fireEvent.change(field("min"), { target: { value: "600" } });
    fireEvent.blur(field("min"), { relatedTarget: field("max") });
    expect(urls()).toEqual([]);
    fireEvent.blur(field("max"));
    expect(urls()).toEqual(["/products?minPrice=600&maxPrice=500"]);
  });

  it("apply at once on Enter and on blur", () => {
    const { container } = render(ui(""));
    type("min", "20");
    fireEvent.submit(container.querySelector("form")!);
    expect(router.push).toHaveBeenCalledTimes(1);
    type("max", "90");
    fireEvent.blur(field("max"));
    pause();
    expect(urls()).toEqual(["/products?minPrice=20", "/products?minPrice=20&maxPrice=90"]);
  });

  it("leave the store name search alone: it is not a filter", () => {
    render(ui(""));
    type("find store", "sto");
    fireEvent.blur(field("find store"));
    pause();
    expect(urls()).toEqual([]);
  });
});

describe("the fields follow the address (#543)", () => {
  it("empties removed filters and does not send them again", () => {
    window.history.replaceState(null, "", "/products?metal=GOLD&minPrice=200&city=Baku&store=s1");
    const { rerender } = render(ui("metal=GOLD&minPrice=200&city=Baku&store=s1"));
    // The buyer touched them, so the browser no longer follows the default value.
    fireEvent.click(field("SILVER"));
    fireEvent.click(field("GOLD"));
    fireEvent.change(field("min"), { target: { value: "300" } });
    router.push.mockClear();

    window.history.replaceState(null, "", "/products");
    rerender(ui(""));
    expect(field("GOLD")).not.toBeChecked();
    expect(field("any")).toBeChecked();
    expect(field("min")).toHaveValue("");
    expect(field("city")).toHaveValue("");
    expect(field("Store 1")).not.toBeChecked();
    pause();
    expect(urls()).toEqual([]);

    fireEvent.click(field("SILVER"));
    expect(urls()).toEqual(["/products?metal=SILVER"]);
  });

  it("keeps what is being typed while an earlier change arrives", () => {
    const { rerender } = render(ui(""));
    fireEvent.click(field("GOLD"));
    type("min", "2");
    window.history.replaceState(null, "", "/products?metal=GOLD");
    rerender(ui("metal=GOLD"));
    expect(field("min")).toHaveValue("2");
    expect(field("min")).toHaveFocus();
    pause();
    expect(urls()).toContain("/products?metal=GOLD&minPrice=2");
  });

  it("does not undo a newer choice when the answer to an older one arrives", () => {
    const { rerender } = render(ui(""));
    fireEvent.click(field("GOLD"));
    fireEvent.click(field("Store 1"));
    window.history.replaceState(null, "", "/products?metal=GOLD");
    rerender(ui("metal=GOLD"));
    expect(field("Store 1")).toBeChecked();
  });
});
