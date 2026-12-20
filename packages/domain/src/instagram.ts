import { z } from "zod";
import { photoSchema, type Cat } from "./content";

/**
 * Cats from the association's Instagram. The API reads the account's recent posts (Meta Graph API), keeps their
 * photos and turns each one into a draft: what the caption seems to say about the cat (name, sex, age, vaccines…).
 * Nothing reaches the site until someone in the team checks the draft and saves it as a cat in Gatos.
 * Posts that were already turned into a cat, or dismissed, never come back.
 */

/** One post as read from Instagram, with the photos it shows (a video gives its cover picture). */
export type InstagramPost = {
  id: string;
  caption?: string;
  /** When it was posted, ISO. */
  postedAt: string;
  permalink: string;
  photoUrls: string[];
};

/** What the caption seems to say. Only the fields that were found are set. */
export const catGuessSchema = z.object({
  name: z.string().optional(),
  sex: z.enum(["macho", "femea"]).optional(),
  ageYears: z.number().min(0).max(30).optional(),
  status: z.enum(["a-recuperar", "para-adocao", "reservado", "adotado"]).optional(),
  energy: z.enum(["calmo", "equilibrado", "ativo"]).optional(),
  summary: z.string().max(200),
  story: z.string(),
  traits: z.array(z.string()),
  goodWithKids: z.boolean().optional(),
  goodWithCats: z.boolean().optional(),
  goodWithDogs: z.boolean().optional(),
  sterilized: z.boolean().optional(),
  vaccinated: z.boolean().optional(),
  microchipped: z.boolean().optional(),
});
export type CatGuess = z.infer<typeof catGuessSchema>;

export const instagramDraftSchema = z.object({
  /** The post's id on Instagram. */
  id: z.string().min(1),
  permalink: z.string().url(),
  postedAt: z.string().datetime({ offset: true }),
  caption: z.string(),
  /** Copied to the API when the draft was made: Instagram's own photo links stop working after a few days. */
  photos: z.array(photoSchema),
  /** The caption talks about adoption or a cat that needs a home. The others are kept aside, in case. */
  looksLikeCat: z.boolean(),
  guess: catGuessSchema,
  /** A cat in Gatos with the same name, so the team does not create it twice. */
  sameNameCatId: z.string().optional(),
});
export type InstagramDraft = z.infer<typeof instagramDraftSchema>;

export const instagramInboxSchema = z.object({
  /** Waiting for someone in the team, newest post first. */
  drafts: z.array(instagramDraftSchema).default([]),
  /** Posts already turned into a cat or dismissed: never drafted again. */
  done: z.array(z.string()).default([]),
  lastCheckedAt: z.string().datetime().optional(),
  /** Why the last check failed, in words for the team. Cleared by the next check that works. */
  lastError: z.string().optional(),
});
export type InstagramInbox = z.infer<typeof instagramInboxSchema>;

export const instagramDecisionSchema = z.object({
  /** The cat it became. Without it, the post is simply dismissed. */
  catId: z.string().optional(),
});

/** Same as whatsapp.plain: lower case, no accents, single spaces. */
const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

const ADOPTION_WORDS = [
  "adocao", "adotar", "adota-", "adopt", "adote", "procura familia", "procura uma familia", "procura um lar", "procura casa",
  "lar definitivo", "familia para sempre", "para sempre", "quem o quer", "quem a quer", "final feliz", "foi adotad", "ja tem familia",
];

/** The caption talks about a cat looking for a home (or one that found it). */
export function looksLikeCatPost(caption: string): boolean {
  const t = plain(caption);
  return ADOPTION_WORDS.some((w) => t.includes(w));
}

