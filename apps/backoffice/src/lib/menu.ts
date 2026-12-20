import type { FeatureFlags } from "@gn/domain";

/** `voluntarios`: volunteers see it too. Without it, only gestores (personal data, settings, the team). */
export type MenuItem = { href: string; label: string; feature?: keyof FeatureFlags; voluntarios?: true };
export type MenuGroup = { label: string; items: MenuItem[] };

/**
 * The back office side menu, in groups. To add a section, add one line to the group it belongs to
 * (and its Route in App.tsx). An item with `feature` only shows while that feature flag is on.
 */
export const menu: MenuGroup[] = [
  {
    label: "Dia a dia",
    items: [
      { href: "/", label: "Hoje", voluntarios: true },
      { href: "/cuidados", label: "Cuidados", voluntarios: true },
      { href: "/escalas", label: "Escalas", voluntarios: true },
      { href: "/stock", label: "Stock", voluntarios: true },
      { href: "/pedidos", label: "Pedidos" },
      { href: "/whatsapp", label: "Importar do WhatsApp" },
    ],
  },
  {
    label: "Gatos e site",
    items: [
      { href: "/gatos", label: "Gatos", voluntarios: true },
      { href: "/fotos", label: "Fotos do gatil" },
      { href: "/noticias", label: "Notícias", voluntarios: true },
      { href: "/avisos", label: "Avisos" },
    ],
  },
  {
    label: "Divulgação",
    items: [
      { href: "/promocao", label: "Redes sociais", voluntarios: true },
      { href: "/seo", label: "SEO" },
      { href: "/idiomas", label: "Idiomas" },
    ],
  },
  {
    label: "Loja e apoios",
    items: [
      { href: "/loja", label: "Loja", voluntarios: true },
      { href: "/patinhas", label: "Patinhas", feature: "patinhas" },
      { href: "/numeros", label: "Números" },
    ],
  },
  {
    label: "Equipa",
    items: [{ href: "/equipa", label: "Pessoas com acesso" }],
  },
];

/** The menu entry for where the person is: the longest matching path wins, and "/" only matches itself. */
export function currentMenuHref(path: string, groups: MenuGroup[] = menu) {
  const hrefs = groups.flatMap((g) => g.items.map((i) => i.href));
  return hrefs
    .filter((h) => (h === "/" ? path === "/" : path === h || path.startsWith(h + "/")))
    .sort((a, b) => b.length - a.length)[0];
}
