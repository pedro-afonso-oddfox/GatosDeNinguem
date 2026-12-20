import { z } from "zod";
import { shelterAreaLabel, type NoteUrgency, type ShelterArea } from "./cuidados";

/**
 * Bringing what the team says in its WhatsApp group into the management app.
 *
 * WhatsApp lets no app read a group, but any member can export the conversation ("Exportar conversa"), as a .txt
 * (or a .zip with the photos). This reads that file, keeps only messages about the cats, their health and the
 * stock (the rest, spam included, is left out), and proposes updates a gestor confirms one by one.
 *
 * The group's conversation only grows, so the same messages come back every time it is exported. Each message has a
 * fingerprint (day, minute and text: not the author, whose name depends on the phone that exported it), and the API
 * keeps the fingerprints already dealt with and the last moment imported.
 */

export type ChatMessage = {
  /** Local time as written in the export: "2026-12-20". */
  date: string;
  /** "09:15" (seconds dropped, so Android and iPhone exports match). */
  time: string;
  author: string;
  text: string;
  /** File names of photos sent with it, when the export includes media. */
  attachments: string[];
  /** Same day, minute and text = same message, whichever phone exported it. */
  key: string;
};

/** "2026-12-20T09:15": sorts like time. */
export const messageMoment = (m: Pick<ChatMessage, "date" | "time">) => `${m.date}T${m.time}`;

// Android: "20/12/2026, 09:15 - Maria: olá"  ·  "20/12/26 09:15 - Maria: olá"
const ANDROID = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4}),? (\d{1,2}):(\d{2})(?::\d{2})?(?:\s?[ap]\.?\s?m\.?)? [-–] ([^:]+?): ([\s\S]*)$/i;
// iPhone: "[20/12/2026, 09:15:02] Maria: olá"
const IPHONE = /^\[(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4}),? (\d{1,2}):(\d{2})(?::\d{2})?(?:\s?[ap]\.?\s?m\.?)?\] ([^:]+?): ([\s\S]*)$/i;
// A line that starts a new entry but has no author (someone joined, encryption notice...).
const SYSTEM = /^\[?\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4},? \d{1,2}:\d{2}/;

const ATTACHED = [
  /^(.+?\.(?:jpe?g|png|webp|heic|gif)) \((?:ficheiro|arquivo) anexado\)$/i,
  /^(.+?\.(?:jpe?g|png|webp|heic|gif)) \(file attached\)$/i,
  /^<(?:anexado|attached): (.+?\.(?:jpe?g|png|webp|heic|gif))>$/i,
];
const NOISE = /^(<?(multim[eé]dia omitid[oa]|media omitted|imagem omitida|image omitted|ficheiro omitido|esta mensagem foi apagada|this message was deleted|mensagem apagada|null)>?)$/i;

const pad = (n: string | number) => String(n).padStart(2, "0");

/** Small, stable fingerprint (two FNV-1a passes), the same in the browser and on the server. */
export function fingerprint(text: string): string {
  let a = 0x811c9dc5, b = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x5bd1e995) >>> 0;
  }
  return a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0");
}

/** Lower case without accents or extra spaces, for comparing words. */
export const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

function messageKey(date: string, time: string, text: string) {
  return fingerprint(`${date}|${time}|${plain(text).slice(0, 300)}`);
}

/** Reads a WhatsApp export (Android or iPhone, Portuguese or English). Dates are read day first, as in Portugal. */
export function parseWhatsAppChat(file: string): ChatMessage[] {
  const out: ChatMessage[] = [];
  let current: (Omit<ChatMessage, "key"> & { lines: string[] }) | null = null;
  const flush = () => {
    if (!current) return;
    const attachments: string[] = [];
    const lines = current.lines.filter((line) => {
      const t = line.trim();
      for (const re of ATTACHED) {
        const m = re.exec(t);
        if (m) { attachments.push(m[1]!.trim()); return false; }
      }
      return !NOISE.test(t);
    });
    const text = lines.join("\n").trim();
    if (text || attachments.length) out.push({ date: current.date, time: current.time, author: current.author, text, attachments, key: messageKey(current.date, current.time, text || attachments.join(",")) });
    current = null;
  };
  for (const raw of file.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.replace(/[\u200e\u200f\u202a-\u202e\ufeff]/g, "");
    const m = IPHONE.exec(line) ?? ANDROID.exec(line);
    if (m) {
      flush();
      const [, d, mo, y, h, mi, author, text] = m;
      const year = y!.length === 2 ? `20${y}` : y!;
      current = { date: `${year}-${pad(mo!)}-${pad(d!)}`, time: `${pad(h!)}:${mi}`, author: author!.trim(), text: "", attachments: [], lines: [text!] };
    } else if (SYSTEM.test(line)) {
      flush();
    } else if (current) {
      current.lines.push(line);
    }
  }
  flush();
  return out;
}