const NUMBERS: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12 };
const NAME = "([A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-zà-ÿA-ZÀ-Ý]+(?:\\s(?:d[aeo]s?\\s)?[A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-zà-ÿ]+)?)";
const NAME_INTROS: { re: RegExp; sex?: "macho" | "femea" }[] = [
  { re: new RegExp(`(?:chamo-me|o meu nome é|meu nome é|dá pelo nome de)\\s+${NAME}`, "u") },
  { re: new RegExp(`(?:sou o|este é o|apresentamos(?:-vos)? o|conheçam o|conheça o|aqui está o|o nosso|o lindo|o querido|o menino)\\s+${NAME}`, "u"), sex: "macho" },
  { re: new RegExp(`(?:sou a|esta é a|apresentamos(?:-vos)? a|conheçam a|conheça a|aqui está a|a nossa|a linda|a querida|a menina)\\s+${NAME}`, "u"), sex: "femea" },
];
/** Capitalised words that start sentences but are not names. */
const NOT_NAMES = new Set(["Gatos", "Gato", "Gata", "Gatinho", "Gatinha", "Adoção", "Adocao", "Adote", "Adota", "Olá", "Ola", "Hoje", "Este", "Esta", "Ninguém", "Viana", "Bom", "Boa", "Mais", "Quem", "Procura", "Procuramos", "Urgente", "Ajuda", "Novidades", "Final", "Feliz"]);

function guessName(caption: string): { name?: string; sex?: "macho" | "femea" } {
  for (const { re, sex } of NAME_INTROS) {
    const m = re.exec(caption);
    if (m && !NOT_NAMES.has(m[1]!.split(" ")[0]!)) return { name: m[1], sex };
  }
  // A first line that is only a name: "MIA 🐾" or "Tobias, 3 anos".
  const first = caption.split("\n")[0]!.replace(/[^\p{L}\s,-]/gu, " ").split(",")[0]!.trim();
  if (first && first.split(/\s+/).length <= 2 && first.length <= 20) {
    const name = first.toLowerCase().replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase());
    if (!NOT_NAMES.has(name.split(" ")[0]!)) return { name };
  }
  return {};
}

function guessSex(t: string): "macho" | "femea" | undefined {
  const female = (t.match(/\b(femea|menina|gatinha|ela|esterilizada|vacinada|meiga|carinhosa|adotada|resgatada|brincalhona|timida|curiosa)\b/g) ?? []).length;
  const male = (t.match(/\b(macho|menino|gatinho|ele|esterilizado|vacinado|meigo|carinhoso|adotado|resgatado|brincalhao|timido|curioso)\b/g) ?? []).length;
  if (female === male) return undefined;
  return female > male ? "femea" : "macho";
}

function guessAge(t: string): number | undefined {
  const n = (s: string) => (/^\d+$/.test(s) ? Number(s) : NUMBERS[s]);
  const years = /\b(\d{1,2}|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze)\s+anos?\b/.exec(t);
  if (years && n(years[1]!) !== undefined) return Math.min(30, n(years[1]!)!);
  const months = /\b(\d{1,2}|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze)\s+mes(es)?\b/.exec(t);
  if (months && n(months[1]!) !== undefined) return Math.floor(n(months[1]!)! / 12);
  if (/\b(bebe|bebes|semanas)\b/.test(t)) return 0;
  return undefined;
}

/** "esterilizada" → true, "ainda não está esterilizada" → false, nothing said → undefined. */
function yesNo(t: string, word: RegExp): boolean | undefined {
  const m = word.exec(t);
  if (!m) return undefined;
  const before = t.slice(Math.max(0, m.index - 25), m.index);
  return !/\b(nao|falta|ainda sem|por)\b/.test(before);
}

const TRAITS: [RegExp, string][] = [
  [/\bmeig[oa]s?\b/, "meigo"], [/\bcarinhos[oa]s?\b/, "carinhoso"], [/\bbrincalh(ao|ona)\b/, "brincalhão"], [/\bcurios[oa]s?\b/, "curioso"],
  [/\btimid[oa]s?\b/, "tímido"], [/\bmimalh[oa]s?\b/, "mimalho"], [/\bsociave(l|is)\b/, "sociável"], [/\bcalm[oa]s?\b/, "calmo"],
  [/\b(gosta|adora) de colo\b/, "gosta de colo"], [/\bindependente\b/, "independente"], [/\bdorminhoc[oa]\b/, "dorminhoco"], [/\bconversador[a]?\b/, "conversador"],
];

