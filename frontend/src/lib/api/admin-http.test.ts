import { beforeEach, describe, expect, it, vi } from "vitest";
import { userFetch } from "@/lib/auth/backend";
import { CHECK_ACTIONS, nextStatus } from "@/lib/admin/decisions";
import {
  CHECK_OF,
  httpAdminApi,
  toAdminStore,
  toAdminUser,
  toAuditEntry,
  toModerationItem,
  toSellerCheck,
  toVerification,
} from "./admin-http";

vi.mock("@/lib/auth/backend", () => ({ userFetch: vi.fn() }));

/** What the API really does: without a status it lists only the queue. */
describe("statuses asked by name (#524, #525)", () => {
  const asked = () =>
    vi.mocked(userFetch).mock.calls.map(([path, options]) => ({
      path,
      query: (options as { query: Record<string, string | number | undefined> }).query,
    }));
  const statuses = (path: string, param = "status") =>
    asked()
      .filter((c) => c.path === path)
      .map((c) => c.query[param]);

  beforeEach(() => {
    vi.mocked(userFetch)
      .mockReset()
      .mockResolvedValue({ content: [], page: 0, size: 50, totalElements: 0, totalPages: 0 });
  });

  it("asks for live, returned and deactivated products, one status or all of them", async () => {
    await httpAdminApi.products({ status: "APPROVED", q: "üzük", page: 2 });
    expect(asked()).toEqual([
      { path: "/admin/products", query: { status: "APPROVED", q: "üzük", page: 2, size: 50 } },
    ]);
    await httpAdminApi.products({ status: "ALL" });
    expect(statuses("/admin/products")[1]).toBe("IN_REVIEW,APPROVED,RETURNED,INACTIVE");
  });

  it("asks for reviewed documents and rejected sellers", async () => {
    await httpAdminApi.verifications();
    expect(statuses("/admin/documents")).toEqual([
      "PENDING",
      "CHANGES_REQUESTED",
      "REJECTED",
      "VERIFIED",
    ]);
    expect(statuses("/admin/stores", "sellerStatus")).toEqual(["PENDING", "REJECTED", "VERIFIED"]);
  });

  it("asks for closed complaints and reads every page of a status", async () => {
    vi.mocked(userFetch).mockResolvedValue({ content: [], totalElements: 101 });
    await httpAdminApi.reports();
    expect(statuses("/admin/reports").sort()).toEqual([
      "DISMISSED",
      "DISMISSED",
      "OPEN",
      "OPEN",
      "RESOLVED",
      "RESOLVED",
    ]);
  });

  it("sends search, filter and page of users, audit and synonyms (#532)", async () => {
    await httpAdminApi.users({ role: "MERCHANT", q: "u101@example.com" });
    await httpAdminApi.audit({ target: "PRICE", page: 3 });
    await httpAdminApi.synonyms({ q: "sırğa" });
    expect(asked().map((c) => c.query)).toEqual([
      { role: "MERCHANT", q: "u101@example.com", page: 0, size: 50 },
      { targetType: "PRICE", q: undefined, page: 3, size: 50 },
      { q: "sırğa", page: 0, size: 50 },
    ]);
  });
});

