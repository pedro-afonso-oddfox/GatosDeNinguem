import { beforeEach, describe, expect, it, vi } from "vitest";
import type { VolunteerCare } from "@gn/domain";
import { enqueue, flush, forgetGatil, PENDING_DOSE, pendingList, readSnapshot, saveSnapshot, withPending, type Sender } from "./sincronizar";

const dose = { medicationId: "med-1", date: "2026-12-20", time: "08:00" };
const item = (time: string, given?: object) => ({ medication: { id: "med-1", catId: "cat-1" }, time, given }) as unknown as VolunteerCare["during"][number];
const care = { today: "2026-12-20", me: "Ana", during: [item("08:00"), item("20:00")], rest: [] } as unknown as VolunteerCare;

describe("volunteer app without network", () => {
  beforeEach(() => localStorage.clear());

  it("shows a dose marked without network as given, so nobody on this phone gives it twice", () => {
    enqueue({ kind: "dose", label: "dose", payload: { ...dose, givenAt: "2026-12-20T08:03:00.000Z" } });
    const shown = withPending(care);
    expect(shown.during[0]!.given).toMatchObject({ id: PENDING_DOSE, givenAt: "2026-12-20T08:03:00.000Z", by: { name: "Ana" } });
    expect(shown.during[1]!.given).toBeUndefined();
  });

  it("sends what waited, oldest first, once the network is back", async () => {
    enqueue({ kind: "dose", label: "dose", payload: { ...dose, givenAt: "2026-12-20T08:03:00.000Z" } });
    enqueue({ kind: "note", label: "comentário", payload: { catId: "cat-1", text: "Comeu bem" } as never });
    const send = vi.fn<Sender>(async () => ({ ok: true }));
    expect(await flush(send)).toEqual({ sent: 2, failed: [] });
    expect(send.mock.calls.map(([p]) => p.kind)).toEqual(["dose", "note"]);
    expect(pendingList()).toEqual([]);
  });

  it("keeps everything while there is still no network", async () => {
    enqueue({ kind: "dose", label: "dose", payload: { ...dose, givenAt: "2026-12-20T08:03:00.000Z" } });
    expect(await flush(async () => ({ ok: false, offline: true, message: "Sem ligação" }))).toEqual({ sent: 0, failed: [] });
    expect(pendingList()).toHaveLength(1);
  });

  it("reports and drops what the server refuses, e.g. a dose someone else gave meanwhile", async () => {
    enqueue({ kind: "dose", label: "dose marcada como dada", payload: { ...dose, givenAt: "2026-12-20T08:03:00.000Z" } });
    const r = await flush(async () => ({ ok: false, message: "Esta dose já foi dada por Rui às 08:01. Não dê outra vez." }));
    expect(r.failed).toEqual([{ label: "dose marcada como dada", message: "Esta dose já foi dada por Rui às 08:01. Não dê outra vez." }]);
    expect(pendingList()).toEqual([]);
  });

  it("forgets the saved shift and the queue on sign-out", () => {
    saveSnapshot(care, new Date("2026-12-20T07:00:00.000Z"));
    enqueue({ kind: "dose", label: "dose", payload: { ...dose, givenAt: "2026-12-20T08:03:00.000Z" } });
    expect(readSnapshot()?.savedAt).toBe("2026-12-20T07:00:00.000Z");
    forgetGatil();
    expect(readSnapshot()).toBeNull();
    expect(pendingList()).toEqual([]);
  });
});
