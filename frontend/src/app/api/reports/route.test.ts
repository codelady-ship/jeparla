import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiFetch, ApiError } from "@/lib/api/http";
import { userFetch } from "@/lib/auth/backend";
import { POST } from "./route";

vi.mock("@/lib/api/mode", () => ({ USING_MOCK: false }));
vi.mock("@/lib/api/live", () => ({ visitorHeaders: async () => ({ "X-Visitor": "1.2.3.4" }) }));
vi.mock("@/lib/auth/backend", () => ({ userFetch: vi.fn() }));
vi.mock("@/lib/auth/server", () => ({
  requestLocale: () => "az",
  readJson: (r: Request) => r.json().catch(() => null),
}));
vi.mock("@/lib/api/http", async (original) => ({
  ...(await original<typeof import("@/lib/api/http")>()),
  apiFetch: vi.fn(),
}));

const post = (body: unknown) =>
  POST(new Request("http://localhost/api/reports", { method: "POST", body: JSON.stringify(body) }));
const guest = new ApiError(401, "/", "auth.unauthenticated");
const expected = expect.objectContaining({
  method: "POST",
  body: { reason: "FAKE" },
  headers: { "X-Visitor": "1.2.3.4" },
});

beforeEach(() => {
  vi.mocked(apiFetch).mockReset().mockResolvedValue(null);
  vi.mocked(userFetch).mockReset().mockResolvedValue(null);
});

describe("POST /api/reports (#541)", () => {
  it("sends a guest's report without an account, with the visitor for the limit", async () => {
    vi.mocked(userFetch).mockRejectedValue(guest);
    expect((await post({ productId: 7, reason: "FAKE", message: "  " })).status).toBe(204);
    expect(apiFetch).toHaveBeenCalledWith("/products/7/reports", expected);
  });

  it("sends a signed-in buyer's report as that buyer, once", async () => {
    expect((await post({ productId: 7, reason: "FAKE" })).status).toBe(204);
    expect(userFetch).toHaveBeenCalledWith("/products/7/reports", expected);
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("passes the limit on as 429 and does not try again as a guest", async () => {
    vi.mocked(userFetch).mockRejectedValue(new ApiError(429, "/", "rate_limited"));
    expect((await post({ productId: 7, reason: "FAKE" })).status).toBe(429);
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("refuses a reason the backend does not know", async () => {
    expect((await post({ productId: 7, reason: "PRICE" })).status).toBe(400);
    expect(userFetch).not.toHaveBeenCalled();
  });
});
