import type { NextConfig } from "next";
import { securityHeaders } from "./lib/security-headers";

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
        headers: securityHeaders({ production: process.env.NODE_ENV === "production" }),
      },
    ];
  },
};

export default config;
