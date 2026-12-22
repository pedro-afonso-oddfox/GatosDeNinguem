import { useEffect, useRef, useState } from "react";
import { Button } from "@gn/ui";
import { currentMenuHref, type MenuGroup } from "../lib/menu";

export type SideMenuCounts = Record<string, { count: number; label: string } | undefined>;

/**
 * The back office menu: a fixed panel on the left on wide screens, and on phones a top bar
 * with a "Menu" button that slides the same panel in (closes with Esc, the backdrop, "Fechar" or on choosing a page).
 * The links are always in the page; CSS only moves the closed panel off screen.
 */
export function SideMenu({ groups, currentPath, counts = {}, onLogout }: {
  groups: MenuGroup[]; currentPath: string; counts?: SideMenuCounts; onLogout?: (everywhere?: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const current = currentMenuHref(currentPath, groups);

  // Choosing a page closes the menu on phones.
  useEffect(() => { setOpen(false); }, [currentPath]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") { setOpen(false); toggleRef.current?.focus(); }
    }
    document.addEventListener("keydown", onKey);
    document.body.classList.add("bo-menu-open");
    return () => { document.removeEventListener("keydown", onKey); document.body.classList.remove("bo-menu-open"); };
  }, [open]);

  const brand = (
    <a className="bo-side__brand" href="/">
      <img className="bo-logo" src={`${import.meta.env.BASE_URL}logo.svg`} alt="Gatos de Ninguém" width={54} height={56} />
      <span className="bo-brand-label">Gestão</span>
    </a>
  );

  return (
    <>
      <a className="gn-skip" href="#conteudo">Saltar para o conteúdo</a>
      <header className="bo-topbar">
        {brand}
        <button ref={toggleRef} type="button" className="bo-topbar__toggle" aria-expanded={open} aria-controls="bo-menu" onClick={() => setOpen((o) => !o)}>
          <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            {open ? <path d="M6 6l12 12M18 6 6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
          </svg>
          <span>{open ? "Fechar" : "Menu"}</span>
        </button>
      </header>
      <div className="bo-side__backdrop" data-open={open || undefined} onClick={() => setOpen(false)} aria-hidden="true" />
      <aside id="bo-menu" className="bo-side" data-open={open || undefined}>
        <div className="bo-side__head">{brand}</div>
        <nav className="bo-side__nav" aria-label="Menu da gestão">
          {groups.map((group) => (
            <div className="bo-side__group" key={group.label}>
              <p className="bo-side__group-label" id={`bo-menu-${slug(group.label)}`}>{group.label}</p>
              <ul aria-labelledby={`bo-menu-${slug(group.label)}`}>
                {group.items.map((item) => {
                  const c = counts[item.href];
                  return (
                    <li key={item.href}>
                      <a href={item.href} className="bo-side__link" aria-current={item.href === current ? "page" : undefined}>
                        <span>{item.label}</span>
                        {c && c.count > 0 ? <span className="bo-side__count">{c.count}<span className="gn-sr-only"> {c.label}</span></span> : null}
                      </a>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
        {onLogout ? (
          <div className="bo-side__foot">
            <Button variant="quiet" onClick={() => onLogout()}>Sair</Button>
            <Button variant="quiet" onClick={() => onLogout(true)}>Sair em todos os aparelhos</Button>
          </div>
        ) : null}
      </aside>
      <TabBar groups={groups} current={current} counts={counts} />
    </>
  );
}

function slug(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-");
}

/** The four things used on every shift, always one tap away at the bottom of a phone screen. */
const TAB_ICONS: Record<string, React.ReactNode> = {
  "/": <><path d="M3.5 10.5 12 3.5l8.5 7" /><path d="M5.5 9v11h13V9" /><path d="M10 20v-5.5h4V20" /></>,
  "/cuidados": <><rect x="7" y="3" width="10" height="18" rx="5" /><path d="M7 12h10" /></>,
  "/escalas": <><rect x="3.5" y="5" width="17" height="15" rx="2" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>,
  "/stock": <><path d="M4 8.5 12 4l8 4.5v7L12 20l-8-4.5z" /><path d="M4 8.5 12 13l8-4.5M12 13v7" /></>,
};
const TAB_LABEL: Record<string, string> = { "/escalas": "Turnos" };

function TabBar({ groups, current, counts }: { groups: MenuGroup[]; current?: string; counts: SideMenuCounts }) {
  const items = groups.flatMap((g) => g.items).filter((i) => i.href in TAB_ICONS);
  if (items.length === 0) return null;
  return (
    <nav className="bo-tabbar" aria-label="Atalhos do dia a dia">
      {items.map((item) => {
        const c = counts[item.href];
        return (
          <a key={item.href} href={item.href} className="bo-tabbar__item" aria-current={item.href === current ? "page" : undefined}>
            <span className="bo-tabbar__icon">
              <svg aria-hidden="true" viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{TAB_ICONS[item.href]}</svg>
              {c && c.count > 0 ? <span className="bo-tabbar__count">{c.count}<span className="gn-sr-only"> {c.label}</span></span> : null}
            </span>
            <span>{TAB_LABEL[item.href] ?? item.label}</span>
          </a>
        );
      })}
    </nav>
  );
}