describe("admin API mapping", () => {
  it("makes every uploaded document its own request, with its product", () => {
    const document = {
      id: "0b6c3c1e-8a4e-4c55-9a43-1c0e6b0d2f11",
      storeId: 4,
      storeName: "Store",
      productId: 12,
      productName: "Ring",
      checkKind: "EXPERTISE",
      kind: "LAB_REPORT",
      fileName: "report.pdf",
      status: "CHANGES_REQUESTED",
      rejectReason: "UNREADABLE",
      reviewNote: "Scan again",
      createdAt: "2026-11-09T10:00:00Z",
    } as const;
    const row = toVerification(document);
    expect(row.id).toBe("0b6c3c1e-8a4e-4c55-9a43-1c0e6b0d2f11");
    expect(row.check).toBe("expertise");
    expect(row.product).toEqual({ id: 12, name: "Ring" });
    // The VOEN belongs to the store documents: this row says nothing about it, not even "none" (#638).
    expect(row.taxId).toBeUndefined();
    expect(toVerification({ ...document, checkKind: "DOCUMENTS" }).taxId).toBeNull();
    // #479: only a waiting document sent before the change says that the number changed.
    const changedAt = (d: Partial<typeof document>, taxIdChangedAt: string) =>
      toVerification({
        ...document,
        checkKind: "DOCUMENTS",
        status: "PENDING",
        ...d,
        taxIdChangedAt,
      }).taxIdChangedAt;
    expect(changedAt({}, "2999-01-01T00:00:00Z")).toBe("2999-01-01T00:00:00Z");
    expect(changedAt({}, "2000-01-01T00:00:00Z")).toBeUndefined();
    expect(changedAt({ status: "CHANGES_REQUESTED" }, "2999-01-01T00:00:00Z")).toBeUndefined();
    expect(row.documents).toEqual([
      { id: row.id, kind: "LAB_REPORT", fileName: "report.pdf", pages: null },
    ]);
    // A returned document waits for a new upload: no decision buttons on it.
    expect(row.status).toBe("REJECTED");
    expect(CHECK_ACTIONS[row.status]).toEqual([]);
  });

  it("offers decisions only while a document is pending", () => {
    expect(CHECK_OF.PENDING).toBe("PENDING");
    expect(nextStatus("check", "PENDING", "reject")).toBe("REJECTED");
    expect(nextStatus("check", "VERIFIED", "reject")).toBeNull();
  });

  it("shows the store's real product count and contact", () => {
    const backend = {
      id: 1,
      slug: "s",
      name: "S",
      city: "Bakı",
      status: "PENDING",
      statusNote: null,
      sellerStatus: "PENDING",
      taxId: "1234567890",
      ownerId: 5,
      ownerName: "Owner",
      ownerContact: null,
      ownerEmailVerified: false,
      passwordChangedAt: "2026-11-01T00:00:00Z",
      createdAt: "2026-11-01T00:00:00Z",
      productCount: 0,
      plan: "FREE",
      planEndsOn: "2026-12-01",
      planRequestedAt: null,
    } as const;
    const store = toAdminStore(backend);
    expect(store).toMatchObject({ plan: "FREE", planEndsOn: "2026-12-01", planRequestedAt: null });
    expect(store.productCount).toBe(0);
    expect(store.phone).toBe("");
    const check = toSellerCheck({ ...backend, ownerContact: "+994501234567" });
    expect(check).toMatchObject({ id: "s1", check: "seller", status: "PENDING", documents: [] });
    expect(check.owner).toEqual({ name: "Owner", contact: "+994501234567", taxId: "1234567890" });
  });

  it("leaves unknown product fields empty instead of zero", () => {
    const item = toModerationItem({
      id: 3,
      slug: "p",
      name: "Üzük",
      names: null,
      storeId: 1,
      storeName: "S",
      status: "DRAFT",
      metal: null,
      reviewNote: null,
      submittedAt: null,
      publishedAt: null,
      priceFrom: null,
      finenessLabel: null,
      imageUrl: null,
    });
    expect(item).toMatchObject({
      priceFrom: null,
      fineness: null,
      imageUrl: null,
      submittedAt: "",
    });
    expect(item.name).toEqual({ az: "Üzük", en: "Üzük", ru: "Üzük" });
  });

  it("passes on whether any photo is AI-generated (#318)", () => {
    const base = {
      id: 4,
      slug: "q",
      name: "Sırğa",
      names: null,
      storeId: 1,
      storeName: "S",
      status: "IN_REVIEW",
      metal: null,
      reviewNote: null,
      submittedAt: null,
      publishedAt: null,
      priceFrom: null,
      finenessLabel: null,
      imageUrl: null,
    } as const;
    expect(toModerationItem({ ...base, hasAiImage: true }).hasAiImage).toBe(true);
    // An older API without the field: no badge.
    expect(toModerationItem(base).hasAiImage).toBe(false);
  });

  it("takes the first role and keeps a phone-only account", () => {
    const user = toAdminUser({
      id: 5,
      displayName: "Seller",
      email: null,
      phone: "+994501234567",
      roles: ["MERCHANT", "USER"],
      status: "ACTIVE",
      storeName: "S",
      createdAt: "2026-11-01T00:00:00Z",
    });
    expect(user).toMatchObject({ role: "MERCHANT", email: null, phone: "+994501234567" });
  });

  it("keeps the backend action code in the audit log", () => {
    const entry = toAuditEntry({
      id: 7,
      actorLabel: "admin@example.com",
      action: "DOCUMENT_APPROVED",
      targetType: "DOCUMENT",
      targetName: null,
      targetId: "abc",
      reason: null,
      createdAt: "2026-11-09T10:00:00Z",
    });
    expect(entry).toMatchObject({
      action: "DOCUMENT_APPROVED",
      target: "DOCUMENT",
      targetName: "abc",
    });
    expect(entry).not.toHaveProperty("taxId");
  });

  it("keeps the old and the new VOEN of a change (#479)", () => {
    const entry = toAuditEntry({
      id: 8,
      actorLabel: "seller@example.com",
      action: "STORE_TAX_ID_CHANGED",
      targetType: "STORE",
      targetName: "S",
      targetId: "4",
      reason: null,
      details: { from: null, to: "1234567802" },
      createdAt: "2026-12-20T10:00:00Z",
    });
    expect(entry.taxId).toEqual({ from: null, to: "1234567802" });
  });
});
