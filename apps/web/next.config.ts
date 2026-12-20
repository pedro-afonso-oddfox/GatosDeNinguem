import type { NextConfig } from "next";
import { MANAGEMENT_PATH, managementHeaders, securityHeaders } from "./lib/security-headers";

/** STATIC_EXPORT=1 builds the demo for GitHub Pages: plain files, demo content, no server. */
const staticExport = process.env.STATIC_EXPORT === "1";
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || undefined;
const production = process.env.NODE_ENV === "production";
/** The API addresses the management app at /admin talks to (its own address and the public one). */
const apiUrls = [...new Set([process.env.API_URL, process.env.API_PUBLIC_URL].filter((u): u is string => Boolean(u)))];

const config: NextConfig = {
  ...(staticExport ? { output: "export" as const, trailingSlash: true, basePath } : {}),
  // Workspace packages ship TypeScript source.
  // Without an API (the GitHub Pages demo, tests) accounts and Patinhas run in the browser on example data.
  // FEATURES switches on optional parts (patinhas, trocas, amigo); the same setting as the API's.
  // NEW_CAT_POPUP=teste (test sites): the "new cat" pop-up opens on every visit, so it can be tried.
  // GATO_PASSEIO=0 switches off the cat that now and then strolls along the bottom of the screen.
  env: { NEXT_PUBLIC_CONTAS_DEMO: process.env.API_URL ? "" : "1", NEXT_PUBLIC_NEW_CAT_POPUP: process.env.NEW_CAT_POPUP ?? "", NEXT_PUBLIC_FEATURES: process.env.FEATURES ?? process.env.NEXT_PUBLIC_FEATURES ?? "", NEXT_PUBLIC_GATO_PASSEIO: process.env.GATO_PASSEIO ?? "" },
  transpilePackages: ["@gn/ui", "@gn/domain", "@gn/seo"],
  poweredByHeader: false,
  // One layout per language (app/(pt), app/[lang]): addresses that match nothing get app/global-not-found.tsx.
  experimental: { globalNotFound: true },
  images: { unoptimized: true },
  // The management app (apps/backoffice, built into public/admin by scripts/deploy/render-build.sh) is a single-page
  // app: any address under /admin that is not one of its files loads its page.
  rewrites: staticExport ? undefined : async () => [
    { source: MANAGEMENT_PATH, destination: `${MANAGEMENT_PATH}/index.html` },
    { source: `${MANAGEMENT_PATH}/:path*`, destination: `${MANAGEMENT_PATH}/index.html` },
  ],
  // Easy to guess, since Finais felizes is in the Adotar menu.
  redirects: staticExport ? undefined : async () => [
    { source: "/adotar/finais-felizes", destination: "/finais-felizes", permanent: true },
    { source: "/:lang(en|es|fr)/adotar/finais-felizes", destination: "/:lang/finais-felizes", permanent: true },
    // A cat's page moved from /adotar/<slug> to /gatos/<slug> (December 2026), its address for life whatever its status.
    // Old links and search results get one permanent redirect (308); /adotar/perguntas and /adotar/descobrir stay.
    { source: "/adotar/:slug((?!perguntas$|descobrir$)[^/]+)", destination: "/gatos/:slug", permanent: true },
    { source: "/adotar/:slug/conhecer", destination: "/gatos/:slug/conhecer", permanent: true },
    { source: "/:lang(en|es|fr)/adotar/:slug((?!perguntas$|descobrir$)[^/]+)", destination: "/:lang/gatos/:slug", permanent: true },
    { source: "/:lang(en|es|fr)/adotar/:slug/conhecer", destination: "/:lang/gatos/:slug/conhecer", permanent: true },
  ],
  // Static hosting cannot send headers; the real deploy does.
  headers: staticExport ? undefined : async () => {
    return [
      // Every page of the site, except the management app, which has its own stricter rules below.
      {
        source: `/:path((?!${MANAGEMENT_PATH.slice(1)}(?:/|$)).*)`,
        headers: securityHeaders({ production }),
      },
      { source: MANAGEMENT_PATH, headers: managementHeaders({ production, apiUrls }) },
      { source: `${MANAGEMENT_PATH}/:path*`, headers: managementHeaders({ production, apiUrls }) },
      // Its service worker looks after "/admin" itself too, not only what is under "/admin/".
      { source: `${MANAGEMENT_PATH}/sw.js`, headers: [{ key: "Service-Worker-Allowed", value: MANAGEMENT_PATH }, { key: "Cache-Control", value: "no-cache" }] },
      // Photos, the strolling cat's pictures and logos rarely change: phones keep them for a week instead of asking
      // again on every visit (and use the copy they have while checking for a new one for a day after that).
      {
        source: "/:dir(fotos|gato|equipa|demo|loja)/:file([a-z0-9-]+\\.(?:webp|svg|png|jpg|json))",
        headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=86400" }],
      },
      {
        source: "/:file(logo[a-z-]*\\.svg|icon[0-9-]*\\.(?:svg|png)|apple-touch-icon\\.png|partilha\\.png)",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
      },
    ];
  },
};

export default config;
