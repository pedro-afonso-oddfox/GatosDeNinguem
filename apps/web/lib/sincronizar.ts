"use client";
import type { VisitNoteInput, VolunteerCare } from "@gn/domain";

/**
 * The volunteer app keeps working when the gatil has no network: the last shift seen stays on the phone,
 * and doses, "não consigo" and comments made without network wait here and are sent as soon as it returns.
 * Everything else (joining shifts, taking requests) needs the network, because it depends on what others did.
 */
export type DoseRef = { medicationId: string; date: string; time: string };
export type Pending =
  | { id: string; kind: "dose"; label: string; at: string; payload: DoseRef & { givenAt: string } }
  | { id: string; kind: "cantGive"; label: string; at: string; payload: DoseRef & { comment: string } }
  | { id: string; kind: "note"; label: string; at: string; payload: VisitNoteInput };

/** A new item, before it gets its id and time. */
export type NewPending = Pending extends infer P ? (P extends Pending ? Omit<P, "id" | "at"> & { at?: string } : never) : never;

export type Snapshot = { care: VolunteerCare; savedAt: string };
export type SendResult = { ok: true } | { ok: false; offline?: boolean; message: string };
export type Sender = (p: Pending) => Promise<SendResult>;

const QUEUE_KEY = "gn-gatil-por-enviar";
const SNAPSHOT_KEY = "gn-gatil-ultimo";
export const SYNC_EVENT = "gn-gatil-sync";

function read<T>(key: string): T | null {
  try { const raw = localStorage.getItem(key); return raw ? (JSON.parse(raw) as T) : null; } catch { return null; }
}
function write(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage full or unavailable */ }
}

export function pendingList(): Pending[] {
  return read<Pending[]>(QUEUE_KEY) ?? [];
}

export function enqueue(item: NewPending): Pending {
  const full = { ...item, id: globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`, at: item.at ?? new Date().toISOString() } as Pending;
  write(QUEUE_KEY, [...pendingList(), full]);
  notify();
  return full;
}

export function saveSnapshot(care: VolunteerCare, now = new Date()) {
  write(SNAPSHOT_KEY, { care, savedAt: now.toISOString() } satisfies Snapshot);
}
export function readSnapshot(): Snapshot | null {
  return read<Snapshot>(SNAPSHOT_KEY);
}

/** On sign-out: nothing of this person's shift stays on a shared phone. */
export function forgetGatil() {
  try { localStorage.removeItem(SNAPSHOT_KEY); localStorage.removeItem(QUEUE_KEY); } catch { /* ignore */ }
}

/** Shows what is waiting as already done, so nobody on this phone gives the same dose twice. */
export function withPending(care: VolunteerCare, queue = pendingList()): VolunteerCare {
  const doses = queue.filter((p): p is Extract<Pending, { kind: "dose" }> => p.kind === "dose" && p.payload.date === care.today);
  if (doses.length === 0) return care;
  const mark = (items: VolunteerCare["during"]) => items.map((r) => {
    if (r.given) return r;
    const p = doses.find((d) => d.payload.medicationId === r.medication.id && d.payload.time === r.time);
    return p ? { ...r, given: { id: PENDING_DOSE, medicationId: r.medication.id, catId: r.medication.catId, date: p.payload.date, time: p.payload.time, givenAt: p.payload.givenAt, by: { name: care.me ?? "Eu" } } } : r;
  });
  return { ...care, during: mark(care.during), rest: mark(care.rest) };
}
/** The id of a dose marked on this phone that the others cannot see yet. */
export const PENDING_DOSE = "por-enviar";

let flushing: Promise<{ sent: number; failed: { label: string; message: string }[] }> | null = null;

/**
 * Sends what is waiting, oldest first. Stops at the first network failure (the rest waits for next time);
 * an answer from the server that refuses one (e.g. someone else already gave that dose) drops it and is reported.
 */
export function flush(send: Sender) {
  flushing ??= (async () => {
    let sent = 0;
    const failed: { label: string; message: string }[] = [];
    for (const item of pendingList()) {
      const r = await send(item);
      if (!r.ok && r.offline) break;
      write(QUEUE_KEY, pendingList().filter((p) => p.id !== item.id));
      if (r.ok) sent += 1;
      else failed.push({ label: item.label, message: r.message });
    }
    if (sent > 0 || failed.length > 0) notify();
    return { sent, failed };
  })().finally(() => { flushing = null; });
  return flushing;
}

function notify() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(SYNC_EVENT));
}
