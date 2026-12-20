import { locationLabel, type CareAlert, type CatLocation } from "./cuidados";

/**
 * How a gatil alert reads outside the app: as a notification on the volunteers' phones, and as the message a
 * volunteer shares in the WhatsApp groups with one tap. Short, plain words, the cat, where it is and who said so.
 */
type AlertFacts = Pick<CareAlert, "catName" | "message" | "kind" | "important" | "urgent" | "by" | "createdAt">;

const hourFmt = new Intl.DateTimeFormat("pt-PT", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Lisbon" });
const dayFmt = new Intl.DateTimeFormat("pt-PT", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Lisbon" });

export function alertHeadline(a: Pick<AlertFacts, "catName" | "kind" | "important" | "urgent">): string {
  if (a.urgent) return `🚨 Urgente: ${a.catName}`;
  if (a.kind === "tarefa" && a.important) return `💊 ${a.catName} precisa de ajuda`;
  if (a.important) return `⚠️ Gatil: ${a.catName}`;
  return `Gatil: ${a.catName}`;
}

/** The notification: title, then what happened, where the cat is and who reported it. */
export function alertNotification(a: AlertFacts, location?: CatLocation | null): { title: string; body: string } {
  const where = location ? `\n📍 ${locationLabel(location)}` : "";
  return { title: alertHeadline(a), body: `${a.message}${where}\n— ${a.by.name}, às ${hourFmt.format(new Date(a.createdAt))}` };
}

/** The WhatsApp message (the cat's photo goes with it when the phone can share files). */
export function alertShareText(a: AlertFacts, location?: CatLocation | null, link?: string): string {
  const at = new Date(a.createdAt);
  return [
    `*${alertHeadline(a)}*`,
    "",
    a.message,
    "",
    location ? `📍 Onde está: ${locationLabel(location)}` : null,
    `👤 Reportado por: ${a.by.name}`,
    `🕒 ${dayFmt.format(at)}, ${hourFmt.format(at)}`,
    link ? `\nVer na app: ${link}` : null,
  ].filter((l) => l !== null).join("\n");
}
