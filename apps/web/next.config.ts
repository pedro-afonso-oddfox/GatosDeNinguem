import type { NextConfig } from "next";

/** STATIC_EXPORT=1 builds the demo for GitHub Pages: plain files, demo content, no server. */
const staticExport = process.env.STATIC_EXPORT === "1";
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || undefined;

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
  // Static hosting cannot send headers; the real deploy does.
  headers: staticExport ? undefined : async () => {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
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
