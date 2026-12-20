import { Body, ConflictException, Controller, Get, HttpCode, Inject, Logger, NotFoundException, Param, Post, Put, ServiceUnavailableException, UseGuards } from "@nestjs/common";
import {
  confirmationEmail, confirmationHtml, designedEmailHtml, confirmationKinds, confirmationPlainText, confirmationTemplatesSchema, contactMessageSchema, contactTopicLabels, contactTopics, confirmationLang,
  translationLangs, type ConfirmationKind, type ConfirmationTemplates, type ContactMessage,
} from "@gn/domain";
import { API_OPTIONS, type ApiOptions, type ContactRecipients, type OutgoingEmail } from "../common/options";
import { parseBody } from "../common/validation";
import { AdminGuard } from "../common/admin.guard";
import { confirmRequester, DEFAULT_CONTACT_RECIPIENTS } from "../common/association-mail";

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
    const email = contactEmail(message, this.options.contactRecipients ?? DEFAULT_CONTACT_RECIPIENTS, this.options.siteUrl);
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
    const lang = confirmationLang((body as Record<string, unknown>).lang);
    await confirmRequester(this.options, "contacto", body, message.email, { nome: message.name, assunto: contactTopicLabels[lang][message.topic] });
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
        html: designedEmailHtml({
          siteUrl: this.options.siteUrl, heading: "Os emails do site estão a funcionar",
          body: "Este email foi enviado a partir da app de gestão (Avisos › Emails do site), para confirmar que as mensagens do site chegam a esta caixa.\n\nSe o encontrou no Spam, marque-o como «Não é spam» para os próximos chegarem à caixa de entrada.",
        }),
      }]);
    } catch (err) {
      this.logger.error(`Falhou o email de teste: ${(err as Error).message}`);
      throw new ServiceUnavailableException(`O email não saiu. ${(err as Error).message}`);
    }
    return { ok: true, to: r.to, cc: r.cc ?? [] };
  }
}

/** The automatic "recebemos o seu pedido" emails, one per kind of request and language, edited in Avisos. */
@Controller("contacto/confirmacoes")
@UseGuards(AdminGuard)
export class ConfirmationsController {
  private readonly logger = new Logger("Confirmações");
  constructor(@Inject(API_OPTIONS) private readonly options: ApiOptions) {}

  @Get()
  async list() {
    return { templates: await this.options.repository.getConfirmationTemplates(), translator: this.options.translator?.name ?? null };
  }

  /**
   * Saves the texts. With a translator set up, a language the team left as it was is translated again from the
   * Portuguese they changed; a language they edited by hand is kept.
   */
  @Put()
  async save(@Body() body: unknown) {
    const next = parseBody(confirmationTemplatesSchema, body);
    const previous = await this.options.repository.getConfirmationTemplates();
    const translator = this.options.translator;
    if (translator) {
      for (const kind of confirmationKinds) {
        const was = previous[kind], now = next[kind];
        if (was.pt.subject === now.pt.subject && was.pt.body === now.pt.body) continue;
        for (const lang of translationLangs) {
          if (now[lang].subject !== was[lang].subject || now[lang].body !== was[lang].body) continue;
          try {
            const [subject, text] = await translator.translate([now.pt.subject, now.pt.body], lang, ["{nome}", "{gato}", "{assunto}", "Gatos de Ninguém"]);
            now[lang] = { subject: subject ?? now[lang].subject, body: text ?? now[lang].body };
          } catch (err) {
            this.logger.warn(`Tradução de "${kind}" para ${lang} falhou: ${(err as Error).message}`);
          }
        }
      }
    }
    return this.options.repository.saveConfirmationTemplates(next as ConfirmationTemplates);
  }

  /** Sends one example, with made-up details, to the association's inbox, so the team sees what people get. */
  @Post(":kind/exemplo")
  @HttpCode(201)
  async example(@Param("kind") kind: string, @Body() body: unknown) {
    if (!(confirmationKinds as readonly string[]).includes(kind)) throw new NotFoundException("Tipo de pedido desconhecido.");
    if (!this.options.sendEmail) throw new ServiceUnavailableException("O envio de emails não está ligado: falta a chave RESEND_API_KEY no servidor da API.");
    const lang = confirmationLang(body && typeof body === "object" ? (body as Record<string, unknown>).lang : undefined);
    const r = this.options.contactRecipients ?? DEFAULT_CONTACT_RECIPIENTS;
    const text = confirmationEmail(await this.options.repository.getConfirmationTemplates(), kind as ConfirmationKind, lang, exampleValues(lang));
    if (!text) throw new ConflictException("Este email está desligado. Ligue-o para enviar um exemplo.");
    try {
      await this.options.sendEmail([{ to: r.to, subject: `[Exemplo] ${text.subject}`, text: confirmationPlainText(text, lang, this.options.siteUrl), html: confirmationHtml(text, lang, this.options.siteUrl) }]);
    } catch (err) {
      throw new ServiceUnavailableException(`O email não saiu. ${(err as Error).message}`);
    }
    return { ok: true, to: r.to };
  }
}

const exampleValues = (lang: ReturnType<typeof confirmationLang>) => ({ nome: "Maria", gato: "Tobias", assunto: contactTopicLabels[lang].adocao });

export function contactEmail(m: ContactMessage, recipients: ContactRecipients, siteUrl?: string): OutgoingEmail {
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
    html: designedEmailHtml({
      siteUrl, heading: `Mensagem: ${topic}`,
      body: [`Nome: ${m.name}`, `Email: ${m.email}`, m.phone ? `Telefone: ${m.phone}` : null, m.orderCode ? `Pedido da loja: ${m.orderCode}` : null].filter(Boolean).join("\n") + `\n\n${m.message}`,
      note: `Para responder, basta carregar em «Responder»: a resposta vai para ${m.email}.`,
    }),
  };
}
