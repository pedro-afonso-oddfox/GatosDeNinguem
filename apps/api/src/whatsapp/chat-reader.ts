import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import * as z from "zod/v4";
import { proposalKinds, type AiChatItem, type ChatReadRequest } from "@gn/domain";

/** What the AI needs to know about the gatil to put each message in the right place. */
export type ChatReaderContext = {
  cats: { name: string; status: string; area?: string }[];
  stock: { name: string; unit: string }[];
};

/**
 * Reads the team's WhatsApp messages and proposes records (care notes, vet appointments, treatments, moves, stock,
 * adoptions, shifts, new cats, help requests). It only proposes: a gestor confirms each one in the management app.
 */
export type ChatReader = {
  /** Shown in the management app: who reads the conversation. */
  name: string;
  read(request: ChatReadRequest, ctx: ChatReaderContext): Promise<AiChatItem[]>;
};

const nullable = <T extends z.ZodType>(t: T) => t.nullable();

/** The answer's shape. Every field is always present (null when the message does not say), which suits structured outputs. */
const itemSchema = z.object({
  message: z.number().int().describe("Número da mensagem (#) de onde vem"),
  kind: z.enum(proposalKinds),
  why: z.string().describe("Em português de Portugal, frase curta e simples (máx. 12 palavras) a dizer o que se propõe"),
  cat: nullable(z.string()).describe("Nome do gato exatamente como na lista; em gato-novo, o nome do gato novo"),
  urgency: nullable(z.enum(["normal", "importante", "urgente"])),
  area: nullable(z.enum(["paquito", "caramelo", "carlota", "colonia", "fora"])),
  inCage: nullable(z.boolean()),
  stockItem: nullable(z.string()).describe("Nome do artigo exatamente como na lista do stock"),
  count: nullable(z.number()).describe("Quanto há agora, só se a mensagem disser um número (0 se acabou)"),
  date: nullable(z.string()).describe("AAAA-MM-DD"),
  time: nullable(z.string()).describe("HH:MM, 24 horas; em pedido-ajuda, quando são precisas pessoas, em texto livre"),
  endTime: nullable(z.string()).describe("HH:MM"),
  clinic: nullable(z.string()).describe("Clínica ou veterinário; em turno, o local"),
  reason: nullable(z.string()),
  medicine: nullable(z.string()),
  dose: nullable(z.string()).describe("Como escrito: \"1/2 comprimido\", \"0,3 ml\""),
  times: nullable(z.array(z.string())).describe("Horas das tomas, HH:MM"),
  days: nullable(z.number().int()).describe("Durante quantos dias"),
  withFood: nullable(z.boolean()),
  instructions: nullable(z.string()),
  adoptionStatus: nullable(z.enum(["para-adocao", "reservado", "adotado"])),
  shiftType: nullable(z.enum(["limpeza", "transporte-vet", "evento", "outro"])),
  people: nullable(z.number().int()).describe("Quantas pessoas são precisas no turno"),
  title: nullable(z.string()),
  summary: nullable(z.string()),
  needs: nullable(z.string()),
  appealKind: nullable(z.enum(["emergencia-veterinaria", "falta-recursos", "voluntarios-limpeza"])),
  sex: nullable(z.enum(["macho", "femea"])),
  ageYears: nullable(z.number()),
});
const answerSchema = z.object({ items: z.array(itemSchema) });

