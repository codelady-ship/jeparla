import { beforeEach, describe, expect, it, vi } from "vitest";
import { userFetch } from "@/lib/auth/backend";
import { decisionSchema } from "./decisions";
import { decideDocument } from "./live";

vi.mock("@/lib/auth/backend", () => ({ userFetch: vi.fn() }));
vi.mock("@/lib/auth/server", () => ({ requestLocale: () => "az" }));

const ID = "0b6c3c1e-8a4e-4c55-9a43-1c0e6b0d2f11";

describe("decideDocument", () => {
  beforeEach(() => {
    vi.mocked(userFetch).mockReset().mockResolvedValue({ status: "VERIFIED", reviewNote: null });
  });

  it("passes on the tax ID the admin saw, so a number changed meanwhile is not approved", async () => {
    const decision = decisionSchema.parse({ action: "verify", taxId: "1234567802" });
    const response = await decideDocument(new Request("http://localhost/"), ID, decision);
    expect(response.status).toBe(200);
    expect(userFetch).toHaveBeenCalledWith(
      `/admin/documents/${ID}/decision`,
      expect.objectContaining({
        body: { decision: "APPROVE", reason: null, note: null, taxId: "1234567802" },
      }),
    );
  });

  it("refuses a malformed tax ID", () => {
    expect(decisionSchema.safeParse({ action: "verify", taxId: "12" }).success).toBe(false);
  });
});
