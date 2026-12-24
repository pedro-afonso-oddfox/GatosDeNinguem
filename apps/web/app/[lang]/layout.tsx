import { notFound } from "next/navigation";
import { otherLangs, type OtherLang } from "@/lib/i18n/config";
import { SiteLayout } from "@/components/SiteLayout";
import { langFrom } from "@/lib/i18n/server";

export { generateMetadata, viewport } from "../(pt)/layout";

export const generateStaticParams = () => otherLangs.map((lang) => ({ lang }));

/**
 * English, Spanish and French: the same pages as the Portuguese site, under /en, /es and /fr. Each page file
 * in here only re-exports its Portuguese twin, which reads the language from the address.
 *
 * Only these languages exist; any other first segment ("/xyz") is a page that is not there. This is checked here
 * and NOT with `dynamicParams = false`: with that setting, Next.js 15 answers 404 for every page under /en, /es
 * and /fr once the back office saves something (revalidateTag), and keeps serving that 404 from its cache
 * (December 2026: 75 of the 102 addresses in the sitemap). lib/i18n/i18n.test.ts guards it.
 */
export default async function OtherLanguageLayout({ children, params }: { children: React.ReactNode; params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!otherLangs.includes(lang as OtherLang)) notFound();
  await langFrom(params);
  return <SiteLayout lang={lang as OtherLang}>{children}</SiteLayout>;
}