// ---------- what a message is about ----------

export type ProposalKind = "nota" | "local" | "stock";

export type ChatProposal = {
  /** The message's key plus what it proposes, so two proposals from one message are told apart. */
  id: string;
  message: ChatMessage;
  kind: ProposalKind;
  catId?: string;
  catName?: string;
  /** For a comment: how soon the team should know. Never "urgente" by itself: an old message must not wake everyone. */
  urgency?: NoteUrgency;
  /** For a move. */
  area?: ShelterArea;
  inCage?: boolean;
  /** For the stock: which article and its new count. */
  stockItemId?: string;
  stockName?: string;
  count?: number;
  /** Plain words on why it was picked, shown next to the proposal. */
  why: string;
};

export type ChatContext = {
  cats: { id: string; name: string }[];
  stock: { id: string; name: string; minimum: number }[];
  /** Names (or phone numbers) of the people on the team: with onlyTeam, other authors are ignored. */
  team?: string[];
  onlyTeam?: boolean;
};

const HEALTH = ["doente", "vomit", "diarreia", "nao come", "nao comeu", "nao quer comer", "sangue", "ferid", "coxe", "a coxear", "espirr", "ranho", "tosse", "abatid", "febre", "desidrat", "convuls", "nao urina", "nao fez chichi", "nao faz coco", "olho inchado", "olhos inchados", "remela", "magr", "parado", "triste", "respira mal", "baba", "fungos", "sarna", "pulgas", "carraca", "inchad"];
const URGENT = ["urgente", "emergencia", "veterinario ja", "muito mal", "a morrer", "nao se mexe"];
const CARE = ["tomou", "comprimido", "antibiotico", "medicacao", "medicamento", "xarope", "injec", "pipeta", "desparasit", "vacina", "veterinari", "consulta", "pomada", "gotas", "comeu bem", "comeu tudo", "esta melhor", "melhorou", "adotad", "adocao"];
const MOVE = ["mudei", "mudamos", "mudou", "passou para", "passei", "levei", "levamos", "foi para", "esta agora", "ficou n", "pus n", "coloquei", "colocamos", "transferi"];
const EMPTY = ["acabou", "acabaram", "nao ha", "ja nao ha", "nao temos", "esgot", "zero"];
const LOW = ["falta", "faltam", "quase no fim", "quase a acabar", "a acabar", "pouca", "pouco", "poucas", "poucos", "so resta", "so ha", "precisamos de", "e preciso", "comprar"];

