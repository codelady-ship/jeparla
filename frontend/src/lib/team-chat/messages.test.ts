import { describe, expect, it } from "vitest";
import type { TeamMessage } from "@/types/team-chat";
import { merge, seenUpTo, stoppedAt } from "./messages";

const m = (seq: number, from: TeamMessage["from"], text = `${seq}`): TeamMessage => ({
  seq,
  id: `id-${seq}`,
  at: "2026-12-28T08:00:00Z",
  from,
  text,
  product: null,
});

describe("team chat messages", () => {
  it("joins pages in order and keeps a message that came twice once", () => {
    const all = merge(
      [m(3, "TEAM"), m(5, "WRITER")],
      [m(1, "WRITER"), m(5, "WRITER"), m(9, "TEAM")],
    );
    expect(all.map((x) => x.seq)).toEqual([1, 3, 5, 9]);
  });

  it("counts as read only when every unread answer is shown", () => {
    const shown = [m(7, "WRITER"), m(8, "TEAM")];
    expect(seenUpTo(shown, 1)).toBe(8);
    expect(seenUpTo(shown, 2)).toBe(0);
    expect(seenUpTo([m(3, "TEAM"), ...shown], 2)).toBe(8);
    expect(seenUpTo([], 0)).toBe(0);
  });

  it("says where it stopped", () => {
    expect(stoppedAt([])).toBeNull();
    expect(stoppedAt([m(1, "WRITER"), m(2, "TEAM")])).toMatchObject({
      mine: { seq: 1 },
      team: { seq: 2 },
      waits: false,
    });
    expect(stoppedAt([m(2, "TEAM"), m(3, "WRITER")])).toMatchObject({ waits: true });
    expect(stoppedAt([m(3, "WRITER")])).toMatchObject({ team: null, waits: true });
  });
});
