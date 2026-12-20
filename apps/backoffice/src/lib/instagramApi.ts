import type { InstagramInbox } from "@gn/domain";

export type InstagramView = InstagramInbox & { configured: boolean };

/** Cat drafts made from the association's Instagram posts (Gatos › Do Instagram). */
export interface InstagramApi {
  instagram(): Promise<InstagramView>;
  /** Looks for new posts now. */
  checkInstagram(): Promise<{ added: number; inbox: InstagramInbox }>;
  /** The draft was saved as a cat or dismissed: it never comes back. */
  closeInstagramDraft(id: string): Promise<InstagramInbox>;
  /** Dismisses every post that does not look like a cat. */
  closeOtherInstagramPosts(): Promise<InstagramInbox>;
}

type Call = <T>(method: string, path: string, body?: unknown) => Promise<T>;

export const instagramHttp = (call: Call): InstagramApi => ({
  instagram: () => call("GET", "/instagram"),
  checkInstagram: () => call("POST", "/instagram/verificar"),
  closeInstagramDraft: (id) => call("POST", `/instagram/rascunhos/${encodeURIComponent(id)}/fechar`),
  closeOtherInstagramPosts: () => call("POST", "/instagram/outras/fechar"),
});
