import { Body, Controller, Get, HttpCode, Inject, Logger, Post, ServiceUnavailableException, UseGuards } from "@nestjs/common";
import { contactMessageSchema, contactTopics, type ContactMessage } from "@gn/domain";
import { API_OPTIONS, type ApiOptions, type ContactRecipients, type OutgoingEmail } from "../common/options";
import { parseBody } from "../common/validation";
import { AdminGuard } from "../common/admin.guard";
import { DEFAULT_CONTACT_RECIPIENTS } from "../common/association-mail";

export { DEFAULT_CONTACT_RECIPIENTS };

/**
 * "Contactos" form. The site shows no email address: each message is emailed to the association,
 * with Reply-To set to the sender so the team answers straight from their inbox. Nothing is stored.
 */
@Controller("contacto")
export class ContactController {
  private readonly logger = new Logger("Contacto");
  constructor(@Inject(API_OPTIONS) private readonly options: ApiOptions) {}

  @Post()
  @HttpCode(201)
  async send(@Body() body: unknown) {
    if (body && typeof body === "object" && (body as Record<string, unknown>).website_url) return { ok: true };
    const message = parseBody(contactMessageSchema, body);
    const email = contactEmail(message, this.options.contactRecipients ?? DEFAULT_CONTACT_RECIPIENTS);
    if (!this.options.sendEmail) {
      // Demo or email not set up yet: the message is kept in the log so it is not lost.
      this.logger.warn(`Email não configurado (RESEND_API_KEY). Mensagem para ${email.to}:\n${email.subject}\n${email.text}`);
      return { ok: true };
    }
    try {
      await this.options.sendEmail([email]);
    } catch (err) {
      this.logger.error(`Falhou o envio da mensagem de contacto: ${(err as Error).message}`);
      throw new ServiceUnavailableException("Não foi possível enviar a mensagem agora. Tente daqui a pouco.");
    }
    return { ok: true };
  }

  /** Back office (Avisos): whether email is switched on and where the site's messages go. */
  @Get("estado")
  @UseGuards(AdminGuard)
  status() {
    const r = this.options.contactRecipients ?? DEFAULT_CONTACT_RECIPIENTS;
    return { on: !!this.options.sendEmail, from: this.options.emailFrom ?? null, to: r.to, cc: r.cc ?? [] };
  }

  /** Back office: sends one test email to the association, and answers with Resend's own error when it fails. */
  @Post("teste")
  @HttpCode(201)
  @UseGuards(AdminGuard)
  async test() {
    const r = this.options.contactRecipients ?? DEFAULT_CONTACT_RECIPIENTS;
    if (!this.options.sendEmail) throw new ServiceUnavailableException("O envio de emails não está ligado: falta a chave RESEND_API_KEY no servidor da API (Render › gatosdeninguem-api › Environment).");
    try {
      await this.options.sendEmail([{
        to: r.to,
        cc: r.cc?.length ? r.cc : undefined,
        subject: "Teste: os emails do site estão a funcionar",
        text: "Este email foi enviado a partir da app de gestão (Avisos › Emails do site), para confirmar que as mensagens do site chegam a esta caixa.\n\nSe o encontrou no Spam, marque-o como «Não é spam» para os próximos chegarem à caixa de entrada.",
      }]);
    } catch (err) {
      this.logger.error(`Falhou o email de teste: ${(err as Error).message}`);
      throw new ServiceUnavailableException(`O email não saiu. ${(err as Error).message}`);
    }
    return { ok: true, to: r.to, cc: r.cc ?? [] };
  }
}

export function contactEmail(m: ContactMessage, recipients: ContactRecipients): OutgoingEmail {
  const topic = contactTopics[m.topic];
  const lines = [
    `Mensagem enviada pelo formulário de contacto do site.`,
    ``,
    `Assunto: ${topic}`,
    `Nome: ${m.name}`,
    `Email: ${m.email}`,
    m.phone ? `Telefone: ${m.phone}` : null,
    m.orderCode ? `Pedido da loja: ${m.orderCode}` : null,
    ``,
    m.message,
    ``,
    `—`,
    `Para responder, basta carregar em «Responder»: a resposta vai para ${m.email}.`,
  ].filter((l): l is string => l !== null);
  return {
    to: recipients.to,
    cc: recipients.cc?.length ? recipients.cc : undefined,
    replyTo: m.email,
    subject: `[Contacto · ${topic}] ${m.name}`.slice(0, 200),
    text: lines.join("\n"),
  };
}
