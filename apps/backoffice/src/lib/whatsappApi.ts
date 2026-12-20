import type { ChatLedger, ChatLedgerUpdate } from "@gn/domain";

/** What was already imported from the team's WhatsApp group. */
export interface WhatsAppApi {
  chatLedger(): Promise<ChatLedger>;
  markChat(update: ChatLedgerUpdate): Promise<ChatLedger>;
}

type Call = <T>(method: string, path: string, body?: unknown) => Promise<T>;

export const whatsappHttp = (call: Call): WhatsAppApi => ({
  chatLedger: () => call("GET", "/whatsapp/importacao"),
  markChat: (update) => call("POST", "/whatsapp/importacao", update),
});
