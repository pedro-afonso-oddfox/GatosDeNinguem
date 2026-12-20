import type { AiChatItem, ChatLedger, ChatLedgerUpdate, ChatReadRequest } from "@gn/domain";

/** Importing the team's WhatsApp group: what was already imported, and reading new messages with AI. */
export interface WhatsAppApi {
  chatLedger(): Promise<ChatLedger>;
  markChat(update: ChatLedgerUpdate): Promise<ChatLedger>;
  /** Whether the API has an AI key to read the conversation. */
  chatAi(): Promise<{ on: boolean; provider: string | null }>;
  /** One part of the new messages (pseudonymous), read by the AI. */
  readChat(request: ChatReadRequest): Promise<{ items: AiChatItem[] }>;
}

type Call = <T>(method: string, path: string, body?: unknown) => Promise<T>;

export const whatsappHttp = (call: Call): WhatsAppApi => ({
  chatLedger: () => call("GET", "/whatsapp/importacao"),
  markChat: (update) => call("POST", "/whatsapp/importacao", update),
  chatAi: () => call("GET", "/whatsapp/ia"),
  readChat: (request) => call("POST", "/whatsapp/ler", request),
});
