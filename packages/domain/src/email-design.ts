/**
 * The look of every email Gatos de Ninguém sends: the site's design (warm grey page, white card, black ink, a touch of
 * yellow, black round button, the logo on top and the association at the bottom), with a plain-text twin.
 * Table layout and inline styles, because that is what Gmail, Outlook and phone mail apps all show the same way.
 */

export type EmailLang = "pt" | "en" | "es" | "fr";

export type DesignedEmail = {
  lang?: EmailLang;
  /** Big title inside the card (usually the subject). */
  heading: string;
  /** Plain text: blank lines start a new paragraph, single line breaks stay, web addresses become links. */
  body: string;
  /** Shown big and spaced, e.g. a sign-in code. */
  highlight?: string;
  /** A photo at the top of the card (absolute address). */
  photo?: { url: string; alt: string };
  /** The one thing to do next. */
  button?: { label: string; url: string };
  /** Small print under the card: why the person gets this email. */
  note?: string;
  /** Adds a "Deixar de receber" link under the card. */
  unsubscribeUrl?: string;
  /** The public site (logo and links). Default https://gatosdeninguem.pt */
  siteUrl?: string;
};

const words = {
  pt: { visits: "Visitas ao gatil só com marcação", leave: "Deixar de receber estes emails" },
  en: { visits: "Shelter visits by appointment only", leave: "Unsubscribe from these emails" },
  es: { visits: "Visitas al refugio solo con cita previa", leave: "Dejar de recibir estos correos" },
  fr: { visits: "Visites du refuge uniquement sur rendez-vous", leave: "Ne plus recevoir ces e-mails" },
} satisfies Record<EmailLang, { visits: string; leave: string }>;

const ink = "#221e20", muted = "#6b6461", page = "#f5f3f1", accent = "#ffc83d", accentSoft = "#fff3cf";
const font = "Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

export const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const site = (e: DesignedEmail) => (e.siteUrl ?? "https://gatosdeninguem.pt").replace(/\/$/, "");
const home = (e: DesignedEmail) => (!e.lang || e.lang === "pt" ? site(e) : `${site(e)}/${e.lang}`);

/** Escapes the text, then turns https addresses into links (the address itself stays visible). */
function linked(text: string): string {
  return escapeHtml(text).replace(/https?:\/\/[^\s<]+[^\s<.,;:!?)»"']/g, (url) => `<a href="${url}" style="color:${ink};text-decoration:underline;word-break:break-all;">${url}</a>`);
}

/** A tiny hidden line that mail apps show next to the subject in the inbox. */
const preheader = (e: DesignedEmail) => e.body.split("\n").map((l) => l.trim()).find((l) => l && !/^(olá|hello|hola|bonjour)\b/i.test(l)) ?? "";

export function designedEmailHtml(e: DesignedEmail): string {
  const lang = e.lang ?? "pt";
  const w = words[lang];
  const paragraphs = e.body.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)
    .map((p) => `<p style="margin:0 0 16px;font-family:${font};font-size:16px;line-height:1.6;color:${ink};">${linked(p).replace(/\n/g, "<br>")}</p>`)
    .join("\n");
  const photo = e.photo
    ? `<tr><td style="padding:0;"><img src="${escapeHtml(e.photo.url)}" width="560" alt="${escapeHtml(e.photo.alt)}" style="display:block;width:100%;max-width:560px;height:auto;border:0;border-radius:16px 16px 0 0;"></td></tr>\n`
    : "";
  const highlight = e.highlight
    ? `<p style="margin:4px 0 20px;"><span style="display:inline-block;background:${accentSoft};border-radius:12px;padding:14px 22px;font-family:${font};font-size:30px;font-weight:700;letter-spacing:0.18em;color:${ink};">${escapeHtml(e.highlight)}</span></p>\n`
    : "";
  const button = e.button
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 4px;"><tr><td style="background:${ink};border-radius:999px;"><a href="${escapeHtml(e.button.url)}" style="display:inline-block;padding:13px 24px;font-family:${font};font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:999px;">${escapeHtml(e.button.label)}</a></td></tr></table>\n`
    : "";
  const note = e.note ? `${linked(e.note).replace(/\n/g, "<br>")}<br><br>\n` : "";
  const leave = e.unsubscribeUrl ? `<br><a href="${escapeHtml(e.unsubscribeUrl)}" style="color:${muted};text-decoration:underline;">${w.leave}</a>` : "";
  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<title>${escapeHtml(e.heading)}</title>
</head>
<body style="margin:0;padding:0;background:${page};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader(e))}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${page};">
<tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
<tr><td align="center" style="padding:0 0 24px;">
<a href="${home(e)}" style="text-decoration:none;"><img src="${site(e)}/email/logo.png" width="180" alt="Gatos de Ninguém" style="display:block;width:180px;max-width:60%;height:auto;border:0;"></a>
</td></tr>
<tr><td style="background:#ffffff;border-radius:16px;box-shadow:0 1px 3px rgba(34,30,32,0.08);">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
${photo}<tr><td style="padding:36px 32px 28px;">
<div style="width:40px;height:4px;background:${accent};border-radius:2px;margin:0 0 20px;font-size:0;line-height:0;">&nbsp;</div>
<h1 style="margin:0 0 24px;font-family:${font};font-size:22px;line-height:1.3;font-weight:700;letter-spacing:-0.01em;color:${ink};">${escapeHtml(e.heading)}</h1>
${highlight}${paragraphs}
${button}</td></tr>
</table>
</td></tr>
<tr><td align="center" style="padding:24px 16px 0;font-family:${font};font-size:13px;line-height:1.6;color:${muted};">
${note}<strong style="color:${ink};">Associação Gatos de Ninguém</strong><br>
Viana do Castelo · ${escapeHtml(w.visits)}<br>
<a href="${home(e)}" style="color:${ink};text-decoration:underline;">gatosdeninguem.pt</a>${leave}
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

/** The same email for mail apps that do not show HTML. */
export function designedEmailText(e: DesignedEmail): string {
  const w = words[e.lang ?? "pt"];
  return [
    e.highlight ? `${e.highlight}\n` : "",
    e.body.trim(),
    e.button ? `\n${e.button.label}: ${e.button.url}` : "",
    "\n\n—",
    e.note ? `\n${e.note}` : "",
    e.unsubscribeUrl ? `\n${w.leave}: ${e.unsubscribeUrl}` : "",
    `\nAssociação Gatos de Ninguém · ${site(e).replace(/^https?:\/\//, "")}`,
  ].join("");
}

/** Subject, designed HTML and plain text in one go. */
export function designedEmail(subject: string, e: DesignedEmail): { subject: string; text: string; html: string } {
  return { subject, text: designedEmailText(e), html: designedEmailHtml(e) };
}
