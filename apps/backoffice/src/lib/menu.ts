import type { FeatureFlags } from "@gn/domain";

export type MenuItem = { href: string; label: string; feature?: keyof FeatureFlags };
export type MenuGroup = { label: string; items: MenuItem[] };

/**
 * The back office side menu, in groups. To add a section, add one line to the group it belongs to
 * (and its Route in App.tsx). An item with `feature` only shows while that feature flag is on.
 */
export const menu: MenuGroup[] = [
  {
    label: "Dia a dia",
    items: [
      { href: "/", label: "Hoje" },
      { href: "/cuidados", label: "Cuidados" },
      { href: "/escalas", label: "Escalas" },
      { href: "/pedidos", label: "Pedidos" },
    ],
  },
  {
    label: "Gatos e site",
    items: [
      { href: "/gatos", label: "Gatos" },
      { href: "/fotos", label: "Fotos do gatil" },
      { href: "/noticias", label: "Notícias" },
      { href: "/avisos", label: "Avisos" },
    ],
  },
  {
    label: "Divulgação",
    items: [
      { href: "/promocao", label: "Redes sociais" },
      { href: "/seo", label: "SEO" },
      { href: "/idiomas", label: "Idiomas" },
    ],
  },
  {
    label: "Loja e apoios",
    items: [
      { href: "/loja", label: "Loja" },
      { href: "/patinhas", label: "Patinhas", feature: "patinhas" },
      { href: "/numeros", label: "Números" },
    ],
  },
];

/** The menu entry for where the person is: the longest matching path wins, and "/" only matches itself. */
export function currentMenuHref(path: string, groups: MenuGroup[] = menu) {
  const hrefs = groups.flatMap((g) => g.items.map((i) => i.href));
  return hrefs
    .filter((h) => (h === "/" ? path === "/" : path === h || path.startsWith(h + "/")))
    .sort((a, b) => b.length - a.length)[0];
}
