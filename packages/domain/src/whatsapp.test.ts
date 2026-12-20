import { describe, expect, it } from "vitest";
import { chatNoteText, finishingKeys, mergeChatLedger, newMessages, parseWhatsAppChat, proposeUpdates } from "./whatsapp";

const ANDROID = `20/12/2026, 08:58 - As mensagens e as chamadas estão encriptadas ponto a ponto.
20/12/2026, 09:15 - Maria Silva: A Estrela vomitou duas vezes
e não quer comer
20/12/2026, 09:16 - Maria Silva: IMG-20261220-WA0003.jpg (ficheiro anexado)
20/12/2026, 09:20 - João: Acabou a areia 😩
20/12/2026, 09:21 - +351 912 345 678: Ganhe 500€ por dia! https://spam.example
20/12/2026, 09:30 - Ana: Mudei o Simba para o Caramelo, jaula 2
20/12/2026, 09:31 - Ana: <Multimédia omitida>
20/12/2026, 09:40 - Ana: Bom dia a todos!`;

const IPHONE = `[20/12/2026, 09:15:44] Maria Silva: A Estrela vomitou duas vezes
e não quer comer
\u200e[20/12/2026, 09:16:02] Maria Silva: \u200e<anexado: 00000012-PHOTO-2026-12-20-09-16-02.jpg>
[21/12/2026, 10:00:00] João: Já dei o antibiótico ao Simba`;

const ctx = {
  cats: [{ id: "c1", name: "Estrela" }, { id: "c2", name: "Simba" }],
  stock: [{ id: "s1", name: "Areia aglomerante", minimum: 6 }, { id: "s2", name: "Lixívia", minimum: 5 }],
};

describe("reading a WhatsApp export", () => {
  it("reads Android exports: multi-line messages, photos, and leaves out system lines and omitted media", () => {
    const m = parseWhatsAppChat(ANDROID);
    expect(m.map((x) => x.author)).toEqual(["Maria Silva", "Maria Silva", "João", "+351 912 345 678", "Ana", "Ana"]);
    expect(m[0]).toMatchObject({ date: "2026-12-20", time: "09:15", text: "A Estrela vomitou duas vezes\ne não quer comer" });
    expect(m[1]).toMatchObject({ text: "", attachments: ["IMG-20261220-WA0003.jpg"] });
  });

  it("reads iPhone exports, and the same message has the same fingerprint whichever phone exported it", () => {
    const ios = parseWhatsAppChat(IPHONE);
    expect(ios[1]!.attachments).toEqual(["00000012-PHOTO-2026-12-20-09-16-02.jpg"]);
    expect(ios[0]!.key).toBe(parseWhatsAppChat(ANDROID)[0]!.key);
  });
});

describe("what the messages could change", () => {
  it("proposes a comment for a sick cat, a move, and a stock count, and ignores spam and small talk", () => {
    const p = proposeUpdates(parseWhatsAppChat(ANDROID), ctx);
    expect(p.map((x) => [x.kind, x.catName ?? x.stockName])).toEqual([["nota", "Estrela"], ["stock", "Areia aglomerante"], ["local", "Simba"]]);
    expect(p[0]).toMatchObject({ urgency: "importante" });
    expect(p[1]).toMatchObject({ count: 0 });
    expect(p[2]).toMatchObject({ area: "caramelo", inCage: true });
  });

  it("never marks anything urgent by itself, and can keep only people on the team", () => {
    const msgs = parseWhatsAppChat("20/12/2026, 09:15 - Rui: Urgente! A Estrela está muito mal\n20/12/2026, 09:16 - Maria: A Estrela comeu tudo");
    const all = proposeUpdates(msgs, ctx);
    expect(all.map((x) => x.urgency)).toEqual(["importante", "normal"]);
    expect(proposeUpdates(msgs, { ...ctx, team: ["Maria Silva"], onlyTeam: true }).map((x) => x.message.author)).toEqual(["Maria"]);
  });

  it("writes who said it and when into the comment", () => {
    expect(chatNoteText({ author: "Maria", date: "2026-12-20", time: "09:15", text: "Vomitou" })).toBe("Vomitou\n— Maria, no WhatsApp (20/12 09:15)");
  });
});

describe("importing the same, growing conversation again", () => {
  it("tells what was already imported from what is new", () => {
    const first = parseWhatsAppChat(ANDROID);
    const done = finishingKeys(first);
    const ledger = mergeChatLedger({ keys: [] }, done, new Date("2026-12-20T10:00:00Z"), "Pedro");
    expect(ledger).toMatchObject({ upTo: "2026-12-20T09:40", lastImportBy: "Pedro" });
    const later = parseWhatsAppChat(`${ANDROID}\n20/12/2026, 09:40 - João: A Lixívia está quase no fim\n20/12/2026, 11:00 - Ana: A Estrela já comeu`);
    const { fresh, repeated } = newMessages(later, ledger);
    expect(repeated).toBe(first.length);
    expect(fresh.map((m) => m.text)).toEqual(["A Lixívia está quase no fim", "A Estrela já comeu"]);
  });

  it("never moves the last import back", () => {
    const l = mergeChatLedger({ keys: ["aaaaaaaaaaaaaaaa"], upTo: "2026-12-20T09:40" }, { keys: ["bbbbbbbbbbbbbbbb"], upTo: "2026-12-01T00:00" }, new Date(), "Ana");
    expect(l.upTo).toBe("2026-12-20T09:40");
    expect(l.keys).toEqual(["aaaaaaaaaaaaaaaa", "bbbbbbbbbbbbbbbb"]);
  });
});