/** The caption without hashtag-only lines, trailing hashtags and extra blank lines: the cat's story. */
export function storyFromCaption(caption: string): string {
  return caption
    .split("\n")
    .map((l) => l.replace(/(\s*#[\p{L}\p{N}_]+)+\s*$/u, "").trimEnd())
    .filter((l, i, all) => !(l === "" && (i === 0 || all[i - 1] === "")))
    .join("\n")
    .trim();
}

/** First sentence of the story, at most 160 characters, for the cards and Google. */
function summaryOf(story: string): string {
  const flat = story.replace(/\s+/g, " ").trim();
  const sentence = /^.{20,}?[.!?](?=\s|$)/u.exec(flat)?.[0] ?? flat;
  return sentence.length <= 160 ? sentence : `${sentence.slice(0, 157).replace(/\s+\S*$/, "")}…`;
}

/** Reads what it can about the cat from an Instagram caption. The team checks everything before it is saved. */
export function guessCatFromCaption(caption: string): CatGuess {
  const t = plain(caption);
  const story = storyFromCaption(caption);
  const named = guessName(caption);
  const traits = TRAITS.filter(([re]) => re.test(t)).map(([, label]) => label);
  const status: CatGuess["status"] =
    /\b(foi adotad[oa]|ja foi adotad[oa]|ja tem familia|final feliz|ja esta em casa)\b/.test(t) ? "adotado"
      : /\breservad[oa]\b/.test(t) ? "reservado"
        : looksLikeCatPost(caption) ? "para-adocao" : undefined;
  const energy: CatGuess["energy"] = /\b(brincalh(ao|ona)|ativ[oa]|energetic[oa]|muita energia)\b/.test(t) ? "ativo" : /\b(calm[oa]|tranquil[oa]|sossegad[oa])\b/.test(t) ? "calmo" : undefined;
  const goodWith = (what: string) => (new RegExp(`\\bda(-| )se bem com [a-z ,]*\\b${what}\\b`).test(t) ? true : undefined);
  const guess: CatGuess = {
    name: named.name,
    sex: named.sex ?? guessSex(t),
    ageYears: guessAge(t),
    status,
    energy,
    summary: summaryOf(story),
    story,
    traits,
    goodWithKids: goodWith("criancas"),
    goodWithCats: goodWith("gatos"),
    goodWithDogs: goodWith("caes"),
    sterilized: yesNo(t, /\b(esterilizad[oa]|castrad[oa])\b/),
    vaccinated: yesNo(t, /\bvacinad[oa]\b/),
    microchipped: yesNo(t, /\b(chipad[oa]|com chip|microchip|tem chip|tenho chip|chip)\b/),
  };
  return Object.fromEntries(Object.entries(guess).filter(([, v]) => v !== undefined)) as CatGuess;
}

/** Turns new posts into drafts. Posts already drafted, turned into a cat or dismissed are left out. */
export function draftsFromPosts(
  posts: (Omit<InstagramPost, "photoUrls"> & { photos: InstagramDraft["photos"] })[],
  inbox: Pick<InstagramInbox, "drafts" | "done">,
  cats: Pick<Cat, "id" | "name">[],
): InstagramDraft[] {
  const known = new Set([...inbox.done, ...inbox.drafts.map((d) => d.id)]);
  return posts
    .filter((p) => !known.has(p.id) && p.photos.length > 0)
    .map((p) => {
      const caption = p.caption ?? "";
      const guess = guessCatFromCaption(caption);
      const same = guess.name ? cats.find((c) => plain(c.name) === plain(guess.name!)) : undefined;
      return {
        id: p.id, permalink: p.permalink, postedAt: p.postedAt, caption, photos: p.photos,
        looksLikeCat: looksLikeCatPost(caption), guess, ...(same ? { sameNameCatId: same.id } : {}),
      };
    });
}

/** Adds new drafts to the inbox, newest post first. */
export function addDrafts(inbox: InstagramInbox, drafts: InstagramDraft[], checkedAt: Date): InstagramInbox {
  const all = [...drafts, ...inbox.drafts].sort((a, b) => b.postedAt.localeCompare(a.postedAt));
  return { ...inbox, drafts: all, lastCheckedAt: checkedAt.toISOString(), lastError: undefined };
}

/** A draft was saved as a cat or dismissed: it leaves the list for good. */
export function closeDraft(inbox: InstagramInbox, id: string): InstagramInbox {
  return { ...inbox, drafts: inbox.drafts.filter((d) => d.id !== id), done: inbox.done.includes(id) ? inbox.done : [...inbox.done, id] };
}
