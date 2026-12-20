import { BadGatewayException, NotFoundException } from "@nestjs/common";
import { addDrafts, closeDraft, draftsFromPosts, type InstagramInbox, type InstagramPost, type Photo } from "@gn/domain";
import type { ApiOptions } from "../common/options";
import { photoStoreFor, photoTypes, storePhotoBytes } from "../media/uploads.controller";

/** At most this many photos are copied from one post (an Instagram carousel has up to 20). */
const MAX_PHOTOS = 6;

/** Turns the association's new Instagram posts into cat drafts that the team checks in Gatos. */
export class InstagramService {
  private running?: Promise<{ added: number; inbox: InstagramInbox }>;
  constructor(private readonly options: ApiOptions) {}
  private get repo() { return this.options.repository; }
  private now() { return this.options.now ? this.options.now() : new Date(); }

  get configured() { return Boolean(this.options.instagram); }

  async inbox() {
    return { configured: this.configured, ...(await this.repo.getInstagramInbox()) };
  }

  /** Looks for new posts. Two checks at once (the timer and a button) share the same run. */
  check(base: string | undefined) {
    this.running ??= this.run(base).finally(() => { this.running = undefined; });
    return this.running;
  }

  private async run(base: string | undefined) {
    const source = this.options.instagram;
    if (!source) throw new BadGatewayException("A ligação à Instagram ainda não está configurada.");
    let inbox = await this.repo.getInstagramInbox();
    try {
      const posts = await source.recentPosts();
      const known = new Set([...inbox.done, ...inbox.drafts.map((d) => d.id)]);
      const fresh: (Omit<InstagramPost, "photoUrls"> & { photos: Photo[] })[] = [];
      for (const post of posts.filter((p) => !known.has(p.id))) {
        fresh.push({ ...post, photos: await this.keepPhotos(post, base) });
      }
      const drafts = draftsFromPosts(fresh, inbox, await this.repo.listCats());
      inbox = await this.repo.saveInstagramInbox(addDrafts(inbox, drafts, this.now()));
      return { added: drafts.length, inbox };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await this.repo.saveInstagramInbox({ ...inbox, lastCheckedAt: this.now().toISOString(), lastError: message });
      throw new BadGatewayException(message);
    }
  }

  /** Copies the post's photos into our own storage: Instagram's links stop working after a while. */
  private async keepPhotos(post: InstagramPost, base: string | undefined): Promise<Photo[]> {
    const source = this.options.instagram!;
    const out: Photo[] = [];
    for (const url of post.photoUrls.slice(0, MAX_PHOTOS)) {
      const alt = `Fotografia ${out.length + 1} da publicação no Instagram`;
      if (!source.download) {
        out.push({ url, alt });
        continue;
      }
      if (!base) throw new Error("Falta o endereço público da API (PUBLIC_API_URL) para guardar as fotografias.");
      const { type, bytes } = await source.download(url);
      if (!(type in photoTypes)) continue;
      const stored = await storePhotoBytes(photoStoreFor(this.options), type as keyof typeof photoTypes, bytes, base).catch(() => undefined);
      if (stored) out.push({ url: stored.url, alt });
    }
    return out;
  }

  /** The draft was saved as a cat (catId) or dismissed: it leaves the list and never comes back. */
  async close(id: string) {
    const inbox = await this.repo.getInstagramInbox();
    if (!inbox.drafts.some((d) => d.id === id)) throw new NotFoundException("Este rascunho já não existe.");
    return this.repo.saveInstagramInbox(closeDraft(inbox, id));
  }

  /** Dismisses every post that does not look like a cat. */
  async closeOthers() {
    const inbox = await this.repo.getInstagramInbox();
    return this.repo.saveInstagramInbox(inbox.drafts.filter((d) => !d.looksLikeCat).reduce((acc, d) => closeDraft(acc, d.id), inbox));
  }
}
