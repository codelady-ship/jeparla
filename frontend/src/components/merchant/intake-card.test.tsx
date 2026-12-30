import { render, screen } from "@testing-library/react";
import { createTranslator } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MerchantIntake } from "@/types/merchant";
import az from "../../../messages/az.json";
import { IntakeCard } from "./intake-card";

vi.mock("next-intl/server", () => ({
  getTranslations: async (namespace: "Merchant.intake") =>
    createTranslator({ locale: "az", messages: az, namespace }),
}));

const t = az.Merchant.intake;
const waiting = (overdue: boolean): MerchantIntake => ({
  photoCount: 3,
  photos: 3,
  products: 1,
  waitingSince: "2026-12-15T10:00:00Z",
  readyBy: "2026-12-16T10:00:00Z",
  overdue,
  speedUp: null,
});
const show = async (overdue: boolean) =>
  render(await IntakeCard({ intake: waiting(overdue) })).container;

afterEach(() => vi.unstubAllEnvs());

describe("IntakeCard", () => {
  it("promises 24 hours and says when they are over", async () => {
    const { unmount } = render(await IntakeCard({ intake: waiting(false) }));
    expect(
      screen.getByRole("heading", { name: t.title.replace("{hours}", "24") }),
    ).toBeInTheDocument();
    expect(screen.getByText(/16\.12\.2026, 14:00/)).toBeInTheDocument();
    unmount();
    await show(true);
    expect(screen.getByRole("heading", { name: t.overdueTitle })).toBeInTheDocument();
  });

  it("names no time and calls nothing late when the promise is off", async () => {
    vi.stubEnv("NEXT_PUBLIC_INTAKE_PROMISE", "false");
    const card = await show(true);
    expect(screen.getByRole("heading", { name: t.titleNoTime })).toBeInTheDocument();
    expect(screen.getByText(t.textNoTime)).toBeInTheDocument();
    expect(card).not.toHaveTextContent(/24|16\.12\.2026/);
  });
});
