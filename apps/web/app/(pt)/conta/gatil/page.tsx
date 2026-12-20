import type { Metadata } from "next";
import { Container } from "@gn/ui";
import { NoGatil } from "@/components/client/conta/NoGatil";
import { PageHero } from "@/components/PageHero";
import { buildMetadata } from "@/lib/seo";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** Also an app the volunteers install on their phone (gatil.webmanifest), with no app store. */
export async function generateMetadata(): Promise<Metadata> {
  const meta = await buildMetadata({ path: "/conta/gatil", title: "O meu turno no gatil", overrides: { noindex: true } });
  return { ...meta, manifest: `${BASE}/gatil.webmanifest`, appleWebApp: { capable: true, title: "Gatil GN", statusBarStyle: "default" } };
}

/** Volunteers only: their gatil shift, the cats to look after and the notifications that concern them. */
export default function GatilPage() {
  return (
    <>
      <PageHero
        heading="O meu turno no gatil"
        intro="Que gatos medicar, onde estão e como tratar de cada um. Sempre atualizado."
        crumbs={[{ href: "/", label: "Início" }, { href: "/conta", label: "A minha conta" }, { label: "No gatil" }]}
      />
      <Container narrow>
        <NoGatil />
      </Container>
    </>
  );
}
