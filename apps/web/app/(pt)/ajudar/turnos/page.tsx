import { Button, Container, Notice, Section } from "@gn/ui";
import { ShiftCalendar } from "@/components/client/ShiftCalendar";
import { PageHero } from "@/components/PageHero";
import { getPage, listOpenShifts } from "@/lib/content";
import { localizePage } from "@/lib/i18n/content";
import { crumbs } from "@/lib/i18n/labels";
import { langFrom, type LangProps } from "@/lib/i18n/server";
import { buildMetadata } from "@/lib/seo";

/** Places fill up, so this page is rebuilt every minute instead of every few minutes. */
export const revalidate = 60;

export async function generateMetadata({ params }: LangProps) {
  const { lang } = await langFrom(params);
  const page = localizePage(await getPage("/ajudar/turnos"), lang);
  return buildMetadata({ path: "/ajudar/turnos", title: page.heading, description: page.intro, overrides: page.seo });
}

/** Today in Lisbon, "YYYY-MM-DD". The demo pretends today is 1 Nov 2026 (or DEMO_NOW), like the shifts list. */
function lisbonToday() {
  const now = process.env.API_URL ? new Date() : new Date(process.env.DEMO_NOW ?? "2026-11-01T09:00:00.000Z");
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Lisbon", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export default async function ShiftsPage({ params }: LangProps) {
  const i18n = await langFrom(params);
  const { lang, t, l } = i18n;
  const [ptPage, shifts] = await Promise.all([getPage("/ajudar/turnos"), listOpenShifts()]);
  const page = localizePage(ptPage, lang);
  const c = crumbs[lang];
  return (
    <>
      <PageHero
        heading={page.heading}
        intro={page.intro}
        introLang={page.ptOnly ? "pt-PT" : undefined}
        crumbs={[{ href: "/", label: c.home }, { href: "/ajudar", label: c.help }, { label: t({ pt: "Turnos", en: "Shifts", es: "Turnos", fr: "Créneaux" }) }]}
      />
      {shifts.length === 0 ? (
        <Section>
          <Notice tone="info" title={t({ pt: "Neste momento todos os turnos estão preenchidos", en: "All shifts are full at the moment", es: "En este momento todos los turnos están completos", fr: "Tous les créneaux sont complets pour le moment" })}>
            {t({ pt: "Obrigado a quem já se inscreveu! Volte daqui a uns dias ou siga-nos no Facebook e Instagram para saber quando abrem novos turnos.", en: "Thank you to everyone who signed up! Come back in a few days or follow us on Facebook and Instagram to hear when new shifts open.", es: "¡Gracias a quienes ya se han inscrito! Vuelva dentro de unos días o síganos en Facebook e Instagram para saber cuándo se abren nuevos turnos.", fr: "Merci à tous ceux qui se sont inscrits ! Revenez dans quelques jours ou suivez-nous sur Facebook et Instagram pour savoir quand de nouveaux créneaux ouvrent." })}
          </Notice>
          <div className="action-row"><Button href={l("/ajudar")} variant="secondary">{t({ pt: "Outras formas de ajudar", en: "Other ways to help", es: "Otras formas de ayudar", fr: "Autres façons d’aider" })}</Button></div>
        </Section>
      ) : (
        <Section>
          <ShiftCalendar shifts={shifts} today={lisbonToday()} />
        </Section>
      )}
      <section className="gn-section gn-section--soft">
        <Container narrow>
          <div className="gn-stack gn-stack--m">
            <h2>{t({ pt: "Primeira vez?", en: "First time?", es: "¿Primera vez?", fr: "Première fois ?" })}</h2>
            <p>{t({ pt: "Não precisa de experiência. No primeiro turno alguém da equipa explica tudo. Traga roupa confortável que se possa sujar.", en: "No experience needed. On your first shift someone from the team explains everything. Wear comfortable clothes that can get dirty.", es: "No hace falta experiencia. En el primer turno alguien del equipo se lo explica todo. Traiga ropa cómoda que se pueda ensuciar.", fr: "Aucune expérience nécessaire. Lors de votre premier créneau, quelqu’un de l’équipe vous explique tout. Portez des vêtements confortables qui peuvent se salir." })}</p>
          </div>
        </Container>
      </section>
    </>
  );
}