const has = (text: string, words: string[]) => words.some((w) => text.includes(w));
const word = (text: string, w: string) => new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z0-9])`).test(text);

/** The words of a stock article that people use: "Areia aglomerante" → areia; "Ração seca adulto" → racao. */
function stockWords(name: string): string[] {
  const skip = new Set(["de", "do", "da", "para", "o", "a", "e", "seca", "adulto", "latas", "saquetas", "unidades", "interno", "chao"]);
  return plain(name).split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !skip.has(w));
}

const AREA_WORDS: [ShelterArea, string][] = [["paquito", "paquito"], ["caramelo", "caramelo"], ["carlota", "carlota"], ["colonia", "colonia"]];

function fromTeam(author: string, team: string[]) {
  const a = plain(author);
  const digits = author.replace(/\D/g, "");
  return team.some((t) => {
    const p = plain(t);
    const d = t.replace(/\D/g, "");
    if (digits.length >= 9 && d.length >= 9) return digits.endsWith(d.slice(-9)) || d.endsWith(digits.slice(-9));
    return p.length >= 3 && (a === p || a.startsWith(p.split(" ")[0]!) && p.startsWith(a.split(" ")[0]!));
  });
}

/**
 * What each message could change in the management app. Messages that name no cat and no stock article are left
 * out: that is what keeps chain messages, ads and small talk away.
 */
export function proposeUpdates(messages: ChatMessage[], ctx: ChatContext): ChatProposal[] {
  const cats = ctx.cats
    .map((c) => ({ ...c, p: plain(c.name) }))
    .filter((c) => c.p.length >= 3)
    .sort((a, b) => b.p.length - a.p.length);
  const out: ChatProposal[] = [];
  for (const m of messages) {
    if (!m.text) continue;
    if (ctx.onlyTeam && ctx.team && !fromTeam(m.author, ctx.team)) continue;
    const t = plain(m.text);
    if (t.length > 1200 || /^(https?:\/\/\S+\s*)+$/.test(t)) continue;

    // Cats named in it (whole words, longest names first so "Mel" does not hide "Melinda").
    const named: typeof cats = [];
    for (const c of cats) if (word(t, c.p) && !named.some((n) => n.p.includes(c.p))) named.push(c);

    for (const c of named.slice(0, 3)) {
      const area = AREA_WORDS.find(([, w]) => word(t, w))?.[0];
      const moved = !!area && has(t, MOVE);
      if (moved) {
        out.push({ id: `${m.key}:local:${c.id}`, message: m, kind: "local", catId: c.id, catName: c.name, area: area!, inCage: /\bjaula\b/.test(t), why: `Fala de mudar ${c.name} para ${shelterAreaLabel[area]}.` });
      }
      const sick = has(t, HEALTH);
      const care = has(t, CARE) || word(t, "dei") || word(t, "demos");
      // A move already says it all, unless the cat is also unwell.
      if (moved ? sick || has(t, URGENT) : sick || care || has(t, URGENT) || !area) {
        out.push({
          id: `${m.key}:nota:${c.id}`, message: m, kind: "nota", catId: c.id, catName: c.name,
          urgency: sick || has(t, URGENT) ? "importante" : "normal",
          why: has(t, URGENT) ? `Parece urgente sobre ${c.name}.` : sick ? `Fala da saúde de ${c.name}.` : care ? `Fala de cuidados a ${c.name}.` : `Fala de ${c.name}.`,
        });
      }
    }

    // Stock running out.
    const empty = has(t, EMPTY);
    if (empty || has(t, LOW)) {
      for (const s of ctx.stock) {
        if (!stockWords(s.name).some((w) => t.includes(w))) continue;
        out.push({ id: `${m.key}:stock:${s.id}`, message: m, kind: "stock", stockItemId: s.id, stockName: s.name, count: empty ? 0 : Math.max(0, s.minimum - 1), why: empty ? `Diz que acabou: ${s.name}.` : `Diz que está a acabar: ${s.name}.` });
      }
    }
  }
  return out;
}

/** The comment that goes to the cat's file: who said it in the group, and when. */
export function chatNoteText(m: Pick<ChatMessage, "author" | "date" | "time" | "text">) {
  const [, mo, d] = m.date.split("-");
  return `${m.text}\n— ${m.author}, no WhatsApp (${d}/${mo} ${m.time})`.slice(0, 2000);
}

// ---------- what was already imported ----------

/** Kept by the API: the last moment imported, and the fingerprints already dealt with (newest few thousand). */
export const chatLedgerSchema = z.object({
  upTo: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/).optional(),
  keys: z.array(z.string().regex(/^[0-9a-f]{16}$/)).max(5000).default([]),
  lastImportAt: z.string().datetime().optional(),
  lastImportBy: z.string().optional(),
});
export type ChatLedger = z.infer<typeof chatLedgerSchema>;

export const chatLedgerUpdateSchema = z.object({
  /** Fingerprints just dealt with (saved or ignored). */
  keys: z.array(z.string().regex(/^[0-9a-f]{16}$/)).max(5000).default([]),
  /** Set when the gestor finishes an import: everything up to here has been seen. */
  upTo: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/).optional(),
});
export type ChatLedgerUpdate = z.infer<typeof chatLedgerUpdateSchema>;

/** Adds an update to the ledger, keeping the newest 5000 fingerprints and never moving upTo back. */
export function mergeChatLedger(ledger: ChatLedger, update: ChatLedgerUpdate, now: Date, by: string): ChatLedger {
  const keys = [...new Set([...ledger.keys, ...update.keys])].slice(-5000);
  const upTo = update.upTo && (!ledger.upTo || update.upTo > ledger.upTo) ? update.upTo : ledger.upTo;
  return { keys, upTo, lastImportAt: update.upTo ? now.toISOString() : ledger.lastImportAt, lastImportBy: update.upTo ? by : ledger.lastImportBy };
}

/**
 * Splits an export into what was already imported and what is new. A message is new when it is later than the last
 * import, or in that very minute without having been dealt with.
 */
export function newMessages(messages: ChatMessage[], ledger: Pick<ChatLedger, "upTo" | "keys">) {
  const seen = new Set(ledger.keys);
  const fresh: ChatMessage[] = [];
  let repeated = 0;
  for (const m of messages) {
    const at = messageMoment(m);
    const isNew = !seen.has(m.key) && (!ledger.upTo || at >= ledger.upTo);
    if (isNew) fresh.push(m); else repeated++;
  }
  return { fresh, repeated };
}

/** Keys to remember when finishing: the messages in the last minute, so a later export does not bring them back. */
export function finishingKeys(messages: ChatMessage[]): { upTo?: string; keys: string[] } {
  if (!messages.length) return { keys: [] };
  const upTo = messages.map(messageMoment).sort().at(-1)!;
  return { upTo, keys: messages.filter((m) => messageMoment(m) === upTo).map((m) => m.key) };
}
