import type { InstagramPost } from "@gn/domain";

type Fetch = typeof fetch;

/** Where the association's recent Instagram posts come from. */
export type InstagramSource = {
  recentPosts(): Promise<InstagramPost[]>;
  /** Downloads a photo so it can be kept: Instagram's links expire. Without it (demo), the links are kept as they are. */
  download?(url: string): Promise<{ type: string; bytes: Buffer }>;
};

export type InstagramGraphConfig = {
  /** The Instagram professional account linked to the association's Facebook Page (META_IG_USER_ID). */
  igUserId: string;
  /** The same long-lived Page token used for publishing (META_PAGE_TOKEN); needs instagram_basic. */
  pageToken: string;
  graphVersion?: string;
  /** How many of the latest posts to look at each time. */
  limit?: number;
  fetch?: Fetch;
};

type GraphMedia = {
  id: string;
  caption?: string;
  media_type: "IMAGE" | "VIDEO" | "CAROUSEL_ALBUM";
  media_url?: string;
  thumbnail_url?: string;
  permalink: string;
  timestamp: string;
  children?: { data: Omit<GraphMedia, "children" | "caption" | "permalink" | "timestamp">[] };
};

/** A post's pictures: each photo, and the cover of each video. */
const pictures = (m: Pick<GraphMedia, "media_type" | "media_url" | "thumbnail_url">) => (m.media_type === "VIDEO" ? m.thumbnail_url : m.media_url);

/** Reads the account's latest posts through the Meta Graph API (Instagram Graph API with Facebook login). */
export function instagramGraphSource(cfg: InstagramGraphConfig): InstagramSource {
  const f = cfg.fetch ?? fetch;
  const base = `https://graph.facebook.com/${cfg.graphVersion ?? "v23.0"}`;
  return {
    async recentPosts() {
      const fields = "id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,children{media_type,media_url,thumbnail_url}";
      const params = new URLSearchParams({ fields, limit: String(cfg.limit ?? 50), access_token: cfg.pageToken });
      const res = await f(`${base}/${cfg.igUserId}/media?${params}`);
      const body = (await res.json().catch(() => ({}))) as { data?: GraphMedia[]; error?: { message?: string } };
      if (!res.ok || body.error || !body.data) throw new Error(`O Instagram não respondeu: ${body.error?.message ?? `erro ${res.status}`}`);
      return body.data.map((m) => ({
        id: m.id,
        caption: m.caption,
        postedAt: new Date(m.timestamp).toISOString(),
        permalink: m.permalink,
        photoUrls: (m.media_type === "CAROUSEL_ALBUM" ? (m.children?.data ?? []).map(pictures) : [pictures(m)]).filter((u): u is string => Boolean(u)),
      }));
    },
    async download(url) {
      const res = await f(url);
      if (!res.ok) throw new Error(`Não foi possível copiar uma fotografia do Instagram (erro ${res.status}).`);
      return { type: (res.headers.get("content-type") ?? "image/jpeg").split(";")[0]!.trim(), bytes: Buffer.from(await res.arrayBuffer()) };
    },
  };
}

/** Demo without Meta: two example posts with the demo photos, so the page can be tried. */
export const demoInstagramSource: InstagramSource = {
  async recentPosts() {
    return [
      {
        id: "demo-ig-1",
        caption: "Olá, sou a Pipoca! 🐾\nTenho 8 meses e procuro uma família para sempre. Sou muito meiga e brincalhona e dou-me bem com outros gatos.\nJá estou vacinada e tenho chip, falta a esterilização.\n\nInteressados enviem mensagem privada.\n#adocao #gatosdeninguem #vianadocastelo",
        postedAt: "2026-12-18T18:30:00.000Z",
        permalink: "https://www.instagram.com/gatosdeninguem/",
        photoUrls: ["/fotos/gata-tartaruga.webp"],
      },
      {
        id: "demo-ig-2",
        caption: "Obrigado a todos os que passaram pela feira de Natal! Juntámos 40 kg de ração. 💛",
        postedAt: "2026-12-14T12:00:00.000Z",
        permalink: "https://www.instagram.com/gatosdeninguem/",
        photoUrls: ["/fotos/gatinhos-caixa-cartao.webp"],
      },
    ];
  },
};
