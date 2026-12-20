import { breadcrumbJsonLd } from "@gn/seo";
import { catPath, type SeoSettings } from "@gn/domain";
import { Badge, Button, Carousel, Container, Grid, Notice, Section, ShareBar, photoFocus, photoSizes } from "@gn/ui";
import { CatCard } from "@/components/CatCard";
import { JsonLd } from "@/components/JsonLd";
import { PageHero } from "@/components/PageHero";
import { PtOnlyNote } from "@/components/PtOnlyNote";
import { When } from "@/components/When";
import { profilePhotos, type PublicCat } from "@/lib/content";
import { localize, type Lang } from "@/lib/i18n/config";
import { localizeCat } from "@/lib/i18n/content";
import { ageLabel, catWords, crumbs, dates, sexLabel } from "@/lib/i18n/labels";
import { i18nFor } from "@/lib/i18n/t";

/**
 * A cat's page once it is adopted (same address as before, /gatos/<slug>): the photo from the new home first, the
 * family's words, how long it waited, its story, and the cats still waiting. Its breadcrumb is Finais felizes.
 */
export function AdoptedCatProfile({ found, settings, available, lang }: { found: PublicCat; settings: SeoSettings; available: PublicCat[]; lang: Lang }) {
  const { t, l } = i18nFor(lang);
  const cat = localizeCat(found, lang);
  const url = `${settings.siteUrl}${localize(catPath(cat.slug), lang)}`;
  const photos = profilePhotos(cat);
  const photo = photos[0]!;
  const name = cat.name;
  const pronoun = cat.sex === "femea" ? "a" : "o";
  const words = catWords(lang, cat.sex);
  const ptOnly = cat.ptOnly ? "pt-PT" : undefined;
  const happy = cat.happyEnding;
  const who = happy?.adopterName ? `${happy.adopterName}${happy.adopterTown ? `, ${happy.adopterTown}` : ""}` : undefined;
  const waited = cat.arrivedAt && cat.adoptedAt && cat.arrivedAt < cat.adoptedAt ? dates(lang).durationSince(cat.arrivedAt, new Date(cat.adoptedAt)) : undefined;
  const c = crumbs[lang];
  const section = t({ pt: "Finais felizes", en: "Happy endings", es: "Finales felices", fr: "Belles histoires" });

  return (
    <>
      <PageHero heading={name} crumbs={[{ href: "/", label: c.home }, { href: "/finais-felizes", label: section }, { label: name }]}>
        <div className="action-row"><Badge tone="success">{words.adopted}</Badge></div>
      </PageHero>
      <Container>
        <div className="cat-profile">
          {photos.length > 1 ? (
            <div className="cat-profile__gallery">
              <Carousel slides={photos.map((p) => ({ src: p.url, alt: p.alt, focus: p.focus }))} label={t({ pt: `Fotografias d${pronoun} ${name}`, en: `Photos of ${name}`, es: `Fotos de ${name}`, fr: `Photos de ${name}` })} />
            </div>
          ) : (
            <img className="cat-profile__photo" src={photo.url} alt={photo.alt} width={800} height={600} {...photoSizes(photo.url, "(min-width: 64rem) 40rem, 100vw")} {...photoFocus(photo.focus)} />
          )}
          <div className="gn-stack gn-stack--m">
            <Notice tone="success" title={t({ pt: `${name} já tem família!`, en: `${name} has a family now!`, es: `¡${name} ya tiene familia!`, fr: `${name} a trouvé une famille !` })}>
              {happy?.text ? <p lang={lang !== "pt" && !found.translations?.[lang]?.happyEndingText ? "pt-PT" : undefined}>“{happy.text}”</p> : null}
              {who ? <p className="small">{who}</p> : null}
            </Notice>
            <dl className="facts">
              {cat.adoptedAt ? <div><dt>{t({ pt: `${words.adopted} a`, en: `${words.adopted} on`, es: `${words.adopted} el`, fr: `${words.adopted} le` })}</dt><dd><When iso={cat.adoptedAt} /></dd></div> : null}
              {waited ? <div><dt>{t({ pt: "Esperou no gatil", en: "Waited at the shelter", es: "Esperó en el refugio", fr: "A attendu au refuge" })}</dt><dd>{waited}</dd></div> : null}
              <div><dt>{t({ pt: "Idade", en: "Age", es: "Edad", fr: "Âge" })}</dt><dd>{ageLabel(lang, cat.ageYears)}</dd></div>
              <div><dt>{t({ pt: "Sexo", en: "Sex", es: "Sexo", fr: "Sexe" })}</dt><dd>{sexLabel[lang][cat.sex]}</dd></div>
            </dl>
            <h2>{t({ pt: `A história d${pronoun} ${name}`, en: `${name}’s story`, es: `La historia de ${name}`, fr: `L’histoire de ${name}` })}</h2>
            {cat.ptOnly ? <PtOnlyNote /> : null}
            <p lang={ptOnly}>{cat.story}</p>
            <ShareBar
              url={url}
              text={t({ pt: `${name} encontrou família!`, en: `${name} found a family!`, es: `¡${name} encontró familia!`, fr: `${name} a trouvé une famille !` })}
              label={t({ pt: `Partilhar ${pronoun} ${name}`, en: `Share ${name}`, es: `Compartir a ${name}`, fr: `Partager ${name}` })}
            />
          </div>
        </div>
      </Container>
      {available.length > 0 ? (
        <Section
          heading={t({ pt: "Estes ainda procuram família", en: "These are still looking for a family", es: "Estos aún buscan familia", fr: "Eux cherchent encore une famille" })}
          intro={t({ pt: `${name} já tem casa. Estes gatos ainda esperam.`, en: `${name} has a home. These cats are still waiting.`, es: `${name} ya tiene casa. Estos gatos aún esperan.`, fr: `${name} a une maison. Ces chats attendent encore.` })}
        >
          <Grid>{available.slice(0, 3).map((o) => <CatCard key={o.id} cat={o} />)}</Grid>
          <div className="action-row">
            <Button href={l("/adotar")} variant="secondary">{t({ pt: "Ver todos os gatos", en: "See all the cats", es: "Ver todos los gatos", fr: "Voir tous les chats" })}</Button>
            <Button href={l("/finais-felizes")} variant="secondary">{t({ pt: "Mais finais felizes", en: "More happy endings", es: "Más finales felices", fr: "Plus de belles histoires" })}</Button>
          </div>
        </Section>
      ) : null}
      <JsonLd data={[breadcrumbJsonLd(settings, [{ name: c.home, path: localize("/", lang) }, { name: section, path: localize("/finais-felizes", lang) }, { name, path: localize(catPath(cat.slug), lang) }]), ...(cat.seo.jsonLd ?? [])]} />
    </>
  );
}
