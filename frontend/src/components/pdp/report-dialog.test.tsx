import { readFileSync } from "node:fs";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { REPORT_REASONS } from "@/lib/report";
import az from "../../../messages/az.json";
import en from "../../../messages/en.json";
import ru from "../../../messages/ru.json";
import { ReportDialog } from "./report-dialog";

const m = az.Pdp.report;
const labels = {
  ...m,
  reasonsLegend: m.reason,
  reasons: REPORT_REASONS.map((value) => ({ value, label: m.reasons[value] })),
  close: az.Common.close,
};
const send = vi.fn<typeof fetch>();

beforeEach(() => {
  send.mockReset();
  vi.stubGlobal("fetch", send);
  render(<ReportDialog productId={7} labels={labels} defaultOpen />);
});
afterEach(() => vi.unstubAllGlobals());

const text = () => screen.getByLabelText<HTMLTextAreaElement>(m.details);

describe("ReportDialog (#541)", () => {
  it("offers exactly the reasons the backend knows, in every language", () => {
    const java = readFileSync(
      "../backend/src/main/java/az/jeparla/product/ReportReason.java",
      "utf8",
    );
    const known = java.slice(java.indexOf("{")).match(/[A-Z_]{2,}/g);
    expect([...REPORT_REASONS].sort()).toEqual(known?.sort());
    for (const { Pdp } of [az, en, ru])
      expect(Object.keys(Pdp.report.reasons).sort()).toEqual([...REPORT_REASONS].sort());
  });

  it("sends the report once and says so", async () => {
    let answer!: (r: Response) => void;
    send.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    fireEvent.click(screen.getByRole("radio", { name: m.reasons.WRONG_PRICE }));
    fireEvent.change(text(), { target: { value: "Etiketdə başqa qiymət var" } });
    const button = screen.getByRole("button", { name: m.submit });
    fireEvent.click(button);
    fireEvent.submit(button.closest("form")!);
    expect(button).toBeDisabled();
    expect(send).toHaveBeenCalledTimes(1);
    const [url, init] = send.mock.calls[0];
    expect(url).toBe("/api/reports");
    expect(JSON.parse(String(init?.body))).toEqual({
      productId: 7,
      reason: "WRONG_PRICE",
      message: "Etiketdə başqa qiymət var",
    });
    answer(new Response(null, { status: 204 }));
    expect(await screen.findByRole("status")).toHaveTextContent(m.sent);
    expect(screen.queryByRole("button", { name: m.submit })).toBeNull();
  });

  it.each([
    [429, m.rateLimited],
    [503, m.failed],
  ])("keeps the text and explains a %s answer", async (status, message) => {
    send.mockResolvedValue(Response.json({ errors: {} }, { status }));
    fireEvent.change(text(), { target: { value: "Saxta damğa" } });
    fireEvent.click(screen.getByRole("button", { name: m.submit }));
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(text()).toHaveValue("Saxta damğa");
    expect(screen.getByRole("button", { name: m.submit })).toBeEnabled();
  });
});
