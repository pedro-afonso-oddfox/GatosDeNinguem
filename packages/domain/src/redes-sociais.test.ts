import { describe, expect, it } from "vitest";
import { afterRun, nextRepeat, type Promotion } from "./promocao";
import { defaultSocialRules, lastShownBy, nextAtHour, nextSlot, pickCat, withDefaultRules } from "./redes-sociais";

const rule = { on: true, startsOn: "2026-11-01", hour: "18:00", everyDays: 1 };

describe("nextSlot", () => {
  it("is the next time of day, in Lisbon time across the clock change", () => {
    expect(nextSlot(rule, new Date("2026-11-02T10:00:00Z"))).toBe("2026-11-02T18:00:00.000Z");
    expect(nextSlot(rule, new Date("2026-11-02T18:00:00Z"))).toBe("2026-11-03T18:00:00.000Z");
    // Summer time: 18:00 in Lisbon is 17:00 UTC.
    expect(nextSlot({ ...rule, startsOn: "2026-06-01" }, new Date("2026-07-10T08:00:00Z"))).toBe("2026-07-10T17:00:00.000Z");
  });

  it("keeps the rhythm from the start day, and waits for it", () => {
    expect(nextSlot({ ...rule, everyDays: 7 }, new Date("2026-11-09T19:00:00Z"))).toBe("2026-11-15T18:00:00.000Z");
    expect(nextSlot({ ...rule, startsOn: "2026-12-01" }, new Date("2026-11-02T10:00:00Z"))).toBe("2026-12-01T18:00:00.000Z");
    expect(nextSlot({ ...rule, on: false }, new Date())).toBeUndefined();
    expect(nextSlot({ ...rule, everyDays: 0 }, new Date())).toBeUndefined();
  });

  it("nextAtHour is today if still in time, else tomorrow", () => {
    expect(nextAtHour({ startsOn: "2026-11-01", hour: "12:00" }, new Date("2026-11-02T10:00:00Z"))).toBe("2026-11-02T12:00:00.000Z");
    expect(nextAtHour({ startsOn: "2026-11-01", hour: "12:00" }, new Date("2026-11-02T13:00:00Z"))).toBe("2026-11-03T12:00:00.000Z");
  });
});

describe("pickCat", () => {
  const cats = [
    { id: "a", name: "A", status: "para-adocao" as const, listedAt: "2026-01-01T00:00:00Z" },
    { id: "b", name: "B", status: "para-adocao" as const, listedAt: "2025-01-01T00:00:00Z" },
    { id: "c", name: "C", status: "a-recuperar" as const },
    { id: "d", name: "D", status: "adotado" as const },
  ];
  it("shows each cat once, the longest waiting first, before repeating", () => {
    const shown = new Map<string, string>();
    const order: string[] = [];
    for (let i = 0; i < 4; i++) {
      const cat = pickCat(cats, shown)!;
      order.push(cat.id);
      shown.set(cat.id, `2026-11-0${i + 1}T18:00:00Z`);
    }
    expect(order).toEqual(["b", "a", "c", "b"]);
  });

  it("counts what was shown, not what was cancelled", () => {
    const m = lastShownBy([
      { source: "gato-do-dia", catId: "a", scheduledFor: "2026-11-01", status: "publicada" },
      { source: "gato-do-dia", catId: "b", scheduledFor: "2026-11-02", status: "cancelada" },
      { source: "gato-novo", catId: "c", scheduledFor: "2026-11-02", status: "publicada" },
    ], "gato-do-dia");
    expect([...m.keys()]).toEqual(["a"]);
  });
});

describe("repeats", () => {
  const p = { scheduledFor: "2026-11-05T15:00:00.000Z", repeatEveryDays: 3, until: "2026-11-12T15:00:00.000Z", timesPublished: 1 } as Promotion;
  it("come back every N days until the end, skipping days the server missed", () => {
    expect(nextRepeat(p, new Date("2026-11-05T15:01:00Z"))).toBe("2026-11-08T15:00:00.000Z");
    expect(nextRepeat(p, new Date("2026-11-08T16:00:00Z"))).toBe("2026-11-11T15:00:00.000Z");
    expect(nextRepeat({ ...p, scheduledFor: "2026-11-11T15:00:00.000Z" }, new Date("2026-11-11T15:01:00Z"))).toBeUndefined();
    expect(nextRepeat({ ...p, maxTimes: 1 }, new Date("2026-11-05T15:01:00Z"))).toBeUndefined();
  });

  it("send the email once and keep the rest for the next time", () => {
    const ok = { ok: true, at: "2026-11-05T15:00:00.000Z" };
    const done = afterRun({ ...p, timesPublished: 0, status: "a-publicar", channels: ["facebook-post", "email"], results: { "facebook-post": ok, email: ok } } as Promotion, new Date("2026-11-05T15:01:00Z"));
    expect(done).toMatchObject({ status: "aprovada", timesPublished: 1, scheduledFor: "2026-11-08T15:00:00.000Z", results: { email: ok } });
    const failed = afterRun({ ...done, results: { email: ok, "facebook-post": { ok: false, at: "x", error: "x" } } }, new Date());
    expect(failed.status).toBe("com-erros");
  });
});

it("fills in triggers added after the rules were saved", () => {
  const rules = withDefaultRules({ "gato-do-dia": { hour: "09:00" } });
  expect(rules["gato-do-dia"].hour).toBe("09:00");
  expect(rules["a-espera"]).toEqual(defaultSocialRules["a-espera"]);
});
