import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";
import { Gallery, type GalleryImage } from "./gallery";

const labels = {
  prev: "Əvvəlki şəkil",
  next: "Növbəti şəkil",
  zoom: "Şəkli böyüt",
  close: "Bağla",
  ai: "AI şəkli",
  position: "Şəkil {n} / {total}",
};
const images: GalleryImage[] = [
  { url: "/demo/a.jpg", alt: "Üzük önü", aiGenerated: false },
  { url: "/demo/b.jpg", alt: "Üzük modeldə", aiGenerated: true },
  { url: "/demo/c.jpg", alt: "Üzük yan", aiGenerated: false },
];

// The full view is its own chunk: loaded here, so its first import does not race the findBy timeout.
beforeAll(async () => {
  await import("./zoom-dialog");
  await import("./skin-tone");
});

describe("Gallery", () => {
  it("shows a 1 / 3 counter on the carousel and one grid button per photo", () => {
    render(<Gallery productId={1} images={images} labels={labels} />);
    expect(screen.getByText("1 / 3")).toBeInTheDocument();
    for (let n = 1; n <= 3; n++) {
      expect(
        screen.getByRole("button", { name: new RegExp(`Şəkli böyüt: Şəkil ${n} / 3$`) }),
      ).toBeInTheDocument();
    }
  });

  // A visible badge starts the button name (WCAG 2.5.3, axe label-content-name-mismatch).
  it("shows AI images like any photo, without a mark (owner decision, #503)", () => {
    render(<Gallery productId={1} images={images} labels={labels} />);
    const second = screen.getByRole("button", { name: "Şəkli böyüt: Şəkil 2 / 3" });
    expect(within(second).queryByText("AI şəkli")).not.toBeInTheDocument();
  });

  it("names a hallmark shot with its own badge (#106)", () => {
    const withHallmark = [
      ...images,
      { url: "/demo/d.jpg", alt: "Üzük: əyar damğası", aiGenerated: false, badge: "Damğa" },
    ];
    render(<Gallery productId={1} images={withHallmark} labels={labels} />);
    const fourth = screen.getByRole("button", { name: "Damğa. Şəkli böyüt: Şəkil 4 / 4" });
    expect(within(fourth).getByText("Damğa")).toBeInTheDocument();
    expect(within(fourth).getByAltText("Üzük: əyar damğası")).toBeInTheDocument();
  });

  it("opens the full view at the clicked photo and moves with the arrow keys", async () => {
    render(<Gallery productId={1} images={images} labels={labels} />);
    fireEvent.click(screen.getByRole("button", { name: "Şəkli böyüt: Şəkil 2 / 3" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Şəkil 2 / 3")).toBeInTheDocument();
    fireEvent.keyDown(dialog, { key: "ArrowRight" });
    expect(within(dialog).getByText("Şəkil 3 / 3")).toBeInTheDocument();
    fireEvent.keyDown(dialog, { key: "ArrowRight" });
    expect(within(dialog).getByText("Şəkil 1 / 3")).toBeInTheDocument();
  });

  describe("skin tone slider (#672)", () => {
    const skinTone = {
      label: "Modelin dəri tonu",
      reset: "Orijinal dəri tonuna qayıt",
      original: "Şəkildəki ton",
      lighter: "{n}% açıq",
      darker: "{n}% tünd",
    };
    const withTone = { ...labels, skinTone };
    const masked = images.map((img, n) =>
      n === 1 ? { ...img, skinMask: "/demo/b-skin.png" } : img,
    );
    const model = [masked[1], masked[0]];
    // hidden: the knob is invisible until the browser has measured it, which jsdom does not do.
    const grid = (container: HTMLElement) => within(container.querySelector("ul")!);

    it("is on the AI model photo: the middle is the photo, the keyboard moves it, one tap goes back", async () => {
      const { container } = render(<Gallery productId={1} images={model} labels={withTone} />);
      const slider = await grid(container).findByRole("slider", { hidden: true });
      expect(slider).toHaveAttribute("aria-label", "Modelin dəri tonu");
      expect(slider).toHaveAttribute("aria-orientation", "vertical");
      expect(slider).toHaveAttribute("aria-valuetext", "Şəkildəki ton");
      expect(container.querySelectorAll("canvas")).toHaveLength(0);

      fireEvent.keyDown(slider, { key: "ArrowUp" });
      expect(slider).toHaveAttribute("aria-valuetext", "5% açıq");
      expect(container.querySelector("ul canvas")).toHaveStyle({ opacity: "0.05" });
      fireEvent.keyDown(slider, { key: "Home" });
      expect(slider).toHaveAttribute("aria-valuetext", "100% tünd");
      expect(container.querySelector("ul [data-skin=darker]")).toHaveStyle({ opacity: "1" });
      expect(container.querySelector("ul [data-skin=lighter]")).toHaveStyle({ opacity: "0" });

      fireEvent.click(grid(container).getByRole("button", { name: skinTone.reset }));
      expect(slider).toHaveAttribute("aria-valuetext", "Şəkildəki ton");
    });

    it("keeps the tone in the full view, where its arrow keys do not turn the photos", async () => {
      const { container } = render(<Gallery productId={1} images={model} labels={withTone} />);
      const slider = await grid(container).findByRole("slider", { hidden: true });
      fireEvent.keyDown(slider, { key: "End" });
      fireEvent.click(screen.getByRole("button", { name: "Şəkli böyüt: Şəkil 1 / 2" }));
      const dialog = await screen.findByRole("dialog");
      const inside = within(dialog).getByRole("slider", { hidden: true });
      expect(inside).toHaveAttribute("aria-valuetext", "100% açıq");
      expect(dialog.querySelector("canvas")).toHaveStyle({ opacity: "1" });
      fireEvent.keyDown(inside, { key: "ArrowLeft" });
      expect(inside).toHaveAttribute("aria-valuetext", "95% açıq");
      expect(within(dialog).getByText("Şəkil 1 / 2")).toBeInTheDocument();
    });

    it("a drag on it is not a swipe of the carousel", async () => {
      const { container } = render(<Gallery productId={1} images={model} labels={withTone} />);
      const carousel = container.querySelector<HTMLElement>("[aria-roledescription=carousel]")!;
      await within(carousel).findByRole("slider", { hidden: true });
      const control = carousel.querySelector("[data-skin-tone]")!;
      fireEvent.pointerDown(control, { pointerType: "touch", clientX: 300, clientY: 100 });
      fireEvent.pointerUp(control, { pointerType: "touch", clientX: 200, clientY: 300 });
      expect(screen.getByText("1 / 2")).toBeInTheDocument();
    });

    it("is never on a photo that is not AI-made, even with a mask, nor on one without a mask", async () => {
      const real = [{ ...images[0], skinMask: "/demo/a-skin.png" }, images[1]];
      render(<Gallery productId={1} images={real} labels={withTone} />);
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(screen.queryByRole("slider", { hidden: true })).not.toBeInTheDocument();
    });
  });

  describe("on-model jump (#315)", () => {
    const withModel = { ...labels, onModel: { show: "Modeldə bax", back: "Orijinal şəklə bax" } };
    const onModel = images.map((img, n) => (n === 1 ? { ...img, onModel: true } : img));
    // jsdom renders both layouts: the carousel (phones) comes first, the desktop grid second.
    const buttons = (name: string) => screen.getAllByRole("button", { name });

    it("moves the carousel to the on-model photo and back, as an overlay", () => {
      render(<Gallery productId={1} images={onModel} labels={withModel} />);
      const [carousel] = buttons("Modeldə bax");
      fireEvent.click(carousel);
      expect(screen.getByText("2 / 3")).toBeInTheDocument();
      expect(buttons("Orijinal şəklə bax")[0]).toBe(carousel);
      fireEvent.click(carousel);
      expect(screen.getByText("1 / 3")).toBeInTheDocument();
    });

    it("on the desktop grid sits on the cover photo and focuses the on-model photo", () => {
      Object.defineProperty(window, "matchMedia", {
        configurable: true,
        value: () => ({ matches: false }),
      });
      Element.prototype.scrollIntoView = () => {};
      render(<Gallery productId={1} images={onModel} labels={withModel} />);
      const desktop = buttons("Modeldə bax")[1];
      expect(desktop.closest("li")).toBe(screen.getAllByRole("listitem")[0]);
      fireEvent.click(desktop);
      expect(screen.getByRole("button", { name: "Şəkli böyüt: Şəkil 2 / 3" })).toHaveFocus();
    });

    // Review of #336: a long label (ru on a 390px phone) is capped and truncated, never over the AI label.
    it("is width-capped with a truncated label, clear of the label at top left", () => {
      render(<Gallery productId={1} images={onModel} labels={withModel} />);
      for (const button of buttons("Modeldə bax")) {
        expect(button).toHaveClass("right-3", "max-w-[calc(100%-10rem)]");
        expect(within(button).getByText("Modeldə bax")).toHaveClass("truncate");
      }
    });

    // Honesty (review of #336): an AI photo that is not on a model never gets the button.
    it("is absent for AI photos without a model, and when the only photo is on a model", () => {
      const { unmount } = render(<Gallery productId={1} images={images} labels={withModel} />);
      expect(screen.queryByText("Modeldə bax")).toBeNull();
      unmount();
      render(<Gallery productId={1} images={[onModel[1]]} labels={withModel} />);
      expect(screen.queryByText("Modeldə bax")).toBeNull();
    });
  });
});
