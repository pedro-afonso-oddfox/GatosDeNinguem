import { afterEach, describe, expect, it, vi } from "vitest";
import { savingData, whileVisible } from "./poupanca";

const setConnection = (c: object | undefined) => Object.defineProperty(navigator, "connection", { value: c, configurable: true });
let hidden = false;
Object.defineProperty(document, "visibilityState", { get: () => (hidden ? "hidden" : "visible"), configurable: true });
const show = (visible: boolean) => { hidden = !visible; document.dispatchEvent(new Event("visibilitychange")); };

afterEach(() => { setConnection(undefined); vi.useRealTimers(); show(true); });

describe("savingData", () => {
  it("is on when the phone saves data or the connection is 2G", () => {
    expect(savingData()).toBe(false);
    setConnection({ saveData: true });
    expect(savingData()).toBe(true);
    setConnection({ effectiveType: "slow-2g" });
    expect(savingData()).toBe(true);
    setConnection({ effectiveType: "4g" });
    expect(savingData()).toBe(false);
  });
});

describe("whileVisible", () => {
  it("refreshes only while the page is on screen, and catches up on coming back", () => {
    vi.useFakeTimers();
    const refresh = vi.fn();
    const stop = whileVisible(refresh, 60_000);
    vi.advanceTimersByTime(60_000);
    expect(refresh).toHaveBeenCalledTimes(1);
    show(false);
    vi.advanceTimersByTime(10 * 60_000);
    expect(refresh).toHaveBeenCalledTimes(1);
    show(true);
    expect(refresh).toHaveBeenCalledTimes(2);
    stop();
    vi.advanceTimersByTime(10 * 60_000);
    expect(refresh).toHaveBeenCalledTimes(2);
  });
});