const INSTRUCTIONS = `You help Gatos de Ninguém, a small cat rescue association in Viana do Castelo, Portugal, keep its management app up to date from the volunteers' WhatsApp group. The volunteers write in European Portuguese, informally, often in their 60s and 70s, with typos, abbreviations and emojis.

The shelter (gatil) has four spaces: the containers Paquito, Caramelo and Carlota (each with loose cats and cages for sick or medicated cats) and the Colónia (outdoor colony). "fora" means the cat is out of the gatil (at the vet, at a foster home, etc.).

You receive numbered messages (#) with date, time, a pseudonymous author and the text. Read them in order, as a conversation: a later message may complete or correct an earlier one, and short replies ("já está", "eu levo") refer to what came before. For each thing that should be recorded in the management app, return one item, linked to the message that best states it. One message can give several items (e.g. two cats, or a vet visit plus a new treatment). Most messages give none.

Kinds of item:
- nota: something about a specific cat's health, behaviour, food or care that the team should keep in the cat's file (vomiting, not eating, better, a vet visit result without a new treatment, someone interested in adopting the cat). urgency: "importante" when the cat seems unwell or needs attention soon, "urgente" only for a real emergency, otherwise "normal".
- local: a cat was moved to another space (area), or into/out of a cage (inCage).
- stock: the gatil is running out of, ran out of, or received something on the stock list. stockItem must be one of the listed articles. count only if a quantity is stated (0 when it ran out), else null.
- consulta: a vet appointment that was booked or happened: date, time, clinic, reason. Resolve relative dates ("amanhã", "quinta", "dia 3") from the message's own date.
- medicacao: a treatment to give: medicine, dose, times of day (HH:MM, e.g. "de 12 em 12 horas" is 08:00 and 20:00; "de manhã" 09:00; "à noite" 21:00), how many days, with food or not, extra instructions. date = first day. A dose that was just given ("já dei o antibiótico") is NOT a new treatment: use nota only if something noteworthy happened.
- adocao: a listed cat was reserved by a family (reservado), went home (adotado) or is back up for adoption (para-adocao).
- turno: a shift or task people should sign up for (cleaning the gatil, taking a cat to the vet, an event): date, time, endTime, people needed, place (in clinic), title. Not someone simply saying they did their shift.
- gato-novo: a cat that is NOT on the list arrived at or was taken in by the association (rescued, found, surrendered). cat = its name if it has one, plus sex, ageYears and a short summary if known.
- pedido-ajuda: the association needs to ask the public for help: an expensive vet emergency (emergencia-veterinaria), lack of food/litter/medicine/money (falta-recursos), or volunteers for cleaning (voluntarios-limpeza). title (short), summary (one or two sentences for the public, in Portuguese), needs, and in time when people are needed.

Rules:
- cat must be exactly a name from the cat list (same spelling as listed), except for gato-novo. If you cannot tell which listed cat a message is about, use null.
- Never invent facts: use null for anything the messages do not say.
- Ignore spam, chain messages, advertising, jokes, greetings, links without context, politics, and talk about cats that are not the association's.
- Do not record the same fact twice: when several messages repeat it, use the clearest one.
- why: plain European Portuguese, at most 12 words, as you would say it to an older volunteer (e.g. "A Estrela vomitou e não come.", "Consulta do Simba na quinta às 15h.").`;

function contextText(ctx: ChatReaderContext) {
  const cats = ctx.cats.map((c) => `- ${c.name} (${c.status}${c.area ? `, ${c.area}` : ""})`).join("\n") || "(nenhum)";
  const stock = ctx.stock.map((s) => `- ${s.name} (${s.unit})`).join("\n") || "(nenhum)";
  return `Gatos na lista:\n${cats}\n\nArtigos do stock:\n${stock}`;
}

function messagesText(request: ChatReadRequest) {
  const lines = request.messages.map((m, i) => `#${i + 1} | ${m.date} ${m.time} | ${m.author}${m.photos ? ` | [${m.photos === 1 ? "1 foto" : `${m.photos} fotos`}]` : ""}\n${m.text}`);
  return `Hoje é ${request.today}.\n\nMensagens novas do grupo:\n\n${lines.join("\n\n")}`;
}

/** Claude (Anthropic) with structured output: the answer always has the shape above. */
export function claudeChatReader(apiKey: string, options: { model?: string; client?: Anthropic } = {}): ChatReader {
  const client = options.client ?? new Anthropic({ apiKey, timeout: 170_000, maxRetries: 2 });
  const model = options.model ?? "claude-opus-5-5";
  return {
    name: "Claude (Anthropic)",
    async read(request, ctx) {
      const response = await client.beta.messages.parse({
        model,
        max_tokens: 16000,
        // If the model declines a message, another model answers in the same call instead of failing the import.
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        thinking: { type: "adaptive" },
        output_config: { effort: "medium", format: betaZodOutputFormat(answerSchema) },
        // The instructions and the list of cats stay the same for every part of one import: cached.
        system: [
          { type: "text", text: INSTRUCTIONS },
          { type: "text", text: contextText(ctx), cache_control: { type: "ephemeral" } },
        ],
        messages: [{ role: "user", content: messagesText(request) }],
      });
      if (response.stop_reason === "refusal") throw new Error("A IA recusou ler estas mensagens.");
      if (response.stop_reason === "max_tokens") throw new Error("Demasiadas mensagens de uma vez para a IA.");
      const answer = response.parsed_output;
      if (!answer) throw new Error("A IA não devolveu uma resposta válida.");
      return answer.items.flatMap((item) => {
        const m = request.messages[item.message - 1];
        if (!m) return [];
        const { message: _n, ...rest } = item;
        return [{ ...rest, key: m.key }];
      });
    },
  };
}
