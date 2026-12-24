import { NextResponse, type NextRequest } from "next/server";
import { seedRedirects, type Redirect } from "@gn/domain";
import { findRedirect } from "@gn/seo";
import { switchedOffRedirect } from "@/lib/features";
import { isPortugueseOnly, isUnknownFirstSegment, localize, splitLang } from "@/lib/i18n/config";

/**
 * Redirects managed in the back office (e.g. old Wix URLs → new pages).
 * The list is cached for a minute per server instance.
 */
let cache: { at: number; redirects: Redirect[] } | undefined;

async function redirects(): Promise<Redirect[]> {
  const api = process.env.API_URL;
  if (!api) return seedRedirects;
  if (cache && Date.now() - cache.at < 60_000) return cache.redirects;
  try {
    const res = await fetch(`${api}/seo/redirects`);
    if (res.ok) cache = { at: Date.now(), redirects: (await res.json()) as Redirect[] };
  } catch {
    /* keep serving the last known list */
  }
  return cache?.redirects ?? [];
}

/** Deeper than any page of the site, so it matches none of them. */
const NOT_FOUND_PATH = "/nao-existe/nao-existe/nao-existe/nao-existe/nao-existe/nao-existe";

export async function middleware(request: NextRequest) {
  // Pages of parts that are switched off (FEATURES) send their old links somewhere useful.
  // Also under /en, /es and /fr, to the same page in that language.
  const [lang, path] = splitLang(request.nextUrl.pathname);
  // The personal area and the legal texts exist only in Portuguese.
  if (lang !== "pt" && isPortugueseOnly(path)) return NextResponse.redirect(new URL(path + request.nextUrl.search, request.url), 307);
  const off = switchedOffRedirect(path);
  if (off) return NextResponse.redirect(new URL(localize(off, lang), request.url), 307);
  const match = findRedirect(await redirects(), request.nextUrl.pathname);
  // "/adocao" or "/xx/adotar" would otherwise open app/[lang] with a language that does not exist, which can only
  // answer with Next.js's plain 404. An address that matches no page gets the site's own (app/global-not-found.tsx).
  if (!match && isUnknownFirstSegment(request.nextUrl.pathname)) return NextResponse.rewrite(new URL(NOT_FOUND_PATH, request.url));
  if (!match) return NextResponse.next();
  const target = new URL(match.to, request.url);
  return NextResponse.redirect(target, match.permanent ? 308 : 307);
}

export const config = {
  matcher: ["/((?!_next/|api/|demo/|fotos/|email/|logo.svg|favicon.ico|sitemap.xml|robots.txt).*)"],
};
