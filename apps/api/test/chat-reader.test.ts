import { describe, expect, it } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import { claudeChatReader } from "../src/whatsapp/chat-reader";

const request = {
  today: "2026-12-20",
  messages: [
    { key: "0123456789abcdef", date: "2026-12-20", time: "09:15", author: "Pessoa 1", text: "Bom dia!", photos: 0 },
    { key: "fedcba9876543210", date: "2026-12-20", time: "09:20", author: "Pessoa 2", text: "O Simba tem consulta amanhã às 15h", photos: 2 },
  ],
};
const ctx = { cats: [{ name: "Simba", status: "Para adoção", area: "Caramelo" }], stock: [{ name: "Areia aglomerante", unit: "sacos" }] };

function fakeClient(answer: unknown, stop = "end_turn") {
  const calls: Record<string, unknown>[] = [];
  const client = { beta: { messages: { parse: async (params: Record<string, unknown>) => { calls.push(params); return { stop_reason: stop, parsed_output: answer }; } } } };
  return { client: client as unknown as Anthropic, calls };
}

describe("reading WhatsApp messages with Claude", () => {
  it("sends numbered messages with the cats and stock, asks for structured output, and links each item to its message", async () => {
    const { client, calls } = fakeClient({ items: [{ message: 2, kind: "consulta", why: "Consulta do Simba amanhã às 15h.", cat: "Simba", date: "2026-12-21", time: "15:00" }, { message: 9, kind: "nota", why: "?", cat: null }] });
    const items = await claudeChatReader("chave", { client }).read(request, ctx);
    expect(items).toEqual([{ key: "fedcba9876543210", kind: "consulta", why: "Consulta do Simba amanhã às 15h.", cat: "Simba", date: "2026-12-21", time: "15:00" }]);

    const params = calls[0]!;
    expect(params.model).toBe("claude-opus-5-5");
    expect(params.fallbacks).toBe("default");
    const user = (params.messages as { content: string }[])[0]!.content;
    expect(user).toContain("Hoje é 2026-12-20.");
    expect(user).toContain("#2 | 2026-12-20 09:20 | Pessoa 2 | [2 fotos]\nO Simba tem consulta amanhã às 15h");
    const system = JSON.stringify(params.system);
    expect(system).toContain("- Simba (Para adoção, Caramelo)");
    expect(system).toContain("- Areia aglomerante (sacos)");
    const format = (params.output_config as { format: { type: string; schema: { properties: Record<string, unknown> } } }).format;
    expect(format.type).toBe("json_schema");
    expect(Object.keys(format.schema.properties)).toEqual(["items"]);
  });

  it("fails clearly when the model declines or gives no answer, so the page falls back to the word search", async () => {
    await expect(claudeChatReader("k", { client: fakeClient(null, "refusal").client }).read(request, ctx)).rejects.toThrow("recusou");
    await expect(claudeChatReader("k", { client: fakeClient(null).client }).read(request, ctx)).rejects.toThrow("resposta válida");
  });
});
